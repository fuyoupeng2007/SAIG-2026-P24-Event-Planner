"""Loopback-only demo with sanitized SQLite persistence (public facts, stories, events & demo registrations only).

隐私红线：#32 巴公房子住客助手严禁持久化任何真实证件/住客隐私信息；
聊天记录、证件拦截事件与人工前台工单均不入库，SQLite 仅保存公开史实、老街故事、
文化活动策划排期、脱敏演示报名样例、FAQ 与匿名统计指标。
"""
import secrets
from time import monotonic
from typing import Literal

from fastapi import FastAPI, APIRouter, Query
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field

from backend import db
from shared.privacy_guard import sensitive, refusal
from shared.rag_engine import respond, SOURCES, TOPICS, BUILDINGS

# Ensure SQLite schema and idempotent seed data exist before handling requests.
db.init_db()

app = FastAPI(docs_url=None, redoc_url=None)
router = APIRouter(prefix="/api/v1/bagong")
api_v1 = APIRouter(prefix="/api/v1")
Lang = Literal["zh", "en"]
EventStatus = Literal["draft", "open", "closed"]
RegStatus = Literal["registered", "checked_in", "cancelled"]


class Chat(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    message: str = Field(min_length=1, max_length=500)
    lang: Lang | None = None


class RequestDesk(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    room: str = Field(default="", max_length=32)
    name: str = Field(default="", max_length=40)
    category: str = Field(default="general", max_length=40)
    note: str = Field(default="", max_length=300)
    lang: Lang = "zh"


@app.exception_handler(RequestValidationError)
async def invalid(_, exc):
    # Never reflect offending input, field names or validation details.
    lang = "en" if isinstance(exc.body, dict) and exc.body.get("lang") == "en" else "zh"
    if sensitive(str(exc.body)):
        return JSONResponse(refusal(lang), status_code=422)
    return JSONResponse({"detail": "Invalid request"}, status_code=422)


@app.get("/api/health")
async def health():
    return {"status": "ok", "buildings": len(BUILDINGS)}


@router.get("/quick-topics")
async def quick(lang: Lang = "zh"):
    return TOPICS[lang]


@router.get("/sources")
async def sources():
    return SOURCES


@router.post("/chat")
async def chat(data: Chat):
    return respond(data.message, data.lang)


# Single-process demo queue. The opaque ticket ID is the only lookup key.
tickets = {}


def expire():
    for key, (deadline, _, _) in list(tickets.items()):
        if deadline <= monotonic():
            del tickets[key]


@router.post("/handoff", status_code=201)
async def create(data: RequestDesk):
    fields = [data.room, data.name, data.category, data.note]
    if sensitive(*fields):
        return JSONResponse(refusal(data.lang), status_code=422)
    expire()
    if len(tickets) >= 200:
        return JSONResponse({"detail": "Queue full"}, status_code=503)
    key = "B-" + secrets.token_hex(8).upper()
    public = dict(id=key, status="pending", eta_minutes=5, simulated=True,
                  guidance={"zh": "请按酒店大堂指示到前台，或使用预订确认函中的联系方式。",
                            "en": "Follow the lobby signs to reception or use the contact details in your booking confirmation."})
    tickets[key] = (monotonic() + 1800, public, data)
    return public


@router.get("/handoff/{ticket_id}")
async def status(ticket_id: str):
    expire()
    if ticket_id not in tickets:
        return JSONResponse({"detail": "Ticket unavailable"}, status_code=404)
    return tickets[ticket_id][1]


@router.post("/handoff/{ticket_id}/accept")
async def accept(ticket_id: str):
    public = await status(ticket_id)
    if isinstance(public, dict):
        public["status"] = "accepted"
    return public


app.include_router(router)


# --- SQLite persistence endpoints (public heritage facts, stories, events, demo registrations only) ---

class StoryCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    building_id: str = Field(min_length=1, max_length=16)
    building_name: str = Field(min_length=1, max_length=64)
    title: str = Field(min_length=1, max_length=80)
    content: str = Field(min_length=1, max_length=1200)
    source_id: str = Field(default="custom", max_length=40)
    source_title: str = Field(default="用户补充（待复核出处）", max_length=120)
    source_url: str = Field(default="", max_length=300)
    lang: Lang = "zh"
    featured: bool = False


class StoryUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    title: str | None = Field(default=None, min_length=1, max_length=80)
    content: str | None = Field(default=None, min_length=1, max_length=1200)
    source_title: str | None = Field(default=None, max_length=120)
    source_url: str | None = Field(default=None, max_length=300)
    featured: bool | None = None


class EventCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    title: str = Field(min_length=1, max_length=60)
    venue: str = Field(min_length=1, max_length=80)
    scheduled_at: str = Field(min_length=1, max_length=40)
    duration_minutes: int = Field(default=90, ge=15, le=480)
    capacity: int = Field(default=20, ge=1, le=200)
    status: EventStatus = "open"
    summary: str = Field(default="", max_length=400)


class EventUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    title: str | None = Field(default=None, min_length=1, max_length=60)
    venue: str | None = Field(default=None, min_length=1, max_length=80)
    scheduled_at: str | None = Field(default=None, min_length=1, max_length=40)
    duration_minutes: int | None = Field(default=None, ge=15, le=480)
    capacity: int | None = Field(default=None, ge=1, le=200)
    status: EventStatus | None = None
    summary: str | None = Field(default=None, max_length=400)


class RegistrationCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    event_id: int = Field(ge=1)
    display_alias: str = Field(min_length=1, max_length=40)
    contact_masked: str = Field(default="匿名演示", max_length=80)
    slot_label: str = Field(default="默认场次", max_length=60)
    note: str = Field(default="", max_length=200)


class RegistrationUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    display_alias: str | None = Field(default=None, min_length=1, max_length=40)
    contact_masked: str | None = Field(default=None, max_length=80)
    slot_label: str | None = Field(default=None, max_length=60)
    status: RegStatus | None = None
    note: str | None = Field(default=None, max_length=200)


@app.get("/api/db/overview")
async def get_db_overview():
    return db.db_overview()


@api_v1.get("/stories")
async def stories_list(building_id: str | None = None, q: str | None = Query(default=None, max_length=80), lang: Lang | None = None):
    return db.list_stories(building_id=building_id, q=q, lang=lang)


@api_v1.get("/stories/{story_id}")
async def stories_get(story_id: int):
    row = db.get_story(story_id)
    if not row:
        return JSONResponse({"detail": "Story not found"}, status_code=404)
    return row


@api_v1.post("/stories", status_code=201)
async def stories_create(data: StoryCreate):
    if sensitive(data.building_name, data.title, data.content, data.source_title, data.source_url):
        return JSONResponse(refusal(data.lang), status_code=422)
    return db.create_story(data.model_dump())


@api_v1.patch("/stories/{story_id}")
async def stories_update(story_id: int, data: StoryUpdate):
    vals = [v for v in (data.title, data.content, data.source_title, data.source_url) if v]
    if vals and sensitive(*vals):
        return JSONResponse(refusal("zh"), status_code=422)
    row = db.update_story(story_id, data.model_dump(exclude_none=True))
    if not row:
        return JSONResponse({"detail": "Story not found"}, status_code=404)
    return row


@api_v1.delete("/stories/{story_id}")
async def stories_delete(story_id: int):
    if not db.delete_story(story_id):
        return JSONResponse({"detail": "Story not found"}, status_code=404)
    return {"deleted": True, "id": story_id}


@api_v1.get("/events")
async def events_list(status: EventStatus | None = None):
    return db.list_events(status=status)


@api_v1.get("/events/{event_id}")
async def events_get(event_id: int):
    row = db.get_event(event_id)
    if not row:
        return JSONResponse({"detail": "Event not found"}, status_code=404)
    return row


@api_v1.post("/events", status_code=201)
async def events_create(data: EventCreate):
    if sensitive(data.title, data.venue, data.summary):
        return JSONResponse(refusal("zh"), status_code=422)
    return db.create_event(data.model_dump())


@api_v1.patch("/events/{event_id}")
async def events_update(event_id: int, data: EventUpdate):
    vals = [v for v in (data.title, data.venue, data.summary) if v]
    if vals and sensitive(*vals):
        return JSONResponse(refusal("zh"), status_code=422)
    row = db.update_event(event_id, data.model_dump(exclude_none=True))
    if not row:
        return JSONResponse({"detail": "Event not found"}, status_code=404)
    return row


@api_v1.delete("/events/{event_id}")
async def events_delete(event_id: int):
    if not db.delete_event(event_id):
        return JSONResponse({"detail": "Event not found"}, status_code=404)
    return {"deleted": True, "id": event_id}


@api_v1.get("/registrations")
async def registrations_list(event_id: int | None = None, status: RegStatus | None = None):
    return db.list_registrations(event_id=event_id, status=status)


@api_v1.get("/registrations/{reg_id}")
async def registrations_get(reg_id: int):
    row = db.get_registration(reg_id)
    if not row:
        return JSONResponse({"detail": "Registration not found"}, status_code=404)
    return row


@api_v1.post("/registrations", status_code=201)
async def registrations_create(data: RegistrationCreate):
    if sensitive(data.display_alias, data.contact_masked, data.slot_label, data.note):
        return JSONResponse(refusal("zh"), status_code=422)
    row, err = db.create_registration(data.model_dump())
    if err == "event_not_found":
        return JSONResponse({"detail": "Event not found"}, status_code=404)
    if err == "event_closed":
        return JSONResponse({"detail": "Event is closed"}, status_code=409)
    if err == "event_full":
        return JSONResponse({"detail": "Event is full"}, status_code=409)
    return row


@api_v1.patch("/registrations/{reg_id}")
async def registrations_update(reg_id: int, data: RegistrationUpdate):
    vals = [v for v in (data.display_alias, data.contact_masked, data.slot_label, data.note) if v]
    if vals and sensitive(*vals):
        return JSONResponse(refusal("zh"), status_code=422)
    row = db.update_registration(reg_id, data.model_dump(exclude_none=True))
    if not row:
        return JSONResponse({"detail": "Registration not found"}, status_code=404)
    return row


@api_v1.delete("/registrations/{reg_id}")
async def registrations_delete(reg_id: int):
    if not db.delete_registration(reg_id):
        return JSONResponse({"detail": "Registration not found"}, status_code=404)
    return {"deleted": True, "id": reg_id}


@api_v1.get("/faqs")
async def faqs_list(lang: Lang | None = None, topic: str | None = None, q: str | None = Query(default=None, max_length=80)):
    return db.list_faqs(lang=lang, topic=topic, q=q)


@api_v1.post("/faqs/{faq_id}/hit")
async def faqs_hit(faq_id: int):
    row = db.record_faq_view(faq_id)
    if not row:
        return JSONResponse({"detail": "FAQ not found"}, status_code=404)
    return row


app.include_router(api_v1)

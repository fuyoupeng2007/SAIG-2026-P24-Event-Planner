"""SQLite persistence layer for SAIG 05-heritage-culture (#23 / #24 / #32).

隐私红线声明（Privacy Redline）：
- 本数据库仅存储公开的建筑史实知识库、江岸老街故事卡片、公开文化活动策划排期、
  脱敏演示报名样例、公开 FAQ 与匿名统计指标。
- 严禁存储任何真实住客姓名、证件号、护照号、身份证照片或未脱敏联系方式。
- 所有写入入口在入库前必须经过 shared.privacy_guard.sensitive() 校验并拒绝敏感内容。
"""

from __future__ import annotations

import json
import os
import secrets
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

PROJECT_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_DB_PATH = Path(__file__).resolve().parent / "data" / "heritage.db"

EXTRA_SOURCES: dict[str, dict[str, str]] = {
    "meeting": {
        "zh": "武汉市文化和旅游局 · 百年建筑再现峥嵘岁月",
        "url": "https://wlj.wuhan.gov.cn/zwgk_27/zwdt/xydt/202101/t20210125_1616677.shtml",
    },
    "engineer": {
        "zh": "武汉文明网 · 探访武汉历史名人故居",
        "url": "https://hbwh.wenming.cn/sense_wh/201606/t20160629_2658101.html",
    },
    "yokohama": {
        "zh": "中信建筑设计研究总院 · 汉口横滨正金银行大楼修缮工程",
        "url": "https://design.citic/portal/article/index/id/766.html",
    },
    "ymca": {
        "zh": "荆楚网 · 黎黄陂路街头博物馆",
        "url": "https://news.cnhubei.com/xw/wh/201408/t3004716_3.shtml",
    },
}

PRIVACY_POLICY_ZH = (
    "仅存储公开建筑史实、老街故事、文化活动排期、脱敏演示报名样例、公开 FAQ 与匿名统计；"
    "严禁持久化真实证件/住客隐私信息。"
)


def get_db_path() -> Path:
    override = os.environ.get("HERITAGE_DB_PATH", "").strip()
    return Path(override) if override else DEFAULT_DB_PATH


def now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def get_connection() -> sqlite3.Connection:
    db_path = get_db_path()
    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(db_path), timeout=5.0, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute("PRAGMA foreign_keys=ON;")
    conn.execute("PRAGMA busy_timeout=5000;")
    return conn


SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS stories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT UNIQUE NOT NULL,
    building_id TEXT NOT NULL,
    building_name TEXT NOT NULL,
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    source_id TEXT NOT NULL,
    source_title TEXT NOT NULL DEFAULT '',
    source_url TEXT NOT NULL DEFAULT '',
    lang TEXT NOT NULL DEFAULT 'zh' CHECK(lang IN ('zh', 'en')),
    is_seed INTEGER NOT NULL DEFAULT 0,
    featured INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT UNIQUE NOT NULL,
    title TEXT NOT NULL,
    venue TEXT NOT NULL,
    scheduled_at TEXT NOT NULL,
    duration_minutes INTEGER NOT NULL DEFAULT 90,
    capacity INTEGER NOT NULL DEFAULT 20,
    status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('draft', 'open', 'closed')),
    summary TEXT NOT NULL DEFAULT '',
    is_seed INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS registrations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    ticket_code TEXT UNIQUE NOT NULL,
    display_alias TEXT NOT NULL,
    contact_masked TEXT NOT NULL DEFAULT '匿名演示',
    slot_label TEXT NOT NULL DEFAULT '默认场次',
    status TEXT NOT NULL DEFAULT 'registered' CHECK(status IN ('registered', 'checked_in', 'cancelled')),
    is_demo INTEGER NOT NULL DEFAULT 1,
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS heritage_faqs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT UNIQUE NOT NULL,
    topic TEXT NOT NULL,
    lang TEXT NOT NULL CHECK(lang IN ('zh', 'en')),
    question TEXT NOT NULL,
    answer TEXT NOT NULL,
    kind TEXT NOT NULL CHECK(kind IN ('public', 'draft')),
    source_ids_json TEXT NOT NULL,
    uncertain_notes TEXT NOT NULL DEFAULT '',
    view_count INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_stories_building ON stories(building_id);
CREATE INDEX IF NOT EXISTS idx_registrations_event ON registrations(event_id);
CREATE INDEX IF NOT EXISTS idx_faqs_lang_topic ON heritage_faqs(lang, topic);
"""

FAQ_QUESTIONS: dict[str, tuple[str, str]] = {
    "checkin": ("入住时间是几点？", "What time is check-in?"),
    "checkout": ("退房时间是几点？", "What time is check-out?"),
    "breakfast": ("早餐几点供应？", "What time is breakfast served?"),
    "luggage": ("可以免费寄存行李吗？", "Is luggage storage available?"),
    "rooms": ("酒店大约有多少间客房？", "How many rooms does the hotel have?"),
    "bistro": ("巴公小酒馆在哪里？", "Where is Le Marchand bistro?"),
    "gallery": ("万里茶道展览馆在哪？", "Where is the Tea Road exhibition?"),
    "hours": ("展馆开放时间是什么？", "When is the exhibition open?"),
    "nearby": ("附近有哪些推荐步行景点？", "What historic sights are nearby?"),
    "metro": ("最近的地铁站怎么走？", "How do I reach the nearest metro station?"),
}


def _load_json(path: Path) -> Any:
    if not path.exists():
        return None
    return json.loads(path.read_text(encoding="utf-8"))


def _resolve_source(source_id: str, registry: dict[str, Any]) -> tuple[str, str]:
    if source_id in registry:
        ref = registry[source_id]
        return str(ref.get("zh", source_id)), str(ref.get("url", ""))
    if source_id in EXTRA_SOURCES:
        ref = EXTRA_SOURCES[source_id]
        return ref["zh"], ref["url"]
    return source_id, ""


def seed_data(conn: sqlite3.Connection) -> None:
    ts = now_iso()
    shared = PROJECT_ROOT / "shared"
    registry = _load_json(shared / "sources_registry.json") or {}
    buildings = _load_json(shared / "heritage_kb.json") or []
    guide = _load_json(shared / "bagong_guest_guide.json") or []
    tours = _load_json(PROJECT_ROOT / "frontend" / "src" / "tour.json") or []

    # 1. Seed stories (#23) from verified tour.json + heritage_kb.json
    for idx, b in enumerate(buildings):
        b_id = str(b.get("id", f"{idx + 1:02d}"))
        b_name = str(b.get("zh", "江岸历史建筑"))
        if idx < len(tours):
            title, source_id, content = tours[idx][0], tours[idx][1], tours[idx][2]
            src_title, src_url = _resolve_source(source_id, registry)
            conn.execute(
                """
                INSERT OR IGNORE INTO stories
                (code, building_id, building_name, title, content, source_id, source_title, source_url, lang, is_seed, featured, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'zh', 1, ?, ?, ?)
                """,
                (
                    f"STORY-{b_id}",
                    b_id,
                    b_name,
                    str(title),
                    str(content),
                    str(source_id),
                    src_title,
                    src_url,
                    1 if idx < 3 else 0,
                    ts,
                    ts,
                ),
            )
        # Also seed first verified English fact summary for Bagong House
        if b_id == "01":
            date_fact = next((f for f in b.get("facts", []) if f.get("id") == "date"), None)
            if date_fact:
                src_id = date_fact["source_ids"][0]
                src_title, src_url = _resolve_source(src_id, registry)
                conn.execute(
                    """
                    INSERT OR IGNORE INTO stories
                    (code, building_id, building_name, title, content, source_id, source_title, source_url, lang, is_seed, featured, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'en', 1, 1, ?, ?)
                    """,
                    (
                        "STORY-01-EN",
                        "01",
                        str(b.get("en", "Bagong House")),
                        "A Red-Brick Landmark Since 1910",
                        str(date_fact["en"]),
                        src_id,
                        src_title,
                        src_url,
                        ts,
                        ts,
                    ),
                )

    # 2. Seed public cultural events (#24)
    seed_events = [
        (
            "EV-JA-001",
            "江岸窗影摄影课",
            "黎黄陂路街头博物馆集合",
            "2026-12-26T14:00+08:00",
            90,
            16,
            "open",
            "围绕巴公房子、黎黄陂路沿线红砖拱券与木窗光影进行城市微行走拍摄与作品共赏。",
        ),
        (
            "EV-JA-002",
            "百年老街听故事慢走",
            "洞庭街73号巴公邸门前",
            "2027-01-02T10:00+08:00",
            75,
            20,
            "open",
            "结合 #23 建筑档案出处，串讲 10 处江岸区历史建筑的建造年代、修缮细节与万里茶道脉络。",
        ),
        (
            "EV-JA-003",
            "万里茶道明信片工坊",
            "江岸社区共享阅读室",
            "2027-01-09T15:00+08:00",
            120,
            12,
            "draft",
            "通过公开史料图文与手绘印章，制作江岸建筑档案明信片（仅做公开文化展示）。",
        ),
    ]
    for code, title, venue, scheduled_at, duration, capacity, status, summary in seed_events:
        conn.execute(
            """
            INSERT OR IGNORE INTO events
            (code, title, venue, scheduled_at, duration_minutes, capacity, status, summary, is_seed, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
            """,
            (code, title, venue, scheduled_at, duration, capacity, status, summary, ts, ts),
        )

    # 3. Seed sanitized demo registrations (#24)
    ev1 = conn.execute("SELECT id FROM events WHERE code = 'EV-JA-001'").fetchone()
    ev2 = conn.execute("SELECT id FROM events WHERE code = 'EV-JA-002'").fetchone()
    seed_regs = []
    if ev1:
        seed_regs.extend([
            (ev1["id"], "JA-DEMO01", "演示访客 A", "demo***@example.invalid", "第 1 段 · 14:00", "checked_in", "自带微单相机（演示样例）"),
            (ev1["id"], "JA-DEMO02", "演示访客 B", "匿名演示", "第 1 段 · 14:00", "registered", "想了解窗影构图（演示样例）"),
            (ev1["id"], "JA-DEMO03", "演示访客 C", "vis***@example.invalid", "第 1 段 · 14:00", "registered", "社区居民演示账号"),
        ])
    if ev2:
        seed_regs.append(
            (ev2["id"], "JA-DEMO04", "演示访客 D", "匿名演示", "上午场 · 10:00", "registered", "偏好英文折页导览（演示样例）")
        )
    for event_id, ticket_code, alias, contact_masked, slot_label, status, note in seed_regs:
        conn.execute(
            """
            INSERT OR IGNORE INTO registrations
            (event_id, ticket_code, display_alias, contact_masked, slot_label, status, is_demo, note, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
            """,
            (event_id, ticket_code, alias, contact_masked, slot_label, status, note, ts, ts),
        )

    # 4. Seed public FAQs (#32) from shared/bagong_guest_guide.json + Bagong House core facts
    for item in guide:
        topic = str(item.get("id", "general"))
        kind = "draft" if item.get("kind") == "draft" else "public"
        s_ids = json.dumps(item.get("source_ids", []), ensure_ascii=False)
        uncertain = str(item.get("uncertain_notes", ""))
        q_zh, q_en = FAQ_QUESTIONS.get(topic, (f"关于「{topic}」的说明", f"Information about {topic}"))
        for lang, q_text in (("zh", q_zh), ("en", q_en)):
            conn.execute(
                """
                INSERT OR IGNORE INTO heritage_faqs
                (code, topic, lang, question, answer, kind, source_ids_json, uncertain_notes, view_count, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
                """,
                (f"FAQ-{topic}-{lang}", topic, lang, q_text, str(item.get(lang, "")), kind, s_ids, uncertain, ts, ts),
            )

    if buildings:
        bagong = buildings[0]
        fact_q = {
            "address": ("巴公房子的地址在哪里？", "Where is Bagong House located?"),
            "date": ("巴公房子是什么时候建成的？", "When was Bagong House built?"),
            "design": ("巴公房子的建筑师是谁？", "Who designed Bagong House?"),
            "road": ("巴公房子和万里茶道有什么关系？", "How is Bagong House connected to the Tea Road?"),
        }
        for fact in bagong.get("facts", []):
            fid = str(fact.get("id", ""))
            if fid not in fact_q:
                continue
            s_ids = json.dumps(fact.get("source_ids", []), ensure_ascii=False)
            uncertain = str(fact.get("uncertain_notes", ""))
            for lang, q_text in zip(("zh", "en"), fact_q[fid]):
                conn.execute(
                    """
                    INSERT OR IGNORE INTO heritage_faqs
                    (code, topic, lang, question, answer, kind, source_ids_json, uncertain_notes, view_count, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, 'public', ?, ?, 0, ?, ?)
                    """,
                    (f"FAQ-bg-{fid}-{lang}", f"bagong_{fid}", lang, q_text, str(fact.get(lang, "")), s_ids, uncertain, ts, ts),
                )

    conn.commit()


def init_db() -> Path:
    with get_connection() as conn:
        conn.executescript(SCHEMA_SQL)
        seed_data(conn)
    return get_db_path()


def _row_dict(row: sqlite3.Row | None) -> dict[str, Any] | None:
    if row is None:
        return None
    return dict(row)


def db_overview() -> dict[str, Any]:
    path = init_db()
    with get_connection() as conn:
        mode = conn.execute("PRAGMA journal_mode;").fetchone()[0]
        fk = conn.execute("PRAGMA foreign_keys;").fetchone()[0]
        counts = {
            table: conn.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0]
            for table in ("stories", "events", "registrations", "heritage_faqs")
        }
        latest = conn.execute(
            """
            SELECT MAX(updated_at) FROM (
                SELECT updated_at FROM stories
                UNION ALL SELECT updated_at FROM events
                UNION ALL SELECT updated_at FROM registrations
                UNION ALL SELECT updated_at FROM heritage_faqs
            )
            """
        ).fetchone()[0]
        total_faq_views = conn.execute("SELECT COALESCE(SUM(view_count), 0) FROM heritage_faqs").fetchone()[0]
    return {
        "engine": "sqlite3",
        "database_file": path.name,
        "journal_mode": str(mode).upper(),
        "foreign_keys": bool(fk),
        "counts": counts,
        "anonymous_faq_views": total_faq_views,
        "latest_updated_at": latest,
        "privacy_policy": PRIVACY_POLICY_ZH,
    }


def make_code(prefix: str) -> str:
    return f"{prefix}-{secrets.token_hex(3).upper()}"


def list_stories(building_id: str | None = None, q: str | None = None, lang: str | None = None) -> list[dict[str, Any]]:
    init_db()
    sql = "SELECT * FROM stories WHERE 1=1"
    params: list[Any] = []
    if building_id:
        sql += " AND building_id = ?"
        params.append(building_id)
    if lang:
        sql += " AND lang = ?"
        params.append(lang)
    if q:
        like = f"%{q}%"
        sql += " AND (title LIKE ? OR content LIKE ? OR building_name LIKE ?)"
        params.extend([like, like, like])
    sql += " ORDER BY featured DESC, is_seed DESC, building_id ASC, id DESC"
    with get_connection() as conn:
        return [dict(r) for r in conn.execute(sql, params).fetchall()]


def get_story(story_id: int) -> dict[str, Any] | None:
    init_db()
    with get_connection() as conn:
        return _row_dict(conn.execute("SELECT * FROM stories WHERE id = ?", (story_id,)).fetchone())


def create_story(payload: dict[str, Any]) -> dict[str, Any]:
    init_db()
    ts = now_iso()
    code = make_code("ST")
    with get_connection() as conn:
        cur = conn.execute(
            """
            INSERT INTO stories
            (code, building_id, building_name, title, content, source_id, source_title, source_url, lang, is_seed, featured, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)
            """,
            (
                code,
                payload["building_id"],
                payload["building_name"],
                payload["title"],
                payload["content"],
                payload.get("source_id") or "custom",
                payload.get("source_title") or "用户补充（待复核出处）",
                payload.get("source_url") or "",
                payload.get("lang") or "zh",
                1 if payload.get("featured") else 0,
                ts,
                ts,
            ),
        )
        conn.commit()
        return dict(conn.execute("SELECT * FROM stories WHERE id = ?", (cur.lastrowid,)).fetchone())


def update_story(story_id: int, fields: dict[str, Any]) -> dict[str, Any] | None:
    init_db()
    allowed = ("title", "content", "source_title", "source_url", "featured")
    updates = {k: (1 if k == "featured" and v else 0 if k == "featured" else v) for k, v in fields.items() if k in allowed and v is not None}
    if not updates:
        return get_story(story_id)
    updates["updated_at"] = now_iso()
    assigns = ", ".join(f"{k} = ?" for k in updates)
    params = [*updates.values(), story_id]
    with get_connection() as conn:
        cur = conn.execute(f"UPDATE stories SET {assigns} WHERE id = ?", params)
        conn.commit()
        if cur.rowcount == 0:
            return None
        return _row_dict(conn.execute("SELECT * FROM stories WHERE id = ?", (story_id,)).fetchone())


def delete_story(story_id: int) -> bool:
    init_db()
    with get_connection() as conn:
        cur = conn.execute("DELETE FROM stories WHERE id = ?", (story_id,))
        conn.commit()
        return cur.rowcount > 0


def list_events(status: str | None = None) -> list[dict[str, Any]]:
    init_db()
    sql = """
        SELECT e.*,
               COUNT(CASE WHEN r.status != 'cancelled' THEN 1 END) AS registration_count,
               COUNT(CASE WHEN r.status = 'checked_in' THEN 1 END) AS checked_in_count
        FROM events e
        LEFT JOIN registrations r ON r.event_id = e.id
        WHERE 1=1
    """
    params: list[Any] = []
    if status:
        sql += " AND e.status = ?"
        params.append(status)
    sql += " GROUP BY e.id ORDER BY e.is_seed DESC, e.scheduled_at ASC, e.id DESC"
    with get_connection() as conn:
        return [dict(r) for r in conn.execute(sql, params).fetchall()]


def get_event(event_id: int) -> dict[str, Any] | None:
    init_db()
    with get_connection() as conn:
        row = conn.execute(
            """
            SELECT e.*,
                   COUNT(CASE WHEN r.status != 'cancelled' THEN 1 END) AS registration_count,
                   COUNT(CASE WHEN r.status = 'checked_in' THEN 1 END) AS checked_in_count
            FROM events e
            LEFT JOIN registrations r ON r.event_id = e.id
            WHERE e.id = ?
            GROUP BY e.id
            """,
            (event_id,),
        ).fetchone()
        return _row_dict(row)


def create_event(payload: dict[str, Any]) -> dict[str, Any]:
    init_db()
    ts = now_iso()
    code = make_code("EV")
    with get_connection() as conn:
        cur = conn.execute(
            """
            INSERT INTO events
            (code, title, venue, scheduled_at, duration_minutes, capacity, status, summary, is_seed, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
            """,
            (
                code,
                payload["title"],
                payload["venue"],
                payload["scheduled_at"],
                int(payload.get("duration_minutes", 90)),
                int(payload.get("capacity", 20)),
                payload.get("status", "open"),
                payload.get("summary", ""),
                ts,
                ts,
            ),
        )
        conn.commit()
        new_id = int(cur.lastrowid)
    return get_event(new_id)  # type: ignore[return-value]


def update_event(event_id: int, fields: dict[str, Any]) -> dict[str, Any] | None:
    init_db()
    allowed = ("title", "venue", "scheduled_at", "duration_minutes", "capacity", "status", "summary")
    updates = {k: v for k, v in fields.items() if k in allowed and v is not None}
    if not updates:
        return get_event(event_id)
    updates["updated_at"] = now_iso()
    assigns = ", ".join(f"{k} = ?" for k in updates)
    params = [*updates.values(), event_id]
    with get_connection() as conn:
        cur = conn.execute(f"UPDATE events SET {assigns} WHERE id = ?", params)
        conn.commit()
        if cur.rowcount == 0:
            return None
    return get_event(event_id)


def delete_event(event_id: int) -> bool:
    init_db()
    with get_connection() as conn:
        cur = conn.execute("DELETE FROM events WHERE id = ?", (event_id,))
        conn.commit()
        return cur.rowcount > 0


def list_registrations(event_id: int | None = None, status: str | None = None) -> list[dict[str, Any]]:
    init_db()
    sql = """
        SELECT r.*, e.title AS event_title, e.code AS event_code
        FROM registrations r
        JOIN events e ON e.id = r.event_id
        WHERE 1=1
    """
    params: list[Any] = []
    if event_id is not None:
        sql += " AND r.event_id = ?"
        params.append(event_id)
    if status:
        sql += " AND r.status = ?"
        params.append(status)
    sql += " ORDER BY r.id DESC"
    with get_connection() as conn:
        return [dict(r) for r in conn.execute(sql, params).fetchall()]


def get_registration(reg_id: int) -> dict[str, Any] | None:
    init_db()
    with get_connection() as conn:
        row = conn.execute(
            """
            SELECT r.*, e.title AS event_title, e.code AS event_code
            FROM registrations r
            JOIN events e ON e.id = r.event_id
            WHERE r.id = ?
            """,
            (reg_id,),
        ).fetchone()
        return _row_dict(row)


def mask_contact(raw: str) -> str:
    text = raw.strip()
    if not text or text == "匿名演示":
        return "匿名演示"
    if "@" in text:
        local, _, domain = text.partition("@")
        head = local[:2] if len(local) > 2 else local[:1]
        return f"{head}***@{domain}"
    if len(text) <= 4:
        return "***"
    return f"{text[:2]}***{text[-2:]}"


def create_registration(payload: dict[str, Any]) -> tuple[dict[str, Any] | None, str | None]:
    init_db()
    event = get_event(int(payload["event_id"]))
    if event is None:
        return None, "event_not_found"
    if event["status"] == "closed":
        return None, "event_closed"
    if event["registration_count"] >= event["capacity"]:
        return None, "event_full"
    ts = now_iso()
    ticket_code = make_code("JA")
    masked = mask_contact(str(payload.get("contact_masked", "")))
    with get_connection() as conn:
        cur = conn.execute(
            """
            INSERT INTO registrations
            (event_id, ticket_code, display_alias, contact_masked, slot_label, status, is_demo, note, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, 'registered', 1, ?, ?, ?)
            """,
            (
                int(payload["event_id"]),
                ticket_code,
                payload["display_alias"],
                masked,
                payload.get("slot_label") or "默认场次",
                payload.get("note") or "",
                ts,
                ts,
            ),
        )
        conn.commit()
        new_id = int(cur.lastrowid)
    return get_registration(new_id), None


def update_registration(reg_id: int, fields: dict[str, Any]) -> dict[str, Any] | None:
    init_db()
    allowed = ("display_alias", "contact_masked", "slot_label", "status", "note")
    updates: dict[str, Any] = {}
    for k in allowed:
        if k in fields and fields[k] is not None:
            updates[k] = mask_contact(str(fields[k])) if k == "contact_masked" else fields[k]
    if not updates:
        return get_registration(reg_id)
    updates["updated_at"] = now_iso()
    assigns = ", ".join(f"{k} = ?" for k in updates)
    params = [*updates.values(), reg_id]
    with get_connection() as conn:
        cur = conn.execute(f"UPDATE registrations SET {assigns} WHERE id = ?", params)
        conn.commit()
        if cur.rowcount == 0:
            return None
    return get_registration(reg_id)


def delete_registration(reg_id: int) -> bool:
    init_db()
    with get_connection() as conn:
        cur = conn.execute("DELETE FROM registrations WHERE id = ?", (reg_id,))
        conn.commit()
        return cur.rowcount > 0


def list_faqs(lang: str | None = None, topic: str | None = None, q: str | None = None) -> list[dict[str, Any]]:
    init_db()
    sql = "SELECT * FROM heritage_faqs WHERE 1=1"
    params: list[Any] = []
    if lang:
        sql += " AND lang = ?"
        params.append(lang)
    if topic:
        sql += " AND topic = ?"
        params.append(topic)
    if q:
        like = f"%{q}%"
        sql += " AND (question LIKE ? OR answer LIKE ?)"
        params.extend([like, like])
    sql += " ORDER BY id ASC"
    with get_connection() as conn:
        rows = []
        for r in conn.execute(sql, params).fetchall():
            item = dict(r)
            item["source_ids"] = json.loads(item.pop("source_ids_json", "[]"))
            rows.append(item)
        return rows


def record_faq_view(faq_id: int) -> dict[str, Any] | None:
    init_db()
    ts = now_iso()
    with get_connection() as conn:
        cur = conn.execute(
            "UPDATE heritage_faqs SET view_count = view_count + 1, updated_at = ? WHERE id = ?",
            (ts, faq_id),
        )
        conn.commit()
        if cur.rowcount == 0:
            return None
        row = conn.execute("SELECT * FROM heritage_faqs WHERE id = ?", (faq_id,)).fetchone()
        if not row:
            return None
        item = dict(row)
        item["source_ids"] = json.loads(item.pop("source_ids_json", "[]"))
        return item

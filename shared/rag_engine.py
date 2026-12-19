"""Local retrieval. Only curated bilingual passages can become answer text."""
from collections import Counter
import json
from math import log
from pathlib import Path
import re
import unicodedata

from .privacy_guard import refusal, sensitive


def read(name):
    return json.loads(Path(__file__).with_name(name + ".json").read_text("utf-8"))


BUILDINGS = read("heritage_kb")
SOURCES = read("sources_registry")
GUIDE = {f["id"]: f for f in read("bagong_guest_guide")}
UNKNOWN = {"zh": "暂无确切资料", "en": "No verified historical record is currently available for this question."}
TOPICS = {
    "zh": ["几点入住和退房？", "早餐几点？", "可以寄存行李吗？", "酒店有哪些设施？",
           "附近有什么好逛的？", "去地铁站怎么走？", "巴公房子有什么历史？", "万里茶道展览馆几点开放？"],
    "en": ["When can I check in and check out?", "When is breakfast served?",
           "Can I leave my bags here?", "What facilities are there?", "What’s nearby?",
           "How do I get to the metro?", "Tell me about Bagong House.", "When is the Tea Road exhibition open?"],
}

# Explicit concepts gate lexical retrieval. No fallback to a merely similar fact.
KEYS = {
    "checkin": "入住|入住手续|办理入住|到店|check in|checkin|early arrival",
    "checkout": "退房|离店|check out|checkout|late departure",
    "breakfast": "早餐|早饭|过早|breakfast",
    "luggage": "寄存|存包|行李|luggage|bags|baggage|suitcase|suitcases",
    "rooms": "多少间|多少客房|房间数|客房数|套房|how many rooms|how many guest rooms|suites",
    "bistro": "小酒馆|餐厅|吃饭|用餐|餐饮|晚餐|le marchand|bistro|restaurant|dinner|dining",
    "gallery": "展览|展馆|茶道馆|茶展|博物馆|tea road exhibition|exhibition|gallery|tea museum|museum",
    "facilities": "设施|配套|amenities|facilities",
    "nearby": "周边|附近|黎黄陂路|逛|散步|景点|附近景点|lihuangpi|li huang pi|nearby|neighbourhood|neighborhood|sightseeing|walk around",
    "metro": "地铁|轨道交通|交通|大智路|黄浦路站|三阳路站|metro|subway|dazhi|sanyang road|huangpu road|public transport",
    "address": "地址|在哪|在什么地方|位于哪里|位置|怎么去|怎么到|门牌|address|where is|where’s|located|get to",
    "date": "建成|哪年建|何时建|什么时候建|建造时间|年代|动工|开工|始建|竣工|建于|建的|建造于|多少年了|哪一年建|built|completed|construction|how old|date back",
    "origin": "谁建|谁修建|谁投资|谁出资|巴诺夫|名字由来|谁盖|谁造|who built|who commissioned|tea merchants|banov",
    "style": "风格|红砖|结构|建筑特色|architecture|architectural style|red brick|style",
    "design": "设计|建筑师|architect|architects|designed|designer",
    "protection": "保护|文保|国保|省保|优秀历史建筑|世遗|遗产|万里茶道|protected|listed|heritage|protection|tea road|unesco",
    "reuse": "活化|改造|变成酒店|修缮|restored|restoration|converted",
    "history": "历史|来历|由来|背景|介绍|故事|史实|history|historic|historical|story|tell me about|background|origins",
}
UNSUPPORTED = re.compile(
    r"传说|传闻|野史|绯闻|逸闻|秘闻|轶事|八卦|情史|闹鬼|幽灵|鬼怪|宝藏|隧道|密道|暗道|地下|秘密|沙皇|皇帝|情人|"
    r"造价|投资额|房价|多少钱|价格|菜单|过敏|素食|包含|含早|停车|泳池|健身|密码|机场|高铁|火车站|公交|出租车|遗失|丢失|"
    r"电话|几层|几楼建|面积|住过|住在|事件|战争|谋杀|婚礼|名人|第一位|第一任|江汉关|黄鹤楼|"
    r"ghost|haunt|legend|rumou?r|secret|tunnel|treasure|affair|tsar|emperor|murder|celebrity|"
    r"stayed|lived|cost|price|menu|vegan|allerg|included|parking|pool|gym|password|airport|railway|"
    r"train station|taxi|phone|how tall|how much|how many floors|yellow crane|customs house|wedding|wi ?fi|lost|missing")
DESK = re.compile(
    r"前台|人工|真人|联系服务|客服|reception|front desk|human|concierge|live agent|"
    r"(?:speak|talk|connect)(?: me)? (?:to|with) (?:a |the )?(?:real )?(?:person|agent|someone|staff)")
SPLIT = re.compile(r"[,。;?!、\n]+|以及|还有|同时|(?<!平)和|与|\b(?:and|also|plus)\b", re.I)

# After removing a known building, allow only supported historical question
# vocabulary. A word such as 'history' alone must not override another subject.
HISTORY = {"history", "date", "design", "origin", "style", "protection", "reuse", "address"}
FRAME = re.compile(
    r"这座|这个|这里|这栋|请问|您好|可以|能否|请|能|帮我|给我|说说|讲讲|讲述|告诉我|一下|想了解|简单|"
    r"建筑物?|老房子|房子|酒店|大楼|公寓|背后|武汉|汉口|的|是|有|什么|时候|哪|一|年|时间|多久|"
    r"何时|为啥|怎么|谁|建造|建|成|造|落成|修|被|了|于|在|人|吗|呢|啊|真|些|记录|等级|级别|单位|列入|来源|出处|资料|依据|溯源|"
    r"\b(?:what|when|who|how|where|s|is|did|was|are|does|it|its|this|the|that|a|of|for|as|"
    r"to|me|you|can|could|brief|please|tell|about|behind|building|house|hotel|here|in|hankou|wuhan|"
    r"originally|first|finish|begin|start|year|by|have|any|sources?|records?|there|give|some|more)\b|[\s'’.]")


def unknown_subject(q, intents):
    if not intents or not set(intents) <= HISTORY:
        return False
    keys = {k for i in intents for k in KEYS[i].split("|")}
    for term in sorted(keys, key=len, reverse=True):
        q = q.replace(term, " ")
    return bool(FRAME.sub("", q))


def normalize(text):
    return re.sub(r"[-–‑\s]+", " ", unicodedata.normalize("NFKC", text).lower()).strip(" .")


def contains(q, key):
    if key.isascii():
        return re.search(r"(?<![a-z])" + re.escape(key) + r"(?![a-z])", q) is not None
    return key in q


def tokens(s):
    for word in re.findall(r"[a-z]+|[\u3400-\u9fff]+", s):
        yield word
        n = 3 if word.isascii() else 2
        if len(word) > n:
            for i in range(len(word) - n + 1):
                yield word[i:i+n]


DOCS = {k: Counter(tokens(v)) for k, v in KEYS.items()}
MEAN = sum(d.total() for d in DOCS.values()) / len(DOCS)
DF = Counter(t for d in DOCS.values() for t in d)


def rank(q):
    terms = set(tokens(q))
    scores = {}
    for intent, doc in DOCS.items():
        matches = [w for w in KEYS[intent].split("|") if contains(q, w)]
        if not matches:
            continue
        norm = 1.2 * (0.25 + 0.75 * doc.total() / MEAN)
        score = sum(log(1 + (len(DOCS)-DF[t]+0.5)/(DF[t]+0.5)) *
                    doc[t]*2.2/(doc[t]+norm) for t in terms & doc.keys())
        # Expand matched phrases to their canonical cross-language concept.
        scores[intent] = score + max(map(len, matches)) / 4
    return [k for k in sorted(scores, key=scores.get, reverse=True) if scores[k] >= 1.0]


def select(q, building, named):
    if UNSUPPORTED.search(q):
        return []
    intents = rank(q)
    if unknown_subject(q, intents):
        return []
    if named and not intents and re.fullmatch(r"(?:请问|介绍一下|讲讲|说说|关于|what is|what’s|the|呢|一下|的)*", q):
        intents = ["history"]
    facts = {f["id"]: f for f in building["facts"]}
    if building["id"] != "01":
        if set(intents) - {"history", "address", "date", "protection"}:
            return []
        return list(facts.values()) if "history" in intents else [facts[k] for k in intents]
    result = []
    if "gallery" in intents:
        if re.search("建成|built|history|历史", q):
            return []
        intents = [k for k in intents if k != "protection"]
    if "origin" in intents and "date" in intents and not re.search("何时|哪年|when|哪一", q):
        intents.remove("date")
    if "protection" in intents or "design" in intents:
        intents = [k for k in intents if k != "history"]
    groups = {"history": ["origin", "date", "reuse"], "protection": ["city", "road", "province"],
              "facilities": ["rooms", "bistro", "gallery"], "gallery": ["gallery", "hours"]}
    for intent in intents:
        if intent == "address" and len(intents) > 1:
            continue
        for key in groups.get(intent, [intent]):
            result.append(GUIDE[key] if key in GUIDE else facts[key])
    return result


def respond(message, lang=None):
    lang = lang or ("zh" if re.search(r"[\u3400-\u9fff]", message) else "en")
    if sensitive(message):
        return refusal(lang)
    parts, seen = [], set()
    handoff = False
    context = BUILDINGS[0]
    normalized = normalize(message).replace(", hankou", " hankou")
    for raw in SPLIT.split(normalized):
        q = raw.strip()
        if not q:
            continue
        if DESK.search(q):
            handoff = True
        named = False
        for b in BUILDINGS:
            names = [normalize(n).replace(", hankou", " hankou") for n in (b["zh"], b["en"], *b["aliases"])]
            match = next((n for n in sorted(names, key=len, reverse=True) if contains(q, n)), None)
            if match:
                context, named = b, True
                q = q.replace(match, "").strip()
                break
        if not named and any(k in GUIDE or k == "facilities" for k in rank(q)):
            context = BUILDINGS[0]
        hits = select(q, context, named)
        if not hits and DESK.search(q):
            hits = [{"id": "desk", lang: "请使用下方按钮联系人工前台。" if lang == "zh" else
                     "Use the button below to contact reception.", "source_ids": []}]
        for f in hits or [{"id": "unknown", lang: UNKNOWN[lang], "source_ids": []}]:
            key = (context["id"], f["id"])
            if key in seen:
                continue
            seen.add(key)
            ids = f["source_ids"]
            prefix = context[lang] + " · " if ids and context != BUILDINGS[0] else ""
            parts.append(dict(id=f["id"], text=prefix + f[lang], source_ids=ids,
                              kind=f.get("kind", "public" if ids else f["id"])))
    if not parts:
        parts.append(dict(id="unknown", kind="unknown", text=UNKNOWN[lang], source_ids=[]))
    if any(sensitive(p["text"]) for p in parts):
        return refusal(lang)
    answer = "\n".join(("[拟定住宿须知] " if lang == "zh" else "[Proposed guest policy] ")
                       + p["text"] if p["kind"] == "draft" else p["text"] for p in parts)
    return dict(answer=answer, parts=parts, handoff=handoff or any(p["id"] == "unknown" for p in parts),
                blocked=False)

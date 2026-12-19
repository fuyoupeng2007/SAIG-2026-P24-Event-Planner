"""No logging or partial echoes. Patterns are shared with the browser."""
import json
from pathlib import Path
import re
import unicodedata

_RULES = [re.compile(p) for p in json.loads(
    Path(__file__).with_name("privacy_patterns.json").read_text("utf-8"))]


def sensitive(*values: str) -> bool:
    for text in (*values, "".join(values)):
        normalized = unicodedata.normalize("NFKC", text).lower()
        if re.search(r"(?<![a-z])[a-z]{1,2}[\s:-]*\d{7,9}", normalized):
            return True
        compact = re.sub(r"[^a-z0-9#\u3400-\u9fff]", "", normalized)
        # Keep spaced document numbers detectable without treating a date
        # after 'date' or 'on' as a letter-prefixed passport.
        without_dates = re.sub(r"\b(?:19|20)\d\d[-/]\d\d[-/]\d\d\b", "#", normalized)
        if re.search(r"[egpds][a-z]?\d{7,9}", re.sub(r"[\s.-]", "", without_dates)):
            return True
        if any(rule.search(compact) for rule in _RULES):
            return True
    return False


def refusal(lang: str) -> dict:
    message = ("•••• We can’t accept identity documents or their details here. "
               "Please see the front desk for an in-person check." if lang == "en" else
               "•••• 已拦截。这里不收集任何证件信息，请联系人工前台并到现场核验。")
    return dict(blocked=True, handoff=True, answer=message, parts=[])

"""Sensitive data detection and masking for telemetry shown in the portal.

Rules are deliberately conservative regexes. Card numbers must also pass a
Luhn check so order IDs and timestamps are not reported as cards.
"""
import re

RULES = [
    {"id": "email", "label": "Email address", "severity": "medium",
     "pattern": re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")},
    {"id": "credit_card", "label": "Payment card number", "severity": "critical",
     "pattern": re.compile(r"\b\d(?:[ -]?\d){12,18}\b")},
    {"id": "nik", "label": "Indonesian NIK (national ID)", "severity": "high",
     "pattern": re.compile(r"\b(?:nik|ktp)[\s:=#-]*\d{16}\b", re.IGNORECASE)},
    {"id": "phone", "label": "Phone number", "severity": "medium",
     # Indonesian mobile numbers, with or without single space/dash separators:
     # +6281234567890, 0812-3456-7890, +62 812 3456 7890.
     "pattern": re.compile(r"(?<![\w.+])(?:\+62|62|0)[ -]?8(?:[ -]?\d){8,11}\b")},
    {"id": "bearer_token", "label": "Bearer / API token", "severity": "critical",
     "pattern": re.compile(r"\b(?:bearer\s+[A-Za-z0-9\-._~+/]{16,}=*|(?:api[_-]?key|token|secret|password)\s*[=:]\s*[^\s,;\"']{6,})", re.IGNORECASE)},
    {"id": "jwt", "label": "JSON Web Token", "severity": "critical",
     "pattern": re.compile(r"\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b")},
    {"id": "ipv4", "label": "IPv4 address", "severity": "low",
     "pattern": re.compile(r"\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b")},
]


def _luhn(digits: str) -> bool:
    total, parity = 0, len(digits) % 2
    for i, ch in enumerate(digits):
        d = int(ch)
        if i % 2 == parity:
            d *= 2
            if d > 9:
                d -= 9
        total += d
    return total % 10 == 0


def _valid(rule_id: str, value: str) -> bool:
    if rule_id == "credit_card":
        digits = re.sub(r"\D", "", value)
        return 13 <= len(digits) <= 19 and _luhn(digits)
    return True


def find(text: str) -> list[tuple[dict, str]]:
    """Return (rule, matched value) pairs found in text."""
    hits = []
    for rule in RULES:
        for match in rule["pattern"].finditer(text or ""):
            if _valid(rule["id"], match.group(0)):
                hits.append((rule, match.group(0)))
    return hits


def mask(text: str, include_low: bool = False) -> str:
    """Replace sensitive values with a typed placeholder. IPs are kept unless include_low."""
    if not text:
        return text
    for rule in RULES:
        if rule["severity"] == "low" and not include_low:
            continue
        rid = rule["id"]
        text = rule["pattern"].sub(
            lambda m: f"[{rid.upper()} MASKED]" if _valid(rid, m.group(0)) else m.group(0), text)
    return text


def mask_map(values: dict) -> dict:
    return {k: mask(str(v)) for k, v in (values or {}).items()}

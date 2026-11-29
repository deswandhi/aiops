"""Security analytics: sensitive data scanning over telemetry, and the portal audit trail."""
import time
from collections import defaultdict

from fastapi import APIRouter, Query

import store
from config import get_settings
from db import ro_rows
from masking import RULES, find, mask

router = APIRouter()


@router.get("/rules")
def list_rules():
    return {"rules": [{"id": r["id"], "label": r["label"], "severity": r["severity"]} for r in RULES],
            "masking_enabled": get_settings().mask_sensitive_data}


@router.get("/scan")
def scan(minutes: int = Query(60, ge=5, le=4320), sample: int = Query(5000, ge=100, le=20000)):
    """Scan a sample of recent log bodies and span attributes for sensitive values."""
    logs = ro_rows("""
        SELECT ServiceName AS service, Body AS text, toString(Timestamp) AS ts, TraceId AS trace_id
        FROM otel.otel_logs WHERE Timestamp >= now() - INTERVAL {m:UInt32} MINUTE
        ORDER BY Timestamp DESC LIMIT {n:UInt32}""", {"m": minutes, "n": sample})
    spans = ro_rows("""
        SELECT ServiceName AS service, arrayStringConcat(arrayMap((k, v) -> concat(k, '=', v),
               mapKeys(SpanAttributes), mapValues(SpanAttributes)), ' ') AS text,
               toString(Timestamp) AS ts, TraceId AS trace_id
        FROM otel.otel_traces WHERE Timestamp >= now() - INTERVAL {m:UInt32} MINUTE
        ORDER BY Timestamp DESC LIMIT {n:UInt32}""", {"m": minutes, "n": sample})
    by_rule = defaultdict(lambda: {"count": 0, "services": defaultdict(int), "sources": defaultdict(int), "samples": []})
    for source, records in (("logs", logs), ("spans", spans)):
        for rec in records:
            for rule, _value in find(rec["text"]):
                agg = by_rule[rule["id"]]
                agg["count"] += 1
                agg["services"][rec["service"]] += 1
                agg["sources"][source] += 1
                if len(agg["samples"]) < 5:
                    agg["samples"].append({"source": source, "service": rec["service"], "ts": rec["ts"],
                                           "trace_id": rec["trace_id"], "masked": mask(rec["text"], include_low=True)[:300]})
    rules = {r["id"]: r for r in RULES}
    findings = [{"rule": rid, "label": rules[rid]["label"], "severity": rules[rid]["severity"],
                 "count": a["count"], "services": dict(a["services"]), "sources": dict(a["sources"]),
                 "samples": a["samples"]} for rid, a in by_rule.items()]
    rank = {"critical": 0, "high": 1, "medium": 2, "low": 3}
    findings.sort(key=lambda f: (rank[f["severity"]], -f["count"]))
    return {"minutes": minutes, "scanned": {"logs": len(logs), "spans": len(spans)}, "findings": findings,
            "masking_enabled": get_settings().mask_sensitive_data}


@router.get("/audit")
def audit_log(hours: int = Query(168, ge=1, le=2160), username: str = "", limit: int = Query(500, ge=1, le=5000)):
    clauses, params = ["ts >= ?"], [time.time() - hours * 3600]
    if username:
        clauses.append("username = ?"); params.append(username)
    params.append(limit)
    return {"entries": store.rows(f"SELECT * FROM audit WHERE {' AND '.join(clauses)} ORDER BY ts DESC LIMIT ?", params)}

"""Data volume and retention: what is stored, how fast it grows, and how long it is kept."""
import re

from fastapi import APIRouter, Query
from db import ro_rows

router = APIRouter()

SIGNALS = {
    "otel_traces": ("traces", "Timestamp", "ServiceName"),
    "otel_logs": ("logs", "Timestamp", "ServiceName"),
    "otel_metrics_sum": ("metrics", "TimeUnix", "ResourceAttributes['service.name']"),
    "otel_metrics_gauge": ("metrics", "TimeUnix", "ResourceAttributes['service.name']"),
    "otel_metrics_histogram": ("metrics", "TimeUnix", "ResourceAttributes['service.name']"),
}


@router.get("")
def usage(hours: int = Query(24, ge=1, le=72)):
    tables = ro_rows("""
        SELECT t.name AS table, any(t.create_table_query) AS ddl, sum(p.rows) AS rows,
               sum(p.data_compressed_bytes) AS compressed_bytes,
               sum(p.data_uncompressed_bytes) AS uncompressed_bytes, count(p.name) AS parts
        FROM system.tables AS t
        LEFT JOIN system.parts AS p ON p.database = t.database AND p.table = t.name AND p.active
        WHERE t.database = 'otel' AND t.name IN {names:Array(String)}
        GROUP BY t.name ORDER BY compressed_bytes DESC
    """, {"names": list(SIGNALS)})
    for t in tables:
        ttl = re.search(r"TTL .*?toInterval(Day|Hour|Month)\((\d+)\)", t.pop("ddl") or "")
        t["signal"] = SIGNALS[t["table"]][0]
        t["retention"] = f"{ttl.group(2)} {ttl.group(1).lower()}(s)" if ttl else "no TTL"
        t["retention_days"] = (int(ttl.group(2)) * {"Hour": 1 / 24, "Day": 1, "Month": 30}[ttl.group(1)]) if ttl else None
        t["compression_ratio"] = round(t["uncompressed_bytes"] / t["compressed_bytes"], 1) if t["compressed_bytes"] else None
    ingest = []
    for table, (signal, ts_col, svc_col) in SIGNALS.items():
        ingest += ro_rows(f"""
            SELECT '{signal}' AS signal, {svc_col} AS service, count() AS records
            FROM otel.{table} WHERE {ts_col} >= now() - INTERVAL {{h:UInt32}} HOUR
            GROUP BY service""", {"h": hours})
    merged: dict[tuple, int] = {}
    for r in ingest:
        key = (r["signal"], r["service"] or "unknown")
        merged[key] = merged.get(key, 0) + r["records"]
    by_service = sorted(({"signal": k[0], "service": k[1], "records": v, "per_hour": round(v / hours)}
                         for k, v in merged.items()), key=lambda r: -r["records"])
    hourly = []
    for table, (signal, ts_col, _svc) in SIGNALS.items():
        hourly += ro_rows(f"""
            SELECT '{signal}' AS signal, toString(toStartOfHour({ts_col})) AS ts, count() AS records
            FROM otel.{table} WHERE {ts_col} >= now() - INTERVAL {{h:UInt32}} HOUR GROUP BY ts""", {"h": hours})
    trend: dict[tuple, int] = {}
    for r in hourly:
        trend[(r["signal"], r["ts"])] = trend.get((r["signal"], r["ts"]), 0) + r["records"]
    return {
        "hours": hours,
        "tables": tables,
        "totals": {"rows": sum(t["rows"] or 0 for t in tables),
                   "compressed_bytes": sum(t["compressed_bytes"] or 0 for t in tables),
                   "uncompressed_bytes": sum(t["uncompressed_bytes"] or 0 for t in tables)},
        "ingest_by_service": by_service,
        "hourly": [{"signal": k[0], "ts": k[1], "records": v} for k, v in sorted(trend.items(), key=lambda x: x[0][1])],
    }

"""Curate incident history for a demo. Run inside the backend container:

    docker cp scripts/demo-seed-incidents.py aiops-aiops-backend-1:/tmp/seed.py
    docker exec aiops-aiops-backend-1 python /tmp/seed.py --prune-before 2026-11-29T04:30:00Z

--prune-before  deletes monitor-generated incidents opened before that UTC time (including
                ones left open by a data outage) and their events, plus older
                monitor/synthetic/notification events.
                Back up /data/aiops.db first; manual incidents and the audit log are kept.
Then it adds two resolved incidents that match the history from
scripts/demo-backfill.sh (same WIB times), with a full timeline, so RCA on them
finds the injected latency spike and error burst.
"""
import argparse
import datetime as dt
import sys
from zoneinfo import ZoneInfo

sys.path.insert(0, "/app")
import store  # noqa: E402

WIB = ZoneInfo("Asia/Jakarta")


def at(days_ago: int, hhmm: str) -> float:
    day = dt.datetime.now(WIB).date() - dt.timedelta(days=days_ago)
    h, m = map(int, hhmm.split(":"))
    return dt.datetime(day.year, day.month, day.day, h, m, tzinfo=WIB).timestamp()


CURATED = [
    dict(fingerprint="service:payment-service", title="Checkout latency degraded: payment acquirer slow",
         service="payment-service", severity="high", assignee="sre-oncall", start=at(2, "14:00"), minutes=46,
         description="p95 latency of POST /charge rose about 6x for roughly 40 minutes; checkout p95 followed.",
         steps=[(0, "monitor", "alert.triggered", "Order p95 latency high triggered", "value 2480.00 ms > 2000"),
                (1, "monitor", "incident.opened", "Incident opened: Order p95 latency high", ""),
                (4, "user:sre-oncall", "incident.acknowledged", "Status set to acknowledged by sre-oncall", ""),
                (9, "user:sre-oncall", "incident.note", "Note from sre-oncall",
                 "Latency concentrated in payment-gateway-call spans; inventory and DB normal. Escalated to acquirer."),
                (41, "monitor", "alert.recovered", "Order p95 latency high recovered", "value 310.00 ms"),
                (46, "user:sre-oncall", "incident.resolved", "Status set to resolved by sre-oncall",
                 "Acquirer confirmed degraded node, traffic failed over.")]),
    dict(fingerprint="service:inventory-service", title="Inventory store timeouts during evening peak",
         service="inventory-service", severity="medium", assignee="platform-team", start=at(4, "20:00"), minutes=35,
         description="About half of inventory lookups returned errors (store timeout after 2000 ms) for 30 minutes.",
         steps=[(0, "monitor", "alert.triggered", "Inventory error rate high triggered", "value 48.00 % > 10"),
                (1, "monitor", "incident.opened", "Incident opened: Inventory error rate high", ""),
                (6, "user:platform-team", "incident.acknowledged", "Status set to acknowledged by platform-team", ""),
                (12, "user:platform-team", "incident.note", "Note from platform-team",
                 "Log pattern 'Inventory store timeout after <*> ms' new in the last hour; connection pool exhausted."),
                (31, "monitor", "alert.recovered", "Inventory error rate high recovered", "value 0.40 %"),
                (35, "user:platform-team", "incident.resolved", "Status set to resolved by platform-team",
                 "Pool size raised from 10 to 40; follow-up: add saturation monitor.")]),
]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--prune-before", help="UTC ISO time, e.g. 2026-11-29T04:30:00Z")
    args = parser.parse_args()
    store.connect()
    with store.transaction() as conn:
        if args.prune_before:
            cutoff = dt.datetime.fromisoformat(args.prune_before.replace("Z", "+00:00")).timestamp()
            ids = [r[0] for r in conn.execute("""SELECT id FROM incidents
                                                 WHERE fingerprint LIKE 'service:%' AND opened_at < ?""", (cutoff,))]
            conn.executemany("DELETE FROM events WHERE incident_id = ?", [(i,) for i in ids])
            conn.executemany("DELETE FROM incidents WHERE id = ?", [(i,) for i in ids])
            gone = conn.execute("""DELETE FROM events WHERE ts < ? AND incident_id IS NULL
                                   AND source IN ('monitor', 'synthetics', 'notification')""", (cutoff,)).rowcount
            print(f"pruned {len(ids)} incidents and {gone} unlinked events")
        for c in CURATED:
            if conn.execute("SELECT 1 FROM incidents WHERE title = ?", (c["title"],)).fetchone():
                print("exists:", c["title"]); continue
            end = c["start"] + c["minutes"] * 60
            incident_id = conn.execute(
                """INSERT INTO incidents (fingerprint, title, service, severity, status, assignee, description,
                   alert_count, active_monitors, opened_at, updated_at, acknowledged_at, resolved_at)
                   VALUES (?, ?, ?, ?, 'resolved', ?, ?, 1, '[]', ?, ?, ?, ?)""",
                (c["fingerprint"], c["title"], c["service"], c["severity"], c["assignee"], c["description"],
                 c["start"], end, c["start"] + c["steps"][2][0] * 60, end)).lastrowid
            for minute, source, kind, title, message in c["steps"]:
                store.add_event(source, kind, title, severity=c["severity"] if source == "monitor" else "info",
                                service=c["service"], message=message, incident_id=incident_id,
                                ts=c["start"] + minute * 60, conn=conn)
            print(f"added incident #{incident_id}: {c['title']}")


if __name__ == "__main__":
    main()

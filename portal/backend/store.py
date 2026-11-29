"""SQLite store for platform state that does not belong in the telemetry database.

ClickHouse stays read-only for the portal; monitors, incidents, events, SLOs,
synthetic checks, and the audit trail live here. One backend worker is assumed,
matching the in-memory session store.
"""
import json
import os
import sqlite3
import threading
import time
from contextlib import contextmanager
from config import get_settings

_lock = threading.RLock()
_conn: sqlite3.Connection | None = None

SCHEMA = """
CREATE TABLE IF NOT EXISTS monitors (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    kind TEXT NOT NULL,
    config TEXT NOT NULL DEFAULT '{}',
    comparator TEXT NOT NULL DEFAULT '>',
    threshold REAL NOT NULL,
    window_minutes INTEGER NOT NULL DEFAULT 5,
    severity TEXT NOT NULL DEFAULT 'high',
    service TEXT NOT NULL DEFAULT '',
    webhook_url TEXT NOT NULL DEFAULT '',
    enabled INTEGER NOT NULL DEFAULT 1,
    state TEXT NOT NULL DEFAULT 'unknown',
    last_value REAL,
    last_eval_at REAL,
    last_error TEXT NOT NULL DEFAULT '',
    created_at REAL NOT NULL,
    updated_at REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS incidents (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    fingerprint TEXT NOT NULL,
    title TEXT NOT NULL,
    service TEXT NOT NULL DEFAULT '',
    severity TEXT NOT NULL DEFAULT 'high',
    status TEXT NOT NULL DEFAULT 'open',
    assignee TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    alert_count INTEGER NOT NULL DEFAULT 0,
    active_monitors TEXT NOT NULL DEFAULT '[]',
    rca TEXT NOT NULL DEFAULT '',
    opened_at REAL NOT NULL,
    updated_at REAL NOT NULL,
    acknowledged_at REAL,
    resolved_at REAL
);
CREATE INDEX IF NOT EXISTS incidents_fp ON incidents(fingerprint, status);
CREATE TABLE IF NOT EXISTS events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ts REAL NOT NULL,
    source TEXT NOT NULL,
    type TEXT NOT NULL,
    severity TEXT NOT NULL DEFAULT 'info',
    service TEXT NOT NULL DEFAULT '',
    title TEXT NOT NULL,
    message TEXT NOT NULL DEFAULT '',
    incident_id INTEGER,
    monitor_id INTEGER,
    data TEXT NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS events_ts ON events(ts);
CREATE INDEX IF NOT EXISTS events_incident ON events(incident_id);
CREATE TABLE IF NOT EXISTS slos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    service TEXT NOT NULL,
    span_name TEXT NOT NULL DEFAULT '',
    sli TEXT NOT NULL DEFAULT 'availability',
    target REAL NOT NULL,
    latency_ms REAL NOT NULL DEFAULT 0,
    window_days INTEGER NOT NULL DEFAULT 7,
    created_at REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS synthetics (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    url TEXT NOT NULL,
    method TEXT NOT NULL DEFAULT 'GET',
    expected_status INTEGER NOT NULL DEFAULT 200,
    body_contains TEXT NOT NULL DEFAULT '',
    timeout_seconds REAL NOT NULL DEFAULT 10,
    interval_seconds INTEGER NOT NULL DEFAULT 60,
    service TEXT NOT NULL DEFAULT '',
    enabled INTEGER NOT NULL DEFAULT 1,
    last_run_at REAL,
    last_ok INTEGER,
    created_at REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS synthetic_results (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    check_id INTEGER NOT NULL,
    ts REAL NOT NULL,
    ok INTEGER NOT NULL,
    status_code INTEGER,
    latency_ms REAL,
    error TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS synthetic_results_check ON synthetic_results(check_id, ts);
CREATE TABLE IF NOT EXISTS audit (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ts REAL NOT NULL,
    username TEXT NOT NULL,
    role TEXT NOT NULL,
    method TEXT NOT NULL,
    path TEXT NOT NULL,
    status INTEGER NOT NULL,
    address TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS audit_ts ON audit(ts);
"""


def connect(path: str | None = None) -> sqlite3.Connection:
    """Open (or reopen, for tests) the store and apply the schema."""
    global _conn
    with _lock:
        path = path or get_settings().aiops_db_path
        if path != ":memory:":
            os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
        if _conn is not None:
            _conn.close()
        _conn = sqlite3.connect(path, check_same_thread=False, isolation_level=None)
        _conn.row_factory = sqlite3.Row
        _conn.execute("PRAGMA journal_mode=WAL" if path != ":memory:" else "PRAGMA journal_mode=MEMORY")
        _conn.executescript(SCHEMA)
        return _conn


def _db() -> sqlite3.Connection:
    return _conn if _conn is not None else connect()


@contextmanager
def transaction():
    with _lock:
        conn = _db()
        conn.execute("BEGIN IMMEDIATE")
        try:
            yield conn
            conn.execute("COMMIT")
        except Exception:
            conn.execute("ROLLBACK")
            raise


def _row(row: sqlite3.Row | None) -> dict | None:
    if row is None:
        return None
    out = dict(row)
    for key in ("config", "data", "active_monitors"):
        if key in out and isinstance(out[key], str):
            try:
                out[key] = json.loads(out[key])
            except ValueError:
                pass
    return out


def rows(sql: str, params: tuple | list = ()) -> list[dict]:
    with _lock:
        return [_row(r) for r in _db().execute(sql, params).fetchall()]


def one(sql: str, params: tuple | list = ()) -> dict | None:
    with _lock:
        return _row(_db().execute(sql, params).fetchone())


def execute(sql: str, params: tuple | list = ()) -> int:
    """Run a write and return lastrowid."""
    with _lock:
        return _db().execute(sql, params).lastrowid


def add_event(source: str, type: str, title: str, *, severity: str = "info", service: str = "",
              message: str = "", incident_id: int | None = None, monitor_id: int | None = None,
              data: dict | None = None, ts: float | None = None, conn: sqlite3.Connection | None = None) -> int:
    sql = """INSERT INTO events (ts, source, type, severity, service, title, message, incident_id, monitor_id, data)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"""
    params = (ts or time.time(), source, type, severity, service, title, message,
              incident_id, monitor_id, json.dumps(data or {}, default=str))
    if conn is not None:
        return conn.execute(sql, params).lastrowid
    return execute(sql, params)

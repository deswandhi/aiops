"""Run with python -m unittest test_platform in the backend environment (no ClickHouse needed)."""
import json
import time
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

import alerting
import auth
import store
from db import _bind, validate_select
from main import app
from masking import find, mask


class MaskingTests(unittest.TestCase):
    def test_detects_and_masks(self):
        text = "user=ana@example.com card=4111 1111 1111 1111 nik: 3171234567890123 token=abcdef123456"
        rules = {rule["id"] for rule, _ in find(text)}
        self.assertTrue({"email", "credit_card", "nik", "bearer_token"} <= rules)
        masked = mask(text)
        for secret in ("ana@example.com", "4111 1111 1111 1111", "3171234567890123", "abcdef123456"):
            self.assertNotIn(secret, masked)

    def test_phone_numbers_with_separators(self):
        for phone in ("+6281234567890", "+62 812-3456-7890", "0812-3456-7890", "62 813 2233 4455"):
            self.assertNotIn(phone, mask(f"msisdn={phone} ok"), phone)
        for text in ("order_id=2594848", "latency 0.812 s", "ts=1795925164"):
            self.assertEqual(mask(text), text)

    def test_card_requires_luhn(self):
        self.assertFalse([r for r, _ in find("order 1234567890123456 placed") if r["id"] == "credit_card"])

    def test_ip_kept_unless_requested(self):
        self.assertIn("10.0.0.1", mask("peer 10.0.0.1"))
        self.assertNotIn("10.0.0.1", mask("peer 10.0.0.1", include_low=True))


class QueryGuardTests(unittest.TestCase):
    def test_accepts_select(self):
        self.assertEqual(validate_select("SELECT 1;"), "SELECT 1")
        validate_select("WITH x AS (SELECT 1) SELECT * FROM x")
        validate_select("SELECT 'please drop table' AS msg")  # keywords inside strings are fine

    def test_rejects_writes_and_tricks(self):
        for sql in ("DROP TABLE otel.otel_logs", "SELECT 1; DROP TABLE x", "INSERT INTO t SELECT 1",
                    "SELECT * FROM url('http://x', CSV)", "SELECT 1 /* */ ; ALTER TABLE t DELETE WHERE 1",
                    "SELECT * FROM system.users"):
            with self.assertRaises(ValueError, msg=sql):
                validate_select(sql)

    def test_server_side_binding_only(self):
        self.assertIsNone(_bind("SELECT 1 WHERE x LIKE '%a%'", {"svc": ""}))
        self.assertEqual(_bind("SELECT {svc:String}", {"svc": "a"}), {"svc": "a"})


def make_monitor(**overrides) -> dict:
    now = time.time()
    fields = dict(name="Errors high", kind="error_rate", config="{}", comparator=">", threshold=5,
                  window_minutes=5, severity="high", service="payment-service", webhook_url="",
                  created_at=now, updated_at=now)
    fields.update(overrides)
    cols = ", ".join(fields)
    monitor_id = store.execute(f"INSERT INTO monitors ({cols}) VALUES ({', '.join('?' * len(fields))})",
                               list(fields.values()))
    return store.one("SELECT * FROM monitors WHERE id = ?", (monitor_id,))


@patch("alerting.notify")
class ConvergenceTests(unittest.TestCase):
    def setUp(self):
        store.connect(":memory:")

    def incidents(self):
        return store.rows("SELECT * FROM incidents ORDER BY id")

    def test_alerts_on_one_service_share_an_incident(self, notify):
        first = make_monitor(name="Error rate", severity="high")
        second = make_monitor(name="Error logs", kind="log_count", severity="critical")
        self.assertEqual(alerting.apply_result(first, 9), "alert")
        self.assertEqual(alerting.apply_result(second, 9), "alert")
        alerting.apply_result(first, 9)  # still alerting: no duplicate alert
        [incident] = self.incidents()
        self.assertEqual(incident["alert_count"], 2)
        self.assertEqual(incident["severity"], "critical")
        self.assertEqual(sorted(incident["active_monitors"]), [first["id"], second["id"]])
        self.assertEqual([c.args[1] for c in notify.call_args_list], ["opened", "escalated"])

    def test_resolves_when_all_monitors_recover(self, notify):
        first, second = make_monitor(), make_monitor(name="Other")
        alerting.apply_result(first, 9)
        alerting.apply_result(second, 9)
        alerting.apply_result(first, 1)
        self.assertEqual(self.incidents()[0]["status"], "open")
        alerting.apply_result(second, 1)
        incident = self.incidents()[0]
        self.assertEqual(incident["status"], "resolved")
        self.assertEqual(notify.call_args_list[-1].args[1], "resolved")

    def test_other_services_get_their_own_incident(self, notify):
        alerting.apply_result(make_monitor(service="a"), 9)
        alerting.apply_result(make_monitor(service="b"), 9)
        self.assertEqual(len(self.incidents()), 2)

    def test_no_data_and_errors_do_not_alert(self, notify):
        monitor = make_monitor()
        self.assertEqual(alerting.apply_result(monitor, None), "no_data")
        self.assertEqual(alerting.apply_result(monitor, None, error="boom"), "error")
        self.assertEqual(self.incidents(), [])

    def test_flapping_monitor_reopens_auto_resolved_incident(self, notify):
        monitor = make_monitor()
        alerting.apply_result(monitor, 9)
        alerting.apply_result(monitor, 1)
        alerting.apply_result(monitor, 9)
        [incident] = self.incidents()
        self.assertEqual(incident["status"], "open")
        self.assertIsNone(incident["resolved_at"])
        self.assertEqual(incident["active_monitors"], [monitor["id"]])
        self.assertEqual([c.args[1] for c in notify.call_args_list], ["opened", "resolved", "reopened"])

    def test_realert_after_reopen_window_opens_new_incident(self, notify):
        monitor = make_monitor()
        alerting.apply_result(monitor, 9)
        alerting.apply_result(monitor, 1)
        store.execute("UPDATE incidents SET resolved_at = resolved_at - ?", (alerting.REOPEN_WINDOW_SECONDS + 1,))
        alerting.apply_result(monitor, 9)
        self.assertEqual([i["status"] for i in self.incidents()], ["resolved", "open"])

    def test_realert_after_manual_resolve_opens_new_incident(self, notify):
        monitor = make_monitor()
        alerting.apply_result(monitor, 9)
        store.execute("UPDATE incidents SET status = 'resolved'")
        alerting.apply_result(monitor, 9)
        self.assertEqual([i["status"] for i in self.incidents()], ["resolved", "open"])


class PlatformApiTests(unittest.TestCase):
    def setUp(self):
        store.connect(":memory:")
        auth.sessions.clear()
        auth.attempts.clear()
        self.settings = patch("auth.get_settings")
        settings = self.settings.start().return_value
        settings.portal_username, settings.portal_password = "operator", "test-only-password"
        settings.portal_viewer_username, settings.portal_viewer_password = "watcher", "viewer-only-password"
        settings.portal_cookie_secure = True
        self.client = TestClient(app, base_url="https://testserver")

    def tearDown(self):
        self.settings.stop()

    def login(self, username, password):
        response = self.client.post("/api/auth/login", json={"username": username, "password": password})
        self.assertEqual(response.status_code, 200)
        return response.json()

    def test_roles(self):
        self.assertEqual(self.login("watcher", "viewer-only-password")["role"], "viewer")
        self.assertEqual(self.client.get("/api/auth/session").json()["role"], "viewer")
        self.assertEqual(self.client.get("/api/monitors").status_code, 200)
        self.assertEqual(self.client.post("/api/incidents", json={"title": "x"}).status_code, 403)
        self.assertEqual(self.client.delete("/api/monitors/1").status_code, 403)
        with patch("alerting.measure", return_value=3.0):
            preview = self.client.post("/api/monitors/preview", json={
                "name": "x", "kind": "error_rate", "threshold": 1, "service": "s"})
        self.assertEqual(preview.json(), {"value": 3.0, "would_alert": True})
        denied = store.rows("SELECT * FROM audit WHERE status = 403")
        self.assertEqual({(a["username"], a["role"]) for a in denied}, {("watcher", "viewer")})

    def test_admin_incident_workflow_and_audit(self):
        self.assertEqual(self.login("operator", "test-only-password")["role"], "admin")
        created = self.client.post("/api/incidents", json={"title": "Checkout down", "service": "order-service"}).json()
        patched = self.client.patch(f"/api/incidents/{created['id']}", json={"status": "acknowledged", "assignee": "sre"}).json()
        self.assertEqual((patched["status"], patched["assignee"]), ("acknowledged", "sre"))
        self.client.post(f"/api/incidents/{created['id']}/notes", json={"text": "investigating"})
        timeline = self.client.get(f"/api/incidents/{created['id']}").json()["timeline"]
        self.assertEqual([e["type"] for e in timeline],
                         ["incident.opened", "incident.acknowledged", "incident.assigned", "incident.note"])
        audited = [(a["method"], a["path"]) for a in store.rows("SELECT * FROM audit WHERE username = 'operator'")]
        self.assertIn(("PATCH", f"/api/incidents/{created['id']}"), audited)

    def test_monitor_validation(self):
        self.login("operator", "test-only-password")
        bad = [{"name": "m", "kind": "metric", "threshold": 1},
               {"name": "m", "kind": "error_rate", "threshold": 1, "webhook_url": "file:///etc/passwd"},
               {"name": "m", "kind": "synthetic", "threshold": 1, "config": {"check_id": 99}}]
        for body in bad:
            self.assertEqual(self.client.post("/api/monitors", json=body).status_code, 422, body)
        ok = self.client.post("/api/monitors", json={"name": "m", "kind": "metric", "threshold": 1,
                                                     "config": {"metric": "node_load1"}})
        self.assertEqual(ok.status_code, 200)
        self.assertEqual(ok.json()["config"], {"metric": "node_load1"})

    def test_synthetic_urls_must_be_http(self):
        self.login("operator", "test-only-password")
        response = self.client.post("/api/synthetics", json={"name": "x", "url": "gopher://internal"})
        self.assertEqual(response.status_code, 422)

    def test_seed_defaults_is_idempotent(self):
        alerting.seed_defaults()
        alerting.seed_defaults()
        self.assertEqual(len(store.rows("SELECT id FROM monitors")), len(alerting.DEFAULT_MONITORS))
        self.assertEqual(len(store.rows("SELECT id FROM slos")), len(alerting.DEFAULT_SLOS))
        json.dumps(store.rows("SELECT * FROM monitors"))  # rows are JSON-serialisable


if __name__ == "__main__":
    unittest.main()

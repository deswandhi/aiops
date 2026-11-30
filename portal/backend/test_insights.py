"""Run with python -m unittest test_insights in the backend environment (no ClickHouse needed)."""
import unittest

import numpy as np

import insights
from insights import Finding, Signal, correlate, detect, episodes


class DetectionTests(unittest.TestCase):
    def setUp(self):
        rng = np.random.default_rng(1)
        self.grid = np.arange(0, 200 * 120, 120, dtype=float)
        self.values = 1.0 + rng.normal(0, 0.2, 200).clip(-0.5, 0.5)

    def test_flat_noise_is_quiet(self):
        eps, *_ = detect(Signal(self.grid, self.values), direction="up", k=4, rel_floor=0.25, abs_floor=1.0,
                         min_abs=5.0, min_ratio=2.0)
        self.assertEqual(eps, [])

    def test_sustained_spike_is_one_episode(self):
        v = self.values.copy()
        v[150:156] = 40.0  # error rate jumps to 40% for 12 minutes
        eps, base, upper, _ = detect(Signal(self.grid, v), direction="up", k=4, rel_floor=0.25, abs_floor=1.0,
                                     min_abs=5.0, min_ratio=2.0)
        self.assertEqual(eps, [(150, 155)])
        self.assertLess(base[152], 2.0)  # the baseline is not dragged up by the spike itself

    def test_single_blip_is_ignored(self):
        self.assertEqual(episodes(np.array([0, 0, 1, 0, 0, 0, 0, 0], dtype=bool)), [])
        self.assertEqual(episodes(np.array([1, 0, 1, 0, 0, 0, 0, 1, 1], dtype=bool)), [(0, 2), (7, 8)])


class CorrelationTests(unittest.TestCase):
    def _f(self, kind, service, start, severity="critical"):
        return Finding(kind, service, kind, "%", severity, f"{kind} {service}", "", start, start + 600, False, 0, 1)

    def test_origin_is_deepest_failing_service(self):
        edges = [{"source": "order-service", "target": "payment-service", "calls": 10},
                 {"source": "order-service", "target": "inventory-service", "calls": 10}]
        fs = [self._f("error_rate", "order-service", 1000), self._f("error_rate", "payment-service", 1000)]
        correlate(fs, edges)
        for f in fs:
            self.assertEqual(f.data["root_cause"]["service"], "payment-service")
            self.assertEqual(f.data["group"], fs[0].data["group"])
        self.assertEqual(fs[1].data["root_cause"]["chain"], ["order-service", "payment-service"])
        self.assertEqual(fs[1].data["impacted_services"], ["order-service"])

    def test_earliest_leaf_wins_a_tie(self):
        edges = [{"source": "order-service", "target": "payment-service", "calls": 1},
                 {"source": "order-service", "target": "inventory-service", "calls": 1}]
        fs = [self._f("latency", "inventory-service", 1120), self._f("error_rate", "payment-service", 1000)]
        correlate(fs, edges)
        self.assertEqual(fs[0].data["root_cause"]["service"], "payment-service")

    def test_separate_windows_are_separate_stories(self):
        fs = [self._f("error_rate", "a", 0), self._f("error_rate", "a", 10_000)]
        correlate(fs, [])
        self.assertNotEqual(fs[0].data["group"], fs[1].data["group"])


class PersistenceTests(unittest.TestCase):
    def test_upsert_extends_episode_instead_of_duplicating(self):
        import store
        store.connect(":memory:")
        insights._ensured = False
        insights.ensure_schema()
        f = Finding("error_rate", "svc", "error_rate", "%", "high", "t", "s", 1000, 1600, True, 0, 30)
        self.assertEqual(insights._upsert(f, 2000), 1)
        g = Finding("error_rate", "svc", "error_rate", "%", "critical", "t", "s", 1000, 2400, False, 0, 60)
        self.assertEqual(insights._upsert(g, 2500), 0)
        rows = store.rows("SELECT * FROM insights")
        self.assertEqual(len(rows), 1)
        self.assertEqual((rows[0]["end_ts"], rows[0]["severity"], rows[0]["ongoing"]), (2400, "critical", 0))
        self.assertEqual(len(store.rows("SELECT * FROM events WHERE type = 'insight.error_rate'")), 1)


if __name__ == "__main__":
    unittest.main()

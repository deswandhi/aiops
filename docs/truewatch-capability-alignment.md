# TrueWatch capability alignment

This maps the capabilities in `docs/TrueWatch Observability_261001_105514.pdf` to the Sahabat Ops portal. It records what existed before this work, what was added, and what remains.

Status key: **Done** = implemented and tested against the live demo data. **Partial** = covers the core of the capability with known limits. **Gap** = not implemented.

## Summary

| TrueWatch capability (deck page) | Before | Now | Where |
| --- | --- | --- | --- |
| Unified telemetry: logs, metrics, traces (p.4) | Stored in ClickHouse; only used by the AI pages | **Done**: log, trace, and metric explorers with cross-links | Observe → Traces / Logs / Metrics |
| Application Performance Monitoring (p.5) | Causal graph only | **Done**: service catalogue with RED metrics, per-service latency, operations, dependencies, recent errors | Observe → Services (APM) |
| Infra, container, network monitoring (p.5) | CPU/memory forecasts | **Partial**: host CPU, memory, disk, load, network, disk IO from node-exporter. No container or network-device views | Observe → Infrastructure |
| Synthetic tests (p.4, p.5) | None | **Done** (HTTP): scheduled checks, uptime, latency history, failure events, usable as monitor sources | Observe → Synthetics |
| Events (p.4) | None | **Done**: unified event stream (alerts, incidents, synthetics, notifications, deployments and changes) with an API for CI/CD | Respond → Events |
| Alerts, events, incident management (p.5) | Hard-coded sample incidents | **Done**: monitors (error rate, latency, log count, metric, synthetic), background evaluation, incident lifecycle, timeline, notes, assignment | Respond → Monitors / Incidents |
| Alert convergence / aggregation, Toby AI (p.4, p.5) | None | **Done**: alerts on one service converge into one incident, escalate severity, and auto-resolve when all recover | Respond → Incidents |
| AI-assisted RCA (p.4) | Gemini summary of a time window | **Done**: per-incident RCA. Rule-based evidence (failing operations, error log patterns, deepest failing service in the call graph), narrated by Gemini when a key is set | Incident → Analyse |
| AI chatbot (p.5) | NL→SQL chat | **Done**, now hardened: read-only execution and HTML-escaped output | AI Insights → AIOps Chat |
| Anomaly detection (p.4) | Isolation Forest, Drain3, trace shapes | Unchanged | AI Insights → Detective |
| SLO / change tracking (p.5) | None | **Done**: availability and latency SLOs with error budget, 1h burn rate, and hourly history. Changes recorded as events | Respond → SLOs / Events |
| Action & automation, ITSM/ChatOps, Automata FaaS (p.4, p.5) | None | **Partial**: Slack-compatible webhooks on incident open, escalate, acknowledge, and resolve, set per monitor or globally. No user-defined functions | Monitor → Webhook URL |
| Data masking, sensitive data scanner (p.5) | None | **Done**: scanner for email, payment card (Luhn-checked), NIK, phone, tokens, JWT, and IP, plus masking in every explorer | Govern → Security |
| SIEM (p.4, p.5) | None | **Gap** beyond the scanner and audit trail |  |
| RBAC, audit events (p.5, p.7) | One shared login | **Partial**: admin and viewer roles (viewer is read-only, enforced server-side), audit trail of every change and login. No SSO or per-user accounts | Govern → Security |
| Governed access to telemetry (p.4) | LLM SQL ran as ClickHouse `admin` | **Done**: all new queries are parameterized and run with ClickHouse `readonly=1`, with time and row limits. LLM SQL is validated as a single SELECT | `portal/backend/db.py` |
| OpenAPI (p.5) | FastAPI `/docs` | Unchanged: all new endpoints appear in `/docs` |  |
| Data-volume pricing, flexible retention (p.9) | None | **Partial**: storage, compression, retention per table, and ingestion by service and signal. Retention is changed by ClickHouse TTL, not from the UI | Govern → Data Usage |
| Unified query language (DQL) (p.5) | NL→SQL | **Gap**: the explorers use structured filters; there is no query language |  |
| DataKit agent, 500+ integrations (p.4, p.8) | OTel Collector | **Gap**: OpenTelemetry (OTLP) is the integration point; any OTel-instrumented service appears automatically |  |
| RUM, session replay, heatmaps (p.4, p.5) | None | **Gap** |  |
| Continuous profiling (p.5) | None | **Gap** |  |
| Cloud cost management (p.5, p.9) | None | **Gap** |  |
| Multi-tenant workspaces (p.5, p.7) | None | **Gap** |  |
| Dashboards / custom visualisation (p.5) | Grafana | Unchanged: Grafana remains the custom dashboard tool |  |

## Design decisions

**Request error semantics.** In the demo services, failed checkouts are recorded on internal and client spans (`payment-gateway-call`, `process-payment`). The server spans (`POST /orders`, `POST /charge`) stay `OK`. A server-span-only error rate therefore reports 0% while about a fifth of orders fail. A request (server span) now counts as failed when any span of the same service in the same trace errored. APM, error-rate monitors, and availability SLOs all use this rule (`requests_rollup` in `routers/apm.py`).

**Probe traffic.** Prometheus scrapes and health checks are server spans, and some are named just `GET`. They are excluded from request metrics, trace search, and RCA by span name and by `http.target`.

**Counter rates.** Most demo counters report about once a minute, so max − min within one bucket is zero. Rates use the last value per series per bucket, differenced against the previous bucket, with counter resets handled (`counter_rate_sql`).

**State store.** Monitors, incidents, events, SLOs, synthetic checks, and the audit trail live in SQLite on the `aiops-data` volume. The portal never writes to ClickHouse, which is shared with the collector. This matches the existing single-worker design (sessions are also in-process).

**Convergence key.** Incidents are keyed by service (`service:<name>`, or `service:global` for monitors without one). A monitor that keeps firing does not add alerts. If someone resolves an incident while a monitor is still firing, the next evaluation opens a new incident.

## Defaults seeded on first start

Six monitors (payment and order error rate, order and inventory p95, payment error-log burst, host load), three synthetic checks (the three `/health` endpoints), and three SLOs (checkout availability 99%, checkout latency under 1 s at 95%, payment availability 95%). With the demo's injected payment failures, the error-rate monitors and both availability SLOs will report problems. This is the intended demonstration of the alerting path.

## Findings while building

- The live ClickHouse tables have a **3-day TTL**, while `observability/otel-collector/config.yaml` sets `ttl_days: 30`. The tables were created with 3 days and the collector setting does not change existing tables. SLO windows longer than 3 days have partial data; the SLO page shows the coverage.
- `payment-service` fails every Prometheus scrape: `ValueError: Invalid metric name: payment_amount_dollars_$`. The histogram's `unit="$"` (`observability/payment-service/main.py:76`) becomes part of the exported name. Changing the unit to `"USD"` or `"1"` would fix it.
- Before this change, `GET /api/diagnostic/correlate?service=…` and `POST /api/diagnostic/summarize` put the `service` value directly into SQL. Both are parameterized now.
- The chat page rendered user text and model output as raw HTML. Both are escaped now.

## Suggested next steps

1. Per-user accounts with SSO (OIDC), replacing the two environment-defined accounts, then workspace scoping.
2. A query language or saved queries over the explorers, with the same read-only guard.
3. Browser RUM: the OpenTelemetry JS SDK sending to the existing collector, and a page for page loads and errors.
4. User-defined automation: run a script or call an ITSM API on incident events.
5. Move platform state to Postgres if the backend needs more than one worker.

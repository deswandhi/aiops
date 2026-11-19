// Sahabat Ops technical deck. Screens are live captures from https://aiops.iohtechco.com/ (16 Nov 2026).
const path = require('path');
const { applyTheme } = require(process.env.PPTX_SKILL + '/scripts/apply_theme.js');
const L = require('./lib');
const { H, MX, W, text, card, frame, shotRegion, iconRow, iconCircle, table, callout, numBadge, code } = L;

(async () => {
  const { pres } = L.newDeck('Sahabat Ops: Technical Deck');
  const OUT = path.join(__dirname, '..', 'Sahabat-Ops-Technical-Deck.pptx');

  // 1 Cover
  pres.addSection({ title: 'Opening' });
  await L.cover(pres, {
    section: 'Opening',
    title: 'Technical deep dive: architecture, AI and operations',
    sub: 'How Sahabat Ops collects, analyses and governs telemetry, for your platform, SRE and security teams',
    chips: ['Architecture', 'AI engine', 'Security', 'Operations'],
    shot: 'trace-detail.jpg', label: 'Traces › Trace detail', alt: 'Live trace waterfall in Sahabat Ops',
    notes: 'Second meeting, technical audience: architects, SRE and platform leads, security. The goal is to show how the platform works underneath, answer the hard questions honestly, and leave with an agreed pilot plan. The screen is a live trace from the running platform.',
  });

  // 2 Today
  let s = L.addSlide(pres, 'CONTENT_LIGHT', 'Opening', 'Today', 'What we will cover, and what we want to agree by the end');
  const agenda = [
    ['Architecture', 'Principles, layers, components, telemetry flow'],
    ['Observe & AI', 'Request semantics, AI models, RCA, guarded chat'],
    ['Respond', 'Monitors, convergence, SLOs, events and webhooks'],
    ['Governance & security', 'Sessions and roles, masking, query guard, audit'],
    ['Deployment & operations', 'Topology, data and retention, limits, roadmap'],
    ['Pilot', 'Four-week plan, success criteria, inputs we need'],
  ];
  agenda.forEach(([t, d], i) => {
    const x = MX + (i % 2) * 4.05, y = 1.9 + Math.floor(i / 2) * 1.45;
    card(s, x, y, 3.85, 1.25);
    numBadge(s, i + 1, x + 0.25, y + 0.25, ['blue', 'teal', 'magenta', 'purple', 'amber', 'green'][i]);
    text(s, [{ text: t, options: { bold: true, fontSize: 15, breakLine: true } }, { text: d, options: { fontSize: 13, color: H.muted } }], { x: x + 0.8, y: y + 0.2, w: 2.9, h: 0.95 });
  });
  s.addShape('roundRect', { x: 8.95, y: 1.9, w: 3.8, h: 4.15, rectRadius: 0.08, fill: { color: H.navy2 }, line: { color: H.navy2, width: 0 } });
  text(s, 'OUTCOMES FOR TODAY', { x: 9.2, y: 2.1, w: 3.3, h: 0.3, fontSize: 11, bold: true, color: '7FD8CF', charSpacing: 2 });
  text(s, ['Confirm OpenTelemetry fits your services and standards', 'Choose where it runs: Indosat-hosted, your data centre or private cloud', 'List open security questions for your review', 'Agree pilot services, SLOs and success criteria']
    .map((t, k) => ({ text: t, options: { bullet: true, breakLine: k < 3 } })), { x: 9.2, y: 2.55, w: 3.35, h: 3.3, fontSize: 14, color: H.white, paraSpaceAfter: 10 });
  s.addNotes('About 90 minutes, interactive. Each section ends with time for questions. We want to leave with the four decisions on the right.');

  // 3 Principles
  s = L.addSlide(pres, 'CONTENT_DARK', 'Opening', 'Design principles', 'Six principles behind every component');
  const pr = [
    ['LuRadio', 'teal', 'OpenTelemetry is the only integration', 'Any OTLP source appears automatically; no vendor agents.'],
    ['LuLock', 'blue', 'The portal never writes telemetry', 'ClickHouse is read with readonly=1; platform state lives in its own store.'],
    ['LuShieldCheck', 'magenta', 'Guard every query', 'Bound parameters, time and row limits, and a validator in front of model SQL.'],
    ['LuScanSearch', 'amber', 'Evidence first, LLM second', 'RCA is computed from traces and logs; the model only narrates, and is optional.'],
    ['LuKeyRound', 'purple', 'Same origin, server-side sessions', 'HttpOnly SameSite=Strict cookie scoped to /api; origin check on writes.'],
    ['LuBoxes', 'green', 'Keep the moving parts few', 'One Compose project, one backend process, until load says otherwise.'],
  ];
  for (let i = 0; i < 6; i++) {
    const x = MX + (i % 3) * 4.1, y = 1.9 + Math.floor(i / 3) * 2.2;
    s.addShape('roundRect', { x, y, w: 3.9, h: 1.95, rectRadius: 0.08, fill: { color: '1C3A6E' }, line: { color: '2C5BA8', width: 0.75 } });
    await iconRow(s, x + 0.25, y + 0.3, 3.5, pr[i][0], pr[i][1], pr[i][2], pr[i][3], { dark: true, h: 1.5, tSize: 15, dSize: 13 });
  }
  s.addNotes('These principles explain most design decisions you will see today. For security teams the two that matter most: the portal never writes telemetry, and every query, including model-generated SQL, is guarded and read-only.');

  // 4 Section
  L.section(pres, 'Architecture', 'Architecture', 'Layers, component stack and the path telemetry takes through the platform', 'Start with the big picture, then zoom into the stack and the data flow.');

  // 5 Reference architecture
  s = L.addSlide(pres, 'CONTENT_LIGHT', 'Architecture', 'Reference architecture', 'Five layers, one integration point, governed end to end');
  const layers = [
    ['Edge & UI', H.tintBlue, ['Caddy · HTTPS', 'Portal SPA (Next.js)', 'nginx /api proxy', 'Grafana']],
    ['AIOps backend', H.tintMagenta, ['Security middleware', '15 routers · 54 endpoints', 'Evaluator (60 s)', 'ML + LLM analytics']],
    ['Data', H.tintPurple, ['ClickHouse otel (read-only)', 'SQLite platform state', 'Tempo · Loki', 'Prometheus']],
    ['Collection', H.tintTeal, ['OTel Collector', 'OTLP gRPC 4317', 'OTLP HTTP 4318', 'node-exporter scrape']],
    ['Workloads', H.tintAmber, ['Any OTel-instrumented service', 'order · inventory · payment', 'Postgres · Redis', 'Load generator']],
  ];
  layers.forEach(([t, fill, items], i) => {
    const y = 1.85 + i * 0.86;
    s.addShape('roundRect', { x: MX, y, w: 1.9, h: 0.72, rectRadius: 0.06, fill: { color: H.navy2 }, line: { color: H.navy2, width: 0 } });
    text(s, t, { x: MX + 0.15, y, w: 1.7, h: 0.72, fontSize: 13, bold: true, color: H.white, valign: 'middle' });
    items.forEach((it, k) => {
      const x = 2.65 + k * 1.95;
      s.addShape('roundRect', { x, y, w: 1.82, h: 0.72, rectRadius: 0.06, fill: { color: fill }, line: { color: H.border, width: 0.75 } });
      text(s, it, { x: x + 0.08, y, w: 1.66, h: 0.72, fontSize: 12, align: 'center', valign: 'middle', color: H.navy });
    });
  });
  s.addShape('roundRect', { x: 10.6, y: 1.85, w: 2.15, h: 4.2, rectRadius: 0.08, fill: { color: H.navy2 }, line: { color: H.navy2, width: 0 } });
  text(s, 'ACROSS EVERY LAYER', { x: 10.75, y: 1.98, w: 1.9, h: 0.3, fontSize: 10, bold: true, color: '7FD8CF', charSpacing: 2 });
  [['Sessions & roles', 'Admin · viewer'], ['Audit', 'Every change and sign-in'], ['Masking', '7 detection rules'], ['External', 'Gemini · webhooks · Let\'s Encrypt']]
    .forEach(([t, d], i) => text(s, [{ text: t, options: { bold: true, color: H.white, fontSize: 13, breakLine: true } }, { text: d, options: { color: 'C9D6EE', fontSize: 12 } }], { x: 10.75, y: 2.4 + i * 0.9, w: 1.9, h: 0.8 }));
  text(s, 'Apps push OTLP to the collector; the collector fans out to ClickHouse for the portal and to Tempo, Loki and Prometheus for Grafana.', { x: MX, y: 6.25, w: 12, h: 0.35, fontSize: 12, italic: true, color: H.muted });
  s.addNotes('Walk bottom to top. Instrumented applications only talk OTLP to the collector. The collector writes every signal to two storage paths. The backend reads ClickHouse read-only and keeps its own state in SQLite. People only touch the portal and Grafana, both behind Caddy with automatic HTTPS.');

  // 6 Component stack
  s = L.addSlide(pres, 'CONTENT_LIGHT', 'Architecture', 'Component stack', 'Proven open-source engines, integrated and hardened');
  table(s, [['Layer', 'Component'],
    ['Edge', 'Caddy 2.10: automatic HTTPS, HTTP/3, two host names'],
    ['Portal UI', 'Next.js static export on nginx; 17 views'],
    ['Platform API', 'FastAPI (Python); OpenAPI at /docs'],
    ['Platform state', 'SQLite (WAL) on the aiops-data volume'],
    ['Telemetry warehouse', 'ClickHouse otel schema; 3-day TTL today'],
    ['Collection', 'OpenTelemetry Collector (OTLP, Prometheus)'],
  ], { table: { x: MX, y: 1.9, w: 5.95, colW: [1.9, 4.05], rowH: 0.52 }, fontSize: 12 });
  table(s, [['Layer', 'Component'],
    ['Grafana stores', 'Tempo (48 h) · Loki · Prometheus (15 d)'],
    ['Forecasting', 'Prophet with CmdStan, 5-minute buckets'],
    ['Anomalies', 'scikit-learn Isolation Forest, 100 trees'],
    ['Log patterns', 'Drain3 template mining'],
    ['Language model', 'Gemini 2.5 Flash, optional (temp 0.1–0.3)'],
    ['Instrumentation', 'OpenTelemetry SDKs, auto-instrumented'],
  ], { table: { x: 6.78, y: 1.9, w: 5.95, colW: [1.9, 4.05], rowH: 0.52 }, fontSize: 12 });
  text(s, 'Every engine is a mainstream open-source project; the integration, security model and AI layer are what Sahabat Ops adds.', { x: MX, y: 5.85, w: 12, h: 0.35, fontSize: 12, italic: true, color: H.muted });
  s.addNotes('Every engine is something your engineers can hire for and find documentation on. Retention values are what the live deployment uses today and are configurable per installation.');

  // 7 Telemetry flow
  s = L.addSlide(pres, 'CONTENT_LIGHT', 'Architecture', 'Telemetry flow', 'One collector, two storage paths, a guard on every read');
  const flow = [['Services', 'OTel SDK', H.blue], ['Collector', 'resource · batch', H.teal], ['ClickHouse', 'otel_traces · logs · metrics', H.purple], ['Query guard', 'readonly=1 · 20 s · 10k rows', H.magenta], ['Portal', 'explorers · AI · respond', H.navy2]];
  flow.forEach(([t, d, c], i) => {
    const x = MX + i * 2.5, w = 2.15;
    s.addShape('roundRect', { x, y: 1.95, w, h: 0.95, rectRadius: 0.08, fill: { color: c }, line: { color: c, width: 0 } });
    text(s, [{ text: t, options: { bold: true, fontSize: 15, breakLine: true } }, { text: d, options: { fontSize: 11 } }], { x: x + 0.12, y: 1.95, w: w - 0.24, h: 0.95, color: H.white, align: 'center', valign: 'middle' });
    if (i < 4) text(s, '→', { x: x + w, y: 2.15, w: 0.35, h: 0.5, fontSize: 18, color: H.muted, align: 'center' });
  });
  s.addShape('roundRect', { x: MX + 2.5, y: 3.1, w: 4.65, h: 0.62, rectRadius: 0.08, fill: { color: H.card }, line: { color: H.border, width: 0.75, dashType: 'dash' } });
  text(s, 'Also → Tempo, Loki, Prometheus → Grafana dashboards', { x: MX + 2.6, y: 3.1, w: 4.45, h: 0.62, fontSize: 12, color: H.muted, valign: 'middle', align: 'center' });
  const fc = [
    ['LuDatabase', 'purple', 'Dual storage (AD-01)', 'Grafana keeps its native stores; the portal needs SQL joins across traces, logs and metrics, so the collector writes both.'],
    ['LuWaypoints', 'teal', 'Request semantics (AD-04)', 'A request fails if any span of that service in the trace errored, so client-side payment failures count.'],
    ['LuFilter', 'amber', 'Probe traffic excluded', 'Health checks and scrapes are removed by span name and http.target from every request metric.'],
  ];
  for (let i = 0; i < 3; i++) {
    const x = MX + i * 4.1;
    card(s, x, 4.0, 3.9, 2.1);
    await iconCircle(s, fc[i][0], fc[i][1], x + 0.25, 4.22, 0.5);
    text(s, [{ text: fc[i][2], options: { bold: true, fontSize: 15, breakLine: true } }, { text: fc[i][3], options: { fontSize: 13, color: H.muted } }], { x: x + 0.25, y: 4.85, w: 3.45, h: 1.2 });
  }
  s.addNotes('The request rule matters: in the demo, payment failures are recorded on client and internal spans while server spans stay OK. A server-span-only error rate would read 0 percent while a fifth of orders fail. APM, error-rate monitors and availability SLOs all use the same rollup.');

  // 8 Section
  L.section(pres, 'Observe & AI', 'Observe & AI', 'How the explorers compute what they show, the models behind AI Insights, and how AI output is kept grounded and safe', 'This section is for SRE leads and the data science team.');

  // 9 Explorers
  s = L.addSlide(pres, 'CONTENT_LIGHT', 'Observe & AI', 'Explorers', 'Every view is a read-only query over OpenTelemetry tables');
  frame(s, 'metrics-chart.jpg', MX, 1.85, 7.4, 'Observe › Metrics');
  const ex = [
    ['LuBoxes', 'blue', 'APM', 'RED per service from the request rollup; operations, dependencies, recent errors.'],
    ['LuWaypoints', 'teal', 'Traces and logs', 'Trace search, waterfall with masked attributes, linked logs, facets and histogram.'],
    ['LuChartLine', 'amber', 'Correct counter rates', 'Last value per series per bucket, differenced with reset handling.'],
    ['LuServer', 'purple', 'Hosts', 'CPU, memory, disk, load, network and disk IO from node-exporter.'],
  ];
  for (let i = 0; i < 4; i++) await iconRow(s, 8.5, 1.95 + i * 1.12, 4.25, ...ex[i], { h: 1.05 });
  s.addNotes('Demo counters report about once a minute, so max minus min within one bucket is zero. The metrics explorer takes the last value per series per bucket and differences it against the previous bucket, treating a negative delta as a counter reset.');

  // 10 AI engine table
  s = L.addSlide(pres, 'CONTENT_LIGHT', 'Observe & AI', 'AI engine', 'Explainable models first; the language model narrates');
  table(s, [['Capability', 'Method', 'Parameters', 'Output'],
    ['Capacity forecasts', 'Prophet', '48 h history → 24 h ahead; daily and weekly seasonality; 95% interval', 'Memory, CPU and traffic forecasts'],
    ['Multivariate anomalies', 'Isolation Forest', '1-min buckets, 100 trees, contamination 0.05; 5 features', 'Anomalous windows with top contributing factors'],
    ['Log patterns', 'Drain3', 'Current window vs previous window of equal length', 'Templates; new and error patterns flagged'],
    ['Trace shapes', 'Span fingerprints', 'Baseline = most common fingerprint', 'Outlier requests with differences'],
    ['Causal graph', 'Parent/child span join', 'Error rate and p95 per edge', 'Root-cause candidate service'],
    ['RCA and summaries', 'Rules + Gemini 2.5 Flash', 'Temperature 0.3, 30 s timeout, 250 words', 'Narrated, evidence-backed summary'],
    ['AIOps Chat', 'Gemini 2.5 Flash → SQL', 'Temperature 0.1, last 6 turns, schema prompt', 'Validated read-only query and answer'],
  ], { table: { x: MX, y: 1.85, w: W - 2 * MX, colW: [2.3, 2.3, 4.5, 3.03], rowH: 0.5 }, fontSize: 12 });
  s.addNotes('Everything except the language-model rows runs in-process on data pulled from ClickHouse, with no external call. The language model is optional: without an API key, chat and narration are disabled but rule-based RCA still works.');

  // 11 Anomaly screenshot (dark)
  s = L.addSlide(pres, 'CONTENT_DARK', 'Observe & AI', 'Anomaly detection, live', 'Every anomaly comes with the factors that drove it');
  frame(s, 'detective-run.jpg', MX, 1.85, 7.4, 'AI Insights › Detective', { dark: true });
  const an = [
    ['LuChartNoAxesColumn', 'teal', '105 windows, 6 anomalies', 'A real run over the last 6 hours on the live platform.'],
    ['LuBrain', 'magenta', 'Five joined features', 'Order duration, payment failures, cache misses, order errors, host load.'],
    ['LuListChecks', 'amber', 'Explained by z-score', 'Top contributors listed per window, only when clearly elevated.'],
    ['LuScanSearch', 'blue', 'Logs and traces too', '39 log templates found in the same session, 4 of them error patterns.'],
  ];
  for (let i = 0; i < 4; i++) await iconRow(s, 8.5, 1.95 + i * 1.12, 4.25, ...an[i], { dark: true, h: 1.05 });
  s.addNotes('Numbers on this slide are from the capture run on 16 November 2026. Isolation Forest is unsupervised, so it needs no labelled incidents to start.');

  // 12 RCA
  s = L.addSlide(pres, 'CONTENT_LIGHT', 'Observe & AI', 'Evidence-based RCA', 'Six steps between an incident and an explained root cause');
  const rca = [['Window', 'opened − 15 min → now'], ['RED', 'per service'], ['Failing ops', 'top 8 with samples'], ['Error logs', 'top 8 patterns'], ['Call edges', 'parent/child join'], ['Origin', 'deepest failing leaf']];
  rca.forEach(([t, d], i) => {
    const x = MX + i * 2.05, w = 1.85;
    s.addShape('roundRect', { x, y: 1.85, w, h: 0.95, rectRadius: 0.08, fill: { color: i === 5 ? H.magenta : H.navy2 }, line: { color: H.white, width: 0 } });
    text(s, [{ text: t, options: { bold: true, fontSize: 14, breakLine: true } }, { text: d, options: { fontSize: 11 } }], { x: x + 0.1, y: 1.85, w: w - 0.2, h: 0.95, color: H.white, align: 'center', valign: 'middle' });
  });
  shotRegion(s, 'incident-rca.jpg', MX, 3.05, 7.4, 3.2, { l: 0.17, t: 0.1, r: 1, b: 1, h: 3.2 }, 'Incidents › #4048 › Root cause analysis');
  const rr = [
    ['LuGitMerge', 'teal', 'Likely origin', 'Failing services that do not call another failing service; the one with most errors wins.'],
    ['LuSparkles', 'magenta', 'Optional narration', 'Gemini rewrites the evidence; told to say so when inconclusive.'],
    ['LuHistory', 'blue', 'Recorded', 'Stored on the incident with an incident.rca event and the engine used.'],
  ];
  for (let i = 0; i < 3; i++) await iconRow(s, 8.5, 3.2 + i * 1.05, 4.25, ...rr[i], { h: 1.0 });
  s.addNotes('The live incident 4048 shows the result: payment error rate 36.7 percent, with HTTP 402 errors from the payment gateway identified from the evidence. The engine field records whether the summary came from rules only or from Gemini.');

  // 13 Guarded chat
  s = L.addSlide(pres, 'CONTENT_LIGHT', 'Observe & AI', 'Guarded NL→SQL', 'The model proposes SQL; the platform decides whether it runs');
  frame(s, 'chat-answer.jpg', MX, 1.85, 6.6, 'AI Insights › AIOps Chat');
  const gd = [['Generate', 'Gemini drafts one query from the schema prompt'], ['Validate', 'Single SELECT or WITH; forbidden keywords and table functions rejected'],
    ['Execute read-only', 'readonly=1, 20 s timeout, 10,000-row cap'], ['Escape and show', 'HTML-escaped answer with the SQL and rows']];
  gd.forEach(([t, d], i) => {
    numBadge(s, i + 1, 7.7, 1.95 + i * 0.95, ['blue', 'magenta', 'teal', 'purple'][i]);
    text(s, [{ text: t, options: { bold: true, fontSize: 15, breakLine: true } }, { text: d, options: { fontSize: 13, color: H.muted } }], { x: 8.3, y: 1.9 + i * 0.95, w: 4.45, h: 0.9 });
  });
  callout(s, 7.7, 5.85, 5.05, 0.6, 'Even if prompted to', 'the model cannot write, drop or read outside otel.', { fontSize: 13 });
  s.addNotes('The model is treated as untrusted. It only proposes SQL; the validator rejects anything but a single read statement, and ClickHouse readonly=1 enforces it again at the database. Residual risk worth naming: prompts include schema and result rows, so non-masked values can reach the hosted model.');

  // 14 Section Respond
  L.section(pres, 'Respond', 'Respond', 'Monitors, alert convergence, incidents, SLOs, events and integrations', 'This section is for the SRE and on-call leads.');

  // 15 Evaluator & monitors
  s = L.addSlide(pres, 'CONTENT_LIGHT', 'Respond', 'Evaluator', 'Every 60 seconds: check, measure, converge, notify');
  const ev = [['Synthetics', 'HTTP probes due'], ['Monitors', 'measure each enabled'], ['Converge', 'one transaction'], ['Notify', 'after commit'], ['Housekeep', 'prune results, events']];
  ev.forEach(([t, d], i) => {
    const x = MX + i * 2.5, w = 2.15;
    s.addShape('roundRect', { x, y: 1.85, w, h: 0.85, rectRadius: 0.08, fill: { color: [H.blue, H.teal, H.magenta, H.purple, H.navy2][i] }, line: { color: H.white, width: 0 } });
    text(s, [{ text: t, options: { bold: true, fontSize: 15, breakLine: true } }, { text: d, options: { fontSize: 11 } }], { x: x + 0.1, y: 1.85, w: w - 0.2, h: 0.85, color: H.white, align: 'center', valign: 'middle' });
    if (i < 4) text(s, '→', { x: x + w, y: 2.0, w: 0.35, h: 0.5, fontSize: 18, color: H.muted, align: 'center' });
  });
  table(s, [['Monitor kind', 'Measured value over the window', 'Unit'],
    ['error_rate', 'Failed ÷ total requests from the rollup × 100', '%'],
    ['latency', 'quantile(p)(Duration) over traffic spans; p = 0.95 default', 'ms'],
    ['log_count', 'Matching logs by severity and substring', 'count'],
    ['metric', 'avg, max, min, sum, rate or increase of any metric', 'metric'],
    ['synthetic', 'Failed runs ÷ runs × 100', '% failed'],
  ], { table: { x: MX, y: 3.0, w: 7.6, colW: [1.6, 5.0, 1.0], rowH: 0.5 }, fontSize: 12 });
  card(s, 8.55, 3.0, 4.2, 3.0);
  text(s, 'CONVERGENCE KEY', { x: 8.8, y: 3.18, w: 3.7, h: 0.3, fontSize: 10, bold: true, color: H.blue, charSpacing: 2 });
  text(s, 'service:<name>', { x: 8.8, y: 3.5, w: 3.7, h: 0.4, fontSize: 16, bold: true, fontFace: 'Courier New', color: H.magenta });
  text(s, ['All alerting monitors of a service share one open incident', 'Severity escalates to the highest member', 'Auto-resolves when every member recovers', 'no_data never drops a member']
    .map((t, k) => ({ text: t, options: { bullet: true, breakLine: k < 3 } })), { x: 8.8, y: 4.0, w: 3.75, h: 1.95, fontSize: 13, color: '33415C', paraSpaceAfter: 5 });
  s.addNotes('All state changes for one evaluation happen in a single BEGIN IMMEDIATE transaction, and notifications are sent only after commit, so a webhook failure never corrupts state or stops evaluation.');

  // 16 SLOs
  s = L.addSlide(pres, 'CONTENT_LIGHT', 'Respond', 'SLOs', 'Error budgets and burn rate, computed from the same request rollup');
  frame(s, 'slos.jpg', MX, 1.85, 7.4, 'Respond › SLOs');
  code(s, 8.4, 1.85, 4.35, 2.55, 'SLO evaluation', [
    'allowed   = 1 − target/100',
    'consumed  = (1 − SLI/100) / allowed',
    'remaining = (1 − consumed) × 100',
    'burn_1h   = (1 − SLI_1h/100) / allowed',
    '',
    'breached  if SLI < target',
    'at_risk   if burn_1h > 2 or remaining < 25%',
  ], { fontSize: 11 });
  text(s, [{ text: 'Good event', options: { bold: true, breakLine: true } }, { text: 'Availability: the request did not fail. Latency: duration ≤ latency_ms. Windows of 1–30 days, with data coverage shown.', options: { color: H.muted } }],
    { x: 8.4, y: 4.6, w: 4.35, h: 1.4, fontSize: 13 });
  s.addNotes('The live SLO page warns that only part of the window has data because ClickHouse retention is three days today. Raising the TTL fixes that for production.');

  // 17 Events & integration
  s = L.addSlide(pres, 'CONTENT_LIGHT', 'Respond', 'Events and integration', 'Everything in the portal is also an API');
  code(s, MX, 1.85, 6.0, 2.35, 'Record a deployment from CI/CD', [
    'curl -X POST https://aiops.example.co.id/api/events \\',
    '  -H "Cookie: aiops_session=…" \\',
    '  -d \'{"type":"change.deployment",',
    '       "service":"payment-service",',
    '       "title":"payment-service v1.8.2"}\'',
  ], { fontSize: 11 });
  code(s, MX, 4.35, 6.0, 1.85, 'Incident webhook (Slack-compatible)', [
    '{"text": "...", "action": "opened",',
    ' "incident": {"id": 4048, "service": "payment-service",',
    '   "severity": "critical", "status": "open", "alert_count": 1}}',
  ], { fontSize: 11 });
  const ints = [
    ['LuCode', 'blue', 'REST + OpenAPI', '54 endpoints, documented at /docs.'],
    ['LuWebhook', 'magenta', 'Webhooks', 'On open, escalate, acknowledge and resolve; per monitor or global.'],
    ['LuRocket', 'teal', 'Change events', 'Deployments shown next to incidents and SLO breaches.'],
    ['LuChartLine', 'amber', 'Grafana', 'Provisioned datasources with trace, log and metric links.'],
  ];
  for (let i = 0; i < 4; i++) await iconRow(s, 7.0, 1.95 + i * 1.08, 5.75, ...ints[i], { h: 1.0 });
  s.addNotes('Webhooks carry the incident summary in a text field, so Slack, Mattermost or Teams incoming webhooks render them without a custom app. Ticketing integration is on the roadmap.');

  // 18 Section governance
  L.section(pres, 'Governance & security', 'Governance & security', 'Sessions and roles, the request pipeline, masking, the query guard, audit and residual risks', 'This section is for the security, risk and compliance teams.');

  // 19 Request pipeline
  s = L.addSlide(pres, 'CONTENT_LIGHT', 'Governance & security', 'Request pipeline', 'Every API call passes the same five gates');
  const gates = [
    ['Scope', '/api/* needs a session, except login, session and logout'],
    ['Session', 'HttpOnly, SameSite=Strict, Secure cookie; 8 h; 32 random bytes'],
    ['Origin & role', 'Writes need a same-origin Origin; viewers are read-only (3 safe POSTs)'],
    ['Validation', 'Pydantic models reject bad input with 422'],
    ['Audit', 'Every non-GET call and every sign-in recorded, including 403s'],
  ];
  gates.forEach(([t, d], i) => {
    const y = 1.85 + i * 0.86;
    numBadge(s, i + 1, MX, y + 0.12, ['blue', 'teal', 'magenta', 'purple', 'amber'][i], 0.45);
    card(s, MX + 0.65, y, 6.4, 0.72, { fill: H.card });
    text(s, [{ text: t + '   ', options: { bold: true } }, { text: d, options: { color: H.muted } }], { x: MX + 0.85, y, w: 6.1, h: 0.72, fontSize: 13, valign: 'middle' });
  });
  card(s, 8.0, 1.85, 4.75, 4.2, { fill: H.navy2, line: H.navy2 });
  text(s, 'AUTHENTICATION', { x: 8.25, y: 2.05, w: 4.3, h: 0.3, fontSize: 10, bold: true, color: '7FD8CF', charSpacing: 2 });
  text(s, ['Admin and optional viewer accounts from the environment', 'Constant-time compare of SHA-256 digests', '10 attempts per 5 minutes per address', 'Missing credentials disable login (503)', 'Next: OIDC SSO and per-user accounts']
    .map((t, k) => ({ text: t, options: { bullet: true, breakLine: k < 4 } })), { x: 8.25, y: 2.45, w: 4.3, h: 3.4, fontSize: 14, color: H.white, paraSpaceAfter: 8 });
  s.addNotes('Be upfront: authentication today is two environment-defined accounts with server-side sessions. Roles are enforced on the server, not only hidden in the UI. Single sign-on with per-user accounts is the first roadmap item.');

  // 20 Masking
  s = L.addSlide(pres, 'CONTENT_LIGHT', 'Governance & security', 'Sensitive data', 'Scan telemetry for personal data and mask it in every explorer');
  frame(s, 'security.jpg', MX, 1.85, 6.6, 'Govern › Security');
  table(s, [['Rule', 'Severity', 'Detects'],
    ['email', 'medium', 'RFC-like address'],
    ['credit_card', 'critical', '13–19 digits passing Luhn'],
    ['nik', 'high', 'NIK / KTP label + 16 digits'],
    ['phone', 'medium', '+62 / 62 / 0, then 8 and 7–11 digits'],
    ['bearer_token', 'critical', 'Bearer … or key/token/secret = …'],
    ['jwt', 'critical', 'eyJ… three-part token'],
    ['ipv4', 'low', 'Dotted quad (scanner samples only)'],
  ], { table: { x: 7.55, y: 1.85, w: 5.2, colW: [1.35, 0.95, 2.9], rowH: 0.47 }, fontSize: 12 });
  text(s, 'MASK_SENSITIVE_DATA=true by default; the scanner reads up to 20,000 recent logs and spans.', { x: 7.55, y: 5.75, w: 5.2, h: 0.5, fontSize: 12, italic: true, color: H.muted });
  s.addNotes('NIK and Indonesian phone formats are built in. The live scan at capture time found no sensitive data above low severity: only IP addresses in span attributes.');

  // 21 Threats
  s = L.addSlide(pres, 'CONTENT_LIGHT', 'Governance & security', 'Threat model', 'What is mitigated today, and what remains');
  table(s, [['Threat', 'Mitigation in place', 'Residual'],
    ['SQL or prompt injection to SQL', 'Bound parameters, single-SELECT validator, readonly=1, limits', 'Low–medium'],
    ['CSRF', 'SameSite=Strict cookie and Origin check on writes', 'Low'],
    ['XSS via telemetry or LLM output', 'React escaping; chat HTML escaped on the server', 'Low'],
    ['Credential stuffing', 'Rate limit, constant-time compare, audit', 'Medium: shared accounts, no MFA yet'],
    ['Sensitive data to the LLM', 'Masking in explorers; LLM is optional', 'Medium: prompts can include raw rows'],
    ['Telemetry poisoning via OTLP', 'Network firewall', 'High until OTLP ports are restricted'],
    ['SSRF via synthetic checks', 'Admin-only; http(s) URLs only', 'Medium: internal names reachable by design'],
  ], { table: { x: MX, y: 1.85, w: W - 2 * MX, colW: [3.2, 5.6, 3.33], rowH: 0.52 }, fontSize: 12 });
  text(s, 'From the platform\'s high-level design; each residual item has a planned fix in the roadmap.', { x: MX, y: 6.1, w: 12, h: 0.35, fontSize: 12, italic: true, color: H.muted });
  s.addNotes('Security teams trust a vendor that names its own gaps. The two high or medium items they will care about most are the open OTLP ports and the shared accounts; both are addressed before production.');

  // 22 Section deploy
  L.section(pres, 'Deployment & operations', 'Deployment & operations', 'Topology, data and retention, current limits and the roadmap to production', 'This section is for infrastructure and operations.');

  // 23 Deployment topology
  s = L.addSlide(pres, 'CONTENT_LIGHT', 'Deployment & operations', 'Deployment today', 'One Compose project behind automatic HTTPS');
  const zones = [
    ['Edge', H.tintBlue, 'Caddy :80 / :443 · Let\'s Encrypt · HTTP/3'],
    ['Apps', H.tintMagenta, 'aiops.<domain> → portal (nginx + SPA, /api → backend)  ·  grafana.aiops.<domain> → Grafana  ·  /docs behind basic auth'],
    ['Platform', H.tintPurple, 'FastAPI backend (aiops-data volume) · OTel Collector :4317 / :4318 · Tempo · Loki · Prometheus'],
    ['Data', H.tintTeal, 'ClickHouse otel (external or bundled) · SQLite platform state · Grafana volumes'],
  ];
  zones.forEach(([t, f, d], i) => {
    const y = 1.85 + i * 0.95;
    s.addShape('roundRect', { x: MX, y, w: 7.6, h: 0.8, rectRadius: 0.06, fill: { color: f }, line: { color: H.border, width: 0.75 } });
    text(s, [{ text: t + '   ', options: { bold: true } }, { text: d, options: { color: '33415C' } }], { x: MX + 0.2, y, w: 7.2, h: 0.8, fontSize: 13, valign: 'middle' });
  });
  code(s, 8.55, 1.85, 4.2, 3.7, 'Operate', [
    '# status',
    'docker compose -f compose.yaml \\',
    '  -f compose.deployment.yaml ps',
    '',
    '# deploy portal changes',
    'docker compose ... build \\',
    '  aiops-backend aiops-frontend',
    'docker compose ... up -d \\',
    '  --no-build aiops-backend \\',
    '  aiops-frontend',
  ], { fontSize: 11 });
  callout(s, MX, 5.8, W - 2 * MX, 0.6, 'Same artifacts everywhere', 'container images and Compose files run Indosat-hosted, in your data centre or on a private-cloud VM.', { fontSize: 13 });
  s.addNotes('The live environment is a single VM with Docker Compose and Caddy. That is the right shape for a pilot. For production we add the items on the roadmap slide: high availability, SSO and Kubernetes manifests.');

  // 24 Data & retention
  s = L.addSlide(pres, 'CONTENT_LIGHT', 'Deployment & operations', 'Data and retention', 'Who writes each store, who reads it, and how long it lives');
  table(s, [['Data', 'Store', 'Writer', 'Retention'],
    ['Traces, logs, metrics (SQL)', 'ClickHouse otel', 'Collector', '3 days live (TTL, configurable)'],
    ['Traces (Grafana)', 'Tempo', 'Collector', '48 h'],
    ['Metrics (Grafana)', 'Prometheus', 'Scrape + Tempo', '15 days'],
    ['Monitors, SLOs, checks', 'SQLite', 'Admins via API', 'Until deleted'],
    ['Incidents and timeline', 'SQLite', 'Evaluator, admins', 'Until deleted'],
    ['Other events · synthetic results', 'SQLite', 'Evaluator, CI/CD', '30 days · 7 days'],
    ['Audit trail', 'SQLite', 'Middleware, login', 'Not pruned'],
  ], { table: { x: MX, y: 1.85, w: 7.6, colW: [2.6, 1.6, 1.6, 1.8], rowH: 0.5 }, fontSize: 12 });
  shotRegion(s, 'usage.jpg', 8.55, 1.85, 4.2, 2.55, { l: 0.17, t: 0.08, r: 1, b: 0.6, h: 2.55 }, 'Govern › Data usage');
  text(s, 'Live: 812.5K records in 13.6 MB, 20× columnar compression.', { x: 8.55, y: 4.85, w: 4.2, h: 0.6, fontSize: 13, color: H.muted });
  s.addNotes('Compression figures are from the live Data Usage page at capture time. Retention is set by ClickHouse TTL today, not from the UI; we set it to your policy at installation.');

  // 25 Roadmap
  s = L.addSlide(pres, 'CONTENT_DARK', 'Deployment & operations', 'Current limits and roadmap', 'Honest about today, clear about the path to production');
  const rm = [
    ['Identity', 'Two shared accounts', 'OIDC SSO, per-user accounts, MFA'],
    ['Availability', 'Single VM, no replicas', 'Postgres state, multiple workers, Kubernetes, HA'],
    ['Network', 'Some ports on 0.0.0.0', 'OTLP and stores on private networks only'],
    ['AI coverage', 'Older AI views tuned to demo names', 'Service-agnostic forecasts and anomalies'],
    ['Observe', 'No RUM or profiling', 'Browser RUM via the OTel JS SDK'],
    ['Automation', 'Webhooks only', 'ITSM tickets and user-defined actions'],
  ];
  text(s, [{ text: 'AREA', options: {} }], { x: MX, y: 1.85, w: 2, h: 0.3, fontSize: 10, bold: true, color: '7FD8CF', charSpacing: 2 });
  text(s, 'TODAY', { x: 3.0, y: 1.85, w: 3.5, h: 0.3, fontSize: 10, bold: true, color: '7FD8CF', charSpacing: 2 });
  text(s, 'NEXT', { x: 7.3, y: 1.85, w: 5, h: 0.3, fontSize: 10, bold: true, color: '7FD8CF', charSpacing: 2 });
  rm.forEach(([a, t, n], i) => {
    const y = 2.25 + i * 0.66;
    s.addShape('roundRect', { x: MX, y, w: W - 2 * MX, h: 0.56, rectRadius: 0.06, fill: { color: '1C3A6E' }, line: { color: '2C5BA8', width: 0.5 } });
    text(s, a, { x: MX + 0.2, y, w: 2.1, h: 0.56, fontSize: 14, bold: true, color: H.white, valign: 'middle' });
    text(s, t, { x: 3.0, y, w: 3.9, h: 0.56, fontSize: 13, color: 'C9D6EE', valign: 'middle' });
    text(s, '→  ' + n, { x: 7.3, y, w: 5.3, h: 0.56, fontSize: 13, color: H.white, valign: 'middle' });
  });
  s.addNotes('This comes straight from the platform\'s architecture records. Order is by customer impact: identity and availability first, because they gate production use.');

  // 26 Pilot
  pres.addSection({ title: 'Pilot' });
  s = L.addSlide(pres, 'CONTENT_LIGHT', 'Pilot', 'Proposed pilot', 'Four weeks to prove it on your services, in your environment');
  const pw = [
    ['Set up', 'Week 1', ['Deploy hosted or on your VM', 'Restrict OTLP to your network', 'Retention set to your policy']],
    ['Instrument', 'Weeks 2–3', ['OpenTelemetry on 2–3 services', 'Monitors, SLOs, synthetic checks', 'Webhook to your chat channel']],
    ['Prove', 'Week 4', ['Replay or inject a real failure', 'Measure detection and RCA', 'Production plan and roadmap']],
  ];
  pw.forEach(([t, wk, items], i) => {
    const x = MX + i * 2.65, w = 2.45;
    s.addShape('roundRect', { x, y: 1.85, w, h: 0.62, rectRadius: 0.08, fill: { color: [H.blue, H.teal, H.magenta][i] }, line: { color: H.white, width: 0 } });
    text(s, [{ text: t + '  ', options: { bold: true, fontSize: 15 } }, { text: wk, options: { fontSize: 12 } }], { x: x + 0.15, y: 1.85, w: w - 0.25, h: 0.62, color: H.white, valign: 'middle' });
    card(s, x, 2.6, w, 2.25);
    text(s, items.map((it, k) => ({ text: it, options: { bullet: true, breakLine: k < 2 } })), { x: x + 0.15, y: 2.8, w: w - 0.3, h: 2.0, fontSize: 13, color: '33415C', paraSpaceAfter: 10 });
  });
  callout(s, MX, 5.1, 7.75, 1.15, 'Production follows', 'single sign-on, high availability and Kubernetes are scoped in the production plan, not the pilot.', { fontSize: 13 });
  s.addShape('roundRect', { x: 8.75, y: 1.85, w: 4.0, h: 4.4, rectRadius: 0.08, fill: { color: H.navy2 }, line: { color: H.navy2, width: 0 } });
  text(s, 'SUCCESS CRITERIA', { x: 9.0, y: 2.05, w: 3.5, h: 0.3, fontSize: 10, bold: true, color: '7FD8CF', charSpacing: 2 });
  [['≤ 2 min', 'from failure to alert'], ['1', 'incident per failing service, not a storm'], ['100 %', 'seeded PII masked in explorers'], ['Correct', 'RCA names the failing service']]
    .forEach(([n, l], i) => text(s, [{ text: n, options: { bold: true, fontSize: 24, color: ['7FD8CF', 'FF7DBE', '9DB8FF', 'FFD27F'][i], breakLine: true } }, { text: l, options: { fontSize: 13, color: 'C9D6EE' } }],
      { x: 9.0, y: 2.45 + i * 0.93, w: 3.5, h: 0.9 }));
  s.addNotes('Propose the plan, then adjust it with them. The two-minute alert criterion follows from the 60-second evaluator and a short monitor window. The criteria are agreed up front so the pilot ends with a clear yes or no.');

  // 27 Close
  s = pres.addSlide({ masterName: 'COVER', sectionTitle: 'Pilot' });
  s.addShape('roundRect', { x: MX, y: 0.55, w: 2.75, h: 1.05, rectRadius: 0.12, fill: { color: H.white }, line: { color: H.white, width: 0 } });
  s.addImage({ path: path.join(__dirname, '..', 'assets', 'sahabat-ops.png'), x: MX + 0.2, y: 0.55 + (1.05 - 2.35 * 328 / 1434) / 2, w: 2.35, h: 2.35 * 328 / 1434, altText: 'Sahabat Ops logo' });
  text(s, 'What we need from your team to start', { x: MX, y: 1.95, w: 6.4, h: 1.3, fontSize: 34, bold: true, color: H.white });
  [['Services', '2–3 services and owners to instrument'], ['Network', 'Where OTLP may flow; DNS and TLS names'], ['Environment', 'Hosted, your VM or private cloud, and sizing'],
    ['Channel', 'A chat webhook for incident notifications'], ['Security review', 'Your checklist and a test window']].forEach(([t, d], i) => {
    numBadge(s, i + 1, MX, 3.45 + i * 0.6, ['teal', 'magenta', 'blue', 'purple', 'amber'][i], 0.4);
    text(s, [{ text: t + '  ', options: { bold: true, color: H.white } }, { text: d, options: { color: 'C9D6EE' } }], { x: MX + 0.6, y: 3.45 + i * 0.6, w: 6.0, h: 0.4, fontSize: 14, valign: 'middle' });
  });
  frame(s, 'incident-rca.jpg', 7.05, 1.55, 5.7, 'Incidents › #4048', { dark: true, alt: 'Live incident with root cause analysis' });
  text(s, 'We can begin the pilot within a week of these five inputs.', { x: 7.05, y: 5.2, w: 5.7, h: 0.4, fontSize: 14, italic: true, color: '7FD8CF' });
  s.addShape('roundRect', { x: MX, y: 6.4, w: 1.6, h: 0.75, rectRadius: 0.1, fill: { color: H.white }, line: { color: H.white, width: 0 } });
  s.addImage({ path: path.join(__dirname, '..', 'assets', 'indosat-business.png'), x: MX + 0.15, y: 6.4 + (0.75 - 1.3 * 805 / 2306) / 2, w: 1.3, h: 1.3 * 805 / 2306, altText: 'Indosat Business logo' });
  s.addNotes('Close by agreeing owners and dates for each of the five inputs. Offer to send the architecture, HLD and LLD documents and this deck after the meeting.');

  await pres.writeFile({ fileName: OUT });
  await applyTheme(OUT, L.THEME);
  console.log('wrote', OUT);
})().catch(e => { console.error(e); process.exit(1); });

// Sahabat Ops sales deck. Screens are live captures from https://aiops.iohtechco.com/ (16 Nov 2026).
const path = require('path');
const { applyTheme } = require(process.env.PPTX_SKILL + '/scripts/apply_theme.js');
const L = require('./lib');
const { H, MX, W, text, card, frame, shotRegion, iconRow, iconCircle, table, callout, arrow, numBadge, chip } = L;

(async () => {
  const { pres } = L.newDeck('Sahabat Ops: Sales Deck');
  const OUT = path.join(__dirname, '..', 'Sahabat-Ops-Sales-Deck.pptx');

  // 1 Cover
  pres.addSection({ title: 'Opening' });
  await L.cover(pres, {
    section: 'Opening',
    title: 'See, predict and resolve incidents before customers feel them',
    sub: 'Sahabat Ops: the AIOps platform for Indonesian enterprises, from OpenTelemetry signals to AI root cause and governed response',
    chips: ['Observe', 'AI Insights', 'Respond', 'Govern'],
    shot: 'overview.jpg', label: 'aiops.iohtechco.com', alt: 'Sahabat Ops Command Center',
    notes: 'Open with the promise: one place to observe every service, let AI find and explain problems, and respond with less noise. The screen on the right is the live Command Center at aiops.iohtechco.com, captured from the running platform, not a mock-up.',
  });

  // 2 Why now
  let s = L.addSlide(pres, 'CONTENT_LIGHT', 'Opening', 'Why now', 'Systems got more distributed; the way teams find problems did not');
  const pains = [
    ['LuLayers', 'magenta', 'Tool sprawl', 'Metrics, logs, traces and alerts live in separate tools, each with its own login, query language and bill.'],
    ['LuSiren', 'amber', 'Alert storms', 'One failing dependency fires dozens of alerts; on-call engineers spend the first hour deciding what is real.'],
    ['LuClock', 'blue', 'Slow root cause', 'War rooms piece together dashboards by hand, so mean time to resolve is measured in hours, not minutes.'],
    ['LuShieldCheck', 'purple', 'Data risk and cost', 'Logs carry NIK, phone numbers and tokens, and global tools bill in USD per host or per gigabyte.'],
  ];
  for (let i = 0; i < 4; i++) {
    const [ic, ac, t, d] = pains[i];
    const x = MX + (i % 2) * 6.15, y = 1.85 + Math.floor(i / 2) * 1.85;
    card(s, x, y, 5.95, 1.6);
    await iconRow(s, x + 0.3, y + 0.32, 5.4, ic, ac, t, d, { h: 1.2, dSize: 14 });
  }
  callout(s, MX, 5.75, W - 2 * MX, 0.75, 'The result', 'customers notice outages before the operations team does, and every incident costs revenue and trust.');
  s.addNotes('Four pains we hear from every CIO and head of operations. Ask which one is most expensive for them today; the rest of the deck answers each one.');

  // 3 The answer
  s = L.addSlide(pres, 'CONTENT_DARK', 'Opening', 'The answer', 'One platform, from the first signal to a resolved incident');
  const steps = [
    ['01', 'Collect', 'OpenTelemetry traces, logs and metrics from any service'],
    ['02', 'Observe', 'APM, trace, log, metric and host explorers'],
    ['03', 'Predict & detect', 'Forecasts, anomaly detection, AI root cause'],
    ['04', 'Respond', 'Monitors, converged incidents, SLOs, webhooks'],
  ];
  steps.forEach(([n, t, d], i) => {
    const x = MX + i * 3.1, w = 2.75;
    s.addShape('roundRect', { x, y: 1.9, w, h: 1.75, rectRadius: 0.08, fill: { color: '1C3A6E' }, line: { color: '2C5BA8', width: 0.75 } });
    text(s, n, { x: x + 0.25, y: 2.08, w: 1, h: 0.4, fontSize: 20, bold: true, color: '7FD8CF' });
    text(s, t, { x: x + 0.25, y: 2.55, w: w - 0.4, h: 0.4, fontSize: 18, bold: true, color: H.white });
    text(s, d, { x: x + 0.25, y: 2.95, w: w - 0.45, h: 0.65, fontSize: 13, color: 'C9D6EE' });
    if (i < 3) text(s, '→', { x: x + w + 0.03, y: 2.5, w: 0.3, h: 0.5, fontSize: 20, color: '7FD8CF', align: 'center' });
  });
  s.addShape('roundRect', { x: MX, y: 3.95, w: W - 2 * MX, h: 0.75, rectRadius: 0.08, fill: { color: '0B1730' }, line: { color: '2C5BA8', width: 0.75 } });
  text(s, [{ text: 'Governed at every hop  ', options: { bold: true, color: '7FD8CF' } },
    { text: 'Sensitive values masked, every query read-only and limited, every change and sign-in audited.', options: { color: H.white } }],
  { x: MX + 0.25, y: 3.95, w: W - 2 * MX - 0.5, h: 0.75, fontSize: 15, valign: 'middle' });
  [['Unified', 'one view of every signal'], ['Quieter', 'alerts converge into incidents'], ['Faster', 'root cause from evidence, in minutes'], ['Open', 'OpenTelemetry in, no vendor agents']]
    .forEach(([t, d], i) => text(s, [{ text: t, options: { bold: true, fontSize: 20, color: H.white, breakLine: true } }, { text: d, options: { fontSize: 13, color: 'C9D6EE' } }],
      { x: MX + i * 3.1, y: 5.1, w: 2.9, h: 0.9 }));
  s.addNotes('The vision slide: four steps, governance across all of them. The four outcomes at the bottom are what the rest of the deck proves with real screens.');

  // 4 Section
  L.section(pres, 'Product tour', 'Inside Sahabat Ops', 'A tour of the product, shown with live screens from the running platform at aiops.iohtechco.com', 'Transition to the product tour. Every screen that follows was captured from the live platform.');

  // 5 Platform overview
  s = L.addSlide(pres, 'CONTENT_LIGHT', 'Product tour', 'Platform overview', 'Every operations capability in one product, on open standards');
  const cols = [
    ['Sources', H.tintBlue, ['Microservices & APIs', 'Hosts (node-exporter)', 'HTTP endpoints', 'CI/CD change events']],
    ['Collect', H.tintTeal, ['OpenTelemetry Collector', 'OTLP gRPC & HTTP', 'Prometheus scrape', 'No vendor agents']],
    ['Store', H.tintPurple, ['ClickHouse warehouse', 'Columnar, ~20× compression', 'Tempo · Loki · Prometheus', 'Retention per table']],
    ['Analyse', H.tintAmber, ['APM & explorers', 'Forecasting & anomalies', 'Causal graph & AI RCA', 'Natural-language chat']],
    ['Act', H.tintMagenta, ['Monitors & incidents', 'SLOs & error budgets', 'Synthetic checks', 'Webhooks & ChatOps']],
  ];
  cols.forEach(([t, fill, items], i) => {
    const x = MX + i * 2.45, w = 2.25;
    card(s, x, 1.85, w, 2.85, { fill });
    text(s, t, { x: x + 0.2, y: 2.0, w: w - 0.3, h: 0.35, fontSize: 16, bold: true });
    text(s, items.map((it, k) => ({ text: it, options: { bullet: true, breakLine: k < items.length - 1 } })), { x: x + 0.2, y: 2.45, w: w - 0.3, h: 2.1, fontSize: 13, color: '33415C', paraSpaceAfter: 5 });
    if (i < 4) text(s, '›', { x: x + w - 0.02, y: 3.0, w: 0.22, h: 0.4, fontSize: 18, color: H.muted, align: 'center' });
  });
  [['Govern', 'Masking · roles · audit trail · data usage', H.navy2, '7FD8CF'], ['Observe the platform', 'Grafana dashboards · health checks · OpenAPI', H.navy2, '7FD8CF'], ['Ask', 'AIOps Chat in natural language', H.magenta, 'FFFFFF']]
    .forEach(([t, d, f, tc], i) => {
      const x = MX + i * 4.1, w = 3.9;
      s.addShape('roundRect', { x, y: 4.95, w, h: 0.95, rectRadius: 0.08, fill: { color: f }, line: { color: f, width: 0 } });
      text(s, [{ text: t, options: { bold: true, color: H.white, fontSize: 15, breakLine: true } }, { text: d, options: { color: tc === 'FFFFFF' ? 'FFE3F1' : 'C9D6EE', fontSize: 13 } }], { x: x + 0.25, y: 5.05, w: w - 0.4, h: 0.8 });
    });
  text(s, 'Across every layer', { x: MX, y: 6.05, w: 4, h: 0.3, fontSize: 11, color: H.muted, italic: true });
  s.addNotes('Left to right is the signal journey; the three bars underneath apply to all of it. Everything here is one product with one sign-in and one audit trail. OpenTelemetry is the only integration point, so any instrumented service appears automatically.');

  // Helper for "screen + four icon rows" slides
  async function tour(kicker, title, img, label, rows, notes, o = {}) {
    const sl = L.addSlide(pres, o.dark ? 'CONTENT_DARK' : 'CONTENT_LIGHT', 'Product tour', kicker, title);
    if (o.region) shotRegion(sl, img, MX, 1.85, 7.4, o.region.h, o.region, label, { dark: o.dark });
    else frame(sl, img, MX, 1.85, 7.4, label, { dark: o.dark });
    for (let i = 0; i < rows.length; i++) await iconRow(sl, 8.5, 1.95 + i * 1.12, 4.25, ...rows[i], { dark: o.dark, h: 1.05 });
    if (o.after) await o.after(sl);
    sl.addNotes(notes);
    return sl;
  }

  // 6 Command Center
  await tour('One home for operations', 'Start every shift with the whole estate on one screen', 'overview.jpg', 'Command Center', [
    ['LuHeartPulse', 'teal', 'Service health', 'Requests, error rate and p95 latency per service, with live traffic.'],
    ['LuSiren', 'magenta', 'Active incidents', 'Open incidents with severity and owner, one click from the evidence.'],
    ['LuTarget', 'blue', 'Objectives', 'SLOs with remaining error budget, breaches flagged.'],
    ['LuRadio', 'purple', 'Recent changes', 'Alerts, synthetic failures and deployments in one stream.'],
  ], 'This is the live Command Center. Point out the two critical services: the demo estate injects payment failures, and the platform has already opened converged incidents for them.');

  // 7 APM & traces
  await tour('Observe', 'Follow any request across services and see where time and errors go', 'trace-detail.jpg', 'Traces › Trace detail', [
    ['LuBoxes', 'blue', 'Service catalogue', 'Services discovered automatically from OpenTelemetry, with RED metrics.'],
    ['LuWaypoints', 'teal', 'Trace waterfall', 'Every span of a request, colour-coded by service, failures highlighted.'],
    ['LuScrollText', 'purple', 'Logs in context', 'Jump from a trace to its log lines, and from a log to its trace.'],
    ['LuChartLine', 'amber', 'Metrics and hosts', 'Any metric charted with correct counter rates; CPU, memory and disk per host.'],
  ], 'A real failed checkout: order-service calls inventory, then payment, and the payment gateway call fails. The waterfall shows exactly where the 107 ms went and which span failed.');

  // 8 Logs
  await tour('Observe', 'Search every log line, with sensitive values masked', 'logs.jpg', 'Logs', [
    ['LuSearch', 'blue', 'Full-text search', 'Filter by service, severity and time across every log line.'],
    ['LuChartNoAxesColumn', 'teal', 'Volume at a glance', 'Histogram by severity shows when errors started.'],
    ['LuEyeOff', 'magenta', 'Masked by default', 'Card numbers, NIK, phone numbers, tokens and e-mail hidden in every explorer.'],
    ['LuLink', 'purple', 'One click to the trace', 'Each line links to the request that wrote it.'],
  ], 'Masking is on in every explorer, so a support engineer can investigate without seeing customer data.');

  // 9 AI anomaly detection (dark)
  await tour('AI insights', 'Find what is unusual before it becomes an outage', 'detective-run.jpg', 'AI Insights › Detective', [
    ['LuBrain', 'teal', 'Multivariate anomalies', 'Isolation Forest scores latency, failures, cache misses and load together.'],
    ['LuScanSearch', 'amber', 'Log pattern mining', 'Drain3 clusters millions of lines into templates and flags new ones.'],
    ['LuWaypoints', 'blue', 'Trace shape outliers', 'Requests whose call structure deviates from normal are flagged.'],
    ['LuTrendingUp', 'magenta', 'Capacity forecasts', 'Prophet forecasts memory, CPU and traffic 24 hours ahead.'],
  ], 'A real run on the live platform: 105 windows analysed, six anomalous, each explained by the factors that drove it. These are classic, explainable models, not a black box.', { dark: true });

  // 10 AI root cause
  s = L.addSlide(pres, 'CONTENT_LIGHT', 'Product tour', 'AI root cause analysis', 'From incident to explained root cause in one click');
  shotRegion(s, 'incident-rca.jpg', MX, 1.85, 7.4, 4.2, { l: 0, t: 0, r: 1, b: 1, h: 4.2 }, 'Incidents › #4048');
  [['Evidence first', 'Failing operations, error log patterns and the deepest failing service in the call graph'],
    ['Narrated by AI', 'Gemini turns the evidence into a plain-language summary and next steps'],
    ['Works without AI', 'With no model configured, the evidence-based analysis still runs'],
    ['On the timeline', 'Every analysis is recorded on the incident with the engine that produced it']]
    .forEach(([t, d], i) => {
      numBadge(s, i + 1, 8.5, 2.0 + i * 1.05, ['magenta', 'teal', 'blue', 'purple'][i]);
      text(s, [{ text: t, options: { bold: true, fontSize: 15, breakLine: true } }, { text: d, options: { fontSize: 13, color: H.muted } }], { x: 9.1, y: 1.95 + i * 1.05, w: 3.65, h: 1.0 });
    });
  callout(s, 8.5, 6.2 - 0.0, 4.25, 0.55, 'Root cause', 'computed, then explained', { fontSize: 13 });
  s.addNotes('Incident 4048 on the live platform: payment error rate at 36.7 percent. The analysis found HTTP 402 Payment Required errors from the gateway. The evidence is computed from traces and logs; the language model only narrates it, so the answer is grounded and still works when no model is configured.');

  // 11 Chat
  await tour('AIOps Chat', 'Ask about your systems in plain language', 'chat-answer.jpg', 'AI Insights › AIOps Chat', [
    ['LuMessageSquareCode', 'magenta', 'Natural language to SQL', 'Questions become one validated query over traces, logs and metrics.'],
    ['LuLock', 'teal', 'Read-only by construction', 'Single SELECT, forbidden keywords rejected, time and row limits.'],
    ['LuCode', 'blue', 'Show your working', 'The generated SQL and result table sit under every answer.'],
    ['LuUsers', 'purple', 'For everyone on call', 'Managers and new engineers get answers without learning a query language.'],
  ], 'A real question asked during capture: which service had the most errors in the last hour. The answer comes with the SQL and the rows it came from.');

  // 12 Respond: incidents & monitors
  s = L.addSlide(pres, 'CONTENT_LIGHT', 'Product tour', 'Respond', 'Alerts converge into incidents, not into noise');
  shotRegion(s, 'monitors.jpg', MX, 1.85, 7.4, 3.0, { l: 0.17, t: 0.1, r: 1, b: 0.66, h: 3.0 }, 'Respond › Monitors');
  const respondRows = [['LuBellRing', 'magenta', 'Monitors every minute', 'Error rate, latency, log volume, any metric, or a synthetic check.'],
    ['LuGitMerge', 'teal', 'Convergence', 'All alerts on one service join one incident, which escalates and auto-resolves.'],
    ['LuWebhook', 'blue', 'ChatOps', 'Slack-compatible webhooks on open, escalate, acknowledge and resolve.'],
    ['LuHistory', 'purple', 'Full timeline', 'Alerts, notes, assignment and RCA in one incident record.']];
  for (let i = 0; i < 4; i++) await iconRow(s, 8.5, 1.95 + i * 1.12, 4.25, ...respondRows[i], { h: 1.05 });
  [['6,018', 'alerts raised on the live platform'], ['4,049', 'incidents after convergence'], ['60 s', 'evaluation cycle']]
    .forEach(([n, l], i) => {
      const x = MX + i * 2.5;
      card(s, x, 5.45, 2.3, 1.2, { fill: H.white });
      text(s, n, { x: x + 0.2, y: 5.55, w: 2, h: 0.55, fontSize: 26, bold: true, color: H.magenta });
      text(s, l, { x: x + 0.2, y: 6.1, w: 2, h: 0.5, fontSize: 12, color: H.muted });
    });
  s.addNotes('The counts are from the live Command Center at capture time. The demo estate fails payments on purpose, so monitors fire continuously; convergence keeps one open incident per service instead of a page per alert.');

  // 13 SLOs & synthetics
  await tour('Reliability', 'Measure reliability the way customers feel it', 'slos.jpg', 'Respond › SLOs', [
    ['LuTarget', 'magenta', 'Availability and latency SLOs', 'Targets per service and endpoint, with error budget left.'],
    ['LuGauge', 'amber', 'Burn rate', 'One-hour burn rate shows how fast the budget is going.'],
    ['LuGlobe', 'teal', 'Synthetic checks', 'Scheduled HTTP probes with uptime and latency history.'],
    ['LuRocket', 'blue', 'Change tracking', 'Deployments posted from CI/CD appear next to the breach they caused.'],
  ], 'Two of three objectives are breached on purpose in the demo estate. The page also shows how much data backs each window, so nobody reads a partial window as a full one.');

  // 14 Security & governance
  pres.addSection({ title: 'Govern' });
  s = L.addSlide(pres, 'CONTENT_LIGHT', 'Govern', 'Security and governance', 'Telemetry is customer data; we treat it that way');
  const sec = [
    ['LuScanSearch', 'magenta', 'Sensitive data scanner', 'Finds e-mail, card numbers (Luhn-checked), NIK, phone, tokens, JWT and IP addresses in telemetry.'],
    ['LuEyeOff', 'teal', 'Masking everywhere', 'Sensitive values masked in every log, trace and attribute view.'],
    ['LuLock', 'blue', 'Read-only by design', 'The portal never writes telemetry; every query is bound, read-only and limited.'],
    ['LuUsers', 'purple', 'Roles', 'Admin and read-only viewer, enforced on the server, not just hidden in the UI.'],
    ['LuFileCheck', 'amber', 'Audit trail', 'Every change and every sign-in attempt recorded, including denied ones.'],
    ['LuDatabase', 'green', 'Data usage and retention', 'Volume, compression and retention per table and per service.'],
  ];
  for (let i = 0; i < 6; i++) {
    const x = MX + (i % 3) * 4.1, y = 1.9 + Math.floor(i / 3) * 2.2;
    card(s, x, y, 3.9, 1.95);
    await iconCircle(s, sec[i][0], sec[i][1], x + 0.25, y + 0.25, 0.5);
    text(s, [{ text: sec[i][2], options: { bold: true, fontSize: 15, breakLine: true } }, { text: sec[i][3], options: { fontSize: 13, color: H.muted } }], { x: x + 0.25, y: y + 0.85, w: 3.45, h: 1.05 });
  }
  s.addNotes('Security is why regulated customers can put production telemetry here. Emphasise that masking applies in every explorer and that the audit trail records denied attempts too.');

  // 15 Compare
  s = L.addSlide(pres, 'CONTENT_LIGHT', 'Govern', 'How we compare', 'Enterprise observability, local by design');
  table(s, [
    ['', 'Sahabat Ops', 'Typical global observability SaaS'],
    ['Integration', 'OpenTelemetry only; any OTLP source appears automatically', 'Proprietary agents per host and language'],
    ['AI', 'Explainable models plus evidence-based RCA; the language model is optional', 'Black-box AI features, often extra cost'],
    ['Data residency', 'Can run on Indosat infrastructure in Indonesia', 'Region-dependent; data often leaves the country'],
    ['Sensitive data', 'Scanner and masking for Indonesian PII such as NIK and phone numbers', 'Generic patterns; local formats added by the customer'],
    ['Openness', 'ClickHouse, Grafana, Prometheus, Loki, Tempo; no lock-in', 'Proprietary storage and query language'],
    ['Commercials', 'Predictable IDR pricing, local support', 'USD pricing per host, per GB or per user'],
  ], { table: { x: MX, y: 1.9, w: W - 2 * MX, colW: [2.2, 5.0, 4.93], rowH: 0.58 }, fontSize: 13, headSize: 13 });
  s.addNotes('Do not name competitors; position against the category. Global platforms are strong technology; our edge is openness, residency, Indonesian data formats and local commercials.');

  // 16 Open by design
  s = L.addSlide(pres, 'CONTENT_LIGHT', 'Govern', 'Open by design', 'Built on proven open-source engines; no lock-in');
  const eng = [
    ['OpenTelemetry', 'Collection standard', 'LuRadio', 'blue'], ['ClickHouse', 'Telemetry warehouse', 'LuDatabase', 'amber'], ['Grafana', 'Dashboards', 'LuChartLine', 'amber'],
    ['Prometheus', 'Metrics', 'LuActivity', 'magenta'], ['Loki', 'Logs', 'LuScrollText', 'teal'], ['Tempo', 'Traces', 'LuWaypoints', 'purple'],
    ['Prophet', 'Forecasting', 'LuTrendingUp', 'blue'], ['scikit-learn', 'Isolation Forest', 'LuBrain', 'teal'], ['Drain3', 'Log patterns', 'LuScanSearch', 'purple'],
    ['FastAPI', 'Platform API', 'LuZap', 'green'], ['Next.js', 'Portal UI', 'LuCode', 'navy'], ['Caddy', 'Automatic HTTPS', 'LuLock', 'green'],
  ];
  for (let i = 0; i < eng.length; i++) {
    const x = MX + (i % 6) * 2.05, y = 1.9 + Math.floor(i / 6) * 1.9;
    card(s, x, y, 1.85, 1.65, { fill: H.white, shadow: true });
    await iconCircle(s, eng[i][2], eng[i][3] === 'navy' ? 'blue' : eng[i][3], x + 0.62, y + 0.2, 0.6);
    text(s, eng[i][0], { x: x + 0.05, y: y + 0.9, w: 1.75, h: 0.32, fontSize: 14, bold: true, align: 'center' });
    text(s, eng[i][1], { x: x + 0.05, y: y + 1.22, w: 1.75, h: 0.3, fontSize: 11, color: H.muted, align: 'center' });
  }
  callout(s, MX, 5.85, W - 2 * MX, 0.7, 'No lock-in', 'telemetry stays in open OpenTelemetry tables in ClickHouse; Grafana keeps working on its own stores.', { fontSize: 14 });
  s.addNotes('Openness reassures architects: every engine is a mainstream open-source project, integrated and secured as one product.');

  // 17 Outcomes
  pres.addSection({ title: 'Engagement' });
  s = L.addSlide(pres, 'CONTENT_DARK', 'Engagement', 'Built in, today', 'What the running platform already does');
  [['17', 'views in one portal: observe, AI, respond, govern'], ['3', 'signals, traces, logs and metrics, in one SQL warehouse'], ['5', 'monitor kinds, all converging per service'],
    ['7', 'sensitive-data rules, masked in every explorer'], ['4', 'AI techniques: forecasting, anomalies, log patterns, RCA'], ['0', 'vendor agents: OpenTelemetry is the only integration']]
    .forEach(([n, l], i) => {
      const x = MX + (i % 3) * 4.1, y = 1.95 + Math.floor(i / 3) * 2.05;
      text(s, n, { x, y, w: 3.8, h: 0.95, fontSize: 54, bold: true, color: ['7FD8CF', 'FF7DBE', '9DB8FF'][i % 3] });
      text(s, l, { x, y: y + 1.0, w: 3.6, h: 0.7, fontSize: 15, color: 'C9D6EE' });
    });
  text(s, 'Product facts from the live platform at aiops.iohtechco.com; we baseline your detection and resolution times during the pilot.', { x: MX, y: 6.2, w: 11, h: 0.4, fontSize: 12, italic: true, color: 'A9B8D6' });
  s.addNotes('These are facts about the product as it runs today, not customer claims. Offer to measure the customer\'s own mean time to detect and resolve during the pilot and compare.');

  // 18 Where customers start
  s = L.addSlide(pres, 'CONTENT_LIGHT', 'Engagement', 'Where customers start', 'Proven starting points by industry');
  const ind = [
    ['LuSmartphone', 'magenta', 'Telco & digital', ['Self-care app and API latency SLOs', 'Payment and top-up failure detection', 'Capacity forecasts before campaigns', 'Partner API error budgets']],
    ['LuLandmark', 'blue', 'Banking & fintech', ['Transaction journey tracing', 'PII masked for support teams', 'Audit trail for regulators', 'Core and channel latency SLOs']],
    ['LuShoppingCart', 'teal', 'Retail & e-commerce', ['Checkout availability and latency', 'Synthetic checks on storefronts', 'Release impact via change events', 'Peak-season capacity forecasts']],
  ];
  for (let i = 0; i < 3; i++) {
    const x = MX + i * 4.1;
    card(s, x, 1.9, 3.9, 2.75);
    await iconCircle(s, ind[i][0], ind[i][1], x + 0.25, 2.12, 0.6);
    text(s, ind[i][2], { x: x + 1.0, y: 2.22, w: 2.8, h: 0.4, fontSize: 18, bold: true });
    text(s, ind[i][3].map((t, k) => ({ text: t, options: { bullet: true, breakLine: k < 3 } })), { x: x + 0.25, y: 3.0, w: 3.45, h: 2.1, fontSize: 14, color: '33415C', paraSpaceAfter: 8 });
  }
  callout(s, MX, 4.95, W - 2 * MX, 0.85, 'Reference estate', 'an order, inventory and payment system runs on the platform end to end, with injected failures, monitors, SLOs and AI analysis.');
  s.addNotes('Pick the column that matches the customer and tell the story end to end. The checkout estate is the reference the platform is demonstrated against every day.');

  // 19 How we engage
  s = L.addSlide(pres, 'CONTENT_LIGHT', 'Engagement', 'How we engage', 'From first conversation to production in 90 days');
  const ph = [
    ['Discover', 'Weeks 1–2', ['Pick 2–3 critical services', 'Agree SLOs and success criteria', 'Baseline detection and resolution times']],
    ['Pilot', 'Weeks 3–8', ['Instrument with OpenTelemetry', 'Monitors, SLOs and synthetic checks', 'AI root cause on real incidents']],
    ['Scale', 'Weeks 9–12', ['Onboard more services and teams', 'ChatOps and change tracking from CI/CD', 'Roadmap for the next quarter']],
  ];
  ph.forEach(([t, wk, items], i) => {
    const x = MX + i * 4.15, w = 3.75;
    s.addShape('roundRect', { x, y: 1.9, w, h: 0.7, rectRadius: 0.08, fill: { color: [H.blue, H.teal, H.magenta][i] }, line: { color: H.white, width: 0 } });
    text(s, [{ text: t + '  ', options: { bold: true, fontSize: 17 } }, { text: wk, options: { fontSize: 13 } }], { x: x + 0.25, y: 1.9, w: w - 0.4, h: 0.7, color: H.white, valign: 'middle' });
    card(s, x, 2.75, w, 2.1);
    text(s, items.map((it, k) => ({ text: it, options: { bullet: true, breakLine: k < 2 } })), { x: x + 0.25, y: 2.95, w: w - 0.45, h: 2.1, fontSize: 14, color: '33415C', paraSpaceAfter: 10 });
    if (i < 2) text(s, '→', { x: x + w + 0.03, y: 1.95, w: 0.35, h: 0.6, fontSize: 20, color: H.muted, align: 'center' });
  });
  callout(s, MX, 5.2, W - 2 * MX, 0.85, 'Deployment options', 'Indosat-hosted managed service  ·  your data centre  ·  private cloud');
  s.addNotes('Propose the 90-day path. The baseline in the first two weeks gives a measurable starting point; the pilot proves value on a few services; scale-out follows.');

  // 20 Close
  s = pres.addSlide({ masterName: 'COVER', sectionTitle: 'Engagement' });
  s.addShape('roundRect', { x: MX, y: 0.55, w: 2.75, h: 1.05, rectRadius: 0.12, fill: { color: H.white }, line: { color: H.white, width: 0 } });
  s.addImage({ path: path.join(__dirname, '..', 'assets', 'sahabat-ops.png'), x: MX + 0.2, y: 0.55 + (1.05 - 2.35 * 328 / 1434) / 2, w: 2.35, h: 2.35 * 328 / 1434, altText: 'Sahabat Ops logo' });
  text(s, 'Let\'s find your first incident together', { x: MX, y: 1.95, w: 6.2, h: 1.4, fontSize: 36, bold: true, color: H.white });
  text(s, 'A two-week, no-obligation pilot on your own services, with a reliability baseline you keep', { x: MX, y: 3.35, w: 6.0, h: 0.8, fontSize: 16, color: 'C9D6EE' });
  [['Workshop: pick services and SLOs'], ['Point OpenTelemetry at Sahabat Ops'], ['Review incidents, RCA and the plan']].forEach(([t], i) => {
    numBadge(s, i + 1, MX, 4.35 + i * 0.55, ['teal', 'magenta', 'blue'][i], 0.38);
    text(s, t, { x: MX + 0.55, y: 4.35 + i * 0.55, w: 5.5, h: 0.38, fontSize: 15, color: H.white, valign: 'middle' });
  });
  s.addShape('roundRect', { x: MX, y: 6.15, w: 1.9, h: 0.9, rectRadius: 0.12, fill: { color: H.white }, line: { color: H.white, width: 0 } });
  s.addImage({ path: path.join(__dirname, '..', 'assets', 'indosat-business.png'), x: MX + 0.17, y: 6.15 + (0.9 - 1.56 * 805 / 2306) / 2, w: 1.56, h: 1.56 * 805 / 2306, altText: 'Indosat Business logo' });
  frame(s, 'diagnostic-graph.jpg', 7.05, 1.55, 5.7, 'AI Insights › Diagnostic', { dark: true, alt: 'Live service dependency graph' });
  s.addNotes('Close with a concrete, low-risk next step: the two-week pilot. Agree a workshop date before leaving the room.');

  await pres.writeFile({ fileName: OUT });
  await applyTheme(OUT, L.THEME);
  console.log('wrote', OUT);
})().catch(e => { console.error(e); process.exit(1); });

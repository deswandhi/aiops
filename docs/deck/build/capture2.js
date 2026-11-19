// Interactive live captures: AI analyses run, trace waterfall, incident RCA, metric chart, chat answer.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const BASE = 'https://aiops.iohtechco.com';
const OUT = process.argv[2];
const ONLY = process.argv[3] ? process.argv[3].split(',') : null;
const env = Object.fromEntries(fs.readFileSync(require('path').join(__dirname, '..', '..', '..', '.env'), 'utf8').split('\n')
  .filter(l => /^[A-Z_]+=/.test(l)).map(l => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1).replace(/^['"]|['"]$/g, '')]; }));

const nav = async (page, label) => {
  await page.getByRole('button', { name: label, exact: true }).first().click();
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.waitForTimeout(3000);
};
const clickAll = async (page, names, wait) => {
  for (const n of names) {
    const b = page.getByRole('button', { name: n, exact: true });
    const c = await b.count();
    for (let i = 0; i < c; i++) await b.nth(i).click().catch(e => console.log('miss', n, e.message.split('\n')[0]));
  }
  await page.waitForTimeout(wait);
  await page.waitForLoadState('networkidle', { timeout: 120000 }).catch(() => {});
};
const scrollTo = async (page, text) => {
  await page.getByText(text, { exact: false }).first().scrollIntoViewIfNeeded().catch(() => {});
  await page.waitForTimeout(800);
};

const STEPS = {
  async trace(page, shot) {
    await nav(page, 'Traces');
    await page.locator('tr', { hasText: 'FAILED' }).first().click();
    await page.waitForTimeout(5000);
    await shot('trace-detail');
  },
  async incident(page, shot) {
    await nav(page, 'Incidents');
    await page.locator('tr', { hasText: 'Payment error rate' }).first().click();
    await page.waitForTimeout(3000);
    await clickAll(page, ['Analyse', 'Re-run analysis'], 30000);
    await shot('incident-rca');
  },
  async metrics(page, shot) {
    await nav(page, 'Metrics');
    await page.getByRole('button', { name: /orders_total/ }).first().click();
    await page.waitForTimeout(5000);
    await shot('metrics-chart');
  },
  async predictive(page, shot) {
    await nav(page, 'Predictive');
    await clickAll(page, ['Run forecast'], 60000);
    await scrollTo(page, 'Memory Availability Forecast');
    await shot('predictive-run');
  },
  async detective(page, shot) {
    await nav(page, 'Detective');
    await clickAll(page, ['Run detection', 'Analyse logs', 'Analyse traces'], 40000);
    await shot('detective-run');
    await scrollTo(page, 'Log Pattern Clustering');
    await shot('detective-logs');
  },
  async diagnostic(page, shot) {
    await nav(page, 'Diagnostic');
    await clickAll(page, ['Build graph'], 15000);
    await shot('diagnostic-graph');
    await clickAll(page, ['Generate summary', 'Correlate'], 45000);
    await scrollTo(page, 'AI Incident Summarization');
    await shot('diagnostic-summary');
  },
  async chat(page, shot) {
    await nav(page, 'AIOps Chat');
    const box = page.getByPlaceholder(/Ask anything/);
    await box.fill('Which service had the most errors in the last hour?');
    await box.press('Enter');
    await page.waitForTimeout(30000);
    await shot('chat-answer');
  },
};

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 960 }, deviceScaleFactor: 1.5, colorScheme: 'light' });
  const page = await ctx.newPage();
  const r = await page.request.post(BASE + '/api/auth/login', {
    data: { username: env.PORTAL_USERNAME, password: env.PORTAL_PASSWORD }, headers: { Origin: BASE },
  });
  console.log('login', r.status());
  await page.goto(BASE + '/', { waitUntil: 'networkidle' });
  for (const [name, fn] of Object.entries(STEPS)) {
    if (ONLY && !ONLY.includes(name)) continue;
    try {
      await fn(page, async n => { await page.screenshot({ path: path.join(OUT, n + '.png') }); console.log('shot', n); });
    } catch (e) { console.log('FAIL', name, e.message.split('\n')[0]); }
  }
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });

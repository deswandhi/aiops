// Live capture of https://aiops.iohtechco.com/ — signs in with the admin account from .env.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const BASE = 'https://aiops.iohtechco.com';
const OUT = process.argv[2];
const ONLY = process.argv[3] ? process.argv[3].split(',') : null;
const env = Object.fromEntries(fs.readFileSync(require('path').join(__dirname, '..', '..', '..', '.env'), 'utf8').split('\n')
  .filter(l => /^[A-Z_]+=/.test(l)).map(l => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1).replace(/^['"]|['"]$/g, '')]; }));

const PAGES = [
  ['overview', 'Command Center'], ['apm', 'Services (APM)'], ['traces', 'Traces'], ['logs', 'Logs'],
  ['metrics', 'Metrics'], ['infra', 'Infrastructure'], ['synthetics', 'Synthetics'],
  ['predictive', 'Predictive'], ['detective', 'Detective'], ['diagnostic', 'Diagnostic'], ['chatbot', 'AIOps Chat'],
  ['incidents', 'Incidents'], ['monitors', 'Monitors'], ['slos', 'SLOs'], ['events', 'Events'],
  ['security', 'Security'], ['usage', 'Data Usage'],
];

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
  for (const [id, label] of PAGES) {
    if (ONLY && !ONLY.includes(id)) continue;
    await page.getByRole('button', { name: label, exact: true }).first().click();
    await page.waitForLoadState('networkidle').catch(() => {});
    await page.waitForTimeout(id === 'predictive' || id === 'detective' || id === 'diagnostic' ? 15000 : 5000);
    await page.screenshot({ path: path.join(OUT, id + '.png') });
    console.log('shot', id);
  }
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });

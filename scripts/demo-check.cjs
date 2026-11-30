// Demo readiness check: signs in, opens every page, waits for its data, saves a
// screenshot, and reports visible errors, empty states and browser errors.
//   NODE_PATH=<playwright node_modules> TANDO_SMOKE_CREDENTIALS=<json> \
//   SCREENSHOT_DIR=<dir> [CHROMIUM_PATH=...] [BASE_URL=...] node scripts/demo-check.cjs
const {chromium} = require('playwright');
const fs = require('fs');
const PAGES = ['Command Center', 'Services (APM)', 'Traces', 'Logs', 'Metrics', 'Infrastructure', 'Synthetics',
  'Insights Feed', 'Forecasts', 'Anomaly Explorer', 'Root Cause Analysis', 'Tando Assistant', 'Incidents', 'Monitors', 'SLOs', 'Events', 'Security', 'Data Usage'];
const BAD = /(internal server error|failed to (load|fetch)|something went wrong|no data|no .* found|error:|unavailable|timed? ?out|NaN|undefined)/i;

(async () => {
  const base = process.env.BASE_URL || 'https://tando.iohtechco.com';
  const dir = process.env.SCREENSHOT_DIR || '/tmp';
  const creds = JSON.parse(fs.readFileSync(process.env.TANDO_SMOKE_CREDENTIALS, 'utf8'));
  const browser = await chromium.launch({headless: true, args: ['--no-sandbox'], executablePath: process.env.CHROMIUM_PATH || undefined});
  let problems = 0;
  try {
    const page = await (await browser.newContext({viewport: {width: 1440, height: 900}})).newPage();
    const consoleErrors = [], failedApi = [];
    page.on('pageerror', e => consoleErrors.push(e.message));
    page.on('console', m => m.type() === 'error' && consoleErrors.push(m.text()));
    page.on('response', r => r.url().includes('/api/') && r.status() >= 400 && failedApi.push(`${r.status()} ${new URL(r.url()).pathname}`));
    await page.goto(base + '/login');
    await page.getByLabel('Username', {exact: true}).fill(creds.username);
    await page.getByLabel('Password', {exact: true}).fill(creds.password);
    await page.getByRole('button', {name: /Sign in/}).click();
    await page.getByRole('button', {name: 'Command Center', exact: true}).waitFor();
    for (const [i, label] of PAGES.entries()) {
      consoleErrors.length = 0; failedApi.length = 0;
      const started = Date.now();
      await page.getByRole('button', {name: label, exact: true}).first().click();
      // Pages poll, so never reach network idle: give each a fixed settle time.
      await page.waitForTimeout(Number(process.env.SETTLE_MS || 8000));
      const ms = Date.now() - started;
      const main = await page.locator('main').first().innerText().catch(async () => page.locator('body').innerText());
      const flagged = main.split('\n').map(s => s.trim()).filter(s => s && s.length < 200 && BAD.test(s));
      const file = `${dir}/${String(i + 1).padStart(2, '0')}-${label.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.png`;
      await page.screenshot({path: file, fullPage: true});
      const issues = [...new Set(flagged)].map(s => 'text: ' + s)
        .concat([...new Set(failedApi)].map(s => 'api: ' + s), [...new Set(consoleErrors)].slice(0, 3).map(s => 'console: ' + s.slice(0, 160)));
      problems += issues.length;
      console.log(`${issues.length ? 'WARN' : 'PASS'} ${label} (${(ms / 1000).toFixed(1)}s)${issues.map(s => '\n     ' + s).join('')}`);
    }
  } finally { await browser.close(); }
  console.log(problems ? `${problems} issue(s) to review` : 'all pages clean');
  process.exit(problems ? 1 : 0);
})().catch(e => { console.error(e.message); process.exit(2); });

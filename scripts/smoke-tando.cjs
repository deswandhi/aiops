// Run with NODE_PATH pointing to Playwright and TANDO_SMOKE_CREDENTIALS to a private JSON file.
const {chromium}=require('playwright');
const fs=require('fs');
(async()=>{
 const base=process.env.BASE_URL||'https://tando.iohtechco.com';
 const creds=JSON.parse(fs.readFileSync(process.env.TANDO_SMOKE_CREDENTIALS,'utf8'));
 const browser=await chromium.launch({headless:true,args:['--no-sandbox'],executablePath:process.env.CHROMIUM_PATH||undefined});
 try {
 const context=await browser.newContext();const page=await context.newPage();const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(base+'/login');await page.getByLabel('Username',{exact:true}).fill(creds.username);await page.getByLabel('Password',{exact:true}).fill(creds.password);
 await page.getByRole('button',{name:/Sign in/}).click();await page.getByRole('button',{name:'Command Center',exact:true}).waitFor();console.log('PASS login UI');
 const apiFailures=[];
 await Promise.all(['/api/auth/session','/api/health','/api/apm/services','/api/explorer/logs','/api/explorer/traces','/api/explorer/metrics/names','/api/infra/hosts','/api/monitors','/api/incidents','/api/events','/api/slos','/api/synthetics','/api/usage'].map(async route=>{
 try { const r=await context.request.get(base+route,{timeout:20000}); if(!r.ok()){apiFailures.push(route+' '+r.status());console.log('FAIL',route,r.status());}else { const data=await r.json(); if(route==='/api/health' && data.clickhouse!=='ok'){apiFailures.push('ClickHouse unavailable');console.log('FAIL ClickHouse health');}else console.log('PASS',route,r.status()); } }catch(e){apiFailures.push(route+' timeout/error');console.log('FAIL',route,'timeout/error');}
 }));
 for(const label of ['Command Center','Services (APM)','Traces','Logs','Metrics','Infrastructure','Synthetics','Insights Feed','Forecasts','Anomaly Explorer','Root Cause Analysis','Tando Assistant','Incidents','Monitors','SLOs','Events','Security','Data Usage']){
 await page.getByRole('button',{name:label,exact:true}).first().click();await page.waitForTimeout(450);
 if((await page.locator('body').innerText()).includes('Sahabat Ops'))throw Error('old brand '+label);
 console.log('PASS navigation',label);
 }
 await page.getByRole('button',{name:'Command Center',exact:true}).click();
 for(const width of [1440,390]){
 await page.setViewportSize({width,height:900});await page.waitForTimeout(300);
 if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth))throw Error('Dashboard overflow '+width);
 await page.screenshot({path:`${process.env.SCREENSHOT_DIR||'/tmp'}/tando-${width}-dashboard.png`});console.log('PASS dashboard viewport',width);
 }
 await page.getByRole('button',{name:'Sign out',exact:true}).click();await page.getByLabel('Username',{exact:true}).waitFor();
 if((await context.request.get(base+'/api/monitors')).status()!==401)throw Error('Logout did not revoke session');console.log('PASS logout and API protection');
 if(errors.length)throw Error(errors.join('\n'));
 if(apiFailures.length)throw Error('API failures: '+apiFailures.join(', '));
 }finally {await browser.close();}
})().catch(e=>{console.error(e.message);process.exit(1)});

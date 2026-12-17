import { createRequire } from 'module';
const require = createRequire('C:/Users/Owner/Desktop/Zach Shirley/02 Projects/Amnesia Chess/package.json');
const { chromium } = require('playwright');
const SP = 'C:/Users/Owner/AppData/Local/Temp/claude/s/731640011789/scratchpad';
const URL = process.argv[2] || 'http://127.0.0.1:5877/';
const browser = await chromium.launch({ args: ['--mute-audio'] });
const ctx = await browser.newContext({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(e.message));
await page.goto(URL); await page.evaluate(() => localStorage.clear()); await page.reload();
await page.tap('#bPlay');
// grow a bit, then save with a savedAt 3 hours ago
await page.evaluate(() => { for (let k = 0; k < 30 * 240; k++) __ant.A.step(__ant.s); __ant.save(); const d = JSON.parse(localStorage.getItem('ant-colony:save')); d.savedAt -= 3 * 3600 * 1000; localStorage.setItem('ant-colony:save', JSON.stringify(d)); window.__antNoSave = true; });
const pre = await page.evaluate(() => ({ n: __ant.s.n, food: Math.round(__ant.s.food), inc: (__ant.s.incomeEMA * 60).toFixed(1) }));
await page.reload(); await page.tap('#bPlay'); await page.waitForTimeout(300);
const away = await page.textContent('#sheetBody');
await page.screenshot({ path: `${SP}/scen-away.png` });
await page.tap('#bAway');
// flood: dig a deep chamber, then force heavy rain
await page.evaluate(() => { const s = __ant.s, A = __ant.A; s.rain = { t: 5, dur: 60, inten: 3 }; s.waterVol = 30; s.season = 2; });
await page.evaluate(() => { for (let k = 0; k < 30 * 8; k++) __ant.A.step(__ant.s); });
await page.waitForTimeout(300);
await page.screenshot({ path: `${SP}/scen-flood.png` });
const flood = await page.evaluate(() => ({ floodN: __ant.s.floodN, zf: __ant.s.zoneFlood }));
// spider + raid on the surface
await page.evaluate(() => { const s = __ant.s; s.rain = null; s.waterVol = 0; s.time = 150 * 5 + 20; s.nextSpider = 0; s.nextRaid = s.time + 1; s.n >= 20; });
await page.evaluate(() => { for (let k = 0; k < 30 * 12; k++) __ant.A.step(__ant.s); __ant.cam.z = 2.2; __ant.cam.y = 250; });
await page.waitForTimeout(300);
await page.screenshot({ path: `${SP}/scen-threat.png` });
const threat = await page.evaluate(() => __ant.s.enemies.map(e => e.k).join(','));
console.log(JSON.stringify({ pre, away: away.replace(/\s+/g, ' ').slice(0, 200), flood, threat, errs }));
await browser.close();

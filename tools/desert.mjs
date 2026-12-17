// desert check: start a desert colony from the start screen, play a minute, check biome, scorpion, texts, screenshots
import { createRequire } from 'module';
const require = createRequire('C:/Users/Owner/Desktop/Zach Shirley/02 Projects/Amnesia Chess/package.json');
const { chromium } = require('playwright');
const SP = 'C:/Users/Owner/AppData/Local/Temp/claude/s/731640011789/scratchpad';
const browser = await chromium.launch({ args: ['--mute-audio'] });
const ctx = await browser.newContext({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
await page.goto(process.env.URL || 'http://127.0.0.1:5877/');
await page.evaluate(() => { window.__antNoSave = 1; localStorage.clear(); }); await page.reload();
await page.tap('#bDesert'); await page.waitForTimeout(3000);
await page.screenshot({ path: `${SP}/desert-start.png` });
const r = await page.evaluate(() => {
  const s = __ant.s, A = __ant.A;
  for (let k = 0; k < 30 * 200; k++) A.step(s); // into summer
  s.nextSpider = 0; s.n = Math.max(s.n, 25);
  for (let k = 0; k < 30 * 3; k++) A.step(s);
  const sc = s.enemies.find(e => e.k === 0);
  if (sc) { __ant.cam.x = sc.x * 10; __ant.cam.y = sc.y * 10; __ant.cam.z = 5; }
  __ant.openPanel('shop');
  return { biome: s.biome, season: s.season, scorp: !!sc, shop: document.getElementById('sheet').textContent.slice(0, 300) };
});
await page.waitForTimeout(500);
await page.screenshot({ path: `${SP}/desert-shop.png` });
await page.evaluate(() => document.querySelector('#sheet .x, #sheet [data-close], #bClose')?.click());
await page.keyboard.press('Escape');
await page.waitForTimeout(600);
await page.screenshot({ path: `${SP}/desert-scorp.png` });
const goal = await page.textContent('#goalText');
const toasts = await page.textContent('#toasts');
// pinch zoom: two-finger touch via CDP
await page.evaluate(() => { __ant.cam.x = 480; __ant.cam.y = 420; __ant.cam.z = 2.5; __ant.setTool('dig'); });
const mk0 = await page.evaluate(() => __ant.s.mark.reduce((a, b) => a + b, 0));
const cdp = await ctx.newCDPSession(page);
const z0 = await page.evaluate(() => __ant.cam.z);
const pts = (d) => [{ x: 187 - d, y: 400, id: 1 }, { x: 187 + d, y: 400, id: 2 }];
await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts(30) });
for (let d = 30; d <= 120; d += 10) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pts(d) });
await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
const z1 = await page.evaluate(() => __ant.cam.z);
await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts(120) });
for (let d = 120; d >= 30; d -= 10) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pts(d) });
await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
const z2 = await page.evaluate(() => __ant.cam.z);
const dug = await page.evaluate(() => __ant.s.mark.reduce((a, b) => a + b, 0)) - mk0;
console.log(JSON.stringify({ ...r, goal, toasts, pinch: { z0, z1, z2 }, marksAddedByPinch: dug, errs }));
await browser.close();

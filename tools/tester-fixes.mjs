// checks for the tester's findings: plan a tunnel while paused, and a Shop tap at 4x speed lands
import { createRequire } from 'module';
const require = createRequire('C:/Users/Owner/Desktop/Zach Shirley/02 Projects/Amnesia Chess/package.json');
const { chromium } = require('playwright');
const browser = await chromium.launch({ args: ['--mute-audio'] });
const ctx = await browser.newContext({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
await page.goto(process.env.URL || 'http://127.0.0.1:5877/');
await page.evaluate(() => { window.__antNoSave = 1; localStorage.clear(); }); await page.reload();
await page.tap('#bPlay'); await page.waitForTimeout(800);
// paused planning
await page.tap('#bPause'); await page.waitForTimeout(200);
await page.tap('[data-tool=dig]');
const toS = (cx, cy) => page.evaluate(([cx, cy]) => { const c = __ant.cam; return [((cx + 0.5) * 10 - c.x) * c.z + innerWidth / 2, ((cy + 0.5) * 10 - c.y) * c.z + innerHeight / 2]; }, [cx, cy]);
const m0 = await page.evaluate(() => __ant.s.mark.reduce((a, b) => a + b, 0));
const [x0, y0] = await toS(49, 44), [x1, y1] = await toS(54, 44);
await page.mouse.move(x0, y0); await page.mouse.down(); for (let k = 1; k <= 8; k++) await page.mouse.move(x0 + (x1 - x0) * k / 8, y0); await page.mouse.up();
const m1 = await page.evaluate(() => __ant.s.mark.reduce((a, b) => a + b, 0));
const stillPaused = await page.evaluate(() => !document.getElementById('pauseOv').classList.contains('hidden'));
await page.tap('#bResume');
// shop tap at 4x
await page.tap('#bSpeed'); await page.tap('#bSpeed');
await page.evaluate(() => { __ant.s.food = __ant.s.storeCap; });
await page.tap('[data-panel=shop]'); await page.waitForTimeout(700);
const lv0 = await page.evaluate(() => JSON.stringify(__ant.s.up));
let bought = 0;
for (let k = 0; k < 5; k++) { await page.evaluate(() => { __ant.s.food = __ant.s.storeCap; }); await page.waitForTimeout(300); const b = page.locator('[data-up]:not([disabled])').first(); if (await b.count()) { await b.tap({ timeout: 1500 }).then(() => bought++, () => {}); } }
const lv1 = await page.evaluate(() => JSON.stringify(__ant.s.up));
console.log(JSON.stringify({ marksWhilePaused: m1 - m0, stillPaused, speed: await page.textContent('#bSpeed'), shopTaps: bought, upgradesChanged: lv0 !== lv1, errs }));
await browser.close();

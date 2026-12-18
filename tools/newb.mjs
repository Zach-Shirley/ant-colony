// v1.13 check: a newcomer taps a Food Store away from the nest; a tunnel is planned to it and both get dug. Muted.
import { createRequire } from 'module';
const require = createRequire('C:/Users/Owner/Desktop/Zach Shirley/02 Projects/Amnesia Chess/package.json');
const { chromium } = require('playwright');
const SP = 'C:/Users/Owner/AppData/Local/Temp/claude/s/731640011789/scratchpad';
const URL = process.env.URL || 'http://127.0.0.1:5877/';
const browser = await chromium.launch({ args: ['--mute-audio'] });
const ctx = await browser.newContext({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
await page.goto(URL); await page.evaluate(() => { localStorage.clear(); window.__antNoSave = 1; }); await page.reload();
await page.evaluate(() => { window.__antNoSave = 1; });
await page.tap('#bPlay'); await page.waitForTimeout(1500);
await page.evaluate(() => document.getElementById('bAway')?.click());
await page.tap('#tools [data-tool=chamber]'); await page.waitForTimeout(300);
await page.tap('#chamberPick [data-z="3"]'); await page.waitForTimeout(300);
// newcomer taps open soil low-left of the screen, away from the shaft
await page.touchscreen.tap(110, 1300 / 2 + 40);
await page.waitForTimeout(700);
await page.screenshot({ path: `${SP}/newb-1.png` });
const st = await page.evaluate(() => ({ unc: __ant.s.unconnected, marked: __ant.s.markedCount, frontier: __ant.s.frontier, toasts: [...document.querySelectorAll('#toasts .toast')].map(t => t.textContent), hint: document.getElementById('hint').textContent }));
await page.evaluate(() => { for (let i = 0; i < 30 * 40; i++) __ant.A.step(__ant.s); });
await page.waitForTimeout(500);
await page.screenshot({ path: `${SP}/newb-2.png` });
const st2 = await page.evaluate(() => ({ unc: __ant.s.unconnected, marked: __ant.s.markedCount, store: __ant.s.zoneDug[3] }));
console.log(JSON.stringify({ st, st2, errs }));
await browser.close();

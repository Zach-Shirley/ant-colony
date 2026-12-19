// real-time 4x play for 150 s of wall time; log every toast shown with the sim season/time at that moment
import { createRequire } from 'module';
const require = createRequire('C:/Users/Owner/Desktop/Zach Shirley/02 Projects/Amnesia Chess/package.json');
const { chromium } = require('playwright');
const browser = await chromium.launch({ args: ['--mute-audio'] });
const page = await (await browser.newContext({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true })).newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
await page.goto(process.env.URL || 'http://127.0.0.1:5877/'); await page.evaluate(() => localStorage.clear()); await page.reload(); await page.evaluate(() => { window.__antNoSave = 1; });
await page.tap('#bPlay'); await page.waitForTimeout(800);
await page.tap('#bSpeed'); await page.tap('#bSpeed');
await page.evaluate(() => { const A = __ant.A, s = __ant.s; A.placeChamber(s, 37, A.SURF + 8, 3); A.placeChamber(s, 59, A.SURF + 8, 2); A.recompute(s);
  window.__seen = []; new MutationObserver(m => { for (const r of m) for (const n of r.addedNodes) __seen.push([Math.round(__ant.s.time), __ant.A.SEASONS[__ant.s.season], n.textContent]); }).observe(document.getElementById('toasts'), { childList: true }); });
await page.waitForTimeout(150000);
const seen = await page.evaluate(() => __seen);
for (const r of seen) console.log(r.join(' | '));
console.log('speed', await page.textContent('#bSpeed'), 'errs', JSON.stringify(errs));
await browser.close();

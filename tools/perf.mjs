// Stress test: N ants, measure sim step time and frame time at phone size with 4x CPU throttle.
import { createRequire } from 'module';
const require = createRequire('C:/Users/Owner/Desktop/Zach Shirley/02 Projects/Amnesia Chess/package.json');
const { chromium } = require('playwright');
const N = +process.argv[2] || 800;
const browser = await chromium.launch({ args: ['--mute-audio'] });
const ctx = await browser.newContext({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
const page = await ctx.newPage();
await page.goto('http://127.0.0.1:5877/');
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.click('#bPlay');
await page.evaluate((N) => {
  const s = __ant.s, A = __ant.A;
  // big nest so they have room
  for (let y = 45; y < 80; y++) for (let x = 36; x < 62; x++) if (A.diggable(s, y * A.W + x)) { s.cell[y * A.W + x] = A.TUN; s.zone[y * A.W + x] = y % 6 < 3 ? 3 : 2; }
  s.dirty = true; A.recompute(s); s.food = s.storeCap;
  for (let k = 0; k < 4; k++) A.buyArea && (s.unlocked[k] = true);
  s.dirty = true;
  for (let i = s.n; i < N; i++) { const j = A.create ? null : null; }
  while (s.n < N) { const r = s.n % 5 === 0 ? 2 : s.n % 7 === 0 ? 1 : 0; s.n++; const i = s.n - 1; s.ax[i] = s.apx[i] = 48.5; s.ay[i] = s.apy[i] = 50.5; s.role[i] = r; s.st[i] = 1; s.under[i] = 1; s.hp[i] = 5; s.tx[i] = -1; s.aa[i] = 0; }
  for (let k = 0; k < 30 * 40; k++) A.step(s);
}, N);
await page.waitForTimeout(3000); // let lazy terrain tiles finish painting
const cdp = await ctx.newCDPSession(page);
await cdp.send('Emulation.setCPUThrottlingRate', { rate: +process.argv[3] || 1 });
const r = await page.evaluate(async () => {
  const s = __ant.s, A = __ant.A;
  const t0 = performance.now(); for (let k = 0; k < 60; k++) A.step(s); const stepMs = (performance.now() - t0) / 60;
  const frames = []; let last = performance.now();
  await new Promise(res => { let n = 0; function f(t) { frames.push(t - last); last = t; if (++n < 120) requestAnimationFrame(f); else res(); } requestAnimationFrame(f); });
  frames.sort((a, b) => a - b);
  const rt = () => { const r0 = performance.now(); for (let k = 0; k < 20; k++) __ant.render(1); return +((performance.now() - r0) / 20).toFixed(2); };
  const renderMs = rt(); const parts = {};
  for (const f of ['noPher', 'noAnts', 'noUnder']) { __ant.dbg[f] = true; parts[f] = rt(); __ant.dbg[f] = false; }
  __ant.dbg.noPher = __ant.dbg.noAnts = __ant.dbg.noUnder = true; parts.bare = rt();
  const surf = Array.from({ length: s.n }, (_, i) => s.under[i] ? 0 : 1).reduce((a, b) => a + b, 0);
  return { n: s.n, surf, stepMs: +stepMs.toFixed(2), renderMs, parts, p50: +frames[60].toFixed(1), p95: +frames[114].toFixed(1) };
});
console.log(JSON.stringify(r));
await browser.close();

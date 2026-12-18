// v1.10 check: a burrower survives a reload, plays out offline, and its run settles / gets packed (SAVEF = mid-game save). Muted.
import { createRequire } from 'module';
import fs from 'fs';
const require = createRequire('C:/Users/Owner/Desktop/Zach Shirley/02 Projects/Amnesia Chess/package.json');
const { chromium } = require('playwright');
const SP = 'C:/Users/Owner/AppData/Local/Temp/claude/s/731640011789/scratchpad';
const URL = process.env.URL || 'http://127.0.0.1:5877/';
const save = fs.readFileSync(process.env.SAVEF, 'utf8');
const browser = await chromium.launch({ args: ['--mute-audio'] });
const ctx = await browser.newContext({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
async function boot(sv) {
  await page.evaluate(sv => { window.__antNoSave = 1; localStorage.clear(); localStorage.setItem('ant-colony:save', sv); }, sv);
  await page.reload(); await page.evaluate(() => { window.__antNoSave = 1; });
  if (await page.isVisible('#bPlay')) await page.tap('#bPlay');
  await page.waitForTimeout(1000);
}
await page.goto(URL);
const fresh = JSON.parse(save); fresh.savedAt = Date.now();
await boot(JSON.stringify(fresh));
await page.evaluate(() => document.getElementById('bAway')?.click());
// force a mole into the nest, then save it
const sv = await page.evaluate(() => {
  const s = __ant.s, A = __ant.A; s.rival.alive = false;
  while (s.season !== 1) A.step(s);
  s.moleNext = s.time; A.step(s);
  for (let k = 0; k < 30 * 200 && s.mole && !(s.mole.reach && s.mole.inside > 4); k++) A.step(s);
  const d = A.serialize(s); return JSON.stringify(d);
});
const before = JSON.parse(sv).mole;
// 1. reload: the mole is still there, drawn, and fighting
await boot(sv);
await page.evaluate(() => document.getElementById('bAway')?.click());
const r1 = await page.evaluate(() => { const m = __ant.s.mole; if (!m) return null; __ant.cam.x = m.x * 10; __ant.cam.y = m.y * 10; __ant.cam.z = 3.5; return { hp: Math.round(m.hp), cx: m.cx, cy: m.cy, reach: m.reach, inside: m.inside }; });
await page.waitForTimeout(1500);
await page.screenshot({ path: `${SP}/runs-reload.png` });
const r1b = await page.evaluate(() => { const m = __ant.s.mole; return m ? { hp: Math.round(m.hp), inside: +m.inside.toFixed(1) } : 'gone'; });
// 2. let it end, then look at the run (crumbs) and pack half of it with Undo
const r2 = await page.evaluate(() => {
  const s = __ant.s, A = __ant.A; while (s.mole) A.step(s);
  const cells = []; for (let i = 0; i < A.N; i++) if (s.run[i]) cells.push(i);
  const c = cells[cells.length >> 1]; __ant.cam.x = (c % A.W) * 10; __ant.cam.y = ((c / A.W) | 0) * 10; __ant.cam.z = 2.5;
  return { runs: cells.length };
});
await page.waitForTimeout(800);
await page.screenshot({ path: `${SP}/runs-crumbs.png` });
// Undo tool: drag across the run on screen
await page.evaluate(() => __ant.setTool('erase'));
const pts = await page.evaluate(() => { const s = __ant.s, A = __ant.A, cv = document.querySelector('canvas'), r = cv.getBoundingClientRect(); const cam = __ant.cam; const out = []; for (let i = 0; i < A.N; i++) if (s.run[i]) { const wx = (i % A.W + 0.5) * 10, wy = (((i / A.W) | 0) + 0.5) * 10; const sx = r.left + r.width / 2 + (wx - cam.x) * cam.z, sy = r.top + r.height / 2 + (wy - cam.y) * cam.z; if (sx > 10 && sx < r.width - 10 && sy > 120 && sy < r.height - 140) out.push([sx, sy]); } return out; });
let packed = 0;
if (pts.length) {
  const cdp = await ctx.newCDPSession(page);
  const tp = p => ({ x: p[0], y: p[1], id: 1 });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [tp(pts[0])] });
  for (const p of pts.slice(1, 25)) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [tp(p)] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  packed = await page.evaluate(() => { let n = 0; for (let i = 0; i < __ant.A.N; i++) if (__ant.s.run[i] & 0x80) n++; return n; });
}
await page.waitForTimeout(600);
await page.screenshot({ path: `${SP}/runs-pack.png` });
const r3 = await page.evaluate(() => { const s = __ant.s, A = __ant.A; for (let k = 0; k < 30 * 900 && A.runLeft(s); k++) A.step(s); return { left: A.runLeft(s) }; });
// 3. offline: the saved mole plays out while away
const away = JSON.parse(sv); away.savedAt = Date.now() - 3600 * 1000;
await boot(JSON.stringify(away));
const sheet = await page.textContent('#sheetBody').catch(() => '');
await page.screenshot({ path: `${SP}/runs-away.png` });
const r4 = await page.evaluate(() => ({ mole: !!__ant.s.mole, runs: __ant.A.runLeft(__ant.s) }));
console.log(JSON.stringify({ before: { hp: before.hp, inside: before.inside }, reload: r1, after1500ms: r1b, ended: r2, packedByUndo: packed, settled: r3, away: r4, awayText: sheet.replace(/\s+/g, ' ').slice(0, 400), errs }, null, 1));
await browser.close();

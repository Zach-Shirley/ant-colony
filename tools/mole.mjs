// burrower check: load a mid-game save (SAVEF), force a mole, follow it in, screenshot approach / breach for each map's look
import { createRequire } from 'module';
import fs from 'fs';
const require = createRequire('C:/Users/Owner/Desktop/Zach Shirley/02 Projects/Amnesia Chess/package.json');
const { chromium } = require('playwright');
const SP = 'C:/Users/Owner/AppData/Local/Temp/claude/s/731640011789/scratchpad';
const save = fs.readFileSync(process.env.SAVEF, 'utf8');
const browser = await chromium.launch({ args: ['--mute-audio'] });
const ctx = await browser.newContext({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
await page.goto(process.env.URL || 'http://127.0.0.1:5877/');
await page.evaluate(sv => { window.__antNoSave = 1; localStorage.clear(); localStorage.setItem('ant-colony:save', sv); }, save);
await page.reload(); await page.evaluate(() => { window.__antNoSave = 1; });
if (await page.isVisible('#bPlay')) await page.tap('#bPlay');
await page.waitForTimeout(1200);
await page.evaluate(() => document.getElementById('awayOk')?.click());
await page.keyboard.press('Escape');
const r1 = await page.evaluate(() => {
  const s = __ant.s, A = __ant.A;
  while (s.season !== 1) A.step(s);
  s.moleNext = s.time; A.step(s);
  for (let k = 0; k < 30 * 20; k++) A.step(s);
  const m = s.mole; __ant.cam.x = m.x * 10; __ant.cam.y = m.y * 10; __ant.cam.z = 4;
  return { mole: !!m, x: m.cx, y: m.cy };
});
await page.waitForTimeout(800);
const toasts = await page.textContent('#toasts');
await page.screenshot({ path: `${SP}/mole-approach.png` });
const r2 = await page.evaluate(() => {
  const s = __ant.s, A = __ant.A;
  for (let k = 0; k < 30 * 120 && s.mole && !(s.mole.reach && s.mole.inside > 6); k++) A.step(s);
  const m = s.mole; if (m) { __ant.cam.x = m.x * 10; __ant.cam.y = m.y * 10; __ant.cam.z = 3.5; }
  return m ? { reach: m.reach, inside: m.inside, hp: Math.round(m.hp), mhp: m.mhp } : null;
});
await page.waitForTimeout(800);
await page.screenshot({ path: `${SP}/mole-fight.png` });
for (const b of ['desert', 'forest']) {
  await page.evaluate(b => { const s = __ant.s; s.biome = b; const m = s.mole; if (m) { __ant.cam.x = m.x * 10; __ant.cam.y = m.y * 10; __ant.cam.z = 5; } }, b);
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${SP}/mole-${b}.png` });
}
await page.evaluate(() => { __ant.s.biome = 'meadow'; });
const r3 = await page.evaluate(() => {
  const s = __ant.s, A = __ant.A; let t = 0;
  while (s.mole && t < 30 * 200) { A.step(s); t++; }
  return { done: !s.mole, secs: Math.round(t / 30), kills: s.stats.moleKills || 0, beaten: s.stats.molesBeaten || 0, ach: !!s.ach.mole };
});
console.log(JSON.stringify({ r1, toasts, r2, r3, errs }));
await browser.close();

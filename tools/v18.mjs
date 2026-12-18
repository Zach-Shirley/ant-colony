// v1.8 check: forest start, centipede, flood-risk overlay with the Tunnel tool, nest-full advice, menu toggle
import { createRequire } from 'module';
const require = createRequire('C:/Users/Owner/Desktop/Zach Shirley/02 Projects/Amnesia Chess/package.json');
const { chromium } = require('playwright');
const SP = 'C:/Users/Owner/AppData/Local/Temp/claude/s/731640011789/scratchpad';
const browser = await chromium.launch({ args: ['--mute-audio'] });
const ctx = await browser.newContext({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
await page.goto(process.env.URL || 'http://127.0.0.1:5877/');
await page.evaluate(() => { window.__antNoSave = 1; localStorage.clear(); }); await page.reload();
await page.screenshot({ path: `${SP}/v18-startcard.png` });
const btns = await page.evaluate(() => [...document.querySelectorAll('#start button')].filter(b => b.offsetParent).map(b => b.textContent));
await page.tap('#bForest'); await page.waitForTimeout(2500);
await page.screenshot({ path: `${SP}/v18-forest-start.png` });
// flood risk with the tunnel tool, looking at the nest
await page.evaluate(() => { const s = __ant.s; __ant.cam.x = 480; __ant.cam.y = 470; __ant.cam.z = 3; __ant.setTool('dig'); s.nextRain = 1e9; });
await page.waitForTimeout(500);
await page.screenshot({ path: `${SP}/v18-risk.png` });
const hint = await page.textContent('#hint');
// nest full advice: stop digging, cap housing
const adv = await page.evaluate(() => {
  const s = __ant.s, A = __ant.A;
  __ant.setTool('look');
  s.mark.fill(0); s.dirty = true;
  for (let k = 0; k < 30 * 20 && !s.advice; k++) { s.housing = s.n + s.brood.length; s.n = Math.max(s.n, 10); A.step(s); s.housing = s.n + s.brood.length; }
  return { advice: s.advice, fullT: s.fullT, ev: s.events.map(e => e.type) };
});
await page.waitForTimeout(400);
const goalAdv = await page.textContent('#goalText');
const goalCls = await page.getAttribute('#goal', 'class');
await page.screenshot({ path: `${SP}/v18-advice.png` });
// centipede in summer
const cen = await page.evaluate(() => {
  const s = __ant.s, A = __ant.A;
  for (let k = 0; k < 30 * 200; k++) A.step(s);
  s.nextSpider = 0; s.n = Math.max(s.n, 25);
  for (let k = 0; k < 30 * 3; k++) A.step(s);
  const c = s.enemies.find(e => e.k === 0);
  if (c) { __ant.cam.x = c.x * 10; __ant.cam.y = c.y * 10; __ant.cam.z = 5; }
  return { found: !!c, season: s.season, piles: s.piles.map(p => p.type).join(',') };
});
await page.waitForTimeout(700);
await page.screenshot({ path: `${SP}/v18-centipede.png` });
await page.evaluate(() => __ant.openPanel('colony'));
await page.waitForTimeout(300);
const riskRow = await page.evaluate(() => { const b = document.getElementById('bRisk'); if (!b) return null; const t0 = b.textContent; b.click(); return [t0, document.getElementById('bRisk').textContent, localStorage.getItem('ant-colony:risk')]; });
await page.evaluate(() => __ant.openPanel('shop'));
await page.waitForTimeout(300);
const shop = await page.evaluate(() => document.getElementById('sheet').textContent.match(/Fern Hollow|Fallen Oak|Mushroom Ring|Clover|Picnic/g));
console.log(JSON.stringify({ btns, biome: await page.evaluate(() => __ant.s.biome), hint, adv, goalAdv, goalCls, cen, riskRow, shop, errs }));
await browser.close();

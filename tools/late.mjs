import { createRequire } from 'module';
const require = createRequire('C:/Users/Owner/Desktop/Zach Shirley/02 Projects/Amnesia Chess/package.json');
const { chromium } = require('playwright');
const SP = 'C:/Users/Owner/AppData/Local/Temp/claude/s/731640011789/scratchpad';
const browser = await chromium.launch({ args: ['--mute-audio'] });
const ctx = await browser.newContext({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
await page.goto(process.env.URL || 'http://127.0.0.1:5877/'); await page.evaluate(() => localStorage.clear()); await page.reload();
await page.tap('#bPlay');
// late-game state: conquered, big colony, summer
await page.evaluate(() => {
  const s = __ant.s, A = __ant.A;
  for (let y = 45; y < 70; y++) for (let x = 36; x < 62; x++) if (A.diggable(s, y * A.W + x)) { s.cell[y * A.W + x] = A.TUN; s.zone[y * A.W + x] = y % 6 < 3 ? 3 : 2; s.changed.push(y * A.W + x); }
  s.unlocked = [true, true, true, true, true]; s.rival.alive = false; s.dirty = true; A.recompute(s);
  s.time = 150 * 4 * 6 + 160; s.nextRain = 1e9;
  while (s.n < 260) { const i = s.n++; s.ax[i] = s.apx[i] = 48.5; s.ay[i] = s.apy[i] = 50.5; s.role[i] = i % 4 === 0 ? 1 : 0; s.st[i] = 0; s.under[i] = 1; s.hp[i] = 5; s.tx[i] = -1; }
  s.food = s.storeCap; s.swarmNext = s.time + 14;
  for (let k = 0; k < 30 * 3; k++) A.step(s);
});
await page.waitForTimeout(600);
const sealVisible = await page.isVisible('#bSeal');
await page.tap('#bSeal');
const sealed = await page.evaluate(() => __ant.s.sealed);
await page.evaluate(() => { for (let k = 0; k < 30 * 16; k++) __ant.A.step(__ant.s); __ant.cam.y = 200; __ant.cam.x = 300; });
await page.waitForTimeout(400);
await page.screenshot({ path: `${SP}/late-swarm.png` });
await page.evaluate(() => { for (let k = 0; k < 30 * 110; k++) __ant.A.step(__ant.s); });
const after = await page.evaluate(() => ({ army: __ant.s.enemies.filter(e => e.k === 3).length, sealed: __ant.s.sealed, swarms: __ant.s.stats.swarms, kills: __ant.s.stats.armyKills, n: __ant.s.n, season: __ant.s.season }));
// flight: force spring
await page.evaluate(() => { const s = __ant.s; s.time = 150 * 4 * 8 + 10; s.food = s.storeCap; for (let k = 0; k < 30; k++) __ant.A.step(s); s.food = s.storeCap; });
await page.tap('[data-panel=colony]'); await page.waitForTimeout(400);
await page.screenshot({ path: `${SP}/late-colony.png` });
const flyOk = await page.isEnabled('#bFly');
await page.tap('#bFly'); await page.waitForTimeout(900);
await page.screenshot({ path: `${SP}/late-flight.png` });
const fl = await page.evaluate(() => ({ d: __ant.s.daughters, trib: __ant.A.tribute(__ant.s) }));
console.log(JSON.stringify({ sealVisible, sealed, after, flyOk, fl, errs }));
await browser.close();

// Foraging efficiency: fixed colony, no laying, measure food delivered per ant-minute and unfound piles.
const A = require('../src/sim.js');
const W = +process.argv[2] || 20, SC = +process.argv[3] || 4;
let tot = 0, piles = 0, runs = 0;
for (const seed of [3, 9, 27, 81]) {
  const s = A.create(seed);
  s.nextRain = 1e9; s.nextSpider = 1e9; s.nextRaid = 1e9; s.mix = [0, 0, 0]; s.reserve = 1;
  s.food = 0; s.storeCap = 1e9;
  for (let i = s.n; i < W + SC; i++) { /* add ants */ }
  while (s.n < W + SC) { const r = s.n < W ? 0 : 2; const i = s.n; s.n++; s.ax[i] = s.apx[i] = 48.5; s.ay[i] = s.apy[i] = 44.5; s.role[i] = r; s.st[i] = 0; s.under[i] = 1; s.hp[i] = 5; s.tx[i] = -1; s.at[i] = 0; }
  // count workers only already spawned: reset roles of first 8 to match
  for (let i = 0; i < s.n; i++) s.role[i] = i < W ? 0 : 2;
  s.queenOff = true;
  for (let k = 0; k < 30 * 60; k++) { A.step(s); s.events.length = 0; s.brood.length = 0; }
  const d0 = s.stats.delivered;
  for (let k = 0; k < 30 * 240; k++) { A.step(s); s.events.length = 0; s.brood.length = 0; s.time = Math.min(s.time, 200); }
  tot += (s.stats.delivered - d0) / 4; piles += s.piles.length; runs++;
}
console.log(`units/min=${(tot / runs).toFixed(1)} per ant/min=${(tot / runs / (W + SC)).toFixed(2)} piles left=${(piles / runs).toFixed(1)}`);

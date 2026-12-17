const A = require('../src/sim.js');
const s = A.create(3);
s.nextRain = 1e9; s.nextSpider = 1e9; s.nextRaid = 1e9; s.reserve = 1;
while (s.n < 24) { const i = s.n++; s.ax[i] = s.apx[i] = 48.5; s.ay[i] = s.apy[i] = 44.5; s.role[i] = i < 20 ? 0 : 2; s.st[i] = 0; s.under[i] = 1; s.hp[i] = 5; s.tx[i] = -1; }
const heat = new Float32Array(A.W * A.SURF);
const st = new Float32Array(9);
for (let k = 0; k < 30 * 200; k++) { A.step(s); s.events.length = 0; s.brood.length = 0; s.time = Math.min(s.time, 200);
  for (let i = 0; i < s.n; i++) { st[s.st[i]]++; if (!s.under[i]) heat[(s.ay[i] | 0) * A.W + (s.ax[i] | 0)]++; } }
const ch = ' .:-=+*#%@';
let mx = 0; for (const v of heat) mx = Math.max(mx, v);
for (let y = 0; y < A.SURF; y++) { let r = ''; for (let x = 32; x < 64; x++) { const v = heat[y * A.W + x]; r += ch[Math.min(9, Math.ceil(Math.sqrt(v / mx) * 9))]; } console.log(r); }
console.log('state share', Array.from(st).map(v => (v / 30 / 200 / 24 * 100).toFixed(0) + '%').join(' '), 'delivered', s.stats.delivered.toFixed(0));
console.log(s.piles.map(p => `${p.type}@${p.x|0},${p.y|0}:${p.amt|0}`).join(' '));

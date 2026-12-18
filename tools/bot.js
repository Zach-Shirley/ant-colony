// Simulated player: plans chambers, buys areas/upgrades, sets egg mix, attacks. Logs milestone times.
const A = require('../src/sim.js');
const { W, H, SURF, TUN } = A;
const seed = +process.argv[2] || 7, HOURS = +process.argv[3] || 3;
const s = A.create(seed, process.env.BIOME);
const log = [], t0 = Date.now();
log.push = l => { console.log(l); return 0; };   // print as it goes, so long runs can be read mid-way
let lastGoal = 0, chamberCount = 0, sumpYear = 0;
function free(i) { return s.cell[i] !== TUN && !s.mark[i]; }
function siteOK(cx, cy) {
  let ok = true;
  for (let dy = -2; dy <= 2 && ok; dy++) for (let dx = -5; dx <= 5 && ok; dx++) {
    const x = cx + dx, y = cy + dy; if (x < 0 || x >= W || y <= SURF + 1 || y >= H - 1) { ok = false; break; }
    const i = y * W + x; if (Math.abs(dy) <= 1 && Math.abs(dx) <= 4) { if (!A.diggable(s, i) || s.mark[i]) ok = false; } else if (s.cell[i] === TUN || s.mark[i]) ok = false;
  }
  return ok;
}
function connect(cx, cy) {
  // BFS through diggable or tunnel cells from chamber centre to nearest tunnel
  const prev = new Int32Array(W * H).fill(-2), q = [cy * W + cx]; prev[q[0]] = -1;
  for (let h = 0; h < q.length; h++) {
    const i = q[h];
    if (s.cell[i] === TUN && s.dEnt[i] >= 0) { let j = prev[i]; while (j >= 0) { A.markDig(s, j % W, (j / W) | 0, true); j = prev[j]; } return true; }
    const x = i % W;
    for (const j of [i - 1, i + 1, i - W, i + W]) {
      if (j < (SURF + 1) * W || j >= W * H || prev[j] !== -2) continue;
      if ((j === i - 1 && x === 0) || (j === i + 1 && x === W - 1)) continue;
      if (s.cell[j] === TUN || A.diggable(s, j)) { prev[j] = i; q.push(j); }
    }
  }
  return false;
}
function addChamber(z) {
  const cands = [];
  for (let y = SURF + 4; y < H - 3; y += 2) for (let x = 6; x < W - 6; x += 3) if (siteOK(x, y)) cands.push([x, y, Math.abs(x - 48) + Math.abs(y - SURF - 12) * 1.5]);
  cands.sort((a, b) => a[2] - b[2]);
  for (const [x, y] of cands.slice(0, 5)) { A.placeChamber(s, x, y, z); if (connect(x, y)) { chamberCount++; return true; } }
  return false;
}
function digSump() {
  let deep = 0, dx = 48; for (let i = SURF * W; i < W * H; i++) if (s.cell[i] === TUN && ((i / W) | 0) > deep) { deep = (i / W) | 0; dx = i % W; }
  for (let y = deep + 1; y < Math.min(H - 2, deep + 10); y++) if (!A.markDig(s, dx, y, true) && s.cell[y * W + dx] !== TUN) break;
}
const tally = {};
const ms = { pop25: 0, pop50: 0, pop100: 0, pop250: 0, pop500: 0, pop1000: 0 };
function decide() {
  if (A.canHoney(s) && s.food > A.honeyCost(s) * 4 && s.food > s.storeCap * 0.6) A.raiseHoneypot(s);
  const nextCost = [1, 2, 3].filter(k => !s.unlocked[k]).map(k => A.AREAS[k].cost)[0] || 3000;
  if (s.markedCount > 0 && !s.frontier) { s.mark.fill(0); s.dirty = true; }
  if (s.markedCount === 0) {
    let z = 0;
    if (s.zoneDug[A.Z_STORE] < 8) z = 3;
    else if (s.zoneDug[A.Z_NURS] < 8) z = 2;
    else if (s.unlocked[1] && s.zoneDug[A.Z_GARDEN] < 8 + chamberCount) z = 4;
    else if (s.storeCap < nextCost * 1.15) z = 3;
    else if (s.n + s.brood.length > s.housing - 12 || s.brood.length >= s.broodCap) z = s.broodCap < 4 + s.housing / 25 ? 2 : (chamberCount % 3 === 0 && s.unlocked[1] ? 4 : 2);
    if (z) addChamber(z);
    if (s.year > sumpYear && s.stats.dug > 60) { sumpYear = s.year; digSump(); }
  }
  for (let k = 1; k <= 3; k++) if (A.buyArea(s, k)) log.push(`${tm()} buy area ${A.AREAS[k].name}`);
  // upgrades, keep a winter reserve in autumn
  const reserve = s.season === 2 ? s.upkeep * 160 + 30 : 20;
  const ups = A.UPGRADES.filter(u => s.up[u.id] < u.max).map(u => [u, A.upCost(u, s.up[u.id])]).sort((a, b) => a[1] - b[1]);
  const wantArea = [1, 2, 3].find(k => !s.unlocked[k] && s.n >= A.AREAS[k].ants * 0.8);
  for (const [u, c] of ups) {
    if (wantArea && s.food - c < A.AREAS[wantArea].cost && c > 60) break;
    if (s.food - c > reserve) { A.buyUpgrade(s, u.id); }
    break;
  }
  if (s.year >= 2) s.mix = [60, 25, 15];
  if ((s.swarm || s.swarmWarned) && !s.sealed && s.roleCount[1] < (s.swarm ? s.swarm.size : 30) * 0.8) { A.setSealed(s, true); log.push(`${tm()} sealed vs swarm (soldiers ${s.roleCount[1]})`); }
  if (A.nuptialFlight(s)) log.push(`${tm()} nuptial flight -> ${s.daughters} daughters, tribute ${A.tribute(s).toFixed(0)}/min`);
  if (!s.rival.alive && s.unlocked[3] && s.n >= 200 && s.markedCount === 0 && s.storeCap < A.flightCost(s) * 1.1) addChamber(3);
  // save up for the next area once the colony is big enough
  const tgt = [1, 2, 3].find(k => !s.unlocked[k]);
  s.reserve = !tgt && !s.rival.alive && s.n >= 200 && s.n + s.brood.length >= s.housing - 10 ? Math.min(0.95, A.flightCost(s) / s.storeCap) : tgt && s.incomeEMA > s.upkeep * 1.3 && s.n >= A.AREAS[tgt].ants * 0.9 && A.AREAS[tgt].cost <= s.storeCap ? Math.min(0.95, A.AREAS[tgt].cost / s.storeCap + 0.05) : 0;
  if (s.rival.alive && !s.attack && s.roleCount[1] >= 40 && s.unlocked[2]) { A.startAttack(s); log.push(`${tm()} attack with ${s.roleCount[1]} soldiers`); }
}
function tm() { const t = s.time; return `${(t / 60).toFixed(1)}m`; }
const total = HOURS * 3600 * 30;
// AWAY=min:hours applies one offline absence at that minute of play (NOSELF=1 turns off self-dug stores)
const [awayMin, awayH] = process.env.AWAY ? process.env.AWAY.split(':').map(Number) : [-1, 0];
if (process.env.NOSELF) s._noSelf = 1;
if (process.env.SELFMAX) s._selfMax = +process.env.SELFMAX;
for (let k = 0; k < total; k++) {
  if (awayMin >= 0 && k === Math.round(awayMin * 60 * 30)) { const b = { n: s.n, food: s.food | 0 }; const r = A.offline(s, awayH * 3600); log.push(`${tm()} AWAY ${awayH}h: n ${b.n}->${s.n} food ${b.food}->${s.food | 0} dug ${r.dug} selfDug ${r.selfDug} house ${s.housing} cap ${s.storeCap}`); }
  A.step(s);
  if (k % 150 === 0) decide();
  if (k % 30 === 0) {
    for (const e of s.events) tally[e.type] = (tally[e.type] || 0) + 1;
    for (const e of s.events) if (['goal', 'ach', 'conquer', 'raidEnd', 'raidFail', 'swarmEnd', 'swarm', 'flight', 'kill'].includes(e.type)) log.push(`${tm()} ${e.msg}${e.type === 'goal' ? ' -> ' + A.GOALS[s.goal].text.slice(0, 40) : ''}`);
    s.events.length = 0; s.changed.length = 0;
    for (const p of [25, 50, 100, 250, 500, 1000]) if (!ms['pop' + p] && s.n >= p) ms['pop' + p] = tm();
  }
  if (k % (30 * (+process.env.SNAP || (HOURS < 0.5 ? 30 : 300))) === 0) log.push(`${tm()} Y${s.year} ${A.SEASONS[s.season]} n=${s.n} [${s.roleCount}] food=${s.food | 0}/${s.storeCap} house=${s.housing} brood=${s.brood.length}/${s.broodCap} income/min=${(s.incomeEMA * 60).toFixed(0)} born=${s.stats.born} died=${s.stats.died} del=${s.stats.delivered|0} upk/min=${(s.upkeep * 60).toFixed(1)} dug=${s.stats.dug} st=${Array.from(s.stCount).join('.')} piles=${s.piles.length} sp=${s.enemies.filter(e=>e.k===0).length} goal=${s.goal} ach=${Object.keys(s.ach).length} mk=${s.markedCount}/${s.unconnected}/${s.frontier?1:0} water=${(s.waterVol||0)|0} rain=${s.rain?1:0} pots=${s.honeypots} up=${Object.values(s.up).join('')}`);
}
log.push('tally: ' + JSON.stringify(tally) + ' starvedDied: ' + (s.stats.starved || 0));
log.push('moles: ' + JSON.stringify({ kills: s.stats.moleKills || 0, beaten: s.stats.molesBeaten || 0, ate: s.stats.moleAte || 0, food: Math.round(s.stats.moleFood || 0) }));

console.log('milestones', JSON.stringify(ms), 'peak', s.stats.peak, 'secs', (Date.now() - t0) / 1000);
if (process.env.SAVE) require('fs').writeFileSync(process.env.SAVE, JSON.stringify(A.serialize(s)));

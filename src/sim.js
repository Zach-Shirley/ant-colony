/* Ant Colony — simulation core. No DOM here so it also runs in node for balance sims. */
(function (G) {
  'use strict';
  const W = 96, SURF = 36, H = 96, N = W * H, NS = W * SURF;
  const GRASS = 0, SOIL = 1, CLAY = 2, ROCK = 3, TUN = 4, STONE = 5;
  const Z_NONE = 0, Z_QUEEN = 1, Z_NURS = 2, Z_STORE = 3, Z_GARDEN = 4;
  const R_W = 0, R_S = 1, R_SC = 2;
  const S_IDLE = 0, S_OUT = 1, S_SEARCH = 2, S_RETURN = 3, S_CARRYIN = 4, S_DIG = 5, S_HOME = 6, S_GUARD = 7, S_RAID = 8;
  const MAXA = 2600;
  const DT = 1 / 30;
  const SEASON_LEN = 150; // seconds per season, a year is 10 minutes
  const SEASONS = ['Spring', 'Summer', 'Autumn', 'Winter'];
  const ENTRANCE_X = 48;
  const MOUND = { x: 7.5, y: 27.5 };

  const AREAS = [
    { id: 'home', name: 'Home Meadow', x0: 32, x1: 64, cost: 0, ants: 0, food: { seed: 3, leaf: 2 }, piles: 5, size: [20, 40] },
    { id: 'clover', name: 'Clover Patch', x0: 64, x1: 80, cost: 150, ants: 20, food: { leaf: 4, seed: 2 }, piles: 4, size: [30, 55] },
    { id: 'log', name: 'Old Log', x0: 16, x1: 32, cost: 700, ants: 60, food: { berry: 3, leaf: 2, seed: 1 }, piles: 3, size: [40, 70] },
    { id: 'picnic', name: 'Picnic Blanket', x0: 80, x1: 96, cost: 2000, ants: 150, food: { crumb: 4, berry: 1 }, piles: 3, size: [60, 100] },
    { id: 'rival', name: 'Rival Hill', x0: 0, x1: 16, cost: -1, ants: 0, food: { seed: 3, berry: 2 }, piles: 3, size: [50, 90] },
  ];
  // second map: a desert. Same layout, different food, weather and hunter.
  const BIOMES = {
    meadow: { name: 'Meadow', areas: null, rainGap: 1, rainInt: 1, rainDur: 1, leafFall: true, hunter: 'spider', burrower: 'mole', hunterHp: 1, heat: 1, stones: 30, rocks: 34 },
    forest: {
      name: 'Forest floor', rainGap: 0.75, rainInt: 0.72, rainDur: 1.25, leafFall: true, leafRate: 1.8, hunter: 'centipede', burrower: 'shrew', hunterHp: 1.15, heat: 1, stones: 18, rocks: 30, roots: 26, shade: 0.5,
      areas: [
        { name: 'Home Clearing', food: { seed: 3, leaf: 2, protein: 0.4 } },
        { name: 'Fern Hollow', food: { leaf: 4, berry: 1 } },
        { name: 'Fallen Oak', food: { berry: 3, protein: 1.5 } },
        { name: 'Mushroom Ring', food: { berry: 3, protein: 2.5 } },
        { name: 'Rival Hill', food: { seed: 3, berry: 2 } },
      ],
    },
    desert: {
      name: 'Desert', rainGap: 2.6, rainInt: 2.1, rainDur: 0.55, leafFall: false, hunter: 'scorpion', burrower: 'golden mole', hunterHp: 1.35, heat: 0.7, upk: 1.2, lay: 0.75, dig: 0.75, stones: 44, rocks: 46, spread: true,
      areas: [
        { name: 'Home Dune', food: { seed: 4, leaf: 2, protein: 0.2 } },
        { name: 'Cactus Patch', food: { seed: 3, leaf: 2, berry: 1 } },
        { name: 'Dry Wash', food: { seed: 3, leaf: 2, protein: 0.6 } },
        { name: 'Old Camp', food: { crumb: 3, seed: 2 } },
        { name: 'Rival Hill', food: { seed: 3, protein: 0.5 } },
      ],
    },
  };
  function biome(s) { return BIOMES[s.biome] || BIOMES.meadow; }
  function areaName(s, k) { const b = biome(s); return b.areas ? b.areas[k].name : AREAS[k].name; }
  const FOOD = {
    seed: { val: 2, mulch: 0 },
    leaf: { val: 1, mulch: 2 },
    berry: { val: 3, mulch: 0 },
    crumb: { val: 3, mulch: 0 },
    protein: { val: 5, mulch: 0 },
  };
  const FOOD_TYPES = Object.keys(FOOD);
  const EGG_COST = [5, 14, 8];
  const UPGRADES = [
    { id: 'vigor', name: "Queen's Vigor", desc: 'Queen lays eggs 25% faster per level.', base: 60, max: 8 },
    { id: 'mandibles', name: 'Strong Mandibles', desc: 'Each trip carries 40% more, so piles empty faster.', base: 90, max: 8 },
    { id: 'scent', name: 'Lasting Scent', desc: 'Trails fade slower, so ants keep finding food.', base: 70, max: 5 },
    { id: 'legs', name: 'Swift Legs', desc: 'All ants walk and dig 12% faster.', base: 120, max: 8 },
    { id: 'galleries', name: 'Dense Galleries', desc: 'Chambers house 20% more ants.', base: 150, max: 10 },
    { id: 'armor', name: 'Soldier Armor', desc: 'Soldiers get 30% more health and bite.', base: 180, max: 8 },
    { id: 'mound', name: 'High Mound', desc: 'Rain floods your entrances 18% less.', base: 140, max: 5 },
    { id: 'lore', name: 'Fungus Lore', desc: 'Fungus gardens grow food 50% faster.', base: 220, max: 8 },
    { id: 'fat', name: 'Lean Living', desc: 'Ants eat 12% less, all year.', base: 260, max: 6 },
  ];
  function upCost(u, lvl) { return Math.round(u.base * Math.pow(1.9, lvl)); }

  const ACH = [
    { id: 'crumb', name: 'First Crumb', desc: 'Bring food home.' },
    { id: 'haul', name: 'Hauler', desc: 'Bring home 500 food.' },
    { id: 'dig', name: 'Digger', desc: 'Dig 50 cells.' },
    { id: 'excavator', name: 'Excavator', desc: 'Dig 400 cells.' },
    { id: 'nursery', name: 'Cradle', desc: 'Dig a nursery.' },
    { id: 'fungus', name: 'Fungus Farmer', desc: 'Grow 100 food in gardens.' },
    { id: 'pop50', name: 'Busy Hill', desc: 'Reach 50 ants.' },
    { id: 'pop150', name: 'Bustling', desc: 'Reach 150 ants.' },
    { id: 'pop400', name: 'Metropolis', desc: 'Reach 400 ants.' },
    { id: 'pop1000', name: 'Superorganism', desc: 'Reach 1,000 ants.' },
    { id: 'spider', name: 'Spider Slayer', desc: 'Kill a spider.' },
    { id: 'spider10', name: 'Web Breaker', desc: 'Kill 10 spiders.' },
    { id: 'raid', name: 'Holding the Line', desc: 'Beat a raid without losing food.' },
    { id: 'dry', name: 'Dry Feet', desc: 'Get through a rain with no chamber flooded.' },
    { id: 'winter', name: 'First Winter', desc: 'Survive a winter.' },
    { id: 'winter5', name: 'Old Colony', desc: 'Survive five winters.' },
    { id: 'explorer', name: 'Explorer', desc: 'Open the Clover Patch, Old Log and Picnic Blanket.' },
    { id: 'conquer', name: 'Conqueror', desc: 'Destroy the rival nest.' },
    { id: 'store2k', name: 'Storehouse', desc: 'Hold 2,000 food.' },
    { id: 'store5k', name: 'Hoarder', desc: 'Hold 5,000 food.' },
    { id: 'army', name: 'Standing Army', desc: 'Have 50 soldiers.' },
    { id: 'scouts', name: 'Pathfinders', desc: 'Have 30 scouts.' },
    { id: 'away', name: 'Welcome Back', desc: 'Come back to a colony that kept working.' },
    { id: 'swarm', name: 'Weathered the Swarm', desc: 'Outlast an army ant swarm.' },
    { id: 'swarmKill', name: 'Swarm Breaker', desc: 'Kill 100 army ants.' },
    { id: 'flight', name: 'Nuptial Flight', desc: 'Send winged queens to found a daughter colony.' },
    { id: 'dynasty', name: 'Dynasty', desc: 'Found five daughter colonies.' },
    { id: 'pantry', name: 'Living Pantry', desc: 'Raise 10 honeypot ants.' },
    { id: 'mole', name: 'Hold the Galleries', desc: 'Drive off or kill a burrower inside the nest.' },
    { id: 'mole5', name: 'Burrow Breaker', desc: 'Kill five burrowers.' },
  ];

  const GOALS = [
    { text: 'Watch your scouts find food. Bring home 10 food.', check: s => s.stats.delivered >= 10, prog: s => [s.stats.delivered, 10] },
    { text: 'Dig a Food Store: tap Chamber, pick Store, tap soil near a tunnel.', check: s => s.zoneDug[Z_STORE] >= 8, prog: s => [s.zoneDug[Z_STORE], 8] },
    { text: 'Dig a Nursery so the queen can raise more brood.', check: s => s.zoneDug[Z_NURS] >= 8, prog: s => [s.zoneDug[Z_NURS], 8] },
    { text: 'Grow to 25 ants.', check: s => s.n >= 25, prog: s => [s.n, 25] },
    { text: 'Open the Clover Patch in the Shop. It costs 150 food: let the store fill up before buying upgrades.', check: s => s.unlocked[1], prog: s => [s.unlocked[1] ? 1 : 0, 1] },
    { text: 'Dig a Fungus Garden. Leaves become food there.', check: s => s.zoneDug[Z_GARDEN] >= 8, prog: s => [s.zoneDug[Z_GARDEN], 8] },
    { text: 'Survive your first winter. Stock the stores!', check: s => s.stats.winters >= 1, prog: s => [s.stats.winters, 1] },
    { text: 'Grow to 100 ants.', check: s => s.n >= 100, prog: s => [s.n, 100] },
    { text: 'Open the Old Log.', check: s => s.unlocked[2], prog: s => [s.unlocked[2] ? 1 : 0, 1] },
    { text: 'Raise 25 soldiers (Colony, egg mix).', check: s => s.roleCount[R_S] >= 25, prog: s => [s.roleCount[R_S], 25] },
    { text: 'Destroy the Rival Hill (Colony, Attack).', check: s => !s.rival.alive, prog: s => [s.rival.alive ? 0 : 1, 1] },
    { text: 'Open the Picnic Blanket.', check: s => s.unlocked[3], prog: s => [s.unlocked[3] ? 1 : 0, 1] },
    { text: 'Outlast an army ant swarm. Fight it, or seal the nest.', check: s => s.stats.swarms >= 1, prog: s => [s.stats.swarms, 1] },
    { text: 'Reach 500 ants.', check: s => s.n >= 500, prog: s => [s.n, 500] },
    { text: 'Send a nuptial flight (Colony, spring or summer).', check: s => s.daughters >= 1, prog: s => [s.daughters, 1] },
    { text: 'Reach 1,000 ants.', check: s => s.n >= 1000, prog: s => [s.n, 1000] },
    { text: 'Found three daughter colonies.', check: s => s.daughters >= 3, prog: s => [s.daughters, 3] },
    { text: 'Your colony thrives. Keep it growing!', check: () => false, prog: s => [s.n, s.n] },
  ];

  function mulberry(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

  function colArea(x) { for (let k = 0; k < AREAS.length; k++) if (x >= AREAS[k].x0 && x < AREAS[k].x1) return k; return 0; }
  const COL_AREA = new Uint8Array(W); for (let x = 0; x < W; x++) COL_AREA[x] = colArea(x);

  function create(seed, biomeId) {
    seed = seed >>> 0 || ((Math.random() * 1e9) >>> 0);
    const s = {
      seed, biome: BIOMES[biomeId] ? biomeId : 'meadow', rand: mulberry(seed ^ 0x9e3779b9),
      cell: new Uint8Array(N), zone: new Uint8Array(N), mark: new Uint8Array(N), markOK: new Uint8Array(N), unconnected: 0, dig: new Float32Array(N),
      pf: new Float32Array(NS), ph: new Float32Array(NS), water: new Uint8Array(N),
      dEnt: new Int16Array(N), dStore: new Int16Array(N), dGarden: new Int16Array(N), dNurs: new Int16Array(N), dDig: new Int16Array(N), dQueen: new Int16Array(N), dMole: new Int16Array(N), run: new Uint8Array(N),
      // ants
      n: 0,
      ax: new Float32Array(MAXA), ay: new Float32Array(MAXA), apx: new Float32Array(MAXA), apy: new Float32Array(MAXA), aa: new Float32Array(MAXA),
      role: new Uint8Array(MAXA), st: new Uint8Array(MAXA), carry: new Uint8Array(MAXA), under: new Uint8Array(MAXA),
      at: new Float32Array(MAXA), hp: new Float32Array(MAXA), tx: new Int16Array(MAXA), ty: new Int16Array(MAXA), cv: new Float32Array(MAXA),
      head: new Int32Array(NS), next: new Int32Array(MAXA),
      food: 50, mulch: 0, piles: [], enemies: [], brood: [],
      mix: [70, 10, 20], reserve: 0, up: {}, unlocked: [true, false, false, false, false],
      time: 0, tick: 0, layT: 0, starveT: 0, attack: false,
      rain: null, waterVol: 0, floodN: 0, floodOrder: [], nextRain: 220,
      nextSpider: 0, nextRaid: 0, raidWarned: false, raidCount: 0, raidActive: null,
      rival: { alive: true, hp: 5000, mhp: 5000, defT: 0 },
      roleCount: [0, 0, 0], stCount: new Int32Array(9), diggers: 0,
      zoneDug: [0, 0, 0, 0, 0], tunnels: 0, chamberCells: 0, housing: 0, storeCap: 0, broodCap: 0, markedCount: 0, frontier: false,
      entrances: [], dirty: true, changed: [],
      stats: { delivered: 0, dug: 0, fungus: 0, spiders: 0, winters: 0, raidsBeaten: 0, peak: 0, born: 0, died: 0, years: 0, swarms: 0, armyKills: 0 },
      swarm: null, swarmNext: 0, swarmCount: 0, moleNext: 0, mole: null, sealed: false, daughters: 0, honeypots: 0,
      ach: {}, goal: 0, events: [], incomeEMA: 0, incomeAcc: 0, secAcc: 0, season: 0, lastSeason: 0, rainFloodedChamber: false,
    };
    for (const u of UPGRADES) s.up[u.id] = 0;
    genMap(s);
    s.year = 1;
    s.nextSpider = SEASON_LEN * 1.1; // first spider in early summer
    s.nextRaid = SEASON_LEN * 2.2;   // first raid in autumn of year one
    s.rival.hp = s.rival.mhp = Math.round(5000 * (biome(s).rivalHp || 1));
    recompute(s);
    for (let i = 0; i < 9; i++) spawnAnt(s, R_W);
    for (let i = 0; i < 2; i++) spawnAnt(s, R_SC);
    // starter food so the first minute shows a trail
    addPile(s, 'seed', 56, 24, 60);
    addPile(s, 'seed', 42, 27, 40);
    return s;
  }

  function genMap(s) {
    const r = mulberry(s.seed);
    const { cell } = s;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (y < SURF) cell[i] = GRASS;
      else {
        const d = y - SURF;
        const clayP = d < 18 ? 0.02 : d < 36 ? 0.25 + (d - 18) * 0.02 : 0.7;
        cell[i] = r() < clayP ? CLAY : SOIL;
      }
    }
    // smooth clay into bands
    for (let pass = 0; pass < 2; pass++) for (let y = SURF + 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      const i = y * W + x; let c = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (cell[i + dy * W + dx] === CLAY) c++;
      cell[i] = c >= 5 ? CLAY : c <= 2 ? SOIL : cell[i];
    }
    // rock blobs
    const B = biome(s);
    for (let k = 0; k < B.rocks; k++) {
      const cx = Math.floor(r() * W), cy = SURF + 6 + Math.floor(r() * (H - SURF - 7)), rad = 0.8 + r() * 2.4;
      if (Math.abs(cx - ENTRANCE_X) < 8 && cy < SURF + 14 || Math.abs(cx - ENTRANCE_X) < 6 && cy < SURF + 26) continue;
      for (let y = Math.floor(cy - rad); y <= cy + rad; y++) for (let x = Math.floor(cx - rad * 1.4); x <= cx + rad * 1.4; x++) {
        if (x < 0 || x >= W || y <= SURF || y >= H) continue;
        const dx = (x - cx) / 1.4, dy = y - cy;
        if (dx * dx + dy * dy <= rad * rad) cell[y * W + x] = ROCK;
      }
    }
    // bottom row is bedrock
    for (let x = 0; x < W; x++) cell[(H - 1) * W + x] = ROCK;
    // surface pebbles
    for (let k = 0; k < B.stones; k++) {
      const cx = r() * W, cy = 2 + r() * (SURF - 6), rx = 1.5 + r() * 1.3, ry = rx * (0.75 + r() * 0.4);
      if (Math.abs(cx - ENTRANCE_X) < 10 && cy > SURF - 15) continue;
      if (Math.abs(cx - MOUND.x) < 4 && Math.abs(cy - MOUND.y) < 4) continue;
      if (B.spread) { // keep a gap so stones never merge into walls
        let hit = false;
        for (let y = Math.floor(cy - ry - 2); y <= cy + ry + 2 && !hit; y++) for (let x = Math.floor(cx - rx - 2); x <= cx + rx + 2; x++) if (x >= 0 && x < W && y >= 0 && y < SURF && cell[y * W + x] === STONE) { hit = true; break; }
        if (hit) continue;
      }
      for (let y = Math.floor(cy - ry); y <= cy + ry; y++) for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
        if (x < 0 || x >= W || y < 0 || y >= SURF - 1) continue;
        if (((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 <= 1) cell[y * W + x] = STONE;
      }
    }
    smoothBlobs(s);
    // starter nest: entrance shaft and queen chamber
    for (let y = SURF; y <= SURF + 6; y++) cell[y * W + ENTRANCE_X] = TUN;
    for (let y = SURF - 2; y < SURF; y++) for (let x = ENTRANCE_X - 2; x <= ENTRANCE_X + 2; x++) if (cell[y * W + x] === STONE) cell[y * W + x] = GRASS;
    shapeChamber(SURF + 8, ENTRANCE_X, (x, y) => { const i = y * W + x; cell[i] = TUN; s.zone[i] = Z_QUEEN; });
    // starter drain: an empty shaft below the queen so the first rains pool there, not in new chambers
    const drain = (x, y) => { const i = y * W + x; if (cell[i] === SOIL || cell[i] === CLAY) cell[i] = TUN; return cell[i] === TUN; };
    let dy = SURF + 10; for (; dy <= SURF + 20; dy++) if (!drain(ENTRANCE_X, dy)) break;
    for (let y = dy - 2; y < dy; y++) for (let x = ENTRANCE_X - 2; x <= ENTRANCE_X + 2; x++) if (x !== ENTRANCE_X) drain(x, y);
  }

  // fill concave corners of stone/rock clusters so they read as round blobs, not plus signs
  function smoothBlobs(s) {
    const { cell } = s;
    for (let pass = 0; pass < 2; pass++) {
      const add = [];
      for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
        const i = y * W + x, c = cell[i];
        const T = y < SURF ? STONE : ROCK, free = y < SURF ? c === GRASS : (c === SOIL || c === CLAY) && !s.mark[i];
        if (!free || (y >= SURF - 3 && y <= SURF)) continue;
        const u = cell[i - W] === T, d = cell[i + W] === T, l = cell[i - 1] === T, r = cell[i + 1] === T;
        if ((u && l) || (u && r) || (d && l) || (d && r)) {
          if (y < SURF && s.piles && s.piles.some(p => (p.x | 0) === x && (p.y | 0) === y)) continue;
          add.push([i, T]);
        }
      }
      for (const [i, T] of add) cell[i] = T;
    }
    // trim one-cell spurs
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      const i = y * W + x, T = cell[i];
      if (T !== STONE && T !== ROCK) continue;
      const n = (cell[i - W] === T) + (cell[i + W] === T) + (cell[i - 1] === T) + (cell[i + 1] === T);
      if (n <= 1) cell[i] = T === STONE ? GRASS : SOIL;
    }
  }
  function shapeChamber(cy, cx, fn) {
    for (let dy = -1; dy <= 1; dy++) {
      const half = dy === 0 ? 4 : 3;
      for (let dx = -half; dx <= half; dx++) fn(cx + dx, cy + dy);
    }
  }

  // ---------- map queries ----------
  function inB(x, y) { return x >= 0 && y >= 0 && x < W && y < H; }
  function areaOpen(s, x) { return s.unlocked[COL_AREA[x]]; }
  function surfOK(s, x, y, ignoreLock) {
    if (x < 0 || y < 0 || x >= W || y >= SURF - 0.01) return false;
    const xi = x | 0, yi = y | 0;
    if (s.cell[yi * W + xi] !== GRASS) return false;
    return ignoreLock || areaOpen(s, xi);
  }
  function diggable(s, i) {
    const c = s.cell[i];
    if (c !== SOIL && c !== CLAY) return false;
    return areaOpen(s, i % W);
  }

  function recompute(s) {
    const { cell, zone } = s;
    s.entrances.length = 0;
    let tun = 0, ch = 0; const zd = [0, 0, 0, 0, 0]; let marked = 0;
    for (let i = SURF * W; i < N; i++) {
      if (cell[i] === TUN) { tun++; if (zone[i]) { ch++; zd[zone[i]]++; } }
      else if (s.mark[i]) marked++;
    }
    for (let x = 0; x < W; x++) if (cell[SURF * W + x] === TUN && cell[(SURF - 1) * W + x] === GRASS && areaOpen(s, x)) s.entrances.push(x);
    s.tunnels = tun; s.chamberCells = ch; s.zoneDug = zd; s.markedCount = marked;
    const gal = 1 + 0.2 * s.up.galleries;
    s.housing = Math.floor(12 + 1.0 * ch * gal + 0.2 * (tun - ch));
    s.storeCap = 150 + 20 * zd[Z_STORE] + HONEY_CAP * Math.min(s.honeypots || 0, maxPots(s));
    s.broodCap = 3 + Math.floor(0.6 * zd[Z_NURS]);
    s.mulchCap = 15 * zd[Z_GARDEN];
    bfs(s, s.dEnt, i => i < (SURF + 1) * W && s.entrances.indexOf(i % W) >= 0);
    bfs(s, s.dQueen, i => zone[i] === Z_QUEEN);
    bfs(s, s.dStore, zd[Z_STORE] ? (i => zone[i] === Z_STORE) : (i => zone[i] === Z_QUEEN));
    bfs(s, s.dNurs, zd[Z_NURS] ? (i => zone[i] === Z_NURS) : (i => zone[i] === Z_QUEEN));
    bfs(s, s.dGarden, zd[Z_GARDEN] ? (i => zone[i] === Z_GARDEN) : (i => zone[i] === Z_QUEEN));
    s.frontier = false;
    bfs(s, s.dDig, i => {
      const x = i % W;
      if ((x > 0 && s.mark[i - 1] && diggable(s, i - 1)) || (x < W - 1 && s.mark[i + 1] && diggable(s, i + 1)) || s.mark[i + W] && diggable(s, i + W) || (i - W >= SURF * W && s.mark[i - W] && diggable(s, i - W))) { s.frontier = true; return true; }
      return false;
    });
    // which plans touch the nest (directly or through other plans)
    s.markOK.fill(0); let qh = 0, qt = 0, unc = 0;
    for (let i = (SURF + 1) * W; i < N; i++) {
      if (!s.mark[i] || !diggable(s, i)) continue;
      const x = i % W;
      if ((x > 0 && cell[i - 1] === TUN) || (x < W - 1 && cell[i + 1] === TUN) || cell[i - W] === TUN || (i + W < N && cell[i + W] === TUN)) { s.markOK[i] = 1; Q[qt++] = i; }
    }
    while (qh < qt) {
      const i = Q[qh++], x = i % W;
      for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) {
        if (j < (SURF + 1) * W || j >= N || s.markOK[j] || !s.mark[j] || !diggable(s, j)) continue;
        s.markOK[j] = 1; Q[qt++] = j;
      }
    }
    for (let i = SURF * W; i < N; i++) if (s.mark[i] && !s.markOK[i] && diggable(s, i)) unc++;
    s.unconnected = unc;
    // flood order: deepest cells first, reachable from an entrance
    const ord = [];
    for (let i = SURF * W; i < N; i++) if (cell[i] === TUN && s.dEnt[i] >= 0) ord.push(i);
    ord.sort((a, b) => (b / W | 0) - (a / W | 0) || s.dEnt[b] - s.dEnt[a]);
    s.floodOrder = ord; s.floodN = -1;
    s.dirty = false;
  }

  const Q = new Int32Array(N);
  function bfs(s, out, isT) {
    out.fill(-1);
    const { cell } = s; let qh = 0, qt = 0;
    for (let i = SURF * W; i < N; i++) if (cell[i] === TUN && isT(i)) { out[i] = 0; Q[qt++] = i; }
    while (qh < qt) {
      const i = Q[qh++], d = out[i] + 1, x = i % W;
      if (x > 0 && cell[i - 1] === TUN && out[i - 1] < 0) { out[i - 1] = d; Q[qt++] = i - 1; }
      if (x < W - 1 && cell[i + 1] === TUN && out[i + 1] < 0) { out[i + 1] = d; Q[qt++] = i + 1; }
      if (i + W < N && cell[i + W] === TUN && out[i + W] < 0) { out[i + W] = d; Q[qt++] = i + W; }
      if (i - W >= SURF * W && cell[i - W] === TUN && out[i - W] < 0) { out[i - W] = d; Q[qt++] = i - W; }
    }
  }

  // ---------- ants ----------
  function randTunnel(s, pref) {
    const cand = [];
    for (let i = SURF * W; i < N; i++) if (s.cell[i] === TUN && (!pref || s.zone[i] === pref)) cand.push(i);
    if (!cand.length) return pref ? randTunnel(s, 0) : SURF * W + ENTRANCE_X;
    return cand[(s.rand() * cand.length) | 0];
  }
  function spawnAnt(s, role, at) {
    if (s.n >= MAXA) return -1;
    const i = s.n++;
    const c = at != null ? at : randTunnel(s, Z_QUEEN);
    s.ax[i] = s.apx[i] = (c % W) + 0.3 + s.rand() * 0.4;
    s.ay[i] = s.apy[i] = ((c / W) | 0) + 0.3 + s.rand() * 0.4;
    s.aa[i] = s.rand() * 6.283; s.role[i] = role; s.st[i] = S_IDLE; s.carry[i] = 0; s.under[i] = 1;
    s.at[i] = s.rand() * 2; s.hp[i] = maxHp(s, role); s.tx[i] = -1; s.ty[i] = -1; s.cv[i] = 0;
    return i;
  }
  function maxHp(s, role) { return role === R_S ? 20 * (1 + 0.3 * s.up.armor) : role === R_SC ? 4 : 5; }
  function killAnt(s, i) {
    const j = --s.n; s.stats.died++;
    if (i !== j) {
      s.ax[i] = s.ax[j]; s.ay[i] = s.ay[j]; s.apx[i] = s.apx[j]; s.apy[i] = s.apy[j]; s.aa[i] = s.aa[j];
      s.role[i] = s.role[j]; s.st[i] = s.st[j]; s.carry[i] = s.carry[j]; s.under[i] = s.under[j];
      s.at[i] = s.at[j]; s.hp[i] = s.hp[j]; s.tx[i] = s.tx[j]; s.ty[i] = s.ty[j]; s.cv[i] = s.cv[j];
    }
  }
  function speed(s, i) {
    const base = s.role[i] === R_SC ? 3.4 : s.role[i] === R_S ? 2.5 : 2.7;
    // desert summer: hot sand slows foragers on the surface
    return base * (1 + 0.12 * s.up.legs) * (!s.under[i] && s.season === 1 ? biome(s).heat : 1);
  }
  function nearestEntrance(s, x) {
    let best = ENTRANCE_X, bd = 1e9;
    for (const e of s.entrances) { const d = Math.abs(e + 0.5 - x); if (d < bd) { bd = d; best = e; } }
    return best;
  }
  function angDiff(a, b) { let d = b - a; while (d > Math.PI) d -= 6.2832; while (d < -Math.PI) d += 6.2832; return d; }

  // underground step following a distance field; returns true when at a 0 cell
  function followField(s, i, f, spd) {
    let x = s.ax[i], y = s.ay[i]; const cx = x | 0, cy = y | 0, ci = cy * W + cx;
    if (s.cell[ci] !== TUN) { snapToTunnel(s, i); return false; }
    const v = f[ci];
    if (v < 0) return false;
    const jit = ((i * 7919) % 100) / 100 * 0.5 - 0.25;
    let tx = cx + 0.5 + jit, ty = cy + 0.5 - jit * 0.6;
    if (v === 0) {
      moveToward(s, i, tx, ty, spd * 0.5);
      return true;
    }
    let best = -1, bv = v;
    for (let k = 0; k < 8; k++) {
      const dx = DX8[k], dy = DY8[k], nx = cx + dx, ny = cy + dy;
      if (nx < 0 || nx >= W || ny < SURF || ny >= H) continue;
      const j = ny * W + nx; if (s.cell[j] !== TUN) continue;
      if (dx && dy && (s.cell[cy * W + nx] !== TUN || s.cell[ny * W + cx] !== TUN)) continue;
      const fv = f[j]; if (fv < 0) continue;
      const score = fv + (dx && dy ? 0.4 : 0);
      if (score < bv) { bv = score; best = j; }
    }
    if (best < 0) return false;
    tx = (best % W) + 0.5 + jit; ty = ((best / W) | 0) + 0.5 - jit * 0.6;
    moveToward(s, i, tx, ty, spd);
    return false;
  }
  const DX8 = [1, -1, 0, 0, 1, 1, -1, -1], DY8 = [0, 0, 1, -1, 1, -1, 1, -1];
  function moveToward(s, i, tx, ty, spd) {
    const dx = tx - s.ax[i], dy = ty - s.ay[i], d = Math.hypot(dx, dy);
    if (d < 1e-4) return;
    const m = Math.min(d, spd * DT);
    s.ax[i] += dx / d * m; s.ay[i] += dy / d * m;
    s.aa[i] = Math.atan2(dy, dx);
  }
  function snapToTunnel(s, i) {
    const cx = s.ax[i] | 0, cy = s.ay[i] | 0;
    for (let r = 1; r < 6; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const x = cx + dx, y = cy + dy; if (!inB(x, y) || y < SURF) continue;
      if (s.cell[y * W + x] === TUN) { s.ax[i] = x + 0.5; s.ay[i] = y + 0.5; return; }
    }
    const c = randTunnel(s, 0); s.ax[i] = c % W + 0.5; s.ay[i] = (c / W | 0) + 0.5;
  }
  function wanderUnder(s, i, spd) {
    const cx = s.ax[i] | 0, cy = s.ay[i] | 0;
    if (s.cell[cy * W + cx] !== TUN) { snapToTunnel(s, i); return; }
    let tx = s.tx[i], ty = s.ty[i];
    if (tx < 0 || Math.hypot(tx + 0.5 - s.ax[i], ty + 0.5 - s.ay[i]) < 0.15 || s.cell[ty * W + tx] !== TUN) {
      // pick neighbor, prefer chambers
      let opts = [];
      for (let k = 0; k < 8; k++) {
        const nx = cx + DX8[k], ny = cy + DY8[k];
        if (nx < 0 || nx >= W || ny < SURF || ny >= H) continue;
        if (s.cell[ny * W + nx] !== TUN) continue;
        if (DX8[k] && DY8[k] && (s.cell[cy * W + nx] !== TUN || s.cell[ny * W + cx] !== TUN)) continue;
        opts.push(ny * W + nx); if (s.zone[ny * W + nx]) opts.push(ny * W + nx);
      }
      if (!opts.length) { s.tx[i] = cx; s.ty[i] = cy; return; }
      const j = opts[(s.rand() * opts.length) | 0];
      s.tx[i] = tx = j % W; s.ty[i] = ty = (j / W) | 0;
    }
    moveToward(s, i, tx + 0.5, ty + 0.5, spd * 0.35);
  }

  function sense(s, arr, x, y, a, dist) {
    const sx = x + Math.cos(a) * dist, sy = y + Math.sin(a) * dist;
    if (sx < 0 || sy < 0 || sx >= W || sy >= SURF) return -1;
    return arr[(sy | 0) * W + (sx | 0)];
  }
  function steerByField(s, i, arr, follow) {
    const x = s.ax[i], y = s.ay[i], a = s.aa[i];
    const l = sense(s, arr, x, y, a - 0.65, 2.2), c = sense(s, arr, x, y, a, 2.4), r = sense(s, arr, x, y, a + 0.65, 2.2);
    const mx = Math.max(l, c, r);
    if (mx > 0.03 && s.rand() < follow) {
      if (c >= l && c >= r) s.aa[i] += (s.rand() - 0.5) * 0.15;
      else if (l > r) s.aa[i] -= 0.35; else s.aa[i] += 0.35;
      return true;
    }
    return false;
  }
  function stepSurface(s, i, spd, ignoreLock) {
    const a = s.aa[i];
    const nx = s.ax[i] + Math.cos(a) * spd * DT, ny = s.ay[i] + Math.sin(a) * spd * DT;
    if (surfOK(s, nx, ny, ignoreLock)) { s.ax[i] = nx; s.ay[i] = ny; return true; }
    s.aa[i] = a + Math.PI + (s.rand() - 0.5) * 1.6;
    return false;
  }
  function headToward(s, i, tx, ty, k) {
    const want = Math.atan2(ty - s.ay[i], tx - s.ax[i]);
    s.aa[i] += angDiff(s.aa[i], want) * k;
  }
  function enterNest(s, i, st) {
    const e = nearestEntrance(s, s.ax[i]);
    s.under[i] = 1; s.ax[i] = e + 0.5; s.ay[i] = SURF + 0.5; s.st[i] = st; s.tx[i] = -1;
  }
  function trySurfaceHome(s, i, spd, carrying) {
    // returns true if entered nest
    const e = nearestEntrance(s, s.ax[i]);
    const ex = e + 0.5, ey = SURF - 0.4;
    const d = Math.hypot(ex - s.ax[i], ey - s.ay[i]);
    if (d < 0.7) return true;
    if (d < 4) headToward(s, i, ex, ey, 0.5);
    else {
      const followed = steerByField(s, i, s.ph, carrying ? 0.8 : 0.6);
      headToward(s, i, ex, ey, followed ? 0.04 : 0.12 + Math.min(0.2, s.at[i] * 0.004));
      if (!followed) s.aa[i] += (s.rand() - 0.5) * 0.3;
    }
    stepSurface(s, i, spd, s.st[i] === S_RAID);
    return false;
  }

  function canForage(s) { return s.season !== 3 && !s.rain && !s.sealed && s.entrances.length > 0; }
  function threats(s) { return s.enemies.length > 0; }

  function addPile(s, type, x, y, amt) {
    s.piles.push({ type, x: x + 0.5, y: y + 0.5, amt, max: amt });
  }
  function spawnFood(s, k) {
    const A = AREAS[k];
    const mine = s.piles.filter(p => p.x >= A.x0 && p.x < A.x1);
    if (mine.length >= A.piles) return;
    const bA = biome(s).areas, w = bA ? bA[k].food : A.food, tot = Object.values(w).reduce((a, b) => a + b, 0);
    let r = s.rand() * tot, type = 'seed';
    for (const t in w) { r -= w[t]; if (r <= 0) { type = t; break; } }
    for (let tries = 0; tries < 20; tries++) {
      const x = A.x0 + 1 + Math.floor(s.rand() * (A.x1 - A.x0 - 2)), y = 2 + Math.floor(s.rand() * (SURF - 6));
      if (s.cell[y * W + x] !== GRASS) continue;
      if (Math.hypot(x - ENTRANCE_X, y - SURF) < 8) continue;
      if (k === 4 && Math.hypot(x - MOUND.x, y - MOUND.y) < 4) continue;
      const amt = Math.round(A.size[0] + s.rand() * (A.size[1] - A.size[0]));
      addPile(s, type, x, y, amt); return;
    }
  }

  function bucket(s) {
    s.head.fill(-1);
    for (let i = 0; i < s.n; i++) {
      if (s.under[i]) continue;
      const c = (s.ay[i] | 0) * W + (s.ax[i] | 0);
      if (c < 0 || c >= NS) continue;
      s.next[i] = s.head[c]; s.head[c] = i;
    }
  }
  function antsNear(s, x, y, r, cb) {
    const x0 = Math.max(0, (x - r) | 0), x1 = Math.min(W - 1, (x + r) | 0), y0 = Math.max(0, (y - r) | 0), y1 = Math.min(SURF - 1, (y + r) | 0);
    for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) {
      for (let i = s.head[cy * W + cx]; i >= 0; i = s.next[i]) {
        const d = Math.hypot(s.ax[i] - x, s.ay[i] - y); if (d <= r) cb(i, d);
      }
    }
  }

  // ---------- main tick ----------
  function step(s) {
    s.tick++; s.time += DT;
    if (s.dirty) recompute(s);
    const season = Math.floor(s.time / SEASON_LEN) % 4;
    s.season = season;
    if (season !== s.lastSeason) onSeason(s, season);
    // warn 30 s before winter, with how long the stores will last
    if (season === 2 && s.time % SEASON_LEN > SEASON_LEN - 30) { if (!s._ww) { s._ww = true; const need = Math.round((s.upkeep || 0) * 0.55 * SEASON_LEN); s.events.push({ type: 'raidWarn', msg: s.food >= need ? `Winter in 30 s. Your ${Math.floor(s.food)} food should last it (about ${need} needed).` : `Winter in 30 s! Ants stop foraging and need about ${need} food, you have ${Math.floor(s.food)}.` }); } } else s._ww = false;
    s.year = Math.floor(s.time / (SEASON_LEN * 4)) + 1;

    // pheromone decay
    const rainK = s.rain ? 0.985 : 1;
    const dec = (1 - (0.0010 - 0.0002 * s.up.scent) * (biome(s).shade || 1)) * rainK;
    const decH = 0.9994 * rainK;
    const pf = s.pf, ph = s.ph;
    for (let k = 0; k < NS; k++) { if (pf[k] > 0.002) pf[k] *= dec; else pf[k] = 0; if (ph[k] > 0.002) ph[k] *= decH; else ph[k] = 0; }

    bucket(s);
    const cnt = s.stCount; cnt.fill(0);
    const rc = [0, 0, 0]; let diggers = 0, out = [0, 0, 0];
    for (let i = 0; i < s.n; i++) { cnt[s.st[i]]++; rc[s.role[i]]++; if (s.st[i] === S_DIG) diggers++; if (s.st[i] !== S_IDLE && s.st[i] !== S_DIG && s.st[i] !== S_CARRYIN) out[s.role[i]]++; }
    s.roleCount = rc; s.diggers = diggers; s.outCount = out;
    const forage = canForage(s);
    const surfaceThreat = !s.sealed && s.enemies.some(e => e.k !== 2 && e.k !== 4);
    const moleIn = s.mole && s.mole.reach;
    const maxDig = s.frontier ? Math.min(s.markedCount, 2 + Math.floor(rc[R_W] * 0.3)) : 0;

    for (let i = 0; i < s.n; i++) {
      s.apx[i] = s.ax[i]; s.apy[i] = s.ay[i];
      let spd = speed(s, i);
      if (s.under[i]) {
        spd *= 0.75;
        const ci = (s.ay[i] | 0) * W + (s.ax[i] | 0);
        if (s.water[ci]) { spd *= 0.45; s.hp[i] -= 0.25 * DT; if (s.hp[i] <= 0) { killAnt(s, i); i--; continue; } }
      }
      s.at[i] += DT;
      const role = s.role[i];
      switch (s.st[i]) {
        case S_IDLE: {
          if (moleIn && role === R_S && s.dMole[(s.ay[i] | 0) * W + (s.ax[i] | 0)] >= 0) { followField(s, i, s.dMole, spd * (role === R_S ? 1.15 : 0.9)); break; }
          wanderUnder(s, i, spd);
          if (s.at[i] > 1.2 && s.rand() < 0.05) {
            s.at[i] = 0;
            if (s.attack && s.cv[i] === -1) { s.st[i] = S_OUT; break; }
            if (role === R_W) {
              if (diggers < maxDig && s.dDig[(s.ay[i] | 0) * W + (s.ax[i] | 0)] >= 0) { s.st[i] = S_DIG; diggers++; }
              else if (forage && out[R_W] < rc[R_W] * 0.8) { s.st[i] = S_OUT; out[R_W]++; }
            } else if (role === R_SC) {
              if (forage) { s.st[i] = S_OUT; out[R_SC]++; }
            } else if (role === R_S) {
              const patrol = forage && !s.mole && out[R_S] < rc[R_S] * 0.25;
              if ((surfaceThreat && out[R_S] < rc[R_S]) || patrol) { s.st[i] = S_OUT; out[R_S]++; }
            }
          }
          break;
        }
        case S_OUT: {
          if (!s.entrances.length || s.sealed) { s.st[i] = S_IDLE; break; }
          if (followField(s, i, s.dEnt, spd)) {
            const cx = s.ax[i] | 0;
            s.under[i] = 0; s.ay[i] = SURF - 0.55; s.ax[i] = cx + 0.5;
            s.aa[i] = -Math.PI / 2 + (s.rand() - 0.5) * 2.4; s.at[i] = 0;
            s.st[i] = role === R_S ? (s.attack && s.cv[i] === -1 ? S_RAID : S_GUARD) : S_SEARCH;
          }
          break;
        }
        case S_SEARCH: {
          if (!forage) { s.st[i] = S_HOME; break; }
          const scout = role === R_SC;
          const followed = steerByField(s, i, pf, scout ? 0.25 : 0.95);
          if (!followed) s.aa[i] += (s.rand() - 0.5) * (scout ? 0.18 : 0.26);
          const e = nearestEntrance(s, s.ax[i]);
          const dHome = Math.hypot(e + 0.5 - s.ax[i], SURF - s.ay[i]);
          const leash = scout ? 60 : 28 + s.at[i] * 0.2;
          if (!followed && dHome > leash) headToward(s, i, e + 0.5, SURF, 0.15);
          // flee spiders
          for (const en of s.enemies) if (en.k === 0 && Math.abs(en.x - s.ax[i]) < 3 && Math.abs(en.y - s.ay[i]) < 3) { s.aa[i] = Math.atan2(s.ay[i] - en.y, s.ax[i] - en.x); break; }
          stepSurface(s, i, spd);
          const ci = (s.ay[i] | 0) * W + (s.ax[i] | 0);
          const str = Math.exp(-s.at[i] / 22);
          if (ph[ci] < str) ph[ci] = str;
          if ((i + s.tick) % 3 === 0) {
            let sm = null, sd = scout ? 9 : 6;
            for (const p of s.piles) { if (p.amt <= 0) continue; const d = Math.abs(p.x - s.ax[i]) + Math.abs(p.y - s.ay[i]); if (d < sd) { sd = d; sm = p; } }
            if (sm) headToward(s, i, sm.x, sm.y, 0.5);
            for (const p of s.piles) {
              if (p.amt > 0 && Math.abs(p.x - s.ax[i]) < 1.3 && Math.abs(p.y - s.ay[i]) < 1.3) {
                const take = Math.min(p.amt, (1 + 0.4 * s.up.mandibles) * (scout ? 0.7 : 1)); p.amt -= take;
                s.carry[i] = 1 + FOOD_TYPES.indexOf(p.type);
                s.cv[i] = take;
                s.st[i] = S_RETURN; s.at[i] = 0; s.aa[i] += Math.PI;
                break;
              }
            }
          }
          if (role === R_W && s.at[i] > 50 && !followed) { s.st[i] = S_HOME; }
          break;
        }
        case S_RETURN: {
          const ci = (s.ay[i] | 0) * W + (s.ax[i] | 0);
          if (ci >= 0 && ci < NS) { const str = Math.exp(-s.at[i] / 28); if (pf[ci] < str) pf[ci] = str; }
          if (trySurfaceHome(s, i, spd, true)) enterNest(s, i, S_CARRYIN);
          break;
        }
        case S_HOME: {
          if (trySurfaceHome(s, i, spd, false)) enterNest(s, i, S_IDLE);
          break;
        }
        case S_CARRYIN: {
          const ft = FOOD[FOOD_TYPES[s.carry[i] - 1]] || FOOD.seed;
          const toGarden = ft.mulch > 0 && s.zoneDug[Z_GARDEN] > 0;
          if (followField(s, i, toGarden ? s.dGarden : s.dStore, spd)) {
            deliver(s, i, ft, toGarden);
            s.carry[i] = 0; s.cv[i] = 0; s.at[i] = 0;
            s.st[i] = forage && (role === R_SC || s.rand() < 0.85) ? S_OUT : S_IDLE;
          }
          break;
        }
        case S_DIG: {
          const ci = (s.ay[i] | 0) * W + (s.ax[i] | 0);
          if (!s.frontier || s.dDig[ci] < 0) { s.st[i] = S_IDLE; break; }
          if (followField(s, i, s.dDig, spd)) {
            // dig an adjacent marked cell
            const x = ci % W; let t = -1;
            const cand = [ci + W, ci - 1, ci + 1, ci - W];
            for (const j of cand) {
              if (j < SURF * W || j >= N) continue;
              if ((j === ci - 1 && x === 0) || (j === ci + 1 && x === W - 1)) continue;
              if (s.mark[j] && diggable(s, j)) { t = j; break; }
            }
            if (t < 0) { s.dirty = true; break; }
            s.aa[i] = Math.atan2(((t / W) | 0) - ((ci / W) | 0), (t % W) - x) + (s.rand() - 0.5) * 0.8;
            const hard = s.cell[t] === CLAY ? 3.2 : 1.4;
            s.dig[t] += DT * (1 + 0.12 * s.up.legs) * (biome(s).dig || 1);
            if (s.dig[t] >= hard) {
              s.cell[t] = TUN; s.mark[t] = 0; s.dig[t] = 0; s.dirty = true; s.stats.dug++;
              s.changed.push(t); s.events.push({ type: 'dig' });
            }
          }
          break;
        }
        case S_GUARD: {
          // soldiers chase enemies, or patrol near the entrance
          let best = null, bd = 1e9;
          for (const en of s.enemies) { if (en.k === 2 || en.k === 4) continue; const d = Math.hypot(en.x - s.ax[i], en.y - s.ay[i]); if (d < bd) { bd = d; best = en; } }
          if (!best && s.mole) { s.st[i] = S_HOME; break; }
          if (best && bd < 40) {
            if (bd > 0.6) { headToward(s, i, best.x, best.y, 0.4); stepSurface(s, i, spd * 1.1, true); }
          } else {
            if (!forage || s.at[i] > 40) { s.st[i] = S_HOME; break; }
            const e = nearestEntrance(s, s.ax[i]);
            const d = Math.hypot(e + 0.5 - s.ax[i], SURF - s.ay[i]);
            s.aa[i] += (s.rand() - 0.5) * 0.5;
            if (d > 7) headToward(s, i, e + 0.5, SURF - 3, 0.2);
            stepSurface(s, i, spd * 0.6);
          }
          break;
        }
        case S_RAID: {
          if (!s.attack || !s.rival.alive) { s.st[i] = S_HOME; s.cv[i] = 0; break; }
          let best = null, bd = 6;
          for (const en of s.enemies) { if (en.k !== 1 && en.k !== 2) continue; const d = Math.hypot(en.x - s.ax[i], en.y - s.ay[i]); if (d < bd) { bd = d; best = en; } }
          const tx = best ? best.x : MOUND.x, ty = best ? best.y : MOUND.y;
          const d = Math.hypot(tx - s.ax[i], ty - s.ay[i]);
          if (d > 0.7) { headToward(s, i, tx, ty, 0.35); s.aa[i] += (s.rand() - 0.5) * 0.3; stepSurface(s, i, spd, true); }
          if (Math.hypot(MOUND.x - s.ax[i], MOUND.y - s.ay[i]) < 2.4) {
            s.rival.hp -= 1.2 * (1 + 0.3 * s.up.armor) * DT;
          }
          break;
        }
      }
    }

    enemiesStep(s);
    queenStep(s);
    economyStep(s);
    weatherStep(s);
    adviceStep(s);
    if (s.tick % 30 === 0) perSecond(s);
  }

  function deliver(s, i, ft, toGarden) {
    let v = s.cv[i];
    if (toGarden) {
      s.mulch = Math.min(s.mulchCap, s.mulch + v * ft.mulch);
    } else {
      const add = v * ft.val;
      s.food = Math.min(s.storeCap, s.food + add);
      s.incomeAcc += add;
    }
    s.stats.delivered += v;
    s.events.push({ type: 'food' });
  }

  function onSeason(s, season) {
    s.lastSeason = season;
    if (season === 0 && s.time > 10) { s.stats.winters++; s.events.push({ type: 'season', msg: 'Spring! The colony wakes up.' }); }
    if (season === 1) s.events.push({ type: 'season', msg: 'Summer. Food is plenty, and so are spiders.' });
    if (season === 2) s.events.push({ type: 'season', msg: 'Autumn. Leaves fall and rains come. Fill the stores!' });
    if (season === 3) {
      s.events.push({ type: 'season', msg: 'Winter. Ants stay home and eat from the stores.' });
      for (const p of s.piles) p.amt = Math.floor(p.amt * 0.4);
    }
  }

  function queenStep(s) {
    const qFlood = s.floodN > 0 && s.zoneFlood && s.zoneFlood[Z_QUEEN] > 0.5;
    // brood develops
    for (let k = s.brood.length - 1; k >= 0; k--) {
      const b = s.brood[k]; b.t += DT;
      if (b.t >= (b.r === R_S ? 40 : 25)) {
        s.brood.splice(k, 1);
        const at = s.zoneDug[Z_NURS] ? randTunnel(s, Z_NURS) : undefined;
        spawnAnt(s, b.r, at); s.stats.born++;
      }
    }
    if (s.season === 3 || qFlood) return;
    s.layT += DT * (1 + 0.25 * s.up.vigor) * (biome(s).lay || 1);
    if (s.layT < 4.5) return;
    if (s.brood.length >= s.broodCap || s.n + s.brood.length >= s.housing) return;
    // pick role by deficit against the mix
    const tot = s.mix[0] + s.mix[1] + s.mix[2] || 1;
    const have = [0, 0, 0]; for (let r = 0; r < 3; r++) have[r] = s.roleCount[r];
    for (const b of s.brood) have[b.r]++;
    const all = have[0] + have[1] + have[2] + 1;
    let r = 0, worst = -1e9;
    for (let k = 0; k < 3; k++) { const def = s.mix[k] / tot * all - have[k]; if (s.mix[k] > 0 && def > worst) { worst = def; r = k; } }
    const reserve = 3 + (s.upkeep || 0) * 30 + s.reserve * s.storeCap;
    if (s.food < EGG_COST[r] + reserve) return;
    // don't grow into starvation: pause while the colony eats more than it brings in
    if (s.n > 30 && Math.max(s.incomeEMA, s.goodEMA || 0) < (s.upkeep || 0) * 1.05 && s.food < s.storeCap * 0.5 && !s.rain) return;
    s.food -= EGG_COST[r]; s.layT = 0;
    s.brood.push({ r, t: 0 });
  }

  // a bigger colony spends more per ant: longer tunnels, more nurses, more waste
  function overhead(s) { return (1 + s.n / 250) * (biome(s).upk || 1); }
  function economyStep(s) {
    // fungus garden
    if (s.zoneDug[Z_GARDEN] && s.mulch > 0) {
      const rate = Math.min(s.mulch, s.zoneDug[Z_GARDEN] * 0.03 * (1 + 0.5 * s.up.lore) * DT);
      s.mulch -= rate;
      const add = rate * 1.8;
      s.food = Math.min(s.storeCap, s.food + add); s.stats.fungus += add; s.incomeAcc += add;
    }
    // upkeep
    const rc = s.roleCount;
    let up = (rc[0] * 0.007 + rc[2] * 0.009 + rc[1] * 0.018) * overhead(s) * (1 - 0.12 * s.up.fat) * (s.season === 3 ? 0.55 * (1 - honeyWinter(s)) : 1);
    s.upkeep = up;
    s.food -= up * DT;
    if (s.food < 0) {
      s.food = 0;
      s.starveT += DT;
      if (s.starveT > 6 && s.n > 0) {
        s.starveT = 0;
        let k = -1; for (let i = 0; i < s.n; i++) if (s.role[i] === R_S) { k = i; break; }
        killAnt(s, k >= 0 ? k : (s.rand() * s.n) | 0);
        s.events.push({ type: 'starve', msg: 'An ant starved. Bring in food!' });
      }
    } else s.starveT = 0;
    // a lone queen lives off her wing muscles
    if (s.n < 3 && s.food < 15) s.food += 0.15 * DT;
    // daughter colonies send food home
    if (s.daughters) { const add = tribute(s) / 60 * DT; s.food = Math.min(s.storeCap, s.food + add); s.incomeAcc += add; }
    // food spawning
    if (s.season !== 3) {
      const mult = s.season === 1 ? 1.35 : 1;
      for (let k = 0; k < AREAS.length; k++) {
        if (!s.unlocked[k]) continue;
        if (s.rand() < DT / (18 / mult)) spawnFood(s, k);
      }
    }
    // leaves fall in autumn
    if (s.season === 2 && s.rand() < DT / 25) { if (biome(s).leafFall) { spawnLeafAnywhere(s); if (biome(s).leafRate && s.rand() < biome(s).leafRate - 1) spawnLeafAnywhere(s); } else for (let k = 0; k < 4; k++) if (s.unlocked[k]) spawnFood(s, k); }
    for (let k = s.piles.length - 1; k >= 0; k--) {
      const p = s.piles[k];
      p.age = (p.age || 0) + DT;
      // untouched food spoils or gets carried off by others, making room for new finds
      if (p.amt <= 0 || (p.amt >= p.max && p.age > 110 && p.type !== 'protein')) s.piles.splice(k, 1);
    }
  }
  function spawnLeafAnywhere(s) {
    const open = AREAS.map((a, k) => k).filter(k => s.unlocked[k]);
    const k = open[(s.rand() * open.length) | 0];
    const A = AREAS[k];
    const x = A.x0 + 1 + Math.floor(s.rand() * (A.x1 - A.x0 - 2)), y = 2 + Math.floor(s.rand() * (SURF - 6));
    if (s.cell[y * W + x] === GRASS && s.piles.length < 26) addPile(s, 'leaf', x, y, 20 + Math.floor(s.rand() * 20));
  }

  function weatherStep(s) {
    if (s.rain) {
      s.rain.t += DT;
      if (s.rain.t > 4) {
        const inflow = s.rain.inten * 0.55 * s.entrances.length * (1 - 0.18 * s.up.mound);
        s.waterVol += inflow * DT;
      }
      if (s.rain.t >= s.rain.dur) {
        if (!s.rainFloodedChamber) unlock(s, 'dry');
        s.rain = null; s.events.push({ type: 'rainEnd', msg: 'The rain stopped.' });
      }
    } else if (s.time > s.nextRain && s.season !== 3) {
      const B = biome(s), inten = (s.season === 2 ? 1.2 : 0.8) * B.rainInt;
      s.rain = { t: 0, dur: (25 + s.rand() * 25) * B.rainDur, inten };
      s.rainFloodedChamber = false;
      const gap = (s.season === 2 ? 90 : s.season === 1 ? 200 : 130) * B.rainGap;
      s.nextRain = s.time + gap + s.rand() * gap;
      s.events.push({ type: 'rain', msg: B.rainInt > 1 ? 'Flash flood! A desert storm is pouring into your entrances.' : B.rainDur > 1 ? 'Rain! A long forest soak: water will seep into your entrances.' : 'Rain! Water will pour into your entrances.' });
    }
    // drain
    if (s.waterVol > 0) s.waterVol = Math.max(0, s.waterVol - (0.06 + 0.006 * s.waterVol) * DT);
    const f = Math.min(s.floodOrder.length, Math.floor(s.waterVol));
    if (f !== s.floodN) {
      s.floodN = f;
      s.water.fill(0);
      const zf = [0, 0, 0, 0, 0];
      for (let k = 0; k < f; k++) { const c = s.floodOrder[k]; s.water[c] = 1; zf[s.zone[c]]++; }
      s.zoneFlood = zf.map((v, z) => z ? (s.zoneDug[z] ? v / s.zoneDug[z] : 0) : v);
      if (s.rain && (zf[1] + zf[2] + zf[3] + zf[4]) > 0) s.rainFloodedChamber = true;
    }
    if (s.floodN > 0 && s.zoneFlood) {
      const zf = s.zoneFlood;
      if (zf[Z_STORE] > 0) s.food -= s.food * 0.015 * zf[Z_STORE] * DT;
      if (zf[Z_GARDEN] > 0) s.mulch -= s.mulch * 0.02 * zf[Z_GARDEN] * DT;
      const nf = s.zoneDug[Z_NURS] ? zf[Z_NURS] : zf[Z_QUEEN];
      if (nf > 0 && s.brood.length && s.rand() < 0.08 * nf * DT * s.brood.length) { s.brood.pop(); s.events.push({ type: 'flood', msg: 'Brood drowned in the flooded nursery! Water fills the deepest tunnels first: dig an empty shaft deeper than your chambers.' }); }
    }
  }

  function enemiesStep(s) {
    const year = s.year;
    swarmStep(s);
    // spiders in late spring to autumn
    if (s.season === 1 || (s.season === 2 && s.time % SEASON_LEN < 60)) {
      if (s.time > s.nextSpider) {
        const count = 1 + Math.floor((year - 1) / 2);
        if (s.n >= 25 && s.enemies.filter(e => e.k === 0).length < count) spawnSpider(s);
        s.nextSpider = s.time + 45 + s.rand() * 50;
      }
    }
    // raids
    if (s.rival.alive && s.season !== 3) {
      if (!s.raidWarned && s.time > s.nextRaid - 10) { s.raidWarned = true; s.events.push({ type: 'raidWarn', msg: 'Black ants are massing on the Rival Hill!' }); }
      if (s.time > s.nextRaid && s.n < 20) { s.nextRaid = s.time + 60; s.raidWarned = false; }
      else if (s.time > s.nextRaid) {
        const size = Math.min(40, 2 + s.raidCount + year);
        s.raidActive = { size, left: size, foodLost: 0 };
        for (let k = 0; k < size; k++) s.enemies.push({ k: 1, x: MOUND.x + (s.rand() - 0.5) * 3, y: MOUND.y + (s.rand() - 0.5) * 3, hp: 7 + year, mhp: 7 + year, a: 0, cd: 0, carry: 0, wait: k * 0.35 });
        s.raidCount++; s.raidWarned = false;
        s.nextRaid = s.time + 200 + s.rand() * 100;
        s.events.push({ type: 'raid', msg: 'Raid! Black ants are coming for your food.' });
      }
    }
    // rival defenders during an attack
    if (s.attack && s.rival.alive) {
      s.rival.defT += DT;
      const defenders = s.enemies.filter(e => e.k === 2).length;
      if (s.rival.defT > 1.0 && defenders < 10 + s.year * 3) {
        s.rival.defT = 0;
        s.enemies.push({ k: 2, x: MOUND.x + (s.rand() - 0.5) * 2, y: MOUND.y + (s.rand() - 0.5) * 2, hp: (8 + 2 * year) * (biome(s).rivalHp ? 1.25 : 1), mhp: (8 + 2 * year) * (biome(s).rivalHp ? 1.25 : 1), a: 0, cd: 0 });
      }
      s.attackT = (s.attackT || 0) + DT;
      let wave = 0; for (let i = 0; i < s.n; i++) if (s.cv[i] === -1) wave++;
      s.attackers = wave;
      if (s.rival.hp <= 0) conquer(s);
      else if (wave === 0) { s.attack = false; s.events.push({ type: 'raidFail', msg: 'Your army fell. The attack is over.' }); }
      else if (s.attackT > 120) { recall(s); s.events.push({ type: 'raidFail', msg: `The siege stalled. ${wave} soldiers fall back.` }); }
    } else if (s.rival.alive) {
      s.rival.hp = Math.min(s.rival.mhp, s.rival.hp + 2 * DT);
    }
    const armor = 1 + 0.3 * s.up.armor;
    moleStep(s); runStep(s);
    for (let k = s.enemies.length - 1; k >= 0; k--) {
      const e = s.enemies[k];
      if (e.k === 4) continue;
      if (e.wait > 0) { e.wait -= DT; continue; }
      // damage from ants nearby
      let dmg = 0, target = -1, td = 9;
      antsNear(s, e.x, e.y, 1.0, (i, d) => {
        const r = s.role[i];
        dmg += r === R_S ? 6 * armor : r === R_W ? 1 : 0.5;
        if (d < td) { td = d; target = i; }
      });
      e.hp -= dmg * DT;
      if (e.hp <= 0) {
        s.enemies.splice(k, 1);
        if (e.k === 0) { s.stats.spiders++; addPile(s, 'protein', Math.min(W - 1, Math.max(0, e.x | 0)), Math.min(SURF - 2, e.y | 0), 30); s.events.push({ type: 'kill', msg: biome(s).hunter[0].toUpperCase() + biome(s).hunter.slice(1) + ' killed! Its body is food now.' }); }
        else if (e.k === 3) { s.stats.armyKills++; if ((s.stats.armyKills & 3) === 0) addPile(s, 'protein', Math.min(W - 1, Math.max(0, e.x | 0)), Math.min(SURF - 2, Math.max(0, e.y | 0)), 6); }
        else if (e.k === 1) { if (s.raidActive) s.raidActive.left--; if (e.carry) s.food = Math.min(s.storeCap, s.food + e.carry); addPile(s, 'protein', Math.max(0, e.x | 0), Math.min(SURF - 2, e.y | 0), 2); checkRaidEnd(s); }
        continue;
      }
      if (e.k === 0) spiderStep(s, e, target, td);
      else if (e.k === 1) raiderStep(s, e, target, td, k);
      else if (e.k === 3) armyStep(s, e, target, td);
      else defenderStep(s, e, target, td);
      if (e.gone) { s.enemies.splice(k, 1); if (e.k === 1 && s.raidActive) { s.raidActive.left--; checkRaidEnd(s); } }
    }
  }
  // ---------- burrowers: a mole digs in from the side and eats its way through the nest ----------
  function moleStep(s) {
    const B = biome(s), name = B.burrower || 'mole';
    if (!s.mole) {
      if (!s.moleNext) s.moleNext = SEASON_LEN * 5 + s.rand() * SEASON_LEN;
      if (s.time < s.moleNext || s.n < 200 || (s.rival.alive && s.year < 6) || (s.season !== 1 && s.season !== 2)) return;
      const dir = s.rand() < 0.5 ? 1 : -1, y = SURF + 8 + Math.floor(s.rand() * (H - SURF - 16));
      const hp = 400 * (1 + 0.5 * Math.max(0, s.year - 2));
      const e = { k: 4, x: dir > 0 ? 0.5 : W - 0.5, y: y + 0.5, cx: dir > 0 ? 0 : W - 1, cy: y, prev: -1, prog: 0, hp, mhp: hp, a: dir > 0 ? 0 : Math.PI, cd: 0, inside: 0, leave: false, dir, tgt: -1, dug: 0 };
      s.mole = e; s.enemies.push(e);
      if (s.cell[y * W + e.cx] === ROCK) s.cell[y * W + e.cx] = SOIL;
      if (s.cell[y * W + e.cx] !== TUN) { s.run[y * W + e.cx] = s.cell[y * W + e.cx] === CLAY ? CLAY : SOIL; s.cell[y * W + e.cx] = TUN; s.zone[y * W + e.cx] = 0; s.changed.push(y * W + e.cx); s.dirty = true; }
      s.events.push({ type: 'raidWarn', msg: `A ${name} is burrowing toward your nest from the ${dir > 0 ? 'west' : 'east'}! Soldiers fight it once it breaks in.` });
      return;
    }
    const e = s.mole, ci = e.cy * W + e.cx;
    // damage from ants in contact (underground)
    // only about eight ants fit around it in a tunnel
    let nS = 0, nO = 0, near = -1, nd = 9; const armor = 1 + 0.3 * s.up.armor;
    for (let i = 0; i < s.n; i++) {
      if (!s.under[i]) continue;
      const dx = s.ax[i] - e.x, dy = s.ay[i] - e.y; if (dx > 1.4 || dx < -1.4 || dy > 1.4 || dy < -1.4) continue;
      if (s.role[i] === R_S) nS++; else nO++;
      const d = Math.abs(dx) + Math.abs(dy); if (d < nd) { nd = d; near = i; }
    }
    const bS = Math.min(8, nS), dmg = bS * 6 * armor + Math.min(8 - bS, nO);
    e.hp -= dmg * DT;
    if (e.hp <= 0) {
      const gain = Math.round(40 + 10 * s.year);
      s.food = Math.min(s.storeCap, s.food + gain);
      s.stats.moleKills = (s.stats.moleKills || 0) + 1; if (!e.fled) s.stats.molesBeaten = (s.stats.molesBeaten || 0) + 1;
      s.events.push({ type: 'kill', msg: `The ${name} is dead! Your ants feast on it: +${gain} food.` });
      endMole(s); return;
    }
    if (!e.leave && (e.hp < e.mhp * 0.35 || e.inside > 45)) {
      e.leave = true; e.tgt = -1;
      if (e.hp < e.mhp * 0.35) { e.fled = true; s.stats.molesBeaten = (s.stats.molesBeaten || 0) + 1; s.events.push({ type: 'raidEnd', msg: `The ${name} flees, bitten all over!` }); }
    }
    // eat: ants, brood, stores
    e.cd -= DT;
    if (e.inside > 0 && !e.leave && e.cd <= 0) {
      e.cd = 0.8; const z = s.zone[ci];
      if (z === Z_NURS && s.brood.length) { s.brood.pop(); s.stats.moleAte = (s.stats.moleAte || 0) + 1; }
      else if (z === Z_STORE && s.food > 0) { const b = Math.min(s.food, 10 + 1.5 * s.year); s.food -= b; s.stats.moleFood = (s.stats.moleFood || 0) + b; }
      if (near >= 0 && nd < 1.6) { s.hp[near] -= 25; if (s.hp[near] <= 0) { killAnt(s, near); s.stats.moleAte = (s.stats.moleAte || 0) + 1; } }
    }
    // pick a target: a chamber cell, or the map edge when leaving
    e.life = (e.life || 0) + DT;
    if (e.life > 150 && !e.leave) { e.leave = true; e.tgt = -1; }
    if (e.life > 240) { s.events.push({ type: 'raidEnd', msg: `The ${name} gave up and burrowed away.` }); endMole(s); return; }
    if (e.leave && e.tgt < 0) {
      // nearest open edge cell
      let bt = -1, bd = 1e9;
      for (let y = SURF + 2; y < H - 1; y++) for (const x of [0, W - 1]) { const j = y * W + x; if (s.cell[j] === ROCK) continue; const d = Math.abs(x - e.cx) + Math.abs(y - e.cy); if (d < bd) { bd = d; bt = j; } }
      e.tgt = bt; e.path = null;
    } else if (!e.leave && (e.tgt < 0 || e.tgt === ci)) {
      const want = [Z_NURS, Z_STORE, Z_QUEEN][(s.rand() * 3) | 0], c = [];
      for (let i = SURF * W; i < N; i++) if (s.cell[i] === TUN && s.zone[i] === want) c.push(i);
      if (!c.length) for (let i = SURF * W; i < N; i++) if (s.cell[i] === TUN && s.zone[i] === Z_QUEEN) c.push(i);
      e.tgt = c.length ? c[(s.rand() * c.length) | 0] : ENTRANCE_X + (SURF + 8) * W;
      e.path = null;
    }
    if (!e.path || s.tick % 90 === 0) { e.path = e.path || new Int16Array(N); molePath(s, e.path, e.tgt); }
    // move cell to cell; digging is slow, running along tunnels fast
    const tx = e.tgt % W, ty = (e.tgt / W) | 0;
    const cur = s.cell[ci], spd = (cur === TUN && e.inside > 0 ? 2.2 : 1.1) * (e.leave ? 1.3 : 1);
    e.prog += spd * DT;
    const fx = e.cx + 0.5, fy = e.cy + 0.5;
    e.x += (fx - e.x) * 0.25; e.y += (fy - e.y) * 0.25;
    if (e.prog >= (cur === CLAY ? 2.2 : 1)) {
      e.prog = 0;
      let best = -1, bs = 1e9;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = e.cx + dx, ny = e.cy + dy; if (nx < 0 || nx >= W || ny <= SURF || ny >= H - 1) continue;
        const j = ny * W + nx; if (s.cell[j] === ROCK || j === e.prev || e.path[j] < 0) continue;
        const sc = e.path[j] + (s.cell[j] === TUN ? -0.4 : 0) + s.rand() * 0.8;
        if (sc < bs) { bs = sc; best = j; }
      }
      if (best < 0) best = e.prev >= 0 ? e.prev : ci;
      e.prev = ci; e.cx = best % W; e.cy = (best / W) | 0;
      e.a = Math.atan2(e.cy + 0.5 - e.y, e.cx + 0.5 - e.x);
      if (s.cell[best] !== TUN) {
        s.run[best] = s.cell[best] === CLAY ? CLAY : SOIL; s.cell[best] = TUN; s.zone[best] = 0; s.mark[best] = 0; s.changed.push(best); s.dirty = true; e.dug++;
      } else if (!e.reach && s.dEnt[best] >= 0) {
        e.reach = true; s.dirty = true;
        s.events.push({ type: 'raidWarn', msg: `The ${name} broke into the nest! Soldiers, to the galleries!` });
      }
      if (e.leave && (e.cx === 0 || e.cx === W - 1 || e.cy * W + e.cx === e.tgt)) { s.events.push({ type: 'raidEnd', msg: `The ${name} is gone. Its run will settle back into soil.` }); endMole(s); return; }
    }
    if (e.reach) {
      if (s.zone[e.cy * W + e.cx] || s.dEnt[e.cy * W + e.cx] >= 0) e.inside += DT;
      if (s.tick % 10 === 0) { const mc = e.cy * W + e.cx; bfs(s, s.dMole, i => i === mc); }
    }
  }
  // ---------- old burrower runs settle back into soil, far end first; Undo marks them for the ants to pack ----------
  function runStep(s) {
    if (s.mole || s.tick % 15) return;
    let best = -1, bs = -2;
    for (let i = SURF * W; i < N; i++) {
      const r = s.run[i]; if (!r) continue;
      if (s.cell[i] !== TUN || s.zone[i]) { s.run[i] = 0; continue; } // dug over or made into a chamber: it is the colony's now
      const pend = r & 0x80;
      const sc = (pend ? 1e5 : 0) + (s.dEnt[i] < 0 ? 5e4 : s.dEnt[i]);
      if (sc > bs) { bs = sc; best = i; }
    }
    if (best < 0) return;
    if (bs >= 1e5 ? s.tick % 30 : s.tick % 120) return; // packing: a cell a second; settling: a cell every 4 s
    const bx = best % W + 0.5, by = (best / W | 0) + 0.5;
    const cut = s.dEnt[best] < 0; // cut off from the nest: ants in there climb out rather than wait
    for (let i = 0; i < s.n; i++) if (s.under[i] && Math.abs(s.ax[i] - bx) < 0.7 && Math.abs(s.ay[i] - by) < 0.7) {
      if (!cut) return; // wait for the ant to step out
      const c = randTunnel(s, Z_QUEEN); s.ax[i] = c % W + 0.5; s.ay[i] = (c / W | 0) + 0.5; s.st[i] = S_IDLE;
    }
    s.cell[best] = s.run[best] & 0x7f; s.run[best] = 0; s.mark[best] = 0; s.dig[best] = 0;
    s.changed.push(best); s.dirty = true; s.stats.runFilled = (s.stats.runFilled || 0) + 1;
  }
  function runLeft(s) { let n = 0; for (let i = SURF * W; i < N; i++) if (s.run[i]) n++; return n; }
  const MQ = new Int32Array(N);
  function molePath(s, out, tgt) {
    out.fill(-1); out[tgt] = 0; let qh = 0, qt = 0; MQ[qt++] = tgt;
    while (qh < qt) {
      const i = MQ[qh++], d = out[i] + 1, x = i % W;
      for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) {
        if (j <= SURF * W + W || j >= N - W || out[j] >= 0 || s.cell[j] === ROCK) continue;
        out[j] = d; MQ[qt++] = j;
      }
    }
  }
  function moleSave(e) {
    const o = {}; for (const k of ['hp', 'mhp', 'cx', 'cy', 'dir', 'leave', 'fled', 'reach', 'inside', 'life', 'dug', 'tgt']) if (e[k] != null) o[k] = typeof e[k] === 'number' ? Math.round(e[k] * 10) / 10 : e[k];
    return o;
  }
  // a burrower that was in the soil when you left plays out its visit in one go
  function moleOffline(s) {
    const e = s.mole; if (!e) return null;
    const name = biome(s).burrower || 'mole';
    const rc = s.roleCount, armor = 1 + 0.3 * s.up.armor;
    const bS = Math.min(8, rc[R_S]), dps = bS * 6 * armor + Math.min(8 - bS, rc[R_W] + rc[R_SC]) * 0.5;
    const left = Math.max(5, 45 - (e.inside || 0)), tFlee = dps > 0 ? Math.max(0, e.hp - e.mhp * 0.35) / dps : 1e9;
    const tIn = Math.min(left, tFlee), bites = tIn / 0.8;
    const fLost = Math.min(s.food, bites / 3 * (10 + 1.5 * s.year)), bLost = Math.min(s.brood.length, Math.round(bites / 3));
    let aLost = Math.min(Math.max(0, s.n - 20), Math.round(bites / 3 * (rc[R_S] ? 0.25 : 0.5)));
    s.food -= fLost; s.brood.length -= bLost;
    for (let i = s.n - 1; i >= 0 && aLost > 0; i--) if (s.role[i] !== R_S || !rc[R_W]) { killAnt(s, i); aLost--; }
    let out = 'left';
    const killed = tFlee < left && dps > 0 && e.mhp * 0.35 / dps < (rc[R_S] >= 6 ? 12 : 4);
    if (tFlee < left || killed) { if (!e.fled) s.stats.molesBeaten = (s.stats.molesBeaten || 0) + 1; out = 'fled'; }
    let gain = 0;
    if (killed) { gain = Math.round(40 + 10 * s.year); s.food = Math.min(s.storeCap, s.food + gain); s.stats.moleKills = (s.stats.moleKills || 0) + 1; out = 'killed'; }
    s.stats.moleFood = (s.stats.moleFood || 0) + fLost; s.stats.moleAte = (s.stats.moleAte || 0) + bLost;
    endMole(s);
    return { name, out, food: Math.round(fLost), brood: bLost, gain };
  }
  function endMole(s) {
    s.enemies = s.enemies.filter(x => x !== s.mole); s.mole = null; s.dMole.fill(-1);
    s.moleNext = s.time + SEASON_LEN * 4 * (1.6 + 0.8 * s.rand());
  }
  function checkRaidEnd(s) {
    if (s.raidActive && s.raidActive.left <= 0) {
      if (s.raidActive.foodLost < 1) { unlock(s, 'raid'); }
      s.stats.raidsBeaten++;
      s.events.push({ type: 'raidEnd', msg: s.raidActive.foodLost < 1 ? 'Raid beaten off! Not a crumb lost.' : `The raid is over. They took ${Math.round(s.raidActive.foodLost)} food.` });
      s.raidActive = null;
    }
  }
  function spawnSpider(s) {
    const open = []; for (let x = 0; x < W; x++) if (s.unlocked[COL_AREA[x]]) open.push(x);
    const x = open[(s.rand() * open.length) | 0];
    const hp = 45 * (1 + 0.45 * (s.year - 1)) * biome(s).hunterHp;
    s.enemies.push({ k: 0, x: x + 0.5, y: 1, hp, mhp: hp, a: Math.PI / 2, cd: 0, life: 75 });
    s.events.push({ type: 'spider', msg: `A ${biome(s).hunter} is hunting on the surface!` });
  }
  function moveEnemy(s, e, spd, ignoreLock) {
    const nx = e.x + Math.cos(e.a) * spd * DT, ny = e.y + Math.sin(e.a) * spd * DT;
    if (surfOK(s, nx, ny, ignoreLock)) { e.x = nx; e.y = ny; } else e.a += Math.PI * (0.5 + s.rand());
  }
  function spiderStep(s, e, target, td) {
    e.life -= DT; e.cd -= DT;
    if (e.life <= 0) { e.a = -Math.PI / 2; moveEnemy(s, e, 2.5); if (e.y < 1.2) e.gone = true; return; }
    if (target >= 0 && td < 0.8 && e.cd <= 0) {
      s.hp[target] -= 12;
      if (s.hp[target] <= 0) { killAnt(s, target); e.cd = 7; }
      else e.cd = 0.5;
      return;
    }
    if (e.cd > 0.6) { e.eating = true; return; } // eating
    e.eating = false;
    // hunt nearest ant within 9
    let best = -1, bd = 9;
    antsNear(s, e.x, e.y, 9, (i, d) => { if (d < bd) { bd = d; best = i; } });
    if (best >= 0) e.a += angDiff(e.a, Math.atan2(s.ay[best] - e.y, s.ax[best] - e.x)) * 0.2;
    else e.a += (s.rand() - 0.5) * 0.3;
    moveEnemy(s, e, best >= 0 ? 2.3 : 1.4);
  }
  function raiderStep(s, e, target, td, k) {
    e.cd -= DT;
    if (target >= 0 && td < 0.9 && !e.carry) {
      if (e.cd <= 0) { s.hp[target] -= 2; e.cd = 1.4; if (s.hp[target] <= 0) killAnt(s, target); }
      if (s.role[target] === R_S) return;
    }
    if (e.carry) {
      e.a += angDiff(e.a, Math.atan2(MOUND.y - e.y, MOUND.x - e.x)) * 0.2;
      moveEnemy(s, e, 2.2, true);
      if (Math.hypot(MOUND.x - e.x, MOUND.y - e.y) < 1.5) e.gone = true;
      return;
    }
    if (!s.entrances.length) { e.gone = true; return; }
    const ex = nearestEntrance(s, e.x) + 0.5, ey = SURF - 0.5;
    e.a += angDiff(e.a, Math.atan2(ey - e.y, ex - e.x)) * 0.25 + (s.rand() - 0.5) * 0.2;
    moveEnemy(s, e, 2.4, true);
    if (Math.hypot(ex - e.x, ey - e.y) < 0.9) {
      const take = Math.min(s.food, 5);
      s.food -= take; e.carry = take; if (s.raidActive) s.raidActive.foodLost += take;
    }
  }
  function defenderStep(s, e, target, td) {
    e.cd -= DT;
    if (target >= 0 && td < 0.9) { if (e.cd <= 0) { s.hp[target] -= 3.5; e.cd = 0.8; if (s.hp[target] <= 0) killAnt(s, target); } return; }
    let best = -1, bd = 10;
    antsNear(s, e.x, e.y, 10, (i, d) => { if (d < bd) { bd = d; best = i; } });
    if (best >= 0) e.a += angDiff(e.a, Math.atan2(s.ay[best] - e.y, s.ax[best] - e.x)) * 0.3;
    else e.a += angDiff(e.a, Math.atan2(MOUND.y - e.y, MOUND.x - e.x)) * 0.1 + (s.rand() - 0.5) * 0.4;
    moveEnemy(s, e, 2.2, true);
    if (!s.attack) e.gone = Math.hypot(MOUND.x - e.x, MOUND.y - e.y) < 2;
  }
  function conquer(s) {
    s.rival.alive = false; s.attack = false; s.unlocked[4] = true; s.dirty = true;
    for (let i = 0; i < s.n; i++) if (s.cv[i] === -1) s.cv[i] = 0;
    s.enemies = s.enemies.filter(e => e.k === 0 || e.k === 4);
    s.raidActive = null;
    s.swarmNext = s.time + SEASON_LEN * 1.5;
    s.food = Math.min(s.storeCap, s.food + 1500);
    addPile(s, 'protein', MOUND.x | 0, MOUND.y | 0, 200);
    unlock(s, 'conquer');
    s.events.push({ type: 'conquer', msg: 'The Rival Hill has fallen! Its land and stores are yours.' });
  }

  function perSecond(s) {
    s.incomeEMA = s.incomeEMA * 0.97 + s.incomeAcc * 0.03;
    if (s.season !== 3 && !s.rain) s.goodEMA = (s.goodEMA || 0) * 0.99 + s.incomeAcc * 0.01;
    s.incomeAcc = 0;
    s.stats.peak = Math.max(s.stats.peak, s.n);
    const st = s.stats, rc = s.roleCount;
    if (st.delivered >= 1) unlock(s, 'crumb');
    if (st.delivered >= 500) unlock(s, 'haul');
    if (st.dug >= 50) unlock(s, 'dig');
    if (st.dug >= 400) unlock(s, 'excavator');
    if (s.zoneDug[Z_NURS] >= 4) unlock(s, 'nursery');
    if (st.fungus >= 100) unlock(s, 'fungus');
    if (s.n >= 50) unlock(s, 'pop50');
    if (s.n >= 150) unlock(s, 'pop150');
    if (s.n >= 400) unlock(s, 'pop400');
    if (s.n >= 1000) unlock(s, 'pop1000');
    if (st.spiders >= 1) unlock(s, 'spider');
    if (st.spiders >= 10) unlock(s, 'spider10');
    if (st.swarms >= 1) unlock(s, 'swarm');
    if (st.armyKills >= 100) unlock(s, 'swarmKill');
    if (s.daughters >= 1) unlock(s, 'flight');
    if (s.daughters >= 5) unlock(s, 'dynasty');
    if (s.honeypots >= 10) unlock(s, 'pantry');
    if ((st.molesBeaten || 0) >= 1) unlock(s, 'mole');
    if ((st.moleKills || 0) >= 5) unlock(s, 'mole5');
    if (st.winters >= 1) unlock(s, 'winter');
    if (st.winters >= 5) unlock(s, 'winter5');
    if (s.unlocked[1] && s.unlocked[2] && s.unlocked[3]) unlock(s, 'explorer');
    if (s.food >= 2000) unlock(s, 'store2k');
    if (s.food >= 5000) unlock(s, 'store5k');
    if (rc[R_S] >= 50) unlock(s, 'army');
    if (rc[R_SC] >= 30) unlock(s, 'scouts');
    const g0 = s.goal;
    while (s.goal < GOALS.length - 1 && GOALS[s.goal].check(s)) s.goal++;
    if (s.goal !== g0) s.events.push({ type: 'goal', msg: 'Goal done! Next: ' + GOALS[s.goal].text.split('.')[0] + '.' });
  }
  // contextual advice shown in place of the goal when the nest is full
  function adviceStep(s) {
    const full = s.n + s.brood.length >= s.housing - 1 && s.n >= 10;
    s.fullT = full ? (s.fullT || 0) + DT : 0;
    const plans = s.markedCount - s.unconnected;
    const was = s.advice;
    s.advice = s.fullT > 12 && plans < 8 && s.housing < 2400 ? 'house' : null;
    if (s.advice && !was && s.time > (s._adviceT || 0)) { s._adviceT = s.time + 240; s.events.push({ type: 'house', msg: 'The nest is full! Plan chambers so the queen can keep laying.' }); }
  }
  // how many tunnel cells a typical and a heavy rain would fill, given the current entrances
  function floodRisk(s) {
    const B = biome(s), ent = s.entrances.length, mk = 1 - 0.18 * s.up.mound;
    const vol = (inten, dur) => { let v = 0, peak = 0; for (let t = 0; t < dur + 40; t += 0.5) { if (t > 4 && t < dur) v += inten * 0.55 * ent * mk * 0.5; v = Math.max(0, v - (0.06 + 0.006 * v) * 0.5); if (v > peak) peak = v; } return peak; };
    return { typical: Math.floor(vol(1.0 * B.rainInt, 37.5 * B.rainDur)), heavy: Math.floor(vol(1.2 * B.rainInt, 50 * B.rainDur)) };
  }
  function unlock(s, id) {
    if (s.ach[id]) return;
    s.ach[id] = Math.floor(s.time);
    const a = ACH.find(a => a.id === id);
    s.events.push({ type: 'ach', msg: 'Achievement: ' + (a ? a.name : id) });
  }

  // ---------- player actions ----------
  function markDig(s, x, y, on) {
    if (!inB(x, y) || y < SURF) return false;
    const i = y * W + x;
    if (on) {
      if (!diggable(s, i) || s.mark[i]) return false;
      s.mark[i] = 1; s.zone[i] = 0;
    } else {
      if (!s.mark[i]) return false;
      s.mark[i] = 0; s.dig[i] = 0; s.zone[i] = s.cell[i] === TUN ? s.zone[i] : 0;
    }
    s.dirty = true; return true;
  }
  function placeChamber(s, x, y, z) {
    let n = 0, rez = 0;
    shapeChamber(y, x, (cx, cy) => {
      if (!inB(cx, cy) || cy <= SURF) return;
      const i = cy * W + cx;
      if (s.cell[i] === TUN) { if (s.zone[i] !== Z_QUEEN && s.zone[i] !== z) { s.zone[i] = z; s.changed.push(i); rez++; } return; }
      if (!diggable(s, i)) return;
      s.mark[i] = 1; s.zone[i] = z; n++;
    });
    if (n || rez) s.dirty = true;
    return n + rez;
  }
  // plan the shortest tunnel from the nest to a cut-off plan at (x, y); gives up past maxLen cells
  function connectPlan(s, x, y, maxLen) {
    if (!inB(x, y) || y <= SURF) return 0;
    const start = y * W + x, prev = new Int32Array(N).fill(-2), q = [start]; prev[start] = -1;
    for (let h = 0; h < q.length; h++) {
      const i = q[h];
      if (s.cell[i] === TUN && s.dEnt[i] >= 0) {
        const path = []; for (let j = prev[i]; j >= 0; j = prev[j]) if (!s.mark[j] && diggable(s, j)) path.push(j);
        if (path.length > (maxLen || 40)) return 0;
        for (const j of path) { s.mark[j] = 1; s.zone[j] = 0; }
        s.dirty = true; return path.length || -1;
      }
      const cx = i % W;
      for (const j of [i - W, i - 1, i + 1, i + W]) {
        if (j < (SURF + 1) * W || j >= N || prev[j] !== -2) continue;
        if ((j === i - 1 && cx === 0) || (j === i + 1 && cx === W - 1)) continue;
        if (s.cell[j] === TUN || diggable(s, j)) { prev[j] = i; q.push(j); }
      }
    }
    return 0;
  }
  function fillCell(s, x, y) {
    // erase marks, or unzone dug cells (except queen chamber)
    if (!inB(x, y) || y < SURF) return false;
    const i = y * W + x;
    if (s.mark[i]) { s.mark[i] = 0; s.dig[i] = 0; if (s.cell[i] !== TUN) s.zone[i] = 0; s.dirty = true; return true; }
    if (s.cell[i] === TUN && s.zone[i] && s.zone[i] !== Z_QUEEN) { s.zone[i] = 0; s.changed.push(i); s.dirty = true; return true; }
    if (s.cell[i] === TUN && s.run[i] && !(s.run[i] & 0x80) && !(s.mole && s.mole.cy * W + s.mole.cx === i)) { s.run[i] |= 0x80; return true; }
    return false;
  }
  function buyUpgrade(s, id) {
    const u = UPGRADES.find(u => u.id === id); if (!u) return false;
    const lvl = s.up[id]; if (lvl >= u.max) return false;
    const c = upCost(u, lvl); if (s.food < c) return false;
    s.food -= c; s.up[id]++;
    if (id === 'galleries') s.dirty = true;
    if (id === 'armor') for (let i = 0; i < s.n; i++) if (s.role[i] === R_S) s.hp[i] = maxHp(s, R_S);
    return true;
  }
  function buyArea(s, k) {
    const A = AREAS[k]; if (!A || s.unlocked[k] || A.cost < 0) return false;
    if (s.food < A.cost || s.n < A.ants) return false;
    s.food -= A.cost; s.unlocked[k] = true; s.dirty = true;
    for (let j = 0; j < 2; j++) spawnFood(s, k);
    s.events.push({ type: 'area', msg: A.name + ' is open! New food out there.' });
    return true;
  }
  function startAttack(s) {
    if (!s.rival.alive || s.roleCount[R_S] < 15) return false;
    s.attack = true; s.rival.defT = 0; s.attackT = 0;
    for (let i = 0; i < s.n; i++) if (s.role[i] === R_S) { s.cv[i] = -1; if (s.st[i] === S_GUARD) s.st[i] = S_RAID; else if (s.under[i]) s.st[i] = S_OUT; }
    s.events.push({ type: 'attack', msg: 'Your soldiers march on the Rival Hill!' });
    return true;
  }
  function recall(s) { s.attack = false; for (let i = 0; i < s.n; i++) if (s.cv[i] === -1) s.cv[i] = 0; }

  // ---------- late game: army ant swarms and nuptial flights ----------
  function swarmStep(s) {
    if (s.rival.alive) return;
    if (!s.swarmNext) s.swarmNext = s.time + SEASON_LEN;
    if (!s.swarm && s.season !== 3 && s.time > s.swarmNext - 15 && !s.swarmWarned) {
      s.swarmWarned = true; s.swarmDir = s.rand() < 0.5 ? 1 : -1;
      s.events.push({ type: 'swarmWarn', msg: `An army ant swarm is coming from the ${s.swarmDir > 0 ? 'west' : 'east'}! Fight it, or seal the nest.` });
    }
    if (!s.swarm && s.swarmWarned && s.time > s.swarmNext) {
      const size = Math.min(80, 20 + 8 * s.swarmCount + 2 * s.year), hp = 10 + s.year;
      const dir = s.swarmDir || 1;
      for (let k = 0; k < size; k++) {
        const y = 3 + s.rand() * (SURF - 7);
        s.enemies.push({ k: 3, x: dir > 0 ? 0.5 : W - 0.5, y, hp, mhp: hp, a: dir > 0 ? 0 : Math.PI, cd: 0, dir, wait: (k % 20) * 0.5 + Math.floor(k / 20) * 4, ph: s.rand() * 6 });
      }
      s.swarm = { size, lost: 0 }; s.swarmCount++; s.swarmWarned = false;
      s.events.push({ type: 'swarm', msg: 'The swarm is here!' });
    }
    if (s.swarm && !s.enemies.some(e => e.k === 3)) {
      s.stats.swarms++;
      s.events.push({ type: 'swarmEnd', msg: s.sealed ? 'The swarm has passed. The nest is open again.' : 'The swarm has passed.' });
      s.swarm = null; s.sealed = false;
      s.swarmNext = s.time + SEASON_LEN * (2 + s.rand());
    }
  }
  function armyStep(s, e, target, td) {
    e.cd -= DT;
    e.life = (e.life || 0) + DT;
    if (e.life > 100) { e.gone = true; return; }
    if (target >= 0 && td < 0.9 && e.cd <= 0) { s.hp[target] -= 3; e.cd = 1; if (s.hp[target] <= 0) killAnt(s, target); }
    // march across the meadow in a wavy front
    e.ph += DT * 1.3;
    const want = (e.dir > 0 ? 0 : Math.PI) + Math.sin(e.ph) * 0.6;
    e.a += angDiff(e.a, want) * 0.2;
    moveEnemy(s, e, td < 0.9 ? 0.6 : 1.9, true);
    // strip food piles on the way
    for (const p of s.piles) if (Math.abs(p.x - e.x) < 1.5 && Math.abs(p.y - e.y) < 1.5) p.amt -= 1.5 * DT;
    // an open entrance lets them in to grab brood or food
    if (!s.sealed && e.y > SURF - 2.5) for (const x of s.entrances) {
      if (Math.abs(x + 0.5 - e.x) < 0.9) {
        if (s.brood.length) s.brood.pop(); else s.food = Math.max(0, s.food - 8);
        if (s.swarm) s.swarm.lost++;
        e.gone = true; break;
      }
    }
    if (e.x <= 0.3 && e.dir < 0 || e.x >= W - 0.3 && e.dir > 0) e.gone = true;
  }
  function setSealed(s, on) {
    if (on && !(s.swarm || s.swarmWarned)) return false;
    s.sealed = !!on; return true;
  }
  // ---------- honeypot ants ----------
  // A worker fed until its abdomen swells; it hangs from a Food Store ceiling as living storage.
  // Each one holds HONEY_CAP more food and, in winter, feeds the colony from its own crop.
  const HONEY_CAP = 60;
  function maxPots(s) { return Math.min(30, Math.floor((s.zoneDug ? s.zoneDug[Z_STORE] : 0) / 2)); }
  function honeyCost(s) { return Math.round(40 * Math.pow(1.1, s.honeypots)); }
  function honeyWinter(s) { return Math.min(0.3, 0.015 * s.honeypots); }
  function canHoney(s) { return s.n >= 150 && s.honeypots < maxPots(s) && s.food >= honeyCost(s) && s.roleCount[R_W] > 10; }
  function raiseHoneypot(s) {
    if (!canHoney(s)) return false;
    s.food -= honeyCost(s);
    for (let i = s.n - 1; i >= 0; i--) if (s.role[i] === R_W && s.under[i]) { killAnt(s, i); s.stats.died--; break; }
    s.honeypots++; s.dirty = true;
    s.events.push({ type: 'honey', msg: s.honeypots === 1 ? 'Your first honeypot ant hangs in the store, swelling with food.' : '' });
    return true;
  }
  function flightCost(s) { return Math.round(1000 * Math.pow(1.35, s.daughters)); }
  function tribute(s) { let t = 0; for (let k = 0; k < s.daughters; k++) t += 25 * Math.pow(1.35, k); return t; }
  function canFly(s) { return !s.rival.alive && s.season <= 1 && s.n >= 200 && s.food >= flightCost(s); }
  function nuptialFlight(s) {
    if (!canFly(s)) return false;
    s.food -= flightCost(s);
    // winged queens and their escorts leave
    let left = 20; for (let i = s.n - 1; i >= 0 && left > 0; i--) if (s.role[i] === R_W && s.under[i]) { killAnt(s, i); s.stats.died--; left--; }
    s.daughters++;
    s.events.push({ type: 'flight', msg: `Winged queens take flight! Daughter colony #${s.daughters} will send food home.` });
    return true;
  }

  // ---------- save / load ----------
  function rle(arr) { let out = [], prev = arr[0], run = 0; for (let i = 0; i < arr.length; i++) { if (arr[i] === prev && run < 4000) run++; else { out.push(prev + ':' + run); prev = arr[i]; run = 1; } } out.push(prev + ':' + run); return out.join(','); }
  function unrle(str, arr) { let p = 0; for (const tok of str.split(',')) { const [v, r] = tok.split(':').map(Number); for (let k = 0; k < r && p < arr.length; k++) arr[p++] = v; } }
  function serialize(s) {
    const rc = [0, 0, 0]; for (let i = 0; i < s.n; i++) rc[s.role[i]]++;
    return {
      v: 1, savedAt: Date.now(), seed: s.seed, time: s.time,
      cell: rle(s.cell), zone: rle(s.zone), mark: rle(s.mark),
      food: s.food, mulch: s.mulch, ants: rc, brood: s.brood.map(b => [b.r, Math.round(b.t)]),
      piles: s.piles.map(p => [p.type, +p.x.toFixed(1), +p.y.toFixed(1), Math.round(p.amt), p.max]),
      mix: s.mix, reserve: s.reserve, up: s.up, unlocked: s.unlocked, rival: { alive: s.rival.alive, hp: Math.round(s.rival.hp), mhp: s.rival.mhp },
      nextRain: s.nextRain, nextSpider: s.nextSpider, nextRaid: s.nextRaid, biome: s.biome, raidCount: s.raidCount, swarmNext: s.swarmNext, swarmCount: s.swarmCount, moleNext: s.moleNext, daughters: s.daughters, honeypots: s.honeypots,
      run: s.run.some(v => v) ? rle(s.run) : undefined, mole: s.mole ? moleSave(s.mole) : undefined,
      stats: s.stats, ach: s.ach, goal: s.goal, incomeEMA: s.incomeEMA, goodEMA: s.goodEMA || 0, waterVol: s.waterVol, lastSeason: s.lastSeason,
    };
  }
  function deserialize(d) {
    const s = create(d.seed, d.biome);
    s.n = 0; s.piles = []; s.enemies = [];
    s.time = d.time || 0;
    unrle(d.cell, s.cell); unrle(d.zone, s.zone); if (d.mark) unrle(d.mark, s.mark);
    smoothBlobs(s);
    s.food = d.food || 0; s.mulch = d.mulch || 0;
    if (d.mix) s.mix = d.mix;
    if (d.reserve != null) s.reserve = d.reserve;
    for (const k in (d.up || {})) if (k in s.up) s.up[k] = d.up[k];
    if (d.unlocked) for (let k = 0; k < s.unlocked.length; k++) s.unlocked[k] = !!d.unlocked[k];
    if (d.rival) { Object.assign(s.rival, d.rival); s.rival.mhp = Math.max(s.rival.mhp, 5000); }
    for (const k of ['nextRain', 'nextSpider', 'nextRaid', 'raidCount', 'swarmNext', 'swarmCount', 'moleNext', 'daughters', 'honeypots', 'goal', 'incomeEMA', 'goodEMA', 'waterVol', 'lastSeason']) if (d[k] != null) s[k] = d[k];
    if (d.stats) Object.assign(s.stats, d.stats);
    if (d.ach) s.ach = d.ach;
    s.season = Math.floor(s.time / SEASON_LEN) % 4; s.lastSeason = s.season; s.year = Math.floor(s.time / (SEASON_LEN * 4)) + 1;
    if (d.run) unrle(d.run, s.run);
    recompute(s);
    if (d.mole && d.mole.hp > 0) { const e = Object.assign({ k: 4, prog: 0, cd: 0, a: 0, prev: -1, path: null }, d.mole); e.x = e.cx + 0.5; e.y = e.cy + 0.5; s.mole = e; s.enemies.push(e); if (e.reach) { const mc = e.cy * W + e.cx; bfs(s, s.dMole, i => i === mc); } else s.dMole.fill(-1); }
    const ants = d.ants || [6, 0, 2];
    for (let r = 0; r < 3; r++) for (let k = 0; k < ants[r]; k++) spawnAnt(s, r, randTunnel(s, 0));
    s.brood = (d.brood || []).map(b => ({ r: b[0], t: b[1] }));
    for (const p of d.piles || []) s.piles.push({ type: p[0], x: p[1], y: p[2], amt: p[3], max: p[4] || p[3] });
    if (s.raidCount && s.nextRaid < s.time) s.nextRaid = s.time + 60;
    return s;
  }
  // offline progress: capped at 8 hours, half efficiency
  function offline(s, secs) {
    const cap = 8 * 3600; const t = Math.min(cap, Math.max(0, secs));
    if (!(t >= 30)) return null;
    const startFood = s.food, startN = s.n, startDug = s.stats.dug;
    if (s.dirty) recompute(s);
    // workers finish planned digging (half speed, a few diggers)
    const workers = s.roleCount ? s.roleCount[R_W] : s.n;
    let digs = Math.floor(t * 0.5 * Math.min(8, 2 + workers * 0.3) / 2.5 * (biome(s).dig || 1));
    const digPlans = () => {
      while (digs > 0 && s.frontier) {
        let done = 0;
        for (let i = (SURF + 1) * W; i < N && digs > 0; i++) {
          if (!s.markOK[i] || !s.mark[i] || !diggable(s, i)) continue;
          const x = i % W;
          if (!((x > 0 && s.cell[i - 1] === TUN) || (x < W - 1 && s.cell[i + 1] === TUN) || s.cell[i - W] === TUN || (i + W < N && s.cell[i + W] === TUN))) continue;
          s.cell[i] = TUN; s.mark[i] = 0; s.dig[i] = 0; s.changed.push(i); s.stats.dug++; digs--; done++;
        }
        recompute(s);
        if (!done) break;
      }
    };
    digPlans();
    // with nothing left to dig and the nest (or the stores) full, the workers dig a Food Store of their own
    let selfDug = 0, selfLeft = Math.min(s._selfMax || 1, Math.floor(t / 1800));
    const selfDig = (food) => {
      if (selfLeft <= 0 || digs <= 0 || s.frontier || s.n < 12 || s._noSelf) return;
      if (s.n + s.brood.length < s.housing - 4 && food < s.storeCap * 0.8) return;
      selfLeft--;
      if (!autoChamber(s)) { selfLeft = 0; return; }
      recompute(s); const before = s.stats.dug; digPlans(); selfDug += s.stats.dug - before;
    };
    const rc = s.roleCount = [0, 0, 0]; for (let i = 0; i < s.n; i++) rc[s.role[i]]++;
    const mole = moleOffline(s);
    if (mole) { rc.fill(0); for (let i = 0; i < s.n; i++) rc[s.role[i]]++; }
    // old burrower runs settle while you are away (one cell every 4 s)
    let settle = Math.floor(t / 4), filled = 0;
    if (settle > 0) {
      const cand = []; for (let i = SURF * W; i < N; i++) if (s.run[i]) { if (s.cell[i] === TUN && !s.zone[i]) cand.push(i); else s.run[i] = 0; }
      cand.sort((a, b) => (s.dEnt[b] < 0 ? 1e5 : s.dEnt[b]) - (s.dEnt[a] < 0 ? 1e5 : s.dEnt[a]));
      for (const i of cand) { if (settle-- <= 0) break; s.cell[i] = s.run[i] & 0x7f; s.run[i] = 0; s.mark[i] = 0; s.changed.push(i); filled++; }
      if (filled) { s.stats.runFilled = (s.stats.runFilled || 0) + filled; recompute(s); for (let i = 0; i < s.n; i++) if (s.under[i] && s.cell[(s.ay[i] | 0) * W + (s.ax[i] | 0)] !== TUN) { const c = randTunnel(s, 0); if (c >= 0) { s.ax[i] = c % W + 0.5; s.ay[i] = (c / W | 0) + 0.5; } } }
    }
    // a young colony's income estimate is noisy; use at least what its foragers usually manage
    const income = Math.max(s.incomeEMA, s.goodEMA || 0, workers * 0.03) * 0.5;
    const upk = () => 0.5 * (s.roleCount[0] * 0.007 + s.roleCount[2] * 0.009 + s.roleCount[1] * 0.018) * overhead(s) * (1 - 0.12 * s.up.fat);
    let food = s.food;
    if (s.zoneDug[Z_GARDEN] && s.mulch > 0) { const used = Math.min(s.mulch, s.zoneDug[Z_GARDEN] * 0.03 * (1 + 0.5 * s.up.lore) * t); s.mulch -= used; food += used * 1.8; }
    // step through the time in slices so new ants also earn and eat
    const slices = 60, dt = t / slices, tot = s.mix[0] + s.mix[1] + s.mix[2] || 1;
    let made = 0, layAcc = 0;
    for (let k = 0; k < slices; k++) {
      if (k % 10 === 0) selfDig(food);
      const inc = income * (1 + made / Math.max(1, startN) * 0.5);
      food += (inc - upk()) * dt;
      layAcc += dt / (4.5 / (1 + 0.25 * s.up.vigor)) * 0.5 * (biome(s).lay || 1);
      while (layAcc >= 1 && s.n + s.brood.length < s.housing) {
        const r = pickRole(s, tot);
        if (food < EGG_COST[r] + 10) break;
        food -= EGG_COST[r]; spawnAnt(s, r, randTunnel(s, 0)); s.roleCount[r]++; made++; layAcc--;
      }
      layAcc = Math.min(layAcc, 5);
      food = Math.max(0, Math.min(s.storeCap, food));
    }
    s.food = food; s.stats.born += made;
    s.waterVol = 0;
    unlock(s, 'away');
    return { secs: t, capped: secs > cap, food: s.food - startFood, ants: s.n - startN, dug: s.stats.dug - startDug, storeFull: s.food >= s.storeCap - 1, housingFull: s.n + s.brood.length >= s.housing - 1, mole, filled, selfDug };
  }
  // a 9-3 Food Store shape where every cell is open soil, touching a tunnel, as close to the queen as possible
  function autoChamber(s) {
    let best = -1, bd = 1e9;
    for (let cy = SURF + 3; cy < H - 2; cy++) for (let cx = 5; cx < W - 5; cx++) {
      if (!areaOpen(s, cx)) continue;
      let ok = true, link = 1e9;
      shapeChamber(cy, cx, (x, y) => {
        if (!ok) return; const i = y * W + x;
        if (!diggable(s, i) || s.mark[i] || s.zone[i] || s.run[i]) { ok = false; return; }
        for (const j of [i - 1, i + 1, i - W, i + W]) if (s.cell[j] === TUN && s.dQueen[j] >= 0 && s.dQueen[j] < link) link = s.dQueen[j];
      });
      if (!ok || link >= 1e9) continue;
      const d = link + Math.abs(cy - (SURF + 12)) * 0.5;
      if (d < bd) { bd = d; best = cy * W + cx; }
    }
    if (best < 0) return false;
    return placeChamber(s, best % W, best / W | 0, Z_STORE) > 0;
  }
  function pickRole(s, tot) {
    const all = s.roleCount[0] + s.roleCount[1] + s.roleCount[2] + 1;
    let r = 0, worst = -1e9;
    for (let k = 0; k < 3; k++) { const def = s.mix[k] / tot * all - s.roleCount[k]; if (s.mix[k] > 0 && def > worst) { worst = def; r = k; } }
    return r;
  }

  G.AntSim = {
    W, SURF, H, N, NS, GRASS, SOIL, CLAY, ROCK, TUN, STONE, Z_NONE, Z_QUEEN, Z_NURS, Z_STORE, Z_GARDEN,
    R_W, R_S, R_SC, S_IDLE, S_OUT, S_SEARCH, S_RETURN, S_CARRYIN, S_DIG, S_HOME, S_GUARD, S_RAID, MAXA, DT,
    BIOMES, biome, areaName, floodRisk, raiseHoneypot, canHoney, honeyCost, maxPots, honeyWinter, HONEY_CAP,
    SEASON_LEN, SEASONS, AREAS, FOOD, FOOD_TYPES, EGG_COST, UPGRADES, ACH, GOALS, MOUND, ENTRANCE_X, COL_AREA,
    create, step, recompute, markDig, placeChamber, connectPlan, fillCell, buyUpgrade, buyArea, upCost, startAttack, recall, setSealed, nuptialFlight, flightCost, tribute, canFly,
    serialize, deserialize, offline, diggable, shapeChamber, runLeft,
  };
  if (typeof module !== 'undefined') module.exports = G.AntSim;
})(typeof window !== 'undefined' ? window : globalThis);

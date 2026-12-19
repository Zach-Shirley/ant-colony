/* Ant Colony — rendering, input, UI, sound, saves. */
(function () {
  'use strict';
  const A = window.AntSim;
  const { W, H, SURF, NS, TUN, GRASS, SOIL, CLAY, ROCK, STONE } = A;
  const C = 10; // world px per cell
  const KEY = 'ant-colony:';
  const $ = id => document.getElementById(id);
  const cv = $('cv'), ctx = cv.getContext('2d');
  let s = null, running = false, paused = false, speed = 1, tool = 'look', chamberZ = 3, showTrails = true;
  let muted = localStorage.getItem(KEY + 'muted') === '1';
  let vw = 0, vh = 0, dpr = 1;
  const cam = { x: A.ENTRANCE_X * C, y: SURF * C, z: 1 };

  // ---------- number format ----------
  function fmt(n) {
    n = Math.floor(n);
    if (n < 10000) return String(n);
    const u = ['K', 'M', 'B', 'T', 'Qa', 'Qi'];
    let k = -1; let v = n;
    while (v >= 1000 && k < u.length - 1) { v /= 1000; k++; }
    return (v < 100 ? v.toFixed(1) : Math.floor(v)) + u[k];
  }
  function fmtTime(sec) { sec = Math.floor(sec); const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60); return h ? `${h}h ${m}m` : m ? `${m}m ${sec % 60}s` : `${sec}s`; }

  // ---------- audio ----------
  let ac = null; const lastSnd = {};
  function audioInit() { if (ac) return; try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { ac = null; } }
  function snd(kind) {
    if (muted || !ac || document.hidden) return;
    const now = ac.currentTime;
    const gap = { dig: 0.12, food: 0.09, hatch: 0.2 }[kind] || 0.05;
    if (lastSnd[kind] && now - lastSnd[kind] < gap) return;
    lastSnd[kind] = now;
    const o = ac.createOscillator(), g = ac.createGain();
    const P = {
      dig: ['triangle', 140 + Math.random() * 60, 0.05, 0.04],
      food: ['sine', 660 + Math.random() * 120, 0.06, 0.035],
      hatch: ['sine', 880, 0.12, 0.05],
      alarm: ['square', 220, 0.35, 0.05],
      good: ['triangle', 520, 0.3, 0.07],
      click: ['sine', 420, 0.05, 0.05],
      rain: ['sawtooth', 90, 0.6, 0.03],
    }[kind] || ['sine', 440, 0.1, 0.04];
    o.type = P[0]; o.frequency.setValueAtTime(P[1], now);
    if (kind === 'good') o.frequency.exponentialRampToValueAtTime(P[1] * 1.6, now + P[2]);
    if (kind === 'alarm') o.frequency.setValueAtTime(P[1] * 1.25, now + 0.17);
    g.gain.setValueAtTime(P[3], now); g.gain.exponentialRampToValueAtTime(0.0001, now + P[2]);
    o.connect(g).connect(ac.destination); o.start(now); o.stop(now + P[2] + 0.02);
  }
  function setMute(m) {
    muted = m; localStorage.setItem(KEY + 'muted', m ? '1' : '0');
    $('bMute').classList.toggle('off', m);
    $('muteIcon').setAttribute('d', m ? 'M4 9h4l5-4v14l-5-4H4zM16 9l6 6M22 9l-6 6' : 'M4 9h4l5-4v14l-5-4H4zM16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12');
  }

  // ---------- terrain cache ----------
  // Painted per pixel at RS x resolution. Each material (stone, rock, clay, tunnel) is a blurred
  // cell mask cut at 0.5, so shapes come out as rounded blobs instead of square tiles.
  const RS = 2, CR = C * RS;
  const tc = document.createElement('canvas'); tc.width = W * CR; tc.height = H * CR;
  const tx = tc.getContext('2d');
  function hash(i, k) { let h = (i * 374761393 + k * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
  const ZONE_COL = ['#2e1c12', '#3c2234', '#41262b', '#3e2c12', '#1f3020'];
  const ZRGB = ZONE_COL.map(h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]);
  // gaussian weights for a pixel's three nearest cell columns/rows
  const WT = new Float32Array(CR * 5);
  for (let p = 0; p < CR; p++) {
    const sg = 0.62; let t = 0;
    for (let j = -2; j <= 2; j++) { const d = (p + 0.5) / CR - 0.5 - j, w = Math.exp(-d * d / (2 * sg * sg)); WT[p * 5 + j + 2] = w; t += w; }
    for (let j = 0; j < 5; j++) WT[p * 5 + j] /= t;
  }
  // tileable value noise, two octaves
  const NN = 256, NZ = new Float32Array(NN * NN);
  (function () {
    for (const [per, amp] of [[32, 0.65], [8, 0.35]]) {
      const g = NN / per, lat = []; for (let k = 0; k < g * g; k++) lat.push(hash(k + per * 977, 3));
      for (let y = 0; y < NN; y++) for (let x = 0; x < NN; x++) {
        const fx = x / per, fy = y / per, x0 = fx | 0, y0 = fy | 0; let u = fx - x0, v = fy - y0; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
        const L = (a, b) => lat[((b % g) * g) + (a % g)];
        NZ[y * NN + x] += amp * ((L(x0, y0) * (1 - u) + L(x0 + 1, y0) * u) * (1 - v) + (L(x0, y0 + 1) * (1 - u) + L(x0 + 1, y0 + 1) * u) * v);
      }
    }
  })();
  function ind(T, x, y) {
    if (x < 0) x = 0; else if (x >= W) x = W - 1;
    if (y >= H) y = H - 1;
    if (T === TUN) { if (y < SURF) y = SURF; }
    else if (y < 0) y = 0;
    return s.cell[y * W + x] === T ? 1 : 0;
  }
  // padded per-material masks so the 5x5 blur is plain array reads
  const PW = W + 4, MASK = {}; for (const T of [STONE, ROCK, CLAY, TUN]) MASK[T] = new Uint8Array(PW * (H + 4));
  const ZP = new Int8Array(PW * (H + 4));
  function buildMasks() {
    for (let y = -2; y < H + 2; y++) for (let x = -2; x < W + 2; x++) { const cx = Math.min(W - 1, Math.max(0, x)), cy = Math.min(H - 1, Math.max(SURF, y)), i = cy * W + cx; ZP[(y + 2) * PW + x + 2] = s.cell[i] === TUN ? s.zone[i] : -1; }
    for (const T of [STONE, ROCK, CLAY, TUN]) { const m = MASK[T]; for (let y = -2; y < H + 2; y++) for (let x = -2; x < W + 2; x++) m[(y + 2) * PW + x + 2] = ind(T, x, y); }
  }
  function field(T, X, Y) {
    if (X < 0) X = 0; else if (X >= W * CR) X = W * CR - 1;
    if (Y < 0) Y = 0; else if (Y >= H * CR) Y = H * CR - 1;
    const cx = (X / CR) | 0, cy = (Y / CR) | 0, u = (X - cx * CR) * 5, v = (Y - cy * CR) * 5, m = MASK[T];
    let f = 0, base = cy * PW + cx;
    for (let k = 0; k < 5; k++, base += PW) {
      const r = WT[u] * m[base] + WT[u + 1] * m[base + 1] + WT[u + 2] * m[base + 2] + WT[u + 3] * m[base + 3] + WT[u + 4] * m[base + 4];
      f += WT[v + k] * r;
    }
    return f;
  }
  const GRT = new Float32Array(NN * NN); for (let k = 0; k < NN * NN; k++) GRT[k] = hash(k, 77) - 0.5;
  function cnt(T, x, y) { let n = 0; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) n += ind(T, x + dx, y + dy); return n; }
  function near(T, x, y, r) { for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (ind(T, x + dx, y + dy)) return true; return false; }
  // zone of the 5x5 neighbourhood if every tunnel cell in it shares one, else -1
  function zoneUni(x, y) { let z = -2; for (let dy = 0; dy < 5; dy++) for (let dx = 0; dx < 5; dx++) { const q = ZP[(y + dy) * PW + x + dx]; if (q < 0) continue; if (z === -2) z = q; else if (q !== z) return -1; } return z < 0 ? 0 : z; }
  const ZC = [0, 0, 0];
  function zoneCol(X, Y) {
    const cx = (X / CR) | 0, cy = (Y / CR) | 0, u = (X - cx * CR) * 5, v = (Y - cy * CR) * 5;
    let r = 0, g = 0, b = 0, w = 0;
    for (let k = 0; k < 5; k++) for (let j = 0; j < 5; j++) { const q = ZP[(cy + k) * PW + cx + j]; if (q < 0) continue; const ww = WT[u + j] * WT[v + k], c = ZRGB[q] || ZRGB[0]; r += c[0] * ww; g += c[1] * ww; b += c[2] * ww; w += ww; }
    if (!w) return ZRGB[0];
    ZC[0] = r / w; ZC[1] = g / w; ZC[2] = b / w; return ZC;
  }
  const aa = f => { const a = (f - 0.5) / 0.07 + 0.5; return a < 0 ? 0 : a > 1 ? 1 : a; };
  const GRASS_BASE = [[66, 110, 44], [70, 118, 52], [62, 98, 40], [72, 112, 48], [80, 96, 46]];
  const SAND_BASE = [[206, 172, 118], [196, 170, 112], [190, 156, 104], [210, 178, 126], [184, 150, 102]];
  const LITTER_BASE = [[92, 74, 44], [84, 82, 42], [98, 70, 40], [80, 64, 44], [74, 70, 40]];
  function paint(x0, y0, x1, y1) {
    x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(W - 1, x1); y1 = Math.min(H - 1, y1);
    const pw = (x1 - x0 + 1) * CR, ph = (y1 - y0 + 1) * CR;
    buildMasks();
    const D = desert(), F = forest(), ST = D ? [176, 118, 84] : F ? [112, 124, 96] : [134, 129, 120], RK = D ? [150, 104, 78] : F ? [86, 70, 56] : [104, 99, 94];
    const SO = D ? [178, 124, 74, 50, 36, 22] : F ? [92, 62, 40, 34, 24, 14] : [122, 80, 48, 40, 30, 18], CL = D ? [222, 206, 178] : null;
    const img = tx.createImageData(pw, ph), d = img.data;
    for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) {
      const under = cy >= SURF;
      const nSt = under ? 0 : cnt(STONE, cx, cy), stShadow = !under && near(STONE, cx - 1, cy - 1, 2) && cnt(STONE, cx, cy) < 25;
      const zUni = under ? zoneUni(cx, cy) : 0, nCl = under ? cnt(CLAY, cx, cy) : 0, nRk = under ? cnt(ROCK, cx, cy) : 0, nTn = under ? cnt(TUN, cx, cy) : 0;
      const GB = D ? SAND_BASE : F ? LITTER_BASE : GRASS_BASE, gb = GB[A.COL_AREA[cx]] || GB[0];
      for (let py = 0; py < CR; py++) {
        const Y = cy * CR + py, row = ((Y - y0 * CR) * pw + (cx - x0) * CR) * 4;
        for (let px = 0; px < CR; px++) {
          const X = cx * CR + px, o = row + px * 4;
          const ni = (Y & 255) * NN + (X & 255), n = NZ[ni], gr = GRT[ni], wob = (NZ[((Y >> 2) & 255) * NN + ((X >> 2) & 255)] - 0.5) * 0.45;
          let r, g, b;
          if (!under) {
            const m = 0.86 + n * 0.28 + gr * 0.07;
            r = gb[0] * m; g = gb[1] * m; b = gb[2] * m;
            if (stShadow && field(STONE, X - 5, Y - 7) > 0.5) { r *= 0.72; g *= 0.74; b *= 0.72; }
            if (nSt) {
              const full = nSt === 25, f = full ? 1 : field(STONE, X, Y) + wob;
              if (f > 0.4) {
                const a = aa(f), up = full ? 0 : f - wob - field(STONE, X, Y - 6), dn = full ? 0 : f - wob - field(STONE, X, Y + 6);
                let l = (0.9 + n * 0.22 + gr * 0.05 + Math.max(0, up) * 0.6 - Math.max(0, dn) * 0.55) * (1 - 0.22 * Math.max(0, 1 - (f - 0.5) / 0.1));
                const sr = ST[0] * l, sg = ST[1] * l, sb = ST[2] * l;
                r += (sr - r) * a; g += (sg - g) * a; b += (sb - b) * a;
              }
            }
            if (cy === SURF - 1 && py >= CR - 3) { r *= 0.8; g *= 0.75; b *= 0.7; }
          } else {
            const dep = (Y / CR - SURF) / (H - SURF), m = 0.88 + n * 0.24 + gr * 0.08;
            r = (SO[0] - dep * SO[3]) * m; g = (SO[1] - dep * SO[4]) * m; b = (SO[2] - dep * SO[5]) * m;
            if (nCl) {
              const a = nCl === 25 ? 1 : Math.min(1, Math.max(0, (field(CLAY, X, Y) + wob - 0.42) / 0.16));
              if (a > 0) { if (CL) { r += ((CL[0] - dep * 50) * m - r) * a; g += ((CL[1] - dep * 50) * m - g) * a; b += ((CL[2] - dep * 45) * m - b) * a; } else { r += ((150 - dep * 40) * m - r) * a; g += ((80 - dep * 25) * m - g) * a; b += ((54 - dep * 15) * m - b) * a; } }
            }
            if (nRk) {
              const full = nRk === 25, f = full ? 1 : field(ROCK, X, Y) + wob;
              if (f > 0.4) {
                const a = aa(f), up = full ? 0 : f - wob - field(ROCK, X, Y - 6), dn = full ? 0 : f - wob - field(ROCK, X, Y + 6);
                const l = (0.88 + n * 0.22 + gr * 0.05 + Math.max(0, up) * 0.5 - Math.max(0, dn) * 0.6) * (1 - 0.3 * Math.max(0, 1 - (f - 0.5) / 0.1));
                r += (RK[0] * l - r) * a; g += (RK[1] * l - g) * a; b += (RK[2] * l - b) * a;
              }
            }
            if (nTn) {
              const f = nTn === 25 ? 1 : field(TUN, X, Y);
              if (f > 0.3 && f <= 0.5) { const k = 1 - (f - 0.3) * 1.6; r *= k; g *= k; b *= k; } // dug rim
              if (f > 0.4) {
                const a = aa(f), ci = cy * W + cx;
                const zc = zUni >= 0 ? ZRGB[zUni] : zoneCol(X, Y);
                const ceil = nTn < 25 && field(TUN, X, Y - 7) < 0.5, floor = nTn < 25 && field(TUN, X, Y + 6) < 0.5;
                let l = 1 + n * 0.12 + gr * 0.04, tr = zc[0] * l, tg = zc[1] * l, tb = zc[2] * l;
                if (ceil) { tr *= 0.7; tg *= 0.7; tb *= 0.7; }
                if (floor) { tr = tr * 0.55 + 70; tg = tg * 0.55 + 46; tb = tb * 0.55 + 28; }
                r += (tr - r) * a; g += (tg - g) * a; b += (tb - b) * a;
              }
            }
            if (cy === SURF && py < 3 && !(s.cell[cy * W + cx] === TUN)) { if (D) { r = r * 0.6 + 70; g = g * 0.6 + 55; b = b * 0.6 + 35; } else if (F) { r = r * 0.5 + 40; g = g * 0.5 + 34; b = b * 0.5 + 18; } else { r = r * 0.5 + 35; g = g * 0.5 + 60; b = b * 0.5 + 20; } }
          }
          d[o] = r; d[o + 1] = g; d[o + 2] = b; d[o + 3] = 255;
        }
      }
    }
    tx.putImageData(img, x0 * CR, y0 * CR);
    // small details: grass blades, flowers, pebbles
    tx.setTransform(RS, 0, 0, RS, 0, 0);
    for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) {
      const i = cy * W + cx, px = cx * C, py = cy * C, c = s.cell[i];
      if (cy < SURF) {
        if (c === STONE || near(STONE, cx, cy, 0)) continue;
        if (D) {
          tx.strokeStyle = 'rgba(120,84,44,.22)'; tx.lineWidth = 0.5; tx.beginPath(); const ry = py + 2 + hash(i, 3) * 6; tx.moveTo(px, ry); tx.quadraticCurveTo(px + 5, ry - 1.2, px + C, ry); tx.stroke();
          if (hash(i, 20) < 0.05) { tx.strokeStyle = 'rgba(150,130,60,.8)'; tx.lineWidth = 0.5; tx.beginPath(); const fx = px + 2 + hash(i, 22) * 6, fy = py + 3 + hash(i, 23) * 5; for (let k = -2; k <= 2; k++) { tx.moveTo(fx, fy); tx.lineTo(fx + k * 0.9, fy - 2.5 + Math.abs(k) * 0.4); } tx.stroke(); }
          else if (hash(i, 24) < 0.012) { const fx = px + 4, fy = py + 6; tx.fillStyle = '#4f7a3a'; tx.beginPath(); if (tx.roundRect) { tx.roundRect(fx - 1, fy - 5, 2.2, 6, 1.1); tx.roundRect(fx - 3, fy - 3.5, 1.5, 3, 0.75); tx.roundRect(fx + 1.8, fy - 4, 1.5, 3, 0.75); } else tx.rect(fx - 1, fy - 5, 2, 6); tx.fill(); tx.fillStyle = '#e88aa8'; tx.beginPath(); tx.arc(fx + 0.1, fy - 5.2, 0.8, 0, 7); tx.fill(); }
          continue;
        }
        if (F) {
          const LC = ['rgba(176,96,34,.5)', 'rgba(150,120,40,.45)', 'rgba(120,64,30,.5)', 'rgba(190,140,50,.42)', 'rgba(96,110,44,.42)'];
          for (let k = 0; k < 2; k++) if (hash(i, k + 3) < (k ? 0.25 : 0.6)) { tx.fillStyle = LC[(hash(i, k + 5) * 5) | 0]; tx.beginPath(); tx.ellipse(px + 1 + hash(i, k + 7) * 8, py + 1 + hash(i, k + 9) * 8, 1.4 + hash(i, k + 11) * 1.2, 0.7 + hash(i, k + 13) * 0.5, hash(i, k + 15) * 3.1, 0, 7); tx.fill(); }
          if (hash(i, 18) < 0.16) { tx.fillStyle = 'rgba(90,140,60,.45)'; tx.beginPath(); tx.arc(px + 2 + hash(i, 19) * 6, py + 2 + hash(i, 25) * 6, 1.2 + hash(i, 26), 0, 7); tx.fill(); }
          if (hash(i, 20) < 0.025) { const fx = px + 3 + hash(i, 22) * 4, fy = py + 4 + hash(i, 23) * 4; tx.fillStyle = '#e8dcc0'; tx.fillRect(fx - 0.4, fy - 1, 0.9, 2.2); tx.fillStyle = hash(i, 21) < 0.5 ? '#c24a2e' : '#c89a5a'; tx.beginPath(); tx.ellipse(fx, fy - 1.2, 1.8, 1.1, 0, Math.PI, 0); tx.fill(); }
          continue;
        }
        tx.fillStyle = 'rgba(30,62,20,.5)';
        for (let k = 0; k < 4; k++) tx.fillRect(px + 1 + hash(i, k + 3) * 7.5, py + hash(i, k + 7) * 7, 0.7, 1.5 + hash(i, k + 9) * 2);
        tx.fillStyle = 'rgba(150,200,90,.35)';
        for (let k = 0; k < 2; k++) tx.fillRect(px + 1 + hash(i, k + 13) * 7.5, py + hash(i, k + 17) * 7, 0.6, 1.2 + hash(i, k + 19) * 1.5);
        if (hash(i, 20) < 0.05) {
          const fx = px + 2 + hash(i, 22) * 6, fy = py + 2 + hash(i, 23) * 6;
          tx.fillStyle = ['#f5e17a', '#f0f0f0', '#e98fb0', '#b9a7f0'][(hash(i, 21) * 4) | 0];
          for (let k = 0; k < 4; k++) { tx.beginPath(); tx.arc(fx + Math.cos(k * 1.57) * 1, fy + Math.sin(k * 1.57) * 1, 0.8, 0, 7); tx.fill(); }
          tx.fillStyle = '#f6c14a'; tx.beginPath(); tx.arc(fx, fy, 0.6, 0, 7); tx.fill();
        }
      } else if (c === SOIL || c === CLAY) {
        if (near(TUN, cx, cy, 0) || near(ROCK, cx, cy, 1)) continue;
        if (hash(i, 30) < 0.22) { tx.fillStyle = 'rgba(40,24,14,.35)'; tx.beginPath(); tx.ellipse(px + 2 + hash(i, 31) * 6, py + 2 + hash(i, 32) * 6, 1 + hash(i, 33), 0.7 + hash(i, 34) * 0.6, hash(i, 35) * 3, 0, 7); tx.fill(); }
        if (hash(i, 36) < 0.12) { tx.fillStyle = 'rgba(255,225,180,.14)'; tx.beginPath(); tx.arc(px + 2 + hash(i, 37) * 6, py + 2 + hash(i, 38) * 6, 0.7, 0, 7); tx.fill(); }
        if (cy > SURF + 1 && cy < SURF + 7 && hash(i, 40) < 0.07) { // a few roots near the top
          tx.strokeStyle = 'rgba(205,170,120,.32)'; tx.lineWidth = 0.6; tx.beginPath();
          let rx = px + hash(i, 41) * C, ry = py; tx.moveTo(rx, ry);
          for (let k = 0; k < 3; k++) { rx += (hash(i, 42 + k) - 0.5) * 6; ry += 3; tx.lineTo(rx, ry); }
          tx.stroke();
        }
      }
    }
    tx.setTransform(1, 0, 0, 1, 0, 0);
  }
  // painted lazily in tiles: visible tiles first, the rest one per frame
  const TS = 12, TW = Math.ceil(W / TS), TH = Math.ceil(H / TS), tDirty = new Uint8Array(TW * TH);
  function dirtyAround(i) { const x = i % W, y = (i / W) | 0; for (let ty = Math.max(0, ((y - 2) / TS) | 0); ty <= Math.min(TH - 1, ((y + 2) / TS) | 0); ty++) for (let tx2 = Math.max(0, ((x - 2) / TS) | 0); tx2 <= Math.min(TW - 1, ((x + 2) / TS) | 0); tx2++) tDirty[ty * TW + tx2] = 1; }
  function drawTerrain() { tDirty.fill(1); }
  function paintTile(k) { tDirty[k] = 0; const x = (k % TW) * TS, y = ((k / TW) | 0) * TS; paint(x, y, x + TS - 1, y + TS - 1); }
  function paintVisible(cx0, cx1, cy0, cy1) {
    let any = false;
    for (let ty = (cy0 / TS) | 0; ty <= Math.min(TH - 1, (cy1 / TS) | 0); ty++) for (let tx2 = (cx0 / TS) | 0; tx2 <= Math.min(TW - 1, (cx1 / TS) | 0); tx2++) { const k = ty * TW + tx2; if (tDirty[k]) { any = true; paintTile(k); } }
    if (!any) { const k = tDirty.indexOf(1); if (k >= 0) paintTile(k); }
  }
  function redrawAround(i) { const x = i % W, y = (i / W) | 0; paint(x - 2, y - 2, x + 2, y + 2); }

  // pheromone overlay
  const pc = document.createElement('canvas'); pc.width = W; pc.height = SURF;
  const pctx = pc.getContext('2d'); const pimg = pctx.createImageData(W, SURF);
  function updatePher() {
    const d = pimg.data;
    for (let k = 0; k < NS; k++) {
      const f = Math.min(1, s.pf[k] * 1.3), h = Math.min(1, s.ph[k]);
      const o = k * 4;
      if (f > h * 0.35) { d[o] = 255; d[o + 1] = 196; d[o + 2] = 80; d[o + 3] = f * 190; }
      else { d[o] = 150; d[o + 1] = 175; d[o + 2] = 255; d[o + 3] = h * 60; }
    }
    pctx.putImageData(pimg, 0, 0);
  }

  // ---------- camera ----------
  function resize() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    vw = window.innerWidth; vh = window.innerHeight;
    cv.width = Math.round(vw * dpr); cv.height = Math.round(vh * dpr);
    clampCam();
  }
  function minZ() { return Math.max(vw / (W * C), vh / (H * C)); }
  function clampCam() {
    cam.z = Math.max(minZ(), Math.min(6, cam.z));
    const hw = vw / 2 / cam.z, hh = vh / 2 / cam.z;
    cam.x = Math.max(hw, Math.min(W * C - hw, cam.x));
    cam.y = Math.max(hh, Math.min(H * C - hh, cam.y));
  }
  function fitStart() {
    cam.z = Math.max(minZ(), Math.min(vw / (26 * C), vh / (55 * C)));
    cam.x = A.ENTRANCE_X * C + C / 2; cam.y = (SURF - 2) * C; clampCam();
  }
  function s2w(sx, sy) { return [(sx - vw / 2) / cam.z + cam.x, (sy - vh / 2) / cam.z + cam.y]; }

  // ---------- render ----------
  let frame = 0; const dbg = {};
  const rainDrops = Array.from({ length: 140 }, () => [Math.random(), Math.random(), 0.6 + Math.random() * 0.4]);
  const SEASON_TINT = [null, 'rgba(255,214,110,.07)', 'rgba(205,110,30,.2)', 'rgba(232,238,250,.62)'];
  const ROLE_COL = ['#b8452a', '#7a1c12', '#e39a3c'];
  const CARRY_COL = { seed: '#e8c46a', leaf: '#6fbf4a', berry: '#c2304a', crumb: '#f3dcae', protein: '#d48a6a' };
  const ZONE_MARK = ['rgba(255,225,170,.22)', 'rgba(200,140,255,.3)', 'rgba(230,140,160,.32)', 'rgba(240,170,60,.32)', 'rgba(150,215,130,.32)'];

  function render(alpha) {
    frame++;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#140a09'; ctx.fillRect(0, 0, vw, vh);
    const z = cam.z;
    const ox = vw / 2 - cam.x * z, oy = vh / 2 - cam.y * z;
    ctx.imageSmoothingEnabled = false;
    ctx.setTransform(dpr * z, 0, 0, dpr * z, dpr * ox, dpr * oy);
    // only blit the visible part of the terrain
    const [wx0, wy0] = s2w(0, 0), [wx1, wy1] = s2w(vw, vh);
    const sx = Math.max(0, wx0 | 0), sy = Math.max(0, wy0 | 0), sw = Math.min(W * C, Math.ceil(wx1) + 1) - sx, sh = Math.min(H * C, Math.ceil(wy1) + 1) - sy;
    const cx0 = Math.max(0, (wx0 / C | 0) - 1), cx1 = Math.min(W - 1, (wx1 / C | 0) + 1), cy0 = Math.max(0, (wy0 / C | 0) - 1), cy1 = Math.min(H - 1, (wy1 / C | 0) + 1);
    paintVisible(cx0, cx1, cy0, cy1);
    ctx.imageSmoothingEnabled = z * dpr < RS * 0.9 || z * dpr > RS * 1.6;
    if (sw > 0 && sh > 0) ctx.drawImage(tc, sx * RS, sy * RS, sw * RS, sh * RS, sx, sy, sw, sh);
    ctx.imageSmoothingEnabled = false;

    // season tint on surface
    const tint = SEASON_TINT[s.season];
    if (tint && wy0 < SURF * C) { ctx.fillStyle = tint; ctx.fillRect(0, 0, W * C, SURF * C - 2); }
    // depth darkening
    if (wy1 > SURF * C) {
      const g = ctx.createLinearGradient(0, SURF * C, 0, H * C); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.4)');
      ctx.fillStyle = g; ctx.fillRect(0, SURF * C, W * C, (H - SURF) * C);
    }
    // pheromones
    if (showTrails && !dbg.noPher && wy0 < SURF * C) {
      if (frame % 3 === 0) updatePher();
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(pc, 0, 0, W, SURF, 0, 0, W * C, SURF * C);
      ctx.imageSmoothingEnabled = false;
    }
    // chamber contents, marks, water
    if (!dbg.noUnder) drawUnderground(cx0, cx1, Math.max(SURF, cy0), cy1);
    // mounds
    for (const e of s.entrances) drawMound(e * C + C / 2, SURF * C - 1, 9, '#8a5a36');
    if (s.rival.alive) drawMound(A.MOUND.x * C, A.MOUND.y * C, 26, '#3a2a22', true);
    // food piles
    for (const p of s.piles) drawPile(p);
    for (let k = 0; k < s.daughters; k++) { const d = DAUGHTER_SPOTS[k % DAUGHTER_SPOTS.length]; drawMound(d[0] * C, d[1] * C, 7, '#9a6a40'); ctx.fillStyle = '#ffb347'; ctx.fillRect(d[0] * C - 0.5, d[1] * C - 10, 1, 6); ctx.fillRect(d[0] * C, d[1] * C - 10, 4, 2.5); }
    drawFlight();
    // queen
    drawHoneypots();
    drawQueen();
    // ants
    if (!dbg.noAnts) drawAnts(alpha, wx0, wy0, wx1, wy1);
    // enemies
    for (const e of s.enemies) drawEnemy(e);
    // locked areas
    drawLocks();
    if (riskOn()) drawRisk(cx0, cx1);
    // chamber ghost
    if (ghost && (tool === 'chamber')) drawGhost();
    // rain
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (s.rain) drawRain(oy + SURF * C * z);
  }

  // flood risk: which tunnels a typical / heavy rain fills (deepest first), and the heavy-rain water line
  let showRisk = (() => { try { return localStorage.getItem(KEY + 'risk') !== '0'; } catch (e) { return true; } })(), riskKey = '', riskC = null;
  const riskOn = () => showRisk && (tool === 'dig' || tool === 'chamber') && !s.rain;
  function drawRisk(x0, x1) {
    const key = s.floodOrder.length + ':' + s.entrances.join() + ':' + s.up.mound + ':' + s.tunnels;
    if (key !== riskKey) {
      riskKey = key; const r = A.floodRisk(s), o = s.floodOrder;
      const nt = Math.min(o.length, r.typical), nh = Math.min(o.length, r.heavy);
      let top = H; for (let k = 0; k < nh; k++) top = Math.min(top, (o[k] / W) | 0);
      // merge each row into runs of the same risk so it reads as water, not tiles
      const cat = new Map(); for (let k = 0; k < nh; k++) cat.set(o[k], k < nt ? 1 : 2);
      const runs = [], keys = [...cat.keys()].sort((a, b) => a - b);
      for (const c of keys) { const r = runs[runs.length - 1], y = (c / W) | 0, x = c % W, k = cat.get(c); if (r && r[0] === y && r[2] === x - 1 && r[3] === k) r[2] = x; else runs.push([y, x, x, k]); }
      riskC = { nt, nh, top, all: nh >= o.length, runs };
    }
    const tm = performance.now() / 1000;
    for (const [y, xa, xb, k] of riskC.runs) {
      if (xb < x0 || xa > x1) continue;
      ctx.fillStyle = k === 1 ? `rgba(60,140,255,${0.4 + 0.08 * Math.sin(tm * 3)})` : 'rgba(120,180,255,.22)';
      ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(xa * C - 0.5, y * C + 0.5, (xb - xa + 1) * C + 1, C, 2.5); else ctx.rect(xa * C, y * C, (xb - xa + 1) * C, C); ctx.fill();
    }
    if (riskC.nh > 0) {
      const y = riskC.top * C;
      ctx.strokeStyle = 'rgba(140,195,255,.85)'; ctx.lineWidth = 0.8; ctx.setLineDash([3, 2]);
      ctx.beginPath(); ctx.moveTo(x0 * C, y); ctx.lineTo((x1 + 1) * C, y); ctx.stroke(); ctx.setLineDash([]);
      ctx.font = '5px system-ui, sans-serif'; ctx.fillStyle = 'rgba(190,220,255,.95)';
      ctx.textAlign = 'center'; const lx = cam.x;
      ctx.fillText(riskC.all ? 'Heavy rain floods the whole nest' : 'Heavy rain fills up to here', lx, y - 2); ctx.textAlign = 'left';
    }
  }
  function drawUnderground(x0, x1, y0, y1) {
    const t = performance.now() / 1000;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const i = y * W + x, px = x * C, py = y * C;
      if (s.mark[i] && s.cell[i] !== TUN) {
        if (!s.markOK[i]) {
          // not connected to the nest yet: red, hatched and pulsing
          ctx.fillStyle = `rgba(255,70,50,${0.22 + 0.12 * Math.sin(t * 4)})`;
          ctx.fillRect(px + 1, py + 1, C - 2, C - 2);
          ctx.strokeStyle = 'rgba(255,120,90,.7)'; ctx.lineWidth = 0.7;
          ctx.beginPath(); ctx.moveTo(px + 1, py + C - 1); ctx.lineTo(px + C - 1, py + 1); ctx.stroke();
          continue;
        }
        ctx.fillStyle = ZONE_MARK[s.zone[i]];
        ctx.fillRect(px + 1, py + 1, C - 2, C - 2);
        const p = s.dig[i] / (s.cell[i] === CLAY ? 3.2 : 1.4);
        if (p > 0) { ctx.fillStyle = 'rgba(30,18,10,.7)'; ctx.fillRect(px + 1, py + C - 1 - (C - 2) * p, C - 2, (C - 2) * p); }
        continue;
      }
      if (s.cell[i] !== TUN) continue;
      if (s.run[i]) {
        // a burrower's run: loose crumbs (settling), or brown while the ants pack it shut
        if (s.run[i] & 0x80) { ctx.fillStyle = `rgba(176,120,70,${0.55 + 0.15 * Math.sin(t * 5 + i)})`; for (let k = 0; k < 4; k++) { ctx.beginPath(); ctx.arc(px + 2.5 + (k & 1) * 5 + ((i * 3 + k) % 3) * 0.4, py + 2.5 + (k >> 1) * 5 + ((i + k * 5) % 3) * 0.4, 1.9, 0, 7); ctx.fill(); } }
        else { ctx.fillStyle = 'rgba(120,84,52,.55)'; for (let k = 0; k < 3; k++) ctx.fillRect(px + 1.5 + ((i * 7 + k * 3) % 7), py + 2 + ((i * 5 + k * 4) % 6), 1.3, 1.1); }
        continue;
      }
      const z = s.zone[i];
      if (z === A.Z_STORE) {
        const fill = s.food / s.storeCap;
        const nd = Math.round(fill * 5);
        ctx.fillStyle = '#e0aa48';
        for (let k = 0; k < nd; k++) ctx.fillRect(px + 1 + hash(i, k + 30) * 7, py + 4 + hash(i, k + 40) * 5, 2, 2);
      } else if (z === A.Z_GARDEN) {
        const fill = s.mulchCap ? s.mulch / s.mulchCap : 0;
        const nd = Math.round(fill * 4);
        for (let k = 0; k < nd; k++) { ctx.fillStyle = k % 2 ? '#e9efe0' : '#cfe0c0'; ctx.beginPath(); ctx.arc(px + 2 + hash(i, k + 50) * 6, py + 6 + hash(i, k + 60) * 3, 1.6, 0, 7); ctx.fill(); }
      }
      if (s.water[i]) {
        ctx.fillStyle = `rgba(70,130,210,${0.55 + Math.sin(t * 2 + x * 0.7) * 0.06})`;
        ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(px - 0.5, py + 1, C + 1, C - 1, 3); else ctx.rect(px, py, C, C); ctx.fill();
      }
    }
    // brood in nursery cells (or queen chamber)
    if (s.brood.length) {
      const cells = s._broodCells || (s._broodCells = []);
      if (s._broodKey !== s.tunnels + ':' + s.zoneDug.join()) {
        cells.length = 0; const want = s.zoneDug[A.Z_NURS] ? A.Z_NURS : A.Z_QUEEN;
        for (let i = SURF * W; i < W * H; i++) if (s.cell[i] === TUN && s.zone[i] === want) cells.push(i);
        s._broodKey = s.tunnels + ':' + s.zoneDug.join();
      }
      if (cells.length) for (let k = 0; k < s.brood.length; k++) {
        const b = s.brood[k], c = cells[(k * 7) % cells.length];
        const px = (c % W) * C + 2 + (k * 37 % 6), py = ((c / W) | 0) * C + 4 + (k * 13 % 4);
        const ph = b.t / (b.r === 1 ? 40 : 25);
        ctx.fillStyle = ph < 0.3 ? '#fffaf0' : ph < 0.7 ? '#f2e6cf' : '#d9c09a';
        ctx.beginPath(); ctx.ellipse(px, py, ph < 0.3 ? 1.3 : 2, ph < 0.3 ? 1 : 1.4, 0.4, 0, 7); ctx.fill();
      }
    }
  }
  function drawMound(x, y, r, col, rival) {
    ctx.fillStyle = col;
    ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.55, 0, Math.PI, 0); ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.ellipse(x, y - r * 0.15, r * 0.25, r * 0.15, 0, 0, 7); ctx.fill();
    if (rival) {
      const hp = s.rival.hp / s.rival.mhp;
      ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(x - 20, y - r * 0.8, 40, 4);
      ctx.fillStyle = '#d23a2a'; ctx.fillRect(x - 20, y - r * 0.8, 40 * hp, 4);
    }
  }
  function drawPile(p) {
    const x = p.x * C, y = p.y * C, f = Math.sqrt(p.amt / p.max), r = 3 + 7 * f;
    const col = CARRY_COL[p.type];
    if (p.type === 'leaf') {
      ctx.fillStyle = desert() ? '#c9b46a' : forest() ? '#c0702c' : '#5aa63a';
      for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.ellipse(x + (k - 1) * r * 0.5, y + (k % 2) * 2, r * 0.7, r * 0.35, k * 0.9, 0, 7); ctx.fill(); }
      ctx.strokeStyle = '#2f6a1e'; ctx.lineWidth = 0.6; ctx.beginPath(); ctx.moveTo(x - r * 0.8, y); ctx.lineTo(x + r * 0.8, y + 1); ctx.stroke();
      return;
    }
    if (p.type === 'crumb') {
      ctx.fillStyle = '#c98f4a'; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x - r, y - r * 0.7, r * 2, r * 1.4, 3) : ctx.rect(x - r, y - r * .7, r * 2, r * 1.4); ctx.fill();
      ctx.fillStyle = col; ctx.fillRect(x - r * 0.7, y - r * 0.4, r * 1.4, r * 0.9); return;
    }
    const n = Math.max(2, Math.round(3 + f * 6));
    for (let k = 0; k < n; k++) {
      const a = k * 2.4, d = (k / n) * r * 0.8;
      ctx.fillStyle = k % 3 === 0 ? 'rgba(0,0,0,.25)' : col;
      ctx.beginPath(); ctx.ellipse(x + Math.cos(a) * d, y + Math.sin(a) * d * 0.7, p.type === 'berry' ? 2.2 : 1.8, p.type === 'berry' ? 2.2 : 1.2, a, 0, 7); ctx.fill();
    }
  }
  const DAUGHTER_SPOTS = [[70, 8], [24, 6], [88, 12], [6, 10], [40, 4], [58, 5], [76, 26], [20, 22], [92, 30], [10, 32]];
  let flight = [];
  function startFlight() {
    const x = (s.entrances[0] != null ? s.entrances[0] : A.ENTRANCE_X) + 0.5;
    flight = Array.from({ length: 36 }, (_, k) => ({ x: x * C + (Math.random() - 0.5) * 10, y: SURF * C, vx: (Math.random() - 0.5) * 30, vy: -20 - Math.random() * 40, t: -k * 0.08, q: k % 6 === 0 }));
  }
  function drawFlight() {
    if (!flight.length) return;
    const dt = 1 / 60;
    for (const f of flight) {
      f.t += dt; if (f.t < 0) continue;
      f.x += f.vx * dt; f.y += f.vy * dt; f.vx += Math.sin(f.t * 6 + f.y) * 2;
      const wing = Math.sin(f.t * 40) * 2;
      ctx.fillStyle = 'rgba(230,240,255,.7)'; ctx.fillRect(f.x - 3, f.y - 1 + wing * 0.3, 2.5, 1.2); ctx.fillRect(f.x + 0.5, f.y - 1 - wing * 0.3, 2.5, 1.2);
      ctx.fillStyle = f.q ? '#c4532f' : '#7a2a18'; ctx.fillRect(f.x - 1, f.y - 1, f.q ? 3 : 2, f.q ? 3 : 2);
    }
    flight = flight.filter(f => f.y > -20);
  }
  // honeypot ants hang from Food Store ceilings, abdomens swelling with the store
  function drawHoneypots() {
    if (!s.honeypots) return;
    if (s._hk !== s.tunnels + ':' + s.zoneDug.join()) {
      const spots = s._hs = [];
      for (let i = SURF * W; i < W * H; i++) if (s.cell[i] === TUN && s.zone[i] === A.Z_STORE && s.cell[i - W] !== TUN) spots.push(i);
      spots.sort((a, b) => hash(a, 90) - hash(b, 90)); s._hk = s.tunnels + ':' + s.zoneDug.join();
    }
    const n = Math.min(s.honeypots, s._hs.length), fill = Math.min(1, s.food / s.storeCap), t = performance.now() / 1000;
    for (let k = 0; k < n; k++) {
      const i = s._hs[k], x = (i % W) * C + 5 + Math.sin(t * 0.8 + k) * 0.4, y = ((i / W) | 0) * C + 1;
      const r = 2.2 + 2.3 * fill;
      ctx.strokeStyle = '#3a120a'; ctx.lineWidth = 0.6; ctx.beginPath();
      for (const dx of [-1.6, 0, 1.6]) { ctx.moveTo(x, y + 1.5); ctx.lineTo(x + dx * 1.3, y - 0.6); }
      ctx.stroke();
      ctx.fillStyle = '#8e2e1a'; ctx.beginPath(); ctx.arc(x, y + 1.2, 1.3, 0, 7); ctx.fill();
      const g = ctx.createRadialGradient(x - r * 0.35, y + 2.4 + r * 0.6, 0.3, x, y + 2.4 + r, r);
      g.addColorStop(0, 'rgba(255,236,160,.95)'); g.addColorStop(0.55, 'rgba(236,168,52,.92)'); g.addColorStop(1, 'rgba(150,80,20,.92)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(x, y + 2.4 + r, r * 0.92, r, 0, 0, 7); ctx.fill();
    }
  }
  function drawQueen() {
    if (!s._qc || s._qk !== s.tunnels) {
      let sx = 0, sy = 0, n = 0;
      for (let i = SURF * W; i < W * H; i++) if (s.zone[i] === A.Z_QUEEN && s.cell[i] === TUN) { sx += i % W; sy += (i / W) | 0; n++; }
      s._qc = n ? [sx / n + 0.5, sy / n + 0.5] : [A.ENTRANCE_X + 0.5, SURF + 8.5]; s._qk = s.tunnels;
    }
    const t = performance.now() / 1000;
    const x = (s._qc[0] + Math.sin(t * 0.3) * 1.2) * C, y = s._qc[1] * C + 1;
    const flood = s.zoneFlood && s.zoneFlood[A.Z_QUEEN] > 0.5;
    ctx.save(); ctx.translate(x, y);
    ctx.strokeStyle = '#5a1a10'; ctx.lineWidth = 0.9;
    ctx.beginPath();
    for (let k = -1; k <= 1; k++) { const w = Math.sin(t * 3 + k) * 1; ctx.moveTo(k * 2.5, 0); ctx.lineTo(k * 3.5 + w, 4); ctx.moveTo(k * 2.5, 0); ctx.lineTo(k * 3.5 - w, -4); }
    ctx.stroke();
    ctx.fillStyle = '#c4532f'; ctx.beginPath(); ctx.ellipse(-6, 0, 6.5, 3.6, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#9e3a22'; ctx.beginPath(); ctx.ellipse(0, 0, 2.8, 2.2, 0, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.arc(4.2, 0, 2.2, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(255,220,120,.9)'; ctx.beginPath(); ctx.moveTo(3, -3); ctx.lineTo(4, -5); ctx.lineTo(5, -3.4); ctx.lineTo(6, -5); ctx.lineTo(6.2, -3); ctx.fill();
    ctx.restore();
    if (flood) { ctx.fillStyle = '#9cc7ff'; ctx.font = '6px system-ui'; ctx.fillText('!', x - 1, y - 7); }
  }
  function drawAnts(alpha, wx0, wy0, wx1, wy1) {
    const n = s.n, k = C; // world space, 1 cell = C units
    const z = cam.z, big = z * C > 16, small = z * C < 11;
    const m = 1.2;
    const bx0 = wx0 / C - m, bx1 = wx1 / C + m, by0 = wy0 / C - m, by1 = wy1 / C + m;
    const t = performance.now() / 120;
    for (let r = 0; r < 3; r++) {
      ctx.fillStyle = ROLE_COL[r];
      const sz = r === 1 ? 2.0 : r === 2 ? 1.5 : 1.7;
      const hs = r === 1 ? 2.6 : sz;
      if (big) { ctx.strokeStyle = 'rgba(40,10,5,.8)'; ctx.lineWidth = 0.45; ctx.beginPath(); }
      for (let i = 0; i < n; i++) {
        if (s.role[i] !== r) continue;
        const ax = s.apx[i] + (s.ax[i] - s.apx[i]) * alpha, ay = s.apy[i] + (s.ay[i] - s.apy[i]) * alpha;
        if (ax < bx0 || ax > bx1 || ay < by0 || ay > by1) continue;
        const a = s.aa[i], ca = Math.cos(a), sa = Math.sin(a);
        const x = ax * k, y = ay * k;
        if (!small) {
          ctx.fillRect(x - ca * 2.2 - sz * 0.65, y - sa * 2.2 - sz * 0.65, sz * 1.3, sz * 1.3);
          ctx.fillRect(x - sz * 0.45, y - sz * 0.45, sz * 0.9, sz * 0.9);
          ctx.fillRect(x + ca * 1.9 - hs * 0.5, y + sa * 1.9 - hs * 0.5, hs, hs);
        } else {
          ctx.fillRect(x - ca * 1.6 - sz * 0.7, y - sa * 1.6 - sz * 0.7, sz * 1.4, sz * 1.4);
          ctx.fillRect(x + ca * 1.4 - hs * 0.55, y + sa * 1.4 - hs * 0.55, hs * 1.1, hs * 1.1);
        }
        if (big) {
          const w = Math.sin(t + i) * 0.6;
          for (let L = -1; L <= 1; L++) {
            const bx = x + ca * L * 0.9, by = y + sa * L * 0.9;
            ctx.moveTo(bx, by); ctx.lineTo(bx - sa * 2 + ca * (L * 0.8 + w), by + ca * 2 + sa * (L * 0.8 + w));
            ctx.moveTo(bx, by); ctx.lineTo(bx + sa * 2 + ca * (L * 0.8 - w), by - ca * 2 + sa * (L * 0.8 - w));
          }
        }
      }
      if (big) ctx.stroke();
    }
    // carried items
    for (let i = 0; i < n; i++) {
      const c = s.carry[i]; if (!c) continue;
      const ax = s.apx[i] + (s.ax[i] - s.apx[i]) * alpha, ay = s.apy[i] + (s.ay[i] - s.apy[i]) * alpha;
      if (ax < bx0 || ax > bx1 || ay < by0 || ay > by1) continue;
      const a = s.aa[i];
      ctx.fillStyle = CARRY_COL[A.FOOD_TYPES[c - 1]] || '#fff';
      ctx.fillRect(ax * k + Math.cos(a) * 3.6 - 1.2, ay * k + Math.sin(a) * 3.6 - 1.2, 2.4, 2.4);
    }
  }
  function drawAnt(x, y, a, col, scale) {
    const ca = Math.cos(a), sa = Math.sin(a), sz = 1.7 * scale;
    ctx.fillStyle = col;
    ctx.fillRect(x - ca * 2.2 * scale - sz * 0.65, y - sa * 2.2 * scale - sz * 0.65, sz * 1.3, sz * 1.3);
    ctx.fillRect(x - sz * 0.45, y - sz * 0.45, sz * 0.9, sz * 0.9);
    ctx.fillRect(x + ca * 1.9 * scale - sz * 0.5, y + sa * 1.9 * scale - sz * 0.5, sz, sz);
  }
  function drawEnemy(e) {
    if (e.wait > 0) return;
    const x = e.x * C, y = e.y * C;
    if (e.k === 4) { drawMole(e, x, y); hpBar(x, y - 12, e.hp / e.mhp, 20); return; }
    if (e.k === 0 && desert()) { drawScorpion(e, x, y); hpBar(x, y - 11, e.hp / e.mhp, 16); }
    else if (e.k === 0 && forest()) { drawCentipede(e, x, y); hpBar(x, y - 13, e.hp / e.mhp, 16); }
    else if (e.k === 0) {
      const t = performance.now() / 90;
      ctx.strokeStyle = '#1b1414'; ctx.lineWidth = 1.2; ctx.beginPath();
      for (let L = 0; L < 4; L++) for (const sd of [-1, 1]) {
        const ba = e.a + sd * (0.6 + L * 0.5) + Math.sin(t + L * 1.7 + sd) * 0.15;
        const kx = x + Math.cos(ba) * 7, ky = y + Math.sin(ba) * 7;
        ctx.moveTo(x, y); ctx.lineTo(kx, ky - 2); ctx.lineTo(kx + Math.cos(ba) * 5, ky + Math.sin(ba) * 5);
      }
      ctx.stroke();
      ctx.fillStyle = '#2a2020'; ctx.beginPath(); ctx.ellipse(x - Math.cos(e.a) * 4, y - Math.sin(e.a) * 4, 5.5, 4.5, e.a, 0, 7); ctx.fill();
      ctx.fillStyle = '#3a2c2a'; ctx.beginPath(); ctx.arc(x + Math.cos(e.a) * 2, y + Math.sin(e.a) * 2, 3.2, 0, 7); ctx.fill();
      ctx.fillStyle = '#d93a2a'; ctx.fillRect(x + Math.cos(e.a) * 3.5 - 1, y + Math.sin(e.a) * 3.5 - 1, 2, 2);
      hpBar(x, y - 10, e.hp / e.mhp, 16);
    } else if (e.k === 3) {
      drawAnt(x, y, e.a, '#5c2410', 1.25);
      ctx.strokeStyle = '#2a0c04'; ctx.lineWidth = 0.6; ctx.beginPath();
      const hx = x + Math.cos(e.a) * 2.6, hy = y + Math.sin(e.a) * 2.6;
      ctx.moveTo(hx, hy); ctx.lineTo(hx + Math.cos(e.a - 0.6) * 1.8, hy + Math.sin(e.a - 0.6) * 1.8);
      ctx.moveTo(hx, hy); ctx.lineTo(hx + Math.cos(e.a + 0.6) * 1.8, hy + Math.sin(e.a + 0.6) * 1.8); ctx.stroke();
    } else {
      drawAnt(x, y, e.a, '#141414', 1.1);
      if (e.carry) { ctx.fillStyle = '#e8c46a'; ctx.fillRect(x + Math.cos(e.a) * 3.8 - 1.2, y + Math.sin(e.a) * 3.8 - 1.2, 2.4, 2.4); }
    }
  }
  // burrower: mole (meadow), golden mole (desert), shrew (forest)
  function drawMole(e, x, y) {
    const t = performance.now() / 1000, D = desert(), F = forest();
    const body = D ? '#c9a24a' : F ? '#6a4a32' : '#3a3438', hi = D ? '#e8c870' : F ? '#8a6a4a' : '#5a5258', pink = '#e8a0a0';
    const L = F ? 7 : 8.5, R = F ? 3.6 : 5;
    const dig = !e.reach || e.prog > 0;
    // soil flicked up behind it
    if (dig) { ctx.fillStyle = 'rgba(70,44,26,.8)'; for (let k = 0; k < 4; k++) { const ph = (t * 3 + k * 0.25) % 1; ctx.fillRect(x - Math.cos(e.a) * (L * 0.6 + ph * 6) + (hash(k, 1) - 0.5) * 6, y - Math.sin(e.a) * (L * 0.6 + ph * 6) - ph * 3 + (hash(k, 2) - 0.5) * 4, 1.4, 1.4); } }
    ctx.save(); ctx.translate(x, y); ctx.rotate(e.a);
    const sw = Math.sin(t * 14) * (dig ? 1 : 0.4);
    // digging paws
    ctx.fillStyle = pink;
    for (const sd of [-1, 1]) { ctx.beginPath(); ctx.ellipse(L * 0.45 + sw * sd, sd * (R + 0.8), 2.2, 1.4, sd * 0.5, 0, 7); ctx.fill(); }
    // body
    ctx.fillStyle = body; ctx.beginPath(); ctx.ellipse(0, 0, L, R, 0, 0, 7); ctx.fill();
    ctx.fillStyle = hi; ctx.beginPath(); ctx.ellipse(-L * 0.15, -R * 0.35, L * 0.6, R * 0.35, 0, 0, 7); ctx.fill();
    // snout
    ctx.fillStyle = pink; ctx.beginPath(); ctx.ellipse(L + (F ? 2 : 0.8), 0, F ? 3 : 2, F ? 1.1 : 1.5, 0, 0, 7); ctx.fill();
    if (F) { ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(L * 0.55, -1.6, 0.6, 0, 7); ctx.arc(L * 0.55, 1.6, 0.6, 0, 7); ctx.fill(); }
    ctx.strokeStyle = 'rgba(255,240,230,.5)'; ctx.lineWidth = 0.3; ctx.beginPath();
    for (const sd of [-1, 1]) for (let k = 0; k < 3; k++) { ctx.moveTo(L + 0.5, sd * 0.5); ctx.lineTo(L + 3.5, sd * (1 + k * 1.1)); }
    ctx.stroke();
    // tail
    ctx.strokeStyle = pink; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.moveTo(-L, 0); ctx.lineTo(-L - 3, Math.sin(t * 6) * 0.8); ctx.stroke();
    ctx.restore();
  }
  function drawCentipede(e, x, y) {
    // body segments trail behind along a remembered path
    const tr = e._tr || (e._tr = []);
    const last = tr[0];
    if (!last || Math.hypot(last[0] - x, last[1] - y) > 1.6) { tr.unshift([x, y]); if (tr.length > 11) tr.pop(); }
    const t = performance.now() / 70;
    ctx.lineCap = 'round';
    for (let k = tr.length - 1; k >= 0; k--) {
      const [sx, sy] = tr[k], nx = (tr[k + 1] || tr[k])[0], ny = (tr[k + 1] || tr[k])[1];
      const a = k ? Math.atan2(tr[k - 1][1] - sy, tr[k - 1][0] - sx) : e.a, pa = a + Math.PI / 2, w = Math.sin(t + k * 1.1) * 0.9;
      ctx.strokeStyle = '#3a1a0c'; ctx.lineWidth = 0.6; ctx.beginPath();
      for (const sd of [-1, 1]) { ctx.moveTo(sx, sy); ctx.lineTo(sx + Math.cos(pa) * sd * 3.6 + Math.cos(a) * w * sd, sy + Math.sin(pa) * sd * 3.6 + Math.sin(a) * w * sd); }
      ctx.stroke();
      ctx.fillStyle = k % 2 ? '#8a3a18' : '#a8481e'; ctx.beginPath(); ctx.ellipse(sx, sy, 2.2, 1.8, a, 0, 7); ctx.fill();
      void nx; void ny;
    }
    const ca = Math.cos(e.a), sa = Math.sin(e.a);
    ctx.fillStyle = '#5a2410'; ctx.beginPath(); ctx.arc(x + ca * 1.2, y + sa * 1.2, 2.1, 0, 7); ctx.fill();
    ctx.strokeStyle = '#3a1a0c'; ctx.lineWidth = 0.6; ctx.beginPath();
    for (const sd of [-1, 1]) { ctx.moveTo(x + ca * 2.5, y + sa * 2.5); ctx.quadraticCurveTo(x + ca * 5 - sa * sd * 1.5, y + sa * 5 + ca * sd * 1.5, x + ca * 6.5 - sa * sd * 3, y + sa * 6.5 + ca * sd * 3); }
    ctx.stroke();
  }
  function drawScorpion(e, x, y) {
    const t = performance.now() / 110, ca = Math.cos(e.a), sa = Math.sin(e.a);
    ctx.save(); ctx.translate(x, y); ctx.rotate(e.a);
    // legs
    ctx.strokeStyle = '#4a2a14'; ctx.lineWidth = 0.9; ctx.beginPath();
    for (let L = 0; L < 4; L++) for (const sd of [-1, 1]) { const w = Math.sin(t + L * 1.3 + sd) * 0.8, bx = 1.5 - L * 2; ctx.moveTo(bx, 0); ctx.lineTo(bx - 1 + w, sd * 4.5); ctx.lineTo(bx - 2.5 + w, sd * 6.5); }
    ctx.stroke();
    // pincers
    ctx.strokeStyle = '#5e3618'; ctx.lineWidth = 1.2; ctx.beginPath();
    for (const sd of [-1, 1]) { ctx.moveTo(3, sd * 1.5); ctx.lineTo(6.5, sd * 4); ctx.lineTo(9, sd * 3.2); }
    ctx.stroke();
    ctx.fillStyle = '#7a4a22'; for (const sd of [-1, 1]) { ctx.beginPath(); ctx.ellipse(9.6, sd * 3, 1.8, 1.1, sd * 0.4, 0, 7); ctx.fill(); }
    // body
    ctx.fillStyle = '#8a5528'; ctx.beginPath(); ctx.ellipse(0, 0, 5, 3, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#a8682e'; ctx.beginPath(); ctx.ellipse(3.6, 0, 2.2, 2, 0, 0, 7); ctx.fill();
    // tail curling over the back
    ctx.strokeStyle = '#7a4a22'; ctx.lineWidth = 1.8; ctx.lineCap = 'round'; ctx.beginPath();
    const curl = Math.sin(t * 0.5) * 0.6;
    ctx.moveTo(-4.5, 0); ctx.quadraticCurveTo(-11, 1 + curl, -8.5, -4); ctx.quadraticCurveTo(-6.5, -6.5, -3.5, -4.5 + curl); ctx.stroke();
    ctx.fillStyle = '#2a1408'; ctx.beginPath(); ctx.arc(-3.3, -4.4 + curl, 1.1, 0, 7); ctx.fill();
    ctx.lineCap = 'butt'; ctx.restore();
  }
  function hpBar(x, y, f, w) { ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(x - w / 2, y, w, 2.5); ctx.fillStyle = '#e2553f'; ctx.fillRect(x - w / 2, y, w * Math.max(0, f), 2.5); }
  function drawLocks() {
    for (let k = 1; k < A.AREAS.length; k++) {
      if (s.unlocked[k]) continue;
      const a = A.AREAS[k], x0 = a.x0 * C, w = (a.x1 - a.x0) * C;
      const rival = k === 4;
      ctx.fillStyle = rival ? 'rgba(20,6,6,.32)' : 'rgba(16,10,8,.62)';
      ctx.fillRect(x0, 0, w, SURF * C);
      ctx.fillStyle = 'rgba(16,10,8,.5)'; ctx.fillRect(x0, SURF * C, w, (H - SURF) * C);
      // tall grass edge
      ctx.strokeStyle = rival ? 'rgba(120,40,30,.5)' : 'rgba(90,140,60,.55)'; ctx.lineWidth = 1.2; ctx.beginPath();
      const edge = k === 2 || k === 4 ? a.x1 * C : x0;
      for (let y = 2; y < SURF * C; y += 6) { ctx.moveTo(edge, y); ctx.lineTo(edge + (k === 2 || k === 4 ? -4 : 4), y - 5); }
      ctx.stroke();
      ctx.fillStyle = '#f3e6df'; ctx.textAlign = 'center'; ctx.font = '600 9px system-ui';
      const cx = x0 + w / 2, cy = (rival ? 15 : 17) * C;
      ctx.fillText(A.areaName(s, k), cx, cy);
      ctx.font = '7px system-ui'; ctx.fillStyle = 'rgba(243,230,223,.75)';
      ctx.fillText(rival ? 'Enemy colony · conquer it' : `${fmt(a.cost)} food · ${a.ants} ants`, cx, cy + 10);
    }
    ctx.textAlign = 'left';
  }
  function drawGhost() {
    const [gx, gy] = ghost;
    ctx.strokeStyle = '#ffd9a0'; ctx.lineWidth = 0.8; ctx.setLineDash([2, 2]);
    A.shapeChamber(gy, gx, (x, y) => {
      if (x < 0 || x >= W || y <= SURF || y >= H) return;
      const i = y * W + x, ok = s.cell[i] === TUN || A.diggable(s, i);
      ctx.fillStyle = ok ? ZONE_MARK[chamberZ] : 'rgba(255,60,40,.35)';
      ctx.fillRect(x * C, y * C, C, C);
    });
    ctx.setLineDash([]);
  }
  function drawRain(groundY) {
    const h = Math.min(vh, Math.max(0, groundY));
    if (h <= 0) return;
    ctx.strokeStyle = 'rgba(170,200,255,.45)'; ctx.lineWidth = 1; ctx.beginPath();
    const tt = performance.now() / 1000;
    for (const d of rainDrops) {
      const x = ((d[0] * vw + tt * 60 * d[2]) % vw), y = ((d[1] + tt * 1.4 * d[2]) % 1) * h;
      ctx.moveTo(x, y); ctx.lineTo(x - 3, y + 10);
    }
    ctx.stroke();
    ctx.fillStyle = 'rgba(40,60,100,.12)'; ctx.fillRect(0, 0, vw, h);
  }

  // ---------- input ----------
  const ptrs = new Map(); let pinch = null, ghost = null, paintLast = null, downAt = null, moved = 0;
  function cellAt(sx, sy) { const [wx, wy] = s2w(sx, sy); return [Math.floor(wx / C), Math.floor(wy / C)]; }
  function line(x0, y0, x1, y1, fn) {
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1; let e = dx + dy;
    for (let k = 0; k < 200; k++) { fn(x0, y0); if (x0 === x1 && y0 === y1) break; const e2 = 2 * e; if (e2 >= dy) { e += dy; x0 += sx; } if (e2 <= dx) { e += dx; y0 += sy; } }
  }
  let stroke = [], pendErase = null; // plans marked by the current one-finger stroke, undone if it turns into a pinch
  function paintAt(sx, sy) {
    const [x, y] = cellAt(sx, sy);
    const from = paintLast || [x, y];
    let any = false, n = 0;
    line(from[0], from[1], x, y, (cx, cy) => { if (tool === 'dig') { if (A.markDig(s, cx, cy, true)) { any = true; stroke.push([cx, cy]); } } else any = A.fillCell(s, cx, cy) || any; });
    paintLast = [x, y];
    if (any) snd('click');
  }
  cv.addEventListener('pointerdown', e => {
    if (!running) return;
    audioInit();
    try { cv.setPointerCapture(e.pointerId); } catch (err) { /* synthetic pointer */ }
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY, b: e.button });
    closePop();
    if (ptrs.size === 2) {
      const [p, q] = [...ptrs.values()];
      pinch = { d: Math.hypot(p.x - q.x, p.y - q.y), mx: (p.x + q.x) / 2, my: (p.y + q.y) / 2, z: cam.z, cx: cam.x, cy: cam.y };
      for (const [x, y] of stroke) A.markDig(s, x, y, false);
      stroke = []; paintLast = null; pendErase = null; return;
    }
    downAt = { x: e.clientX, y: e.clientY }; moved = 0;
    const panBtn = e.button === 1 || e.button === 2;
    stroke = []; pendErase = null;
    // erasing cannot be undone, so on touch wait for a move before erasing (a second finger may follow)
    if (!panBtn && tool === 'erase' && e.pointerType === 'touch') { paintLast = null; pendErase = [e.clientX, e.clientY]; }
    else if (!panBtn && (tool === 'dig' || tool === 'erase')) { paintLast = null; paintAt(e.clientX, e.clientY); }
    if (tool === 'chamber') ghost = cellAt(e.clientX, e.clientY);
  });
  cv.addEventListener('pointermove', e => {
    if (!running) return;
    if (tool === 'chamber' && e.pointerType === 'mouse' && !ptrs.size) ghost = cellAt(e.clientX, e.clientY);
    const p = ptrs.get(e.pointerId); if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    if (pinch && ptrs.size >= 2) {
      const [a, b] = [...ptrs.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      const nz = Math.max(minZ(), Math.min(6, pinch.z * d / pinch.d));
      // keep the world point under the start midpoint under the current midpoint
      const wx = (pinch.mx - vw / 2) / pinch.z + pinch.cx, wy = (pinch.my - vh / 2) / pinch.z + pinch.cy;
      cam.z = nz; cam.x = wx - (mx - vw / 2) / nz; cam.y = wy - (my - vh / 2) / nz; clampCam();
      return;
    }
    moved += Math.abs(dx) + Math.abs(dy);
    const panBtn = p.b === 1 || p.b === 2;
    if (!panBtn && (tool === 'dig' || tool === 'erase')) { if (pendErase) { if (moved < 8) return; paintAt(pendErase[0], pendErase[1]); pendErase = null; } paintAt(e.clientX, e.clientY); return; }
    if (tool === 'chamber' && !panBtn && moved < 10) { ghost = cellAt(e.clientX, e.clientY); return; }
    cam.x -= dx / cam.z; cam.y -= dy / cam.z; clampCam();
  });
  function endPtr(e) {
    const p = ptrs.get(e.pointerId); if (!p) return;
    ptrs.delete(e.pointerId);
    if (pinch) { if (ptrs.size < 2) pinch = null; downAt = null; return; }
    if (pendErase) { paintAt(pendErase[0], pendErase[1]); pendErase = null; }
    if (downAt && moved < 10 && p.b === 0) tap(e.clientX, e.clientY);
    downAt = null; paintLast = null;
    if (e.pointerType !== 'mouse' && tool === 'chamber') ghost = null;
  }
  cv.addEventListener('pointerup', endPtr);
  cv.addEventListener('pointercancel', e => { ptrs.delete(e.pointerId); pinch = null; downAt = null; });
  cv.addEventListener('contextmenu', e => e.preventDefault());
  cv.addEventListener('wheel', e => {
    e.preventDefault();
    const [wx, wy] = s2w(e.clientX, e.clientY);
    cam.z = Math.max(minZ(), Math.min(6, cam.z * Math.exp(-e.deltaY * 0.0015)));
    cam.x = wx - (e.clientX - vw / 2) / cam.z; cam.y = wy - (e.clientY - vh / 2) / cam.z; clampCam();
  }, { passive: false });
  function tap(sx, sy) {
    const [x, y] = cellAt(sx, sy);
    if (tool === 'chamber') {
      const n = A.placeChamber(s, x, y, chamberZ);
      if (n) {
        snd('click'); A.recompute(s);
        if (s.unconnected > 0 && A.connectPlan(s, x, y) > 0) { A.recompute(s); hint('Planned a tunnel to it from the nest. Workers will dig both.'); }
        if (s.unconnected > 0) toast('Red plans are not connected. Use Tunnel to draw a path from the nest.', 'warn');
        else hint(s.markedCount > n ? 'Planned a tunnel to it from the nest. Workers will dig both.' : 'Workers will dig it soon.');
      }
      else toast('Pick soil you can dig (not rock, not locked land).', 'warn');
      return;
    }
    if (tool === 'look' && y >= 0 && y < SURF) {
      const k = A.COL_AREA[Math.max(0, Math.min(W - 1, x))];
      if (!s.unlocked[k]) openPanel('shop');
    }
  }
  window.addEventListener('keydown', e => {
    if (!running || e.target.tagName === 'INPUT') return;
    if (e.code === 'Space') { e.preventDefault(); setPaused(!paused); }
    else if (e.key === 'm' || e.key === 'M') setMute(!muted);
    else if (e.key === 's' || e.key === 'S') cycleSpeed();
    else if (e.key === 't' || e.key === 'T') showTrails = !showTrails;
    else if (e.key >= '1' && e.key <= '4') setTool(['look', 'dig', 'chamber', 'erase'][+e.key - 1]);
    else if (e.key === 'Escape') { closeSheet(); closePop(); }
  });

  // ---------- UI ----------
  function setTool(t) {
    tool = t; ghost = null;
    document.querySelectorAll('#tools [data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === t));
    cv.classList.toggle('paint', t !== 'look');
    if (t === 'chamber') openPop(); else closePop();
    chamberLabel();
    hint({ look: 'Drag to look around. Pinch or scroll to zoom.', dig: 'Drag across soil to plan a tunnel. Blue shows where rain floods.', chamber: 'Tap soil next to a tunnel. Blue cells flood in rain: build above the line.', erase: 'Drag over plans, chamber types or burrower runs to undo them.' }[t]);
  }
  function openPop() { $('chamberPick').classList.remove('hidden'); document.querySelectorAll('#chamberPick button').forEach(b => b.classList.toggle('on', +b.dataset.z === chamberZ)); }
  function closePop() { $('chamberPick').classList.add('hidden'); }
  document.querySelectorAll('#tools [data-tool]').forEach(b => b.addEventListener('click', () => {
    audioInit();
    if (b.dataset.tool === 'chamber' && tool === 'chamber') { if ($('chamberPick').classList.contains('hidden')) openPop(); else closePop(); snd('click'); return; }
    setTool(b.dataset.tool); snd('click');
  }));
  document.querySelectorAll('#tools [data-panel]').forEach(b => b.addEventListener('click', () => { audioInit(); openPanel(b.dataset.panel); snd('click'); }));
  const ZNAME = { 2: 'Nursery', 3: 'Store', 4: 'Garden' };
  function chamberLabel() { const b = document.querySelector('#tools [data-tool=chamber] span'); b.textContent = tool === 'chamber' ? ZNAME[chamberZ] : 'Chamber'; }
  document.querySelectorAll('#chamberPick button').forEach(b => b.addEventListener('click', () => { chamberZ = +b.dataset.z; closePop(); chamberLabel(); snd('click'); hint('Tap soil touching a tunnel. Tap Chamber again to change type.'); }));
  let hintT = 0;
  function hint(t) { $('hint').textContent = t || ''; hintT = performance.now() + 5000; }
  // toasts queue up and show at most two at a time, so the first minute stays calm
  const tq = []; let tNext = 0;
  const DESERT_TXT = [[/Clover Patch/g, 'Cactus Patch'], [/Old Log/g, 'Dry Wash'], [/Picnic Blanket/g, 'Old Camp'], [/Picnic/g, 'Old Camp'], [/Spiders/g, 'Scorpions'], [/spiders/g, 'scorpions'], [/Spider/g, 'Scorpion'], [/spider/g, 'scorpion'], [/the meadow/g, 'the desert'], [/Rain pours/g, 'Rare flash floods pour']];
  const FOREST_TXT = [[/Clover Patch/g, 'Fern Hollow'], [/Old Log/g, 'Fallen Oak'], [/Picnic Blanket/g, 'Mushroom Ring'], [/Picnic/g, 'Mushroom Ring'], [/Spiders/g, 'Centipedes'], [/spiders/g, 'centipedes'], [/Spider/g, 'Centipede'], [/spider/g, 'centipede'], [/the meadow/g, 'the forest floor']];
  function bt(txt) { if (!s || !txt) return txt; const T = s.biome === 'desert' ? DESERT_TXT : s.biome === 'forest' ? FOREST_TXT : null; if (T) for (const [a, b] of T) txt = txt.replace(a, b); return txt; }
  const desert = () => s && s.biome === 'desert';
  const forest = () => s && s.biome === 'forest';
  function toast(msg, cls) {
    msg = bt(msg);
    const box = $('toasts');
    if (tq.some(q => q[0] === msg) || [...box.children].some(c => c.textContent === msg)) return;
    if (msg.startsWith('✓ ')) for (let k = tq.length - 1; k >= 0; k--) if (tq[k][0].startsWith('✓ ')) tq.splice(k, 1);   // only the latest goal news
    tq.push([msg, cls, s ? s.time : 0]);
    if (tq.length > 5) { const k = tq.findIndex(q => q[1] !== 'warn'); tq.splice(k >= 0 ? k : 0, 1); }
    pumpToasts();
    const showSeal = !!(s.swarm || s.swarmWarned);
    $('bSeal').classList.toggle('hidden', !showSeal);
    if (showSeal) $('bSeal').textContent = s.sealed ? 'Open the nest' : 'Seal the nest';
  }
  function pumpToasts() {
    const box = $('toasts'), now = performance.now();
    // at 2x/4x the queue can fall behind the game: drop news that is stale (goals and achievements still show)
    while (tq.length && tq[0][1] !== 'good' && s && s.time - tq[0][2] > 12) tq.shift();
    if (!tq.length || box.children.length >= 2 || now < tNext) return;
    const [msg, cls] = tq.shift();
    const el = document.createElement('div'); el.className = 'toast ' + (cls || ''); el.textContent = msg;
    box.appendChild(el); tNext = now + 1100;
    setTimeout(() => { el.remove(); pumpToasts(); }, cls === 'warn' ? 4200 : 3200);
  }

  let panel = null;
  // replace a row only when its markup changed, so buttons are not swapped out under a finger
  function setH(el, h) { if (el._h !== h) { el._h = h; el.innerHTML = h; } }
  function openPanel(p) { $('sheetBody')._h = ''; panel = p; $('sheet').classList.remove('hidden'); renderPanel(true); if (p === 'goals') $('goalDot').classList.add('hidden'); }
  function closeSheet() { panel = null; $('sheet').classList.add('hidden'); }
  $('sheetClose').onclick = closeSheet;
  $('sheet').addEventListener('pointerdown', e => { if (e.target === $('sheet')) closeSheet(); });
  let lastPanelSig = '';
  function renderPanel(force) {
    if (!panel) return;
    const body = $('sheetBody');
    if (panel === 'colony') {
      const sig = 'c' + Math.floor(s.food) + s.n + s.roleCount.join() + s.attack + s.rival.alive + s.brood.length + s.season + s.daughters;
      if (!force && sig === lastPanelSig) return; lastPanelSig = sig;
      $('sheetTitle').textContent = 'Colony';
      const rc = s.roleCount;
      if (force || !body.querySelector('.mix')) {
        body.innerHTML = `
        <h3>Queen's egg mix</h3>
        <p class="help">The queen lays what the colony lacks. Workers forage and dig, soldiers fight, scouts find new food fast.</p>
        <div class="mix">
          <label><span>Workers</span><input type="range" min="0" max="100" data-r="0"><span class="pct"></span></label>
          <label><span>Soldiers</span><input type="range" min="0" max="100" data-r="1"><span class="pct"></span></label>
          <label><span>Scouts</span><input type="range" min="0" max="100" data-r="2"><span class="pct"></span></label>
        </div>
        <div class="mix"><label><span>Save food</span><input type="range" min="0" max="80" step="5" id="rReserve"><span class="pct" id="vReserve"></span></label></div>
        <p class="help">The queen stops laying below this share of the store, so you can save up for the shop.</p>
        <div class="stats" id="cStats"></div>
        <h3>Honeypot ants</h3><div id="cHoney"></div>
        <h3>Rival Hill</h3><div id="cWar"></div>
        <h3>Daughter colonies</h3><div id="cFlight"></div>
        <h3>View</h3>
        <div class="row"><div class="grow"><div class="t">Pheromone trails</div><div class="d">Gold leads to food, blue leads home.</div></div><button class="btn ghost" id="bTrails"></button></div>
        <div class="row"><div class="grow"><div class="t">Flood risk while digging</div><div class="d">Tunnel and Chamber tools show which tunnels rain fills: bright in a typical rain, pale in a heavy one.</div></div><button class="btn ghost" id="bRisk"></button></div>`;
        body.querySelectorAll('.mix input[data-r]').forEach(inp => {
          inp.value = s.mix[+inp.dataset.r];
          inp.oninput = () => { s.mix[+inp.dataset.r] = +inp.value; if (s.mix[0] + s.mix[1] + s.mix[2] === 0) s.mix[0] = 1; updMix(); };
        });
        $('bTrails').onclick = () => { showTrails = !showTrails; renderPanel(true); };
        $('bRisk').onclick = () => { showRisk = !showRisk; try { localStorage.setItem(KEY + 'risk', showRisk ? '1' : '0'); } catch (e) {} renderPanel(true); };
        $('rReserve').value = Math.round(s.reserve * 100);
        $('rReserve').oninput = e => { s.reserve = +e.target.value / 100; $('vReserve').textContent = e.target.value + '%'; };
        $('vReserve').textContent = Math.round(s.reserve * 100) + '%';
      }
      updMix();
      $('bTrails').textContent = showTrails ? 'On' : 'Off';
      $('bRisk').textContent = showRisk ? 'On' : 'Off';
      const st = [
        ['Workers', rc[0]], ['Soldiers', rc[1]], ['Scouts', rc[2]], ['Brood', `${s.brood.length}/${s.broodCap}`],
        ['Housing', `${s.n + s.brood.length}/${s.housing}`], ['Store', `${fmt(s.food)}/${fmt(s.storeCap)}`],
        ['Food in /min', fmt(s.incomeEMA * 60)], ['Eaten /min', (s.upkeep * 60).toFixed(1)],
        ['Mulch', `${fmt(s.mulch)}/${fmt(s.mulchCap)}`], ['Year', s.year], ['Born', fmt(s.stats.born)], ['Dug', fmt(s.stats.dug)],
      ];
      $('cStats').innerHTML = st.map(([a, b]) => `<div class="stat"><small>${a}</small><b>${b}</b></div>`).join('');
      const hp = $('cHoney'), hmax = A.maxPots(s), hc = A.honeyCost(s), hok = A.canHoney(s);
      const hwhy = s.honeypots >= hmax ? (hmax ? 'Every Food Store ceiling is full. Dig more Food Store cells (2 per honeypot).' : 'Dig a Food Store first: honeypots hang from its ceiling.') : s.food < hc ? `Needs ${fmt(hc)} food.` : s.n < 150 ? 'Needs a colony of 150 ants.' : 'One worker becomes a honeypot.';
      const hh = `<div class="row"><div class="grow"><div class="t">${s.honeypots} of ${hmax} hanging</div><div class="d">Each holds ${A.HONEY_CAP} more food. Together they cut winter hunger by ${Math.round(A.honeyWinter(s) * 100)}% (up to 30%). ${hwhy}</div></div><button class="btn" id="bHoney" ${hok ? '' : 'disabled'}>${fmt(hc)}</button></div>`;
      if (hp._h !== hh) { hp._h = hh; hp.innerHTML = hh; }
      $('bHoney').onclick = () => { if (A.raiseHoneypot(s)) { snd('good'); renderPanel(true); } };
      const fl = $('cFlight');
      if (s.rival.alive) fl._h = fl.innerHTML = `<div class="row"><div class="grow"><div class="t">Nuptial flight</div><div class="d">Conquer the Rival Hill first. Then, in spring or summer, winged queens can found daughter colonies that send food home.</div></div></div>`;
      else {
        const c = A.flightCost(s), ok = A.canFly(s);
        const why = s.season > 1 ? 'Only in spring or summer.' : s.n < 200 ? 'Needs 200 ants.' : s.food < c ? `Needs ${fmt(c)} food${c > s.storeCap ? ' (dig more stores)' : ''}.` : '20 workers leave with the queens.';
        const fh = `<div class="row"><div class="grow"><div class="t">Nuptial flight · ${s.daughters} founded</div><div class="d">Tribute now ${fmt(A.tribute(s))}/min. ${why}</div></div><button class="btn" id="bFly" ${ok ? '' : 'disabled'}>${fmt(c)}</button></div>`;
        if (fl._h !== fh) { fl._h = fh; fl.innerHTML = fh; }
        $('bFly').onclick = () => { if (A.nuptialFlight(s)) { closeSheet(); cam.x = A.ENTRANCE_X * C; cam.y = (SURF - 8) * C; clampCam(); } };
      }
      const war = $('cWar');
      if (!s.rival.alive) setH(war, `<div class="row"><div class="grow"><div class="t">Conquered</div><div class="d">The Rival Hill is yours.</div></div></div>`);
      else if (s.attack) { setH(war, `<div class="row"><div class="grow"><div class="t">Attack under way</div><div class="d">${s.attackers || 0} soldiers in the wave · nest health ${Math.ceil(s.rival.hp)}/${s.rival.mhp}</div></div><button class="btn ghost" id="bRecall">Recall</button></div>`); $('bRecall').onclick = () => { A.recall(s); renderPanel(true); }; }
      else { setH(war, `<div class="row"><div class="grow"><div class="t">Attack the Rival Hill</div><div class="d">Send every soldier. Needs 15 soldiers (you have ${rc[1]}). Nest health ${Math.ceil(s.rival.hp)}.</div></div><button class="btn" id="bAttack" ${rc[1] < 15 ? 'disabled' : ''}>Attack</button></div>`); $('bAttack').onclick = () => { if (A.startAttack(s)) { closeSheet(); cam.x = A.MOUND.x * C; cam.y = A.MOUND.y * C; clampCam(); } }; }
    } else if (panel === 'shop') {
      const sig = 's' + Math.floor(s.food) + s.n + JSON.stringify(s.up) + s.unlocked.join();
      if (!force && sig === lastPanelSig) return; lastPanelSig = sig;
      $('sheetTitle').textContent = 'Shop';
      let h = `<p class="help">Spend stored food. Bigger stores let you save for bigger things.</p><h3>Territory</h3>`;
      for (let k = 1; k < 4; k++) {
        const a = A.AREAS[k];
        if (s.unlocked[k]) { h += `<div class="row"><div class="grow"><div class="t">${A.areaName(s, k)}</div><div class="d">Open</div></div></div>`; continue; }
        const ok = s.food >= a.cost && s.n >= a.ants;
        h += `<div class="row"><div class="grow"><div class="t">${A.areaName(s, k)}</div><div class="d">${areaDesc(k)} Needs ${a.ants} ants${a.cost > s.storeCap ? ` and a store of ${fmt(a.cost)}` : ''}.</div></div><button class="btn" data-area="${k}" ${ok ? '' : 'disabled'}>${fmt(a.cost)}</button></div>`;
      }
      h += `<h3>Colony upgrades</h3>`;
      for (const u of A.UPGRADES) {
        const lvl = s.up[u.id], max = lvl >= u.max, c = A.upCost(u, lvl);
        h += `<div class="row"><div class="grow"><div class="t">${u.name}<span class="lvl">${lvl}/${u.max}</span></div><div class="d">${u.desc}</div></div><button class="btn" data-up="${u.id}" ${max || s.food < c ? 'disabled' : ''}>${max ? 'Max' : fmt(c)}</button></div>`;
      }
      if (body._h !== h) { const top = body.scrollTop; body._h = h; body.innerHTML = h; body.scrollTop = top; }
      body.querySelectorAll('[data-area]').forEach(b => b.onclick = () => { if (A.buyArea(s, +b.dataset.area)) { snd('good'); renderPanel(true); } });
      body.querySelectorAll('[data-up]').forEach(b => b.onclick = () => { if (A.buyUpgrade(s, b.dataset.up)) { snd('good'); renderPanel(true); } });
    } else if (panel === 'goals') {
      const sig = 'g' + s.goal + Object.keys(s.ach).length;
      if (!force && sig === lastPanelSig) return; lastPanelSig = sig;
      $('sheetTitle').textContent = 'Goals';
      const g = A.GOALS[s.goal], [a, b] = g.prog(s);
      let h = `<div class="row"><div class="grow"><div class="t">Goal ${Math.min(s.goal + 1, A.GOALS.length - 1)} of ${A.GOALS.length - 1}</div><div class="d">${bt(g.text)}</div></div><b>${fmt(Math.min(a, b))}/${fmt(b)}</b></div>`;
      const got = A.ACH.filter(x => s.ach[x.id]).length;
      h += `<h3>Achievements ${got}/${A.ACH.length}</h3><div class="ach">`;
      for (const x of A.ACH) h += `<div class="${s.ach[x.id] != null ? 'got' : ''}"><b>${x.name}</b><small>${bt(x.desc)}</small></div>`;
      h += `</div><h3>Record</h3><div class="stats">${[['Most ants', fmt(s.stats.peak)], ['Food hauled', fmt(s.stats.delivered)], ['Winters', s.stats.winters], ['Spiders', s.stats.spiders], ['Raids beaten', s.stats.raidsBeaten], ['Play time', fmtTime(s.time)]].map(([a, b]) => `<div class="stat"><small>${a}</small><b>${b}</b></div>`).join('')}</div>`;
      body.innerHTML = h;
    } else if (panel === 'menu') {
      if (!force) return;
      $('sheetTitle').textContent = 'Ant Colony';
      body.innerHTML = `
        <h3>How to play</h3>
        <p class="help">Your ants live in the soil and forage on the meadow above. Scouts wander far and find food; on the way home every ant lays a gold scent trail, and the others follow it. Trails fade, and rain washes them away.</p>
        <p class="help"><b>Tunnel</b>: drag to plan tunnels. <b>Chamber</b>: tap to plan a Nursery (more brood), Food Store (more storage) or Fungus Garden (turns leaves into food). Chambers also give housing. Workers dig plans that touch the nest; a chamber placed away from it gets a tunnel planned to it automatically.</p>
        <p class="help">${desert() ? 'Desert: hot summer sand slows foragers, hard-packed sand digs slower, the dry air makes ants eat a little more and the queen lay a little slower, autumn winds blow in seeds instead of leaves, and the rare storms flood hard. ' : forest() ? 'Forest floor: the shade keeps trails alive twice as long and autumn drops piles of leaves for the fungus gardens, but long soaking rains come often and centipedes hunt the litter. ' : ''}Once the rival hill falls (or from year 6), ${desert() ? 'golden moles' : forest() ? 'shrews' : 'moles'} may burrow in from the sides: they eat ants, brood and stores until your soldiers drive them off. Rock blocks them, and their runs settle back into soil within minutes (drag Undo over a run to have it packed faster). Rain pours into your entrances and fills the <b>deepest</b> tunnels first, so a deep empty shaft keeps your chambers dry (a new nest starts with a small drain below the queen; dig deeper ones as the nest grows). Winter shuts the ${desert() ? 'desert' : forest() ? 'forest floor' : 'meadow'}: store food in autumn. ${desert() ? 'Scorpions' : forest() ? 'Centipedes' : 'Spiders'} hunt in summer and black ants from the Rival Hill raid your stores; soldiers fight both.</p>
        <p class="help">The colony keeps working while you are away, at half speed, for up to 8 hours.</p>
        <p class="help small">Keys: Space pause · 1-4 tools · S speed · T trails · M sound.</p>
        <h3>Save</h3>
        <div class="row"><div class="grow"><div class="t">Start a new colony</div><div class="d">Erases this save.</div></div><button class="btn ghost" id="bReset">Meadow</button><button class="btn ghost" id="bResetD">Desert (harder)</button><button class="btn ghost" id="bResetF">Forest (rainy)</button></div>
        <p class="help small">All rights reserved; source is public to read.</p>`;
      $('bReset').onclick = () => newColony('meadow');
      $('bResetD').onclick = () => newColony('desert');
      $('bResetF').onclick = () => newColony('forest floor');
    }
  }
  function newColony(b) { if (!confirm('Erase this colony and start a new ' + b + ' colony?')) return; localStorage.removeItem(KEY + 'save'); s = A.create(0, b === 'forest floor' ? 'forest' : b); drawTerrain(); fitStart(); save(); closeSheet(); }
  function areaDesc(k) { if (forest()) return ['', 'Ferns and deep leaf litter: the best garden food.', 'A rotting oak full of berries and beetle grubs.', 'Mushrooms and grubs, rich food, but centipedes hunt here.'][k] || ''; if (desert()) return ['', 'Seeds, dry leaves and the odd cactus fruit.', 'Seeds and dead insects washed down by storms.', 'Crumbs left by campers, but scorpions prowl.'][k] || ''; return ['', 'Leafy ground, good for a fungus garden.', 'Rotting wood full of berries.', 'Huge crumb piles, but busy with spiders.'][k] || ''; }
  function updMix() {
    const tot = s.mix[0] + s.mix[1] + s.mix[2] || 1;
    document.querySelectorAll('.mix input[data-r]').forEach(inp => { const l = inp.parentNode; const r = +l.querySelector('input').dataset.r; l.querySelector('.pct').textContent = Math.round(s.mix[r] / tot * 100) + '%'; });
  }

  let lastGoal = -1;
  function updHud() {
    $('vFood').textContent = fmt(s.food); $('vCap').textContent = '/' + fmt(s.storeCap);
    $('cFood').classList.toggle('full', s.food >= s.storeCap - 1);
    $('cFood').classList.toggle('bad', s.food < 3 && s.n > 4);
    $('vAnts').textContent = fmt(s.n); $('vHouse').textContent = '/' + fmt(s.housing);
    $('cAnts').classList.toggle('full', s.n + s.brood.length >= s.housing);
    $('vBrood').textContent = s.brood.length; $('vBcap').textContent = '/' + s.broodCap;
    $('vSeason').textContent = (s.rain ? '☂ ' : '') + A.SEASONS[s.season]; $('vYear').textContent = 'Y' + s.year;
    $('vSeasonBar').style.width = ((s.time % A.SEASON_LEN) / A.SEASON_LEN * 100) + '%';
    const g = A.GOALS[s.goal];
    let [a, b] = g.prog(s);
    const adv = s.advice === 'house';
    // nest-full advice sits under the goal instead of hiding it (the goal may be doable right now)
    if (adv) { const h = `${bt(g.text.split(/(?<=\.) /)[0])}<small class="advl">Nest full (${fmt(s.n + s.brood.length)}/${fmt(s.housing)}): plan chambers or tunnels for room.</small>`; if ($('goalText')._h !== h) { $('goalText')._h = h; $('goalText').innerHTML = h; } lastGoal = -1; }
    else if (lastGoal !== s.goal) { $('goalText').textContent = bt(g.text); $('goalText')._h = null; lastGoal = s.goal; }
    $('goal').classList.toggle('adv', adv);
    $('goalBar').style.width = Math.min(100, a / b * 100) + '%';
    if (hintT && performance.now() > hintT) { $('hint').textContent = ''; hintT = 0; }
    pumpToasts();
    const showSeal = !!(s.swarm || s.swarmWarned);
    $('bSeal').classList.toggle('hidden', !showSeal);
    if (showSeal) $('bSeal').textContent = s.sealed ? 'Open the nest' : 'Seal the nest';
  }
  function drainEvents() {
    for (const e of s.events) {
      switch (e.type) {
        case 'dig': snd('dig'); break;
        case 'food': snd('food'); break;
        case 'spider': case 'raid': case 'raidWarn': toast(e.msg, 'warn'); snd('alarm'); break;
        case 'rain': toast(e.msg, 'warn'); snd('rain'); break;
        case 'house': toast(e.msg, 'warn'); break;
        case 'starve': case 'flood': case 'raidFail': toast(e.msg, 'warn'); break;
        case 'ach': toast('🏆 ' + e.msg, 'good'); snd('good'); $('goalDot').classList.remove('hidden'); break;
        case 'goal': toast('✓ ' + e.msg, 'good'); snd('good'); lastGoal = -1; break;
        case 'conquer': case 'area': case 'kill': case 'raidEnd': case 'swarmEnd': toast(e.msg, 'good'); snd('good'); break;
        case 'flight': toast(e.msg, 'good'); snd('good'); startFlight(); break;
        case 'swarmWarn': case 'swarm': toast(e.msg, 'warn'); snd('alarm'); break;
        default: if (e.msg) toast(e.msg);
      }
    }
    s.events.length = 0;
    if (s.changed.length) { if (s.changed.length > 40) { for (const c of s.changed) dirtyAround(c); } else for (const c of s.changed) redrawAround(c); s.changed.length = 0; }
  }

  // ---------- pause / speed ----------
  function setPaused(p) { paused = p; $('pauseOv').classList.toggle('hidden', !p); $('bPause').innerHTML = p ? '<svg viewBox="0 0 24 24"><path d="M7 5l12 7-12 7z"/></svg>' : '<svg viewBox="0 0 24 24"><path d="M7 5h3v14H7zM14 5h3v14h-3z"/></svg>'; if (p) save(); }
  function cycleSpeed() { speed = speed === 1 ? 2 : speed === 2 ? 4 : 1; $('bSpeed').textContent = speed + '×'; }
  $('bPause').onclick = () => setPaused(!paused);
  $('bResume').onclick = () => setPaused(false);
  $('bMute').onclick = () => { audioInit(); setMute(!muted); };
  $('bSpeed').onclick = cycleSpeed;
  $('bSeal').onclick = () => { A.setSealed(s, !s.sealed); updHud(); snd('click'); };
  $('bMenu').onclick = () => openPanel('menu');

  // ---------- save ----------
  function save() { if (!s || window.__antNoSave) return; try { localStorage.setItem(KEY + 'save', JSON.stringify(A.serialize(s))); } catch (e) { /* storage full or blocked */ } }
  function load() {
    try { const raw = localStorage.getItem(KEY + 'save'); if (!raw) return null; const d = JSON.parse(raw); const st = A.deserialize(d); st._savedAt = d.savedAt; return st; } catch (e) { console.warn('save load failed', e); return null; }
  }
  function applyOffline(secs) {
    const r = A.offline(s, secs);
    if (!r) return;
    drainEvents();
    const sheet = $('sheetBody');
    panel = 'away'; $('sheet').classList.remove('hidden'); $('sheetTitle').textContent = 'While you were away';
    sheet.innerHTML = `<p class="help">Your colony kept working for ${fmtTime(r.secs)}${r.capped ? ' (the most it can do alone is 8 hours)' : ''}, at half speed.</p>
      <div class="stats"><div class="stat"><small>Food</small><b>${r.food >= 0 ? '+' : ''}${fmt(r.food)}</b></div><div class="stat"><small>New ants</small><b>${r.ants >= 0 ? '+' : '−'}${fmt(Math.abs(r.ants))}</b></div><div class="stat"><small>Cells dug</small><b>+${fmt(r.dug)}</b></div></div>
      ${r.mole ? `<p class="help">${r.mole.out === 'killed' ? `A ${r.mole.name} broke in and your soldiers killed it (+${fmt(r.mole.gain)} food).` : r.mole.out === 'fled' ? `A ${r.mole.name} broke in; your soldiers drove it off.` : `A ${r.mole.name} broke in and had its fill before it left.`}${r.mole.food || r.mole.brood ? ` It ate ${fmt(r.mole.food)} food${r.mole.brood ? ` and ${r.mole.brood} brood` : ''}.` : ''}</p>` : ''}
      ${r.selfDug ? `<p class="help">With no plans left and the nest full, your workers dug ${Math.round(r.selfDug / 23) > 1 ? Math.round(r.selfDug / 23) + ' Food Stores' : 'a Food Store'} by the queen on their own.</p>` : ''}
      ${r.filled ? `<p class="help">${r.filled} cells of old burrower runs settled back into soil.</p>` : ''}
      ${r.storeFull ? '<p class="help">Your stores filled up. Dig more Food Stores to keep more while you are away.</p>' : ''}
      ${r.housingFull ? '<p class="help">The nest is full. Dig chambers so the queen has room for more ants.</p>' : ''}
      <p style="text-align:center;margin-top:14px"><button class="btn" id="bAway">Back to the nest</button></p>`;
    $('bAway').onclick = closeSheet;
  }
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (!s) return;
    if (document.hidden) { hiddenAt = Date.now(); save(); }
    else if (hiddenAt && running) { const gap = (Date.now() - hiddenAt) / 1000; hiddenAt = 0; if (gap > 60) applyOffline(gap); last = performance.now(); }
  });
  window.addEventListener('pagehide', save);

  // ---------- loop ----------
  let last = performance.now(), acc = 0, hudT = 0, saveT = 0;
  function loop(now) {
    requestAnimationFrame(loop);
    let dt = Math.min(0.25, (now - last) / 1000); last = now;
    if (running && !paused) {
      acc += dt * speed;
      let steps = 0;
      while (acc >= A.DT && steps < 12) { A.step(s); acc -= A.DT; steps++; }
      if (steps >= 12) acc = 0;
      drainEvents();
    }
    render(paused ? 1 : Math.min(1, acc / A.DT));
    hudT += dt; saveT += dt;
    if (hudT > 0.25) { hudT = 0; updHud(); renderPanel(false); }
    if (saveT > 10 && running) { saveT = 0; save(); }
  }

  // ---------- boot ----------
  resize(); window.addEventListener('resize', resize);
  setMute(muted);
  s = load();
  const fresh = !s;
  if (!s) s = A.create();
  drawTerrain(); fitStart();
  $('startNote').textContent = fresh ? 'Tip: watch the gold trails form between food and the nest.' : `Year ${s.year} colony · ${fmt(s.n)} ants`;
  $('bPlay').textContent = fresh ? 'Play the meadow' : 'Continue';
  $('bDesert').classList.toggle('hidden', !fresh);
  $('bForest').classList.toggle('hidden', !fresh);
  $('bForest').onclick = () => { s = A.create(0, 'forest'); drawTerrain(); fitStart(); $('bPlay').onclick(); };
  $('bDesert').onclick = () => { s = A.create(0, 'desert'); drawTerrain(); fitStart(); $('bPlay').onclick(); };
  $('bPlay').onclick = () => {
    audioInit(); $('start').classList.add('hidden'); running = true; last = performance.now();
    if (!fresh && s._savedAt) applyOffline((Date.now() - s._savedAt) / 1000);
    hint('Drag to look around. Pinch or scroll to zoom.');
    save();
  };
  requestAnimationFrame(loop);
  window.__ant = { get s() { return s; }, A, cam, render, dbg, save, setTool, openPanel, applyOffline, setPaused, redrawAll: () => { drawTerrain(); for (let k = 0; k < tDirty.length; k++) paintTile(k); }, get speed() { return speed; } };
})();

/* ======================================================================== */
/*  WORLD — unpack DATA into GPU buffers, a collision grid and a road graph */
/* ======================================================================== */

const TYPES = DATA.types;
const TI = {}; TYPES.forEach((t, i) => TI[t] = i);
const BB = DATA.b, NB = BB.length;
const RL = (DATA.roads && DATA.roads.lines) || [];
const LAB = DATA.labels || {};

/* --- palette: Tokyo concrete, tile and painted steel ------------------- */
const TYPE_COLOR = {
  res3:  [0.520, 0.500, 0.466], res5:  [0.478, 0.466, 0.444],
  res10: [0.442, 0.438, 0.428], tower: [0.360, 0.386, 0.424],
  shed:  [0.388, 0.374, 0.340], warehouse: [0.352, 0.366, 0.362],
  hospital: [0.600, 0.592, 0.578], clinic: [0.556, 0.542, 0.528],
  hotel: [0.496, 0.440, 0.378], retail: [0.456, 0.466, 0.488],
  office: [0.390, 0.414, 0.452], school: [0.530, 0.508, 0.452],
  civic: [0.468, 0.462, 0.476], worship: [0.306, 0.260, 0.228],
  fuel: [0.600, 0.360, 0.206]
};
/* typical storeys where OSM gives us nothing, and the roof it wears */
const TYPE_FLOORS = {
  res3: 2.5, res5: 4.4, res10: 8.5, tower: 22, shed: 1.0, warehouse: 1.7,
  hospital: 5.5, clinic: 3.0, hotel: 7.5, retail: 2.8, office: 6.5,
  school: 3.4, civic: 4.0, worship: 1.6, fuel: 1.0
};
const GABLE_TYPES = { res3: 1, shed: 1, res5: 1, worship: 1, school: 0 };

/* --- extents ----------------------------------------------------------- */
let MINX = 1e9, MAXX = -1e9, MINZ = 1e9, MAXZ = -1e9;
for (let i = 0; i < NB; i++) {
  const r = BB[i], x = r[0], z = -r[1];
  if (x < MINX) MINX = x; if (x > MAXX) MAXX = x;
  if (z < MINZ) MINZ = z; if (z > MAXZ) MAXZ = z;
}
MINX -= 200; MAXX += 200; MINZ -= 200; MAXZ += 200;
const WORLD_W = MAXX - MINX, WORLD_H = MAXZ - MINZ;

/* --- distance-to-main-road field (64 m cells, 6 dilations) -------------- */
const MG = 64, MGW = Math.ceil(WORLD_W / MG) + 2, MGH = Math.ceil(WORLD_H / MG) + 2;
const mainDist = new Uint8Array(MGW * MGH).fill(255);
function mgIdx(x, z) {
  const i = Math.floor((x - MINX) / MG) + 1, j = Math.floor((z - MINZ) / MG) + 1;
  if (i < 0 || j < 0 || i >= MGW || j >= MGH) return -1;
  return j * MGW + i;
}
for (const L of RL) {
  if (L[0] > 2) continue;
  const pts = L[2];
  for (let k = 1; k < pts.length; k++) {
    const ax = pts[k - 1][0], az = -pts[k - 1][1], bx = pts[k][0], bz = -pts[k][1];
    const d = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(d / 20));
    for (let s = 0; s <= n; s++) {
      const id = mgIdx(ax + (bx - ax) * s / n, az + (bz - az) * s / n);
      if (id >= 0) mainDist[id] = 0;
    }
  }
}
for (let pass = 1; pass <= 6; pass++) {
  for (let j = 1; j < MGH - 1; j++) for (let i = 1; i < MGW - 1; i++) {
    const id = j * MGW + i;
    if (mainDist[id] !== 255) continue;
    if (mainDist[id - 1] === pass - 1 || mainDist[id + 1] === pass - 1 ||
        mainDist[id - MGW] === pass - 1 || mainDist[id + MGW] === pass - 1) mainDist[id] = pass;
  }
}
/* 1 on a trunk road, 0 deep in the back streets */
function coreness(x, z) {
  const id = mgIdx(x, z);
  if (id < 0) return 0;
  const d = mainDist[id];
  return d === 255 ? 0 : 1 - clamp(d / 5.5, 0, 1);
}
boot('giving 51,324 buildings a plausible height…', 16);

/* --- instance data ----------------------------------------------------- */
/* 12 floats: x z h rot | w d type seed | roofKind roofH litFrac grime */
const BSTRIDE = 12;
const binst = new Float32Array(NB * BSTRIDE);
const bX = new Float32Array(NB), bZ = new Float32Array(NB), bH = new Float32Array(NB);
const bW = new Float32Array(NB), bD = new Float32Array(NB), bR = new Float32Array(NB);
let SYNTH = 0, maxH = 0;

for (let i = 0; i < NB; i++) {
  const r = BB[i];
  const x = r[0], z = -r[1];
  const w = Math.max(r[2], 1.6), d = Math.max(r[3], 1.6);
  const rot = -r[4] * Math.PI / 180;
  const ti = r[6] | 0, tname = TYPES[ti] || 'res3';
  const guessed = r[7] === 1;
  const seed = (i * 2654435761) % 65521;
  const hs = h1(i * 7 + 11), hs2 = h1(i * 13 + 5), hs3 = h1(i * 29 + 3);

  let h = r[5];
  if (guessed) {
    SYNTH++;
    const area = w * d;
    const base = TYPE_FLOORS[tname] || 2.5;
    let areaBoost = Math.pow(clamp(area / 110, 0.55, 3.0), 0.42);
    /* a very large footprint means a station, a mall or a campus — wide and low,
       not a tower, so the boost reverses past about 1,500 m² */
    if (area > 1500) areaBoost *= lerp(1.0, 0.46, clamp((area - 1500) / 9000, 0, 1));
    const core = coreness(x, z);
    let fl = base * (0.74 + 0.58 * hs) * (0.84 + 0.62 * core) * areaBoost;
    if (tname === 'shed') fl = 1 + 0.5 * hs;
    if (tname === 'warehouse') fl = 1.2 + 1.1 * hs;
    if (tname === 'worship') fl = 1.3 + 0.9 * hs;
    h = clamp(fl * 3.22, 3.0, tname === 'tower' ? 150 : (tname === 'office' || tname === 'hotel' ||
        tname === 'res10' ? 64 : 34));
  }
  if (h > maxH) maxH = h;

  /* roof: 0 flat parapet · 1 gable ridge along local X · 2 ridge along Z · 3 temple */
  let roofKind = 0, roofH = 0;
  const small = (w * d) < 420 && h < 15.5;
  if (tname === 'worship' && w * d < 2600) { roofKind = 3; roofH = Math.min(w, d) * 0.46 + 1.4; }
  else if (small && GABLE_TYPES[tname] && hs2 > 0.18) {
    roofKind = hs3 > 0.5 ? 1 : 2;
    roofH = Math.min(roofKind === 1 ? d : w, 13) * (0.24 + 0.14 * hs2) + 0.5;
  }
  /* how much of the facade lights up after dark, by use */
  let lit = 0.34;
  if (tname === 'office') lit = 0.62; else if (tname === 'tower') lit = 0.58;
  else if (tname === 'retail') lit = 0.70; else if (tname === 'hotel') lit = 0.52;
  else if (tname === 'hospital') lit = 0.66; else if (tname === 'shed') lit = 0.10;
  else if (tname === 'warehouse') lit = 0.14; else if (tname === 'worship') lit = 0.10;
  lit *= 0.75 + 0.5 * hs2;

  const o = i * BSTRIDE;
  binst[o] = x; binst[o + 1] = z; binst[o + 2] = h; binst[o + 3] = rot;
  binst[o + 4] = w; binst[o + 5] = d; binst[o + 6] = ti; binst[o + 7] = seed;
  binst[o + 8] = roofKind; binst[o + 9] = roofH; binst[o + 10] = lit; binst[o + 11] = hs3;
  bX[i] = x; bZ[i] = z; bH[i] = h; bW[i] = w; bD[i] = d; bR[i] = rot;
}

/* --- sort instances into draw cells so we can cull whole blocks --------- */
const CS = 220;
const CW = Math.ceil(WORLD_W / CS), CH = Math.ceil(WORLD_H / CS), NC = CW * CH;
const cellOf = i => {
  const cx = clamp(Math.floor((bX[i] - MINX) / CS), 0, CW - 1);
  const cz = clamp(Math.floor((bZ[i] - MINZ) / CS), 0, CH - 1);
  return cz * CW + cx;
};
const cellCount = new Int32Array(NC + 1);
for (let i = 0; i < NB; i++) cellCount[cellOf(i)]++;
const cellStart = new Int32Array(NC + 1);
for (let c = 0, a = 0; c < NC; c++) { cellStart[c] = a; a += cellCount[c]; }
cellStart[NC] = NB;
const cellMaxH = new Float32Array(NC);
{
  const cur = cellStart.slice();
  const sorted = new Float32Array(NB * BSTRIDE);
  for (let i = 0; i < NB; i++) {
    const c = cellOf(i), dst = cur[c]++;
    sorted.set(binst.subarray(i * BSTRIDE, i * BSTRIDE + BSTRIDE), dst * BSTRIDE);
    if (bH[i] > cellMaxH[c]) cellMaxH[c] = bH[i];
  }
  binst.set(sorted);
}
boot('packing the streets…', 30);

/* --- collision grid ---------------------------------------------------- */
const XS = 26;
const XW = Math.ceil(WORLD_W / XS), XH = Math.ceil(WORLD_H / XS), NX = XW * XH;
const xCount = new Int32Array(NX + 1);
function xcells(i, fn) {
  const rad = Math.hypot(bW[i], bD[i]) * 0.5 + 0.6;
  const i0 = clamp(Math.floor((bX[i] - rad - MINX) / XS), 0, XW - 1);
  const i1 = clamp(Math.floor((bX[i] + rad - MINX) / XS), 0, XW - 1);
  const j0 = clamp(Math.floor((bZ[i] - rad - MINZ) / XS), 0, XH - 1);
  const j1 = clamp(Math.floor((bZ[i] + rad - MINZ) / XS), 0, XH - 1);
  for (let j = j0; j <= j1; j++) for (let k = i0; k <= i1; k++) fn(j * XW + k);
}
for (let i = 0; i < NB; i++) xcells(i, c => xCount[c]++);
const xStart = new Int32Array(NX + 1);
for (let c = 0, a = 0; c < NX; c++) { xStart[c] = a; a += xCount[c]; }
xStart[NX] = xStart[NX - 1] + xCount[NX - 1];
const xItems = new Int32Array(xStart[NX]);
{
  const cur = xStart.slice();
  for (let i = 0; i < NB; i++) xcells(i, c => { xItems[cur[c]++] = i; });
}

/* push a circle of radius `rad` out of every building near (x,z).
   returns true if it had to move. */
function collide(p, rad) {
  const i0 = clamp(Math.floor((p.x - rad - MINX) / XS), 0, XW - 1);
  const i1 = clamp(Math.floor((p.x + rad - MINX) / XS), 0, XW - 1);
  const j0 = clamp(Math.floor((p.z - rad - MINZ) / XS), 0, XH - 1);
  const j1 = clamp(Math.floor((p.z + rad - MINZ) / XS), 0, XH - 1);
  let hit = false, nx = 0, nz = 0, depth = 0;
  for (let j = j0; j <= j1; j++) for (let k = i0; k <= i1; k++) {
    const c = j * XW + k;
    for (let s = xStart[c], e = xStart[c] + xCount[c]; s < e; s++) {
      const b = xItems[s];
      if (p.y > bH[b] - 0.2) continue;                     /* on the roof, not in the wall */
      const ca = Math.cos(-bR[b]), sa = Math.sin(-bR[b]);
      const dx = p.x - bX[b], dz = p.z - bZ[b];
      const lx = dx * ca - dz * sa, lz = dx * sa + dz * ca;
      const hw = bW[b] * 0.5, hd = bD[b] * 0.5;
      const qx = clamp(lx, -hw, hw), qz = clamp(lz, -hd, hd);
      let ox = lx - qx, oz = lz - qz;
      let dist = Math.hypot(ox, oz);
      if (dist > rad) continue;
      if (dist < 1e-5) {                                   /* centre inside the box */
        const px = hw - Math.abs(lx), pz = hd - Math.abs(lz);
        if (px < pz) { ox = Math.sign(lx) || 1; oz = 0; dist = -px; }
        else { ox = 0; oz = Math.sign(lz) || 1; dist = -pz; }
      } else { ox /= dist; oz /= dist; }
      const push = rad - dist;
      if (push <= 0) continue;
      const wx = ox * ca + oz * sa, wz = -ox * sa + oz * ca;   /* back to world */
      p.x += wx * push; p.z += wz * push;
      nx += wx * push; nz += wz * push; depth += push;
      hit = true;
    }
  }
  if (hit) { const l = Math.hypot(nx, nz) || 1; collide.nx = nx / l; collide.nz = nz / l; collide.depth = depth; }
  return hit;
}
collide.nx = 0; collide.nz = 0; collide.depth = 0;

/* read-only overlap test — used by the camera so it never mutates anything */
function solidAt(x, y, z, rad) {
  const i0 = clamp(Math.floor((x - rad - MINX) / XS), 0, XW - 1);
  const i1 = clamp(Math.floor((x + rad - MINX) / XS), 0, XW - 1);
  const j0 = clamp(Math.floor((z - rad - MINZ) / XS), 0, XH - 1);
  const j1 = clamp(Math.floor((z + rad - MINZ) / XS), 0, XH - 1);
  for (let j = j0; j <= j1; j++) for (let k = i0; k <= i1; k++) {
    const c = j * XW + k;
    for (let s = xStart[c], e = xStart[c] + xCount[c]; s < e; s++) {
      const b = xItems[s];
      if (y > bH[b]) continue;
      const ca = Math.cos(-bR[b]), sa = Math.sin(-bR[b]);
      const dx = x - bX[b], dz = z - bZ[b];
      const lx = dx * ca - dz * sa, lz = dx * sa + dz * ca;
      const hw = bW[b] * 0.5, hd = bD[b] * 0.5;
      const qx = clamp(lx, -hw, hw), qz = clamp(lz, -hd, hd);
      if ((lx - qx) ** 2 + (lz - qz) ** 2 <= rad * rad) return true;
    }
  }
  return false;
}

/* height of the building under a point, 0 if none (used for rooftops) */
function groundAt(x, z) {
  const i = clamp(Math.floor((x - MINX) / XS), 0, XW - 1);
  const j = clamp(Math.floor((z - MINZ) / XS), 0, XH - 1);
  const c = j * XW + i; let top = 0;
  for (let s = xStart[c], e = xStart[c] + xCount[c]; s < e; s++) {
    const b = xItems[s];
    const ca = Math.cos(-bR[b]), sa = Math.sin(-bR[b]);
    const dx = x - bX[b], dz = z - bZ[b];
    const lx = dx * ca - dz * sa, lz = dx * sa + dz * ca;
    if (Math.abs(lx) <= bW[b] * 0.5 && Math.abs(lz) <= bD[b] * 0.5 && bH[b] > top) top = bH[b];
  }
  return top;
}
boot('laying the asphalt…', 42);

/* ======================================================================== */
/*  ROADS — asphalt ribbons, kerbs, markings, and a graph to drive on       */
/* ======================================================================== */
const TIER_W = [26, 20, 16, 12, 9, 6, 4];
const rpos = [], ruv = [], rmeta = [];   /* pos3 · uv2(s,lateral) · meta3(hw,tier,kind) */
/* kind 0 = carriageway, 1 = footway/kerb, 2 = junction fill */
function pushTri(x0, y0, z0, x1, y1, z1, x2, y2, z2, u0, v0, u1, v1, u2, v2, hw, tier, kind) {
  rpos.push(x0, y0, z0, x1, y1, z1, x2, y2, z2);
  ruv.push(u0, v0, u1, v1, u2, v2);
  for (let i = 0; i < 3; i++) rmeta.push(hw, tier, kind);
}
function ribbon(ax, az, bx, bz, hw, y, s0, tier, kind, offs) {
  let dx = bx - ax, dz = bz - az; const L = Math.hypot(dx, dz);
  if (L < 0.05) return 0;
  dx /= L; dz /= L;
  const sx = dz, sz = -dx;                          /* left of travel */
  const o = offs || 0;
  const al = ax + sx * (o - hw), aln = az + sz * (o - hw);
  const ar = ax + sx * (o + hw), arn = az + sz * (o + hw);
  const bl = bx + sx * (o - hw), bln = bz + sz * (o - hw);
  const br = bx + sx * (o + hw), brn = bz + sz * (o + hw);
  pushTri(al, y, aln, ar, y, arn, br, y, brn, s0, -1, s0, 1, s0 + L, 1, hw, tier, kind);
  pushTri(al, y, aln, br, y, brn, bl, y, bln, s0, -1, s0 + L, 1, s0 + L, -1, hw, tier, kind);
  return L;
}
function patch(cx, cz, r, y, tier, kind) {
  pushTri(cx - r, y, cz - r, cx + r, y, cz - r, cx + r, y, cz + r, 0, 0, 0, 0, 0, 0, r, tier, kind);
  pushTri(cx - r, y, cz - r, cx + r, y, cz + r, cx - r, y, cz + r, 0, 0, 0, 0, 0, 0, r, tier, kind);
}

const lampSpots = [], poleSpots = [], vendSpots = [];
const DRIVE = [];                                   /* lines a car may use */
let roadMetres = 0;

for (let li = 0; li < RL.length; li++) {
  const L = RL[li], tier = L[0], w = L[1] || TIER_W[tier], pts = L[2];
  const hw = w * 0.5;
  const yRoad = 0.10 + (6 - tier) * 0.022;          /* big roads sit over small ones */
  let s = 0;
  const wpts = new Float32Array(pts.length * 2);
  for (let k = 0; k < pts.length; k++) { wpts[k * 2] = pts[k][0]; wpts[k * 2 + 1] = -pts[k][1]; }

  for (let k = 1; k < pts.length; k++) {
    const ax = wpts[(k - 1) * 2], az = wpts[(k - 1) * 2 + 1];
    const bx = wpts[k * 2], bz = wpts[k * 2 + 1];
    const seg = ribbon(ax, az, bx, bz, hw, yRoad, s, tier, 0);
    if (tier <= 4 && seg > 2) {                     /* kerbs either side */
      const kw = tier <= 1 ? 2.6 : tier <= 3 ? 2.0 : 1.5;
      ribbon(ax, az, bx, bz, kw * 0.5, yRoad + 0.13, s, tier, 1, -(hw + kw * 0.5));
      ribbon(ax, az, bx, bz, kw * 0.5, yRoad + 0.13, s, tier, 1, (hw + kw * 0.5));
    }
    if (k > 1 && k < pts.length) patch(ax, az, hw * 0.94, yRoad + 0.006, tier, 2);
    /* street furniture */
    if (seg > 14) {
      const dx = (bx - ax) / seg, dz = (bz - az) / seg, sx = dz, sz = -dx;
      if (tier <= 3) {
        const step = tier <= 1 ? 34 : 44;
        for (let t = step * 0.5; t < seg; t += step) {
          const side = ((li + Math.floor(t / step)) & 1) ? 1 : -1;
          lampSpots.push(ax + dx * t + sx * side * (hw + 1.1), az + dz * t + sz * side * (hw + 1.1),
            Math.atan2(dx, dz), tier);
        }
      }
      if (tier >= 3 && tier <= 5) {                 /* the utility poles that define a Tokyo street */
        for (let t = 12; t < seg; t += 31 + (h1(li * 31 + t) * 9 | 0)) {
          const side = h1(li * 7 + t | 0) > 0.5 ? 1 : -1;
          poleSpots.push(ax + dx * t + sx * side * (hw + 0.75), az + dz * t + sz * side * (hw + 0.75),
            Math.atan2(dx, dz));
        }
      }
      if (tier >= 2 && h1(li) > 0.86) {
        const t = seg * (0.25 + 0.5 * h1(li * 3));
        const side = h1(li * 5) > 0.5 ? 1 : -1;
        vendSpots.push(ax + dx * t + sx * side * (hw + 1.0), az + dz * t + sz * side * (hw + 1.0),
          Math.atan2(dx, dz) + Math.PI * 0.5);
      }
    }
    s += seg;
    roadMetres += seg;
  }
  if (tier <= 4 && pts.length >= 2 && s > 12) DRIVE.push({ p: wpts, len: s, hw, tier });
}
boot('wiring up the traffic…', 54);

/* --- node graph over the drivable lines -------------------------------- */
const NODEK = p => (Math.round(p[0] / 2) + ',' + Math.round(p[1] / 2));
const nodes = new Map();
for (let i = 0; i < DRIVE.length; i++) {
  const p = DRIVE[i].p, n = p.length / 2;
  for (const e of [0, n - 1]) {
    const k = NODEK([p[e * 2], p[e * 2 + 1]]);
    let a = nodes.get(k); if (!a) nodes.set(k, a = []);
    a.push([i, e === 0 ? 0 : 1]);
  }
}
function nextLine(li, endIdx) {
  const p = DRIVE[li].p, n = p.length / 2;
  const e = endIdx ? n - 1 : 0;
  const a = nodes.get(NODEK([p[e * 2], p[e * 2 + 1]]));
  if (!a || a.length < 2) return null;
  for (let tries = 0; tries < 6; tries++) {
    const c = a[(Math.random() * a.length) | 0];
    if (c[0] !== li) return c;
  }
  return null;
}
/* position + tangent at distance t along a drivable line */
function lineAt(li, t, out) {
  const L = DRIVE[li], p = L.p, n = p.length / 2;
  let acc = 0;
  for (let k = 1; k < n; k++) {
    const ax = p[(k - 1) * 2], az = p[(k - 1) * 2 + 1], bx = p[k * 2], bz = p[k * 2 + 1];
    const d = Math.hypot(bx - ax, bz - az);
    if (acc + d >= t || k === n - 1) {
      const f = d > 0.001 ? clamp((t - acc) / d, 0, 1) : 0;
      out.x = ax + (bx - ax) * f; out.z = az + (bz - az) * f;
      const l = d || 1; out.dx = (bx - ax) / l; out.dz = (bz - az) / l;
      return out;
    }
    acc += d;
  }
  out.x = p[0]; out.z = p[1]; out.dx = 1; out.dz = 0;
  return out;
}

/* --- spawn: the middle of a wide street near the busiest block ---------- */
let SPAWN = { x: 0, z: 0, a: 0 };
{
  const BS = 500, bins = new Map();
  for (let i = 0; i < NB; i++) {
    const vol = bW[i] * bD[i] * bH[i];
    const k = Math.round(bX[i] / BS) + ',' + Math.round(bZ[i] / BS);
    const e = bins.get(k) || [0, 0, 0];
    e[0] += vol; e[1] += bX[i] * vol; e[2] += bZ[i] * vol; bins.set(k, e);
  }
  let best = null, bv = -1;
  for (const [, e] of bins) if (e[0] > bv) { bv = e[0]; best = e; }
  const coreX = best ? best[1] / best[0] : 0, coreZ = best ? best[2] / best[0] : 0;
  /* score candidate kerbsides by how much city stands around them */
  const o2 = {};
  const density = (x, z) => {
    const ci = clamp(Math.floor((x - MINX) / CS), 1, CW - 2);
    const cj = clamp(Math.floor((z - MINZ) / CS), 1, CH - 2);
    let n = 0, h = 0;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const c = (cj + b) * CW + (ci + a);
      n += cellCount[c]; if (cellMaxH[c] > h) h = cellMaxH[c];
    }
    return n + h * 6;
  };
  let bs = -1, bi = -1, bt = 0;
  for (let i = 0; i < DRIVE.length; i++) {
    const L = DRIVE[i];
    if (L.tier > 2 || L.len < 60) continue;
    for (let k = 1; k <= 3; k++) {
      const t = L.len * k / 4;
      lineAt(i, t, o2);
      const dc = Math.hypot(o2.x - coreX, o2.z - coreZ);
      if (dc > 1500) continue;
      const sc = density(o2.x, o2.z) - dc * 0.22 - L.tier * 40;
      if (sc > bs) { bs = sc; bi = i; bt = t; }
    }
  }
  if (bi < 0) { bi = 0; bt = DRIVE[0] ? DRIVE[0].len * 0.5 : 0; }
  const o = lineAt(bi, bt, {});
  SPAWN = { x: o.x, z: o.z, a: Math.atan2(o.dx, o.dz), line: bi, t: bt, coreX, coreZ };
}

/* --- labels ------------------------------------------------------------ */
const AREAS = (LAB.areas || []).map(o => ({ n: o.n, x: o.p[0], z: -o.p[1], c: o.c || '' }));
const PLACES = [];
(LAB.junctions || []).forEach(o => PLACES.push({ n: o.n, x: o.p[0], z: -o.p[1], k: 'junction' }));
(LAB.named || []).forEach(o => PLACES.push({ n: o.n, x: o.p[0], z: -o.p[1], k: 'bridge' }));
(LAB.roads || []).forEach(o => PLACES.push({ n: o.n, x: o.p[0], z: -o.p[1], k: 'street' }));
(LAB.areas || []).forEach(o => PLACES.push({ n: o.n, x: o.p[0], z: -o.p[1], k: 'district' }));
function nearestArea(x, z) {
  let bd = 1e18, b = null;
  for (const a of AREAS) { const d = (a.x - x) ** 2 + (a.z - z) ** 2; if (d < bd) { bd = d; b = a; } }
  return b;
}
function nearestPlace(x, z) {
  let bd = 1e18, b = null;
  for (const a of PLACES) { const d = (a.x - x) ** 2 + (a.z - z) ** 2; if (d < bd) { bd = d; b = a; } }
  return b;
}
boot('printing the map…', 62);

/* --- minimap base: the whole road network, drawn once ------------------ */
const MMB = document.createElement('canvas');
MMB.width = MMB.height = 1800;
{
  const g = MMB.getContext('2d');
  const sc = MMB.width / Math.max(WORLD_W, WORLD_H);
  g.fillStyle = '#0a0d13'; g.fillRect(0, 0, MMB.width, MMB.height);
  const TX = x => (x - MINX) * sc, TZ = z => (z - MINZ) * sc;
  /* a faint wash where the city is dense */
  g.fillStyle = 'rgba(120,135,160,.055)';
  for (let i = 0; i < NB; i += 3) g.fillRect(TX(bX[i]) - 1, TZ(bZ[i]) - 1, 2.6, 2.6);
  const order = [6, 5, 4, 3, 2, 1, 0];
  const col = ['#7e889a', '#6e7889', '#5d6675', '#4c545f', '#3e454e', '#343a42', '#2c3139'];
  const wid = [3.4, 2.7, 2.2, 1.7, 1.3, 0.9, 0.7];
  g.lineCap = 'round';
  for (const tier of order) {
    g.strokeStyle = col[tier]; g.lineWidth = wid[tier]; g.beginPath();
    for (const L of RL) {
      if (L[0] !== tier) continue;
      const pts = L[2];
      g.moveTo(TX(pts[0][0]), TZ(-pts[0][1]));
      for (let k = 1; k < pts.length; k++) g.lineTo(TX(pts[k][0]), TZ(-pts[k][1]));
    }
    g.stroke();
  }
  MMB._sc = sc;
}

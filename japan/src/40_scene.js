/* ======================================================================== */
/*  SCENE — programs, geometry, framebuffers, the sun, and cell culling     */
/* ======================================================================== */

const P_SKY  = prog(SKY_VS,  SKY_FS,  'sky');
const P_BLD  = prog(BLD_VS,  BLD_FS,  'bld');
const P_ROOF = prog(ROOF_VS, ROOF_FS, 'roof');
const P_ROAD = prog(ROAD_VS, ROAD_FS, 'road');
const P_PROP = prog(PROP_VS, PROP_FS, 'prop');
const P_POOL = prog(POOL_VS, POOL_FS, 'pool');
const P_BEAC = prog(BEAC_VS, BEAC_FS, 'beacon');
const P_SHB  = prog(SH_BLD_VS,  SH_FS, 'shadow.bld');
const P_SHP  = prog(SH_PROP_VS, SH_FS, 'shadow.prop');
const P_BRT  = prog(FS_QUAD_VS, BRIGHT_FS, 'bright');
const P_BLR  = prog(FS_QUAD_VS, BLUR_FS,   'blur');
const P_CMP  = prog(FS_QUAD_VS, COMP_FS,   'composite');
boot('building geometry…', 74);

/* ----------------------------------------------------------- geometry --- */
const G_BLD  = buildingBox();
const G_CUBE = unitCube();
function gableGeo() {
  const V = [
    /* slope -z */[[-.5, 0, -.5], [.5, 0, -.5], [.5, 1, 0], [-.5, 1, 0], [0, .5, -1]],
    /* slope +z */[[.5, 0, .5], [-.5, 0, .5], [-.5, 1, 0], [.5, 1, 0], [0, .5, 1]],
  ];
  const p = [], n = [], idx = [];
  V.forEach((f, fi) => {
    const b = p.length / 3;
    for (let k = 0; k < 4; k++) { p.push(...f[k]); n.push(...f[4]); }
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  });
  /* gable ends */
  const ends = [[[.5, 0, -.5], [.5, 0, .5], [.5, 1, 0], [1, 0, 0]],
                [[-.5, 0, .5], [-.5, 0, -.5], [-.5, 1, 0], [-1, 0, 0]]];
  ends.forEach(f => {
    const b = p.length / 3;
    for (let k = 0; k < 3; k++) { p.push(...f[k]); n.push(...f[3]); }
    idx.push(b, b + 1, b + 2);
  });
  return { pos: new Float32Array(p), nrm: new Float32Array(n), idx: new Uint16Array(idx) };
}
const G_ROOF = gableGeo();
function cylShell(seg) {
  const p = [], idx = [];
  for (let i = 0; i <= seg; i++) {
    const a = i / seg * TAU;
    p.push(Math.cos(a), 0, Math.sin(a)); p.push(Math.cos(a), 1, Math.sin(a));
  }
  for (let i = 0; i < seg; i++) {
    const b = i * 2;
    idx.push(b, b + 1, b + 3, b, b + 3, b + 2);
  }
  return { pos: new Float32Array(p), idx: new Uint16Array(idx) };
}
const G_BEAC = cylShell(26);
const QUAD = new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]);

/* ------------------------------------------------- building/roof VAOs --- */
const bldInst = vbo(binst);
function mkInstVAO(geo) {
  const v = gl.createVertexArray();
  gl.bindVertexArray(v);
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo(geo.pos)); attr(0, 3, 0, 0);
  if (geo.nrm) { gl.bindBuffer(gl.ARRAY_BUFFER, vbo(geo.nrm)); attr(1, 3, 0, 0); }
  gl.bindBuffer(gl.ARRAY_BUFFER, bldInst);
  attr(2, 4, 48, 0, 1); attr(3, 4, 48, 16, 1); attr(4, 4, 48, 32, 1);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, vbo(geo.idx, gl.ELEMENT_ARRAY_BUFFER));
  gl.bindVertexArray(null);
  return v;
}
const VAO_BLD = mkInstVAO(G_BLD), VAO_ROOF = mkInstVAO(G_ROOF);
function bindBldOffset(off) {
  gl.bindBuffer(gl.ARRAY_BUFFER, bldInst);
  const b = off * 48;
  gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 48, b);
  gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 48, b + 16);
  gl.vertexAttribPointer(4, 4, gl.FLOAT, false, 48, b + 32);
}

/* ------------------------------------------------------------- roads ---- */
const RVERTS = rpos.length / 3;
const VAO_ROAD = gl.createVertexArray();
gl.bindVertexArray(VAO_ROAD);
gl.bindBuffer(gl.ARRAY_BUFFER, vbo(new Float32Array(rpos))); attr(0, 3, 0, 0);
gl.bindBuffer(gl.ARRAY_BUFFER, vbo(new Float32Array(ruv)));  attr(1, 2, 0, 0);
gl.bindBuffer(gl.ARRAY_BUFFER, vbo(new Float32Array(rmeta)));attr(2, 3, 0, 0);
gl.bindVertexArray(null);
rpos.length = 0; ruv.length = 0; rmeta.length = 0;

/* ground: one big quad under everything, kind 3 */
const VAO_GND = gl.createVertexArray();
gl.bindVertexArray(VAO_GND);
{
  const x0 = MINX - 3000, x1 = MAXX + 3000, z0 = MINZ - 3000, z1 = MAXZ + 3000;
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo(new Float32Array([
    x0, 0.02, z0, x1, 0.02, z0, x0, 0.02, z1, x1, 0.02, z1]))); attr(0, 3, 0, 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo(new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]))); attr(1, 2, 0, 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo(new Float32Array([1, 0, 3, 1, 0, 3, 1, 0, 3, 1, 0, 3]))); attr(2, 3, 0, 0);
}
gl.bindVertexArray(null);

/* ======================================================================== */
/*  STATIC PROPS — lamps, utility poles, vending machines, rooftop tanks    */
/* ======================================================================== */
const SP = [];                                     /* flat list of 12-float props */
function addProp(x, y, z, ry, sx, sy, sz, rx, r, g, b, e) {
  SP.push(x, y, z, ry, sx, sy, sz, rx, r, g, b, e);
}
const LAMPS = [];                                  /* for the night light pools */
for (let i = 0; i < lampSpots.length; i += 4) {
  const x = lampSpots[i], z = lampSpots[i + 1], a = lampSpots[i + 2], tier = lampSpots[i + 3];
  const H = tier <= 1 ? 9.0 : 7.4;
  addProp(x, H * 0.5, z, a, 0.17, H, 0.17, 0, 0.34, 0.35, 0.36, 0);
  const ox = Math.cos(a) * 1.0, oz = -Math.sin(a) * 1.0;
  addProp(x + ox, H + 0.1, z + oz, a, 1.9, 0.20, 0.42, 0, 0.42, 0.43, 0.44, 0);
  addProp(x + ox, H - 0.06, z + oz, a, 1.5, 0.12, 0.30, 0, 1.0, 0.93, 0.80, 0);  /* the lens */
  LAMPS.push(x + ox, z + oz, H);
}
for (let i = 0; i < poleSpots.length; i += 3) {
  const x = poleSpots[i], z = poleSpots[i + 1], a = poleSpots[i + 2];
  const H = 8.2 + h1(i) * 2.4;
  addProp(x, H * 0.5, z, a, 0.25, H, 0.25, 0, 0.47, 0.465, 0.45, 0);
  addProp(x, H - 0.55, z, a, 1.7, 0.10, 0.12, 0, 0.40, 0.395, 0.385, 0);
  addProp(x, H - 1.35, z, a, 1.25, 0.09, 0.10, 0, 0.40, 0.395, 0.385, 0);
  if (h1(i * 3) > 0.55)                                   /* the pole transformer */
    addProp(x + Math.cos(a) * 0.4, H - 2.3, z - Math.sin(a) * 0.4, a, 0.55, 0.85, 0.55, 0, 0.36, 0.36, 0.34, 0);
}
const VENDS = [];
for (let i = 0; i < vendSpots.length; i += 3) {
  const x = vendSpots[i], z = vendSpots[i + 1], a = vendSpots[i + 2];
  const c = h1(i) < 0.4 ? [0.86, 0.15, 0.14] : h1(i) < 0.7 ? [0.95, 0.94, 0.92] : [0.10, 0.42, 0.80];
  addProp(x, 0.90, z, a, 1.15, 1.80, 0.75, 0, c[0], c[1], c[2], 0);
  addProp(x + Math.cos(a) * 0.40, 1.08, z - Math.sin(a) * 0.40, a, 0.86, 1.15, 0.06, 0, 1.0, 0.97, 0.88, 0);
  VENDS.push(x, z);
}
/* rooftop tanks and plant on anything with a flat roof worth the trouble */
for (let i = 0; i < NB; i++) {
  const o = i * BSTRIDE;
  if (binst[o + 8] !== 0) continue;
  const h = binst[o + 2], w = binst[o + 4], d = binst[o + 5];
  if (h < 11 || w * d < 150) continue;
  const n = h > 34 ? 3 : h > 20 ? 2 : 1;
  const rot = binst[o + 3];
  for (let k = 0; k < n; k++) {
    const r1 = h1(i * 17 + k * 7), r2 = h1(i * 23 + k * 11), r3 = h1(i * 31 + k * 13);
    const lx = (r1 - 0.5) * w * 0.52, lz = (r2 - 0.5) * d * 0.52;
    const ca = Math.cos(rot), sa = Math.sin(rot);
    const px = binst[o] + lx * ca - lz * sa, pz = binst[o + 1] + lx * sa + lz * ca;
    const sw = Math.min(w * 0.3, 2.2 + r3 * 2.6), sh = 1.1 + r3 * 2.2;
    const metal = 0.34 + r3 * 0.16;
    addProp(px, h + sh * 0.5, pz, rot, sw, sh, sw * (0.7 + r1 * 0.6), 0,
      metal, metal + 0.02, metal + 0.04, 0);
  }
}
/* traffic signals at the named junctions */
for (const j of (LAB.junctions || [])) {
  const x = j.p[0], z = -j.p[1];
  for (let k = 0; k < 2; k++) {
    const a = k * Math.PI;
    addProp(x + Math.cos(a) * 9, 2.6, z + Math.sin(a) * 9, a, 0.18, 5.2, 0.18, 0, 0.30, 0.31, 0.30, 0);
    addProp(x + Math.cos(a) * 9, 5.3, z + Math.sin(a) * 9, a, 1.25, 0.42, 0.22, 0, 0.16, 0.17, 0.16, 0);
  }
}
const NSP = SP.length / 12;

/* sort the static props into the same draw cells as the buildings */
function makeCellSet(n, flat) {
  const count = new Int32Array(NC), start = new Int32Array(NC + 1);
  const cell = new Int32Array(n);
  const maxY = new Float32Array(NC);
  for (let i = 0; i < n; i++) {
    const x = flat[i * 12], z = flat[i * 12 + 2];
    const cx = clamp(Math.floor((x - MINX) / CS), 0, CW - 1);
    const cz = clamp(Math.floor((z - MINZ) / CS), 0, CH - 1);
    cell[i] = cz * CW + cx; count[cell[i]]++;
  }
  for (let c = 0, a = 0; c < NC; c++) { start[c] = a; a += count[c]; }
  start[NC] = n;
  const out = new Float32Array(n * 12), cur = start.slice();
  for (let i = 0; i < n; i++) {
    const c = cell[i], d = cur[c]++;
    for (let k = 0; k < 12; k++) out[d * 12 + k] = flat[i * 12 + k];
    const top = flat[i * 12 + 1] + flat[i * 12 + 5] * 0.5;
    if (top > maxY[c]) maxY[c] = top;
  }
  return { data: out, start, count, maxY, n };
}
const SPSET = makeCellSet(NSP, SP);
SP.length = 0;
const spInst = vbo(SPSET.data);

function mkPropVAO(buf, geo) {
  const v = gl.createVertexArray();
  gl.bindVertexArray(v);
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo(geo.pos)); attr(0, 3, 0, 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo(geo.nrm)); attr(1, 3, 0, 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  attr(2, 4, 48, 0, 1); attr(3, 4, 48, 16, 1); attr(4, 4, 48, 32, 1);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, vbo(geo.idx, gl.ELEMENT_ARRAY_BUFFER));
  gl.bindVertexArray(null);
  return v;
}
const VAO_SP = mkPropVAO(spInst, G_CUBE);
function bindPropOffset(buf, off) {
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  const b = off * 48;
  gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 48, b);
  gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 48, b + 16);
  gl.vertexAttribPointer(4, 4, gl.FLOAT, false, 48, b + 32);
}

/* dynamic props: the player, the taxi, traffic, pedestrians */
const DYN_MAX = 4200;
const dynData = new Float32Array(DYN_MAX * 12);
let dynN = 0;
const dynInst = dynbuf(DYN_MAX * 48);
const VAO_DYN = mkPropVAO(dynInst, G_CUBE);
function dyn(x, y, z, ry, sx, sy, sz, rx, r, g, b, e) {
  if (dynN >= DYN_MAX) return;
  const o = dynN++ * 12;
  dynData[o] = x; dynData[o + 1] = y; dynData[o + 2] = z; dynData[o + 3] = ry;
  dynData[o + 4] = sx; dynData[o + 5] = sy; dynData[o + 6] = sz; dynData[o + 7] = rx;
  dynData[o + 8] = r; dynData[o + 9] = g; dynData[o + 10] = b; dynData[o + 11] = e;
}

/* light pools */
const POOL_MAX = 2600;
const poolData = new Float32Array(POOL_MAX * 8);
let poolN = 0;
const poolInst = dynbuf(POOL_MAX * 32);
const VAO_POOL = gl.createVertexArray();
gl.bindVertexArray(VAO_POOL);
gl.bindBuffer(gl.ARRAY_BUFFER, vbo(QUAD)); attr(0, 2, 0, 0);
gl.bindBuffer(gl.ARRAY_BUFFER, poolInst);
attr(1, 4, 32, 0, 1); attr(2, 4, 32, 16, 1);
gl.bindVertexArray(null);
function pool(x, y, z, rad, r, g, b, s) {
  if (poolN >= POOL_MAX) return;
  const o = poolN++ * 8;
  poolData[o] = x; poolData[o + 1] = y; poolData[o + 2] = z; poolData[o + 3] = rad;
  poolData[o + 4] = r; poolData[o + 5] = g; poolData[o + 6] = b; poolData[o + 7] = s;
}
const VAO_BEAC = gl.createVertexArray();
gl.bindVertexArray(VAO_BEAC);
gl.bindBuffer(gl.ARRAY_BUFFER, vbo(G_BEAC.pos)); attr(0, 3, 0, 0);
gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, vbo(G_BEAC.idx, gl.ELEMENT_ARRAY_BUFFER));
gl.bindVertexArray(null);
const VAO_FS = gl.createVertexArray();
gl.bindVertexArray(VAO_FS);
gl.bindBuffer(gl.ARRAY_BUFFER, vbo(QUAD)); attr(0, 2, 0, 0);
gl.bindVertexArray(null);
boot('hanging the sky…', 82);

/* ======================================================================== */
/*  FRAMEBUFFERS                                                            */
/* ======================================================================== */
const HDR_FMT = EXT_CBF ? gl.RGBA16F : gl.RGBA8;
const HDR_TYPE = EXT_CBF ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
const FB = { w: 0, h: 0 };
let SHADOW_SIZE = 2048;
const SH = {};
function makeShadow(size) {
  if (SH.tex) { gl.deleteTexture(SH.tex); gl.deleteFramebuffer(SH.fb); }
  SH.tex = tex2d(size, size, gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, gl.NEAREST);
  SH.fb = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, SH.fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, SH.tex, 0);
  const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  SH.size = size; SH.ok = ok;
  if (!ok) fail('shadow framebuffer incomplete — shadows off');
  return ok;
}
makeShadow(SHADOW_SIZE);

let HDR_USE = HDR_FMT, HDR_USE_TYPE = HDR_TYPE;
function resizeTargets(w, h) {
  if (FB.w === w && FB.h === h) return;
  FB.w = w; FB.h = h;
  for (const k of ['msFB', 'resFB', 'b1aFB', 'b1bFB', 'b2aFB', 'b2bFB'])
    if (FB[k]) gl.deleteFramebuffer(FB[k]);
  for (const k of ['msCol', 'msDep']) if (FB[k]) gl.deleteRenderbuffer(FB[k]);
  for (const k of ['res', 'b1a', 'b1b', 'b2a', 'b2b']) if (FB[k]) gl.deleteTexture(FB[k]);

  /* try 4x MSAA half-float, then no MSAA, then plain RGBA8 — drivers vary */
  const tries = [];
  const mx = Math.min(4, MAX_SAMPLES);
  if (EXT_CBF && mx > 1) tries.push([mx, gl.RGBA16F, gl.HALF_FLOAT]);
  if (EXT_CBF) tries.push([0, gl.RGBA16F, gl.HALF_FLOAT]);
  if (mx > 1) tries.push([mx, gl.RGBA8, gl.UNSIGNED_BYTE]);
  tries.push([0, gl.RGBA8, gl.UNSIGNED_BYTE]);
  let ok = false;
  for (const [samples, fmt, type] of tries) {
    FB.msCol = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, FB.msCol);
    if (samples > 1) gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, fmt, w, h);
    else gl.renderbufferStorage(gl.RENDERBUFFER, fmt, w, h);
    FB.msDep = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, FB.msDep);
    if (samples > 1) gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, w, h);
    else gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
    FB.msFB = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, FB.msFB);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, FB.msCol);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, FB.msDep);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE && !gl.getError()) {
      FB.samples = samples; HDR_USE = fmt; HDR_USE_TYPE = type; ok = true; break;
    }
    gl.deleteFramebuffer(FB.msFB); gl.deleteRenderbuffer(FB.msCol); gl.deleteRenderbuffer(FB.msDep);
  }
  if (!ok) fail('no usable render target — the page will look wrong');

  const tex = (ww, hh) => tex2d(ww, hh, HDR_USE, gl.RGBA, HDR_USE_TYPE);
  FB.res = tex(w, h);
  FB.resFB = fboOf(FB.res);
  const w1 = Math.max(2, w >> 1), h1b = Math.max(2, h >> 1);
  const w2 = Math.max(2, w >> 2), h2 = Math.max(2, h >> 2);
  FB.b1a = tex(w1, h1b); FB.b1aFB = fboOf(FB.b1a);
  FB.b1b = tex(w1, h1b); FB.b1bFB = fboOf(FB.b1b);
  FB.b2a = tex(w2, h2);  FB.b2aFB = fboOf(FB.b2a);
  FB.b2b = tex(w2, h2);  FB.b2bFB = fboOf(FB.b2b);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
}

gl.enable(gl.DEPTH_TEST);
gl.depthFunc(gl.LEQUAL);
gl.enable(gl.CULL_FACE);
gl.cullFace(gl.BACK);
gl.frontFace(gl.CW);          /* the face winding these box geometries are built with */
gl.disable(gl.BLEND);
gl.clearColor(0.02, 0.03, 0.05, 1);
gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);

/* ======================================================================== */
/*  SUN, SKY AND GRADE — one function of the clock                          */
/* ======================================================================== */
const SUN = { dir: [0, 1, 0], col: [1, 1, 1], sky: [0, 0, 0], gnd: [0, 0, 0],
  zen: [0, 0, 0], hor: [0, 0, 0], fog: [0, 0, 0], night: 0, gold: 0, elev: 0,
  exposure: 0.5, bloomThr: 1.5, lift: 0.02, gain: 1.03, fogDens: 0.00032, moonUp: 0.55 };
const LAT = 35.695 * Math.PI / 180, DECL = -13.0 * Math.PI / 180;   /* December in Tokyo */
function mixc(a, b, t) { return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; }

function updateSun(tod) {
  const H = (tod - 12) / 12 * Math.PI;
  const sinE = Math.sin(DECL) * Math.sin(LAT) + Math.cos(DECL) * Math.cos(LAT) * Math.cos(H);
  const e = Math.asin(clamp(sinE, -1, 1));
  const cosA = (Math.sin(DECL) - Math.sin(e) * Math.sin(LAT)) / (Math.cos(e) * Math.cos(LAT) || 1e-4);
  let A = Math.acos(clamp(cosA, -1, 1));
  if (H > 0) A = TAU - A;                       /* afternoon sun swings west */
  const ce = Math.cos(e);
  const deg = e * 180 / Math.PI;
  SUN.elev = deg;

  /* three keyframes: night, golden, day */
  const night = 1 - smooth(-7, 1.5, deg);
  const gold = smooth(-5, 3, deg) * (1 - smooth(4, 15, deg));
  const day = smooth(2, 18, deg);
  SUN.night = night; SUN.gold = gold;

  const DAY_SUN = [1.00, 0.975, 0.925], GOLD_SUN = [1.00, 0.60, 0.30], NIGHT_SUN = [0.30, 0.40, 0.70];
  let sc = mixc(GOLD_SUN, DAY_SUN, day);
  let si = lerp(1.45, 2.80, day) * (1 - night * 0.93);
  if (night > 0.6) { sc = NIGHT_SUN; si = lerp(si, 0.16, (night - 0.6) / 0.4); }
  SUN.col = [sc[0] * si, sc[1] * si, sc[2] * si];

  const ZEN_D = [0.155, 0.330, 0.690], ZEN_G = [0.130, 0.215, 0.470], ZEN_N = [0.010, 0.016, 0.040];
  const HOR_D = [0.620, 0.715, 0.855], HOR_G = [0.980, 0.580, 0.330], HOR_N = [0.050, 0.060, 0.105];
  SUN.zen = mixc(mixc(ZEN_G, ZEN_D, day), ZEN_N, night);
  SUN.hor = mixc(mixc(HOR_G, HOR_D, day), HOR_N, night);
  /* Tokyo's sodium-and-LED glow bouncing off the cloud base */
  SUN.hor = mixc(SUN.hor, [0.175, 0.125, 0.105], night * 0.80);

  /* ambient: the sky's colour, normalised, at a sane level — the old version
     multiplied the zenith colour up to ~1.2 and washed every surface out */
  let amb = mixc(SUN.zen, SUN.hor, 0.45);
  const ambLum = 0.299*amb[0] + 0.587*amb[1] + 0.114*amb[2] || 1;
  const ambWant = lerp(lerp(0.30, 0.40, day), 0.072, night);
  const k = ambWant / ambLum;
  SUN.sky = [amb[0]*k, amb[1]*k, amb[2]*k];
  SUN.gnd = [SUN.sky[0]*0.38 + 0.010, SUN.sky[1]*0.36 + 0.009, SUN.sky[2]*0.32 + 0.008];
  if (night > 0.3) {                               /* sodium bounce off the streets */
    SUN.gnd[0] += 0.026*night; SUN.gnd[1] += 0.017*night; SUN.gnd[2] += 0.010*night;
  }
  SUN.fog = mixc(SUN.hor, SUN.zen, 0.10);

  if (night > 0.75) {                              /* the moon takes over as the key light */
    SUN.dir = [-Math.sin(A) * 0.5, Math.max(0.28, -Math.sin(e)) , Math.cos(A) * 0.5];
    const l = Math.hypot(SUN.dir[0], SUN.dir[1], SUN.dir[2]);
    SUN.dir = [SUN.dir[0] / l, SUN.dir[1] / l, SUN.dir[2] / l];
  } else {
    SUN.dir = [Math.sin(A) * ce, Math.max(Math.sin(e), 0.035), -Math.cos(A) * ce];
    const l = Math.hypot(SUN.dir[0], SUN.dir[1], SUN.dir[2]);
    SUN.dir = [SUN.dir[0] / l, SUN.dir[1] / l, SUN.dir[2] / l];
  }
  SUN.exposure = lerp(0.50, 0.92, night) * lerp(1.0, 0.92, gold);
  SUN.bloomThr = lerp(1.55, 0.92, night);
  SUN.lift = lerp(0.022, 0.004, night);
  SUN.gain = lerp(1.035, 1.00, night);
  SUN.fogDens = lerp(0.00034, 0.00050, night) + gold * 0.00014;
  SUN.moonUp = 0.35 + 0.3 * Math.sin(tod * 0.7);
}

/* ======================================================================== */
/*  CELL CULLING — one draw per contiguous run of visible cells             */
/* ======================================================================== */
const STAT = { cells: 0, calls: 0, inst: 0 };
function drawCells(planes, ex, ez, radius, maxYArr, startArr, countArr, bindFn, drawFn) {
  const r2 = radius * radius;
  const i0 = clamp(Math.floor((ex - radius - MINX) / CS), 0, CW - 1);
  const i1 = clamp(Math.floor((ex + radius - MINX) / CS), 0, CW - 1);
  const j0 = clamp(Math.floor((ez - radius - MINZ) / CS), 0, CH - 1);
  const j1 = clamp(Math.floor((ez + radius - MINZ) / CS), 0, CH - 1);
  for (let j = j0; j <= j1; j++) {
    const z0 = MINZ + j * CS, z1 = z0 + CS;
    let run = -1, runEnd = 0;
    for (let i = i0; i <= i1 + 1; i++) {
      let vis = false;
      if (i <= i1) {
        const c = j * CW + i, n = countArr[c];
        if (n > 0) {
          const x0 = MINX + i * CS, x1 = x0 + CS;
          const ddx = Math.max(0, Math.max(x0 - ex, ex - x1));
          const ddz = Math.max(0, Math.max(z0 - ez, ez - z1));
          if (ddx * ddx + ddz * ddz <= r2 &&
              !boxOutside(planes, x0, 0, z0, x1, maxYArr[c] + 2, z1)) vis = true;
        }
      }
      if (vis) {
        const c = j * CW + i;
        if (run < 0) { run = startArr[c]; runEnd = startArr[c] + countArr[c]; }
        else runEnd = startArr[c] + countArr[c];
        STAT.cells++;
      } else if (run >= 0) {
        bindFn(run); drawFn(runEnd - run);
        STAT.calls++; STAT.inst += runEnd - run;
        run = -1;
      }
    }
  }
}

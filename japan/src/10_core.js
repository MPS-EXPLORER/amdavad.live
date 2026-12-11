/* ===========================================================================
   Tokyo · One Day — a playable city built on the OpenStreetMap footprints
   embedded above as DATA. Hand-written WebGL2: no libraries, no network.

   DATA.b        [x, yNorth, w, d, rotDeg, height, typeIndex, heightIsDefault]
   DATA.roads    {lines: [tier, width, [[x,yNorth], ...]]}
   DATA.labels   {areas|named|junctions|roads: [{n, p:[x,yNorth]}]}
   World axes:   +x east, +y up, +z SOUTH  (so z = -yNorth)
   =========================================================================== */
'use strict';

const $ = id => document.getElementById(id);
const BOOT = { bar: $('barf'), msg: $('bootmsg') };
let _bootStep = 0;
function boot(msg, pct) {
  _bootStep = pct !== undefined ? pct : Math.min(95, _bootStep + 11);
  BOOT.bar.style.width = _bootStep + '%';
  BOOT.msg.textContent = msg;
}
function fail(e) {
  const box = $('err');
  box.style.display = 'block';
  box.textContent = (box.textContent ? box.textContent + '\n' : '') + (e && e.stack ? e.stack : e);
  console.error(e);
}
window.addEventListener('error', ev => fail(ev.error || ev.message));

/* ---------------------------------------------------------------- math ---- */
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
const TAU = Math.PI * 2;
function angWrap(a) { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; }

function m4() { return new Float32Array(16); }
function mul(a, b) {               /* returns a*b in column-major (b applied first) */
  const o = m4();
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k];
    o[i * 4 + j] = s;
  }
  return o;
}
function persp(fov, asp, zn, zf) {
  const t = 1 / Math.tan(fov / 2);
  return new Float32Array([t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (zf + zn) / (zn - zf), -1,
    0, 0, 2 * zf * zn / (zn - zf), 0]);
}
function ortho(l, r, b, t, n, f) {
  return new Float32Array([2 / (r - l), 0, 0, 0, 0, 2 / (t - b), 0, 0, 0, 0, -2 / (f - n), 0,
    -(r + l) / (r - l), -(t + b) / (t - b), -(f + n) / (f - n), 1]);
}
function lookAt(e, c, up) {
  let z = [e[0] - c[0], e[1] - c[1], e[2] - c[2]];
  let l = Math.hypot(z[0], z[1], z[2]) || 1; z = [z[0] / l, z[1] / l, z[2] / l];
  let x = [up[1] * z[2] - up[2] * z[1], up[2] * z[0] - up[0] * z[2], up[0] * z[1] - up[1] * z[0]];
  l = Math.hypot(x[0], x[1], x[2]) || 1; x = [x[0] / l, x[1] / l, x[2] / l];
  const y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
  return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0,
    -(x[0] * e[0] + x[1] * e[1] + x[2] * e[2]),
    -(y[0] * e[0] + y[1] * e[1] + y[2] * e[2]),
    -(z[0] * e[0] + z[1] * e[1] + z[2] * e[2]), 1]);
}
/* six frustum planes from a view-projection matrix, each [a,b,c,d] with a·p+d>0 inside */
function frustum(m) {
  const row = k => [m[0 + k], m[4 + k], m[8 + k], m[12 + k]];
  const r0 = row(0), r1 = row(1), r2 = row(2), r3 = row(3);
  const add = (A, B, sg) => [A[0] + sg * B[0], A[1] + sg * B[1], A[2] + sg * B[2], A[3] + sg * B[3]];
  const pl = [add(r3, r0, 1), add(r3, r0, -1), add(r3, r1, 1), add(r3, r1, -1),
              add(r3, r2, 1), add(r3, r2, -1)];
  for (const q of pl) {
    const n = Math.hypot(q[0], q[1], q[2]) || 1;
    q[0] /= n; q[1] /= n; q[2] /= n; q[3] /= n;
  }
  return pl;
}
function boxOutside(pl, x0, y0, z0, x1, y1, z1) {
  for (const q of pl) {
    const px = q[0] > 0 ? x1 : x0, py = q[1] > 0 ? y1 : y0, pz = q[2] > 0 ? z1 : z0;
    if (q[0] * px + q[1] * py + q[2] * pz + q[3] < 0) return true;
  }
  return false;
}
/* deterministic hash → [0,1) */
function h1(n) { n = (n << 13) ^ n; n = (n * (n * n * 15731 + 789221) + 1376312589) & 0x7fffffff; return n / 0x7fffffff; }

/* ------------------------------------------------------------------ gl ---- */
const cv = $('c');
const gl = cv.getContext('webgl2', { antialias: false, alpha: false, depth: true,
  powerPreference: 'high-performance', preserveDrawingBuffer: false });
if (!gl) {
  document.body.innerHTML = '<div style="padding:40px;font:15px/1.7 system-ui;color:#fff;max-width:60ch">' +
    '<h2>This needs WebGL2</h2><p>Open the file in an up-to-date Chrome, Edge or Firefox. ' +
    'If you are already in one, hardware acceleration may be switched off in the browser settings.</p></div>';
  throw new Error('no webgl2');
}
const EXT_CBF = gl.getExtension('EXT_color_buffer_float');
const EXT_FLT = gl.getExtension('OES_texture_float_linear');
const MAX_SAMPLES = gl.getParameter(gl.MAX_SAMPLES) || 0;

function sh(type, src, tag) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src); gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(s);
    const lines = src.split('\n');
    const m = /:(\d+):/.exec(log);
    const ctx = m ? lines.slice(Math.max(0, m[1] - 3), +m[1] + 2)
      .map((l, i) => (Math.max(1, m[1] - 2) + i) + '| ' + l).join('\n') : '';
    throw new Error('[' + tag + '] ' + log + '\n' + ctx);
  }
  return s;
}
function prog(vs, fs, tag) {
  const p = gl.createProgram();
  gl.attachShader(p, sh(gl.VERTEX_SHADER, vs, tag + '.vs'));
  gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs, tag + '.fs'));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('[' + tag + '] ' + gl.getProgramInfoLog(p));
  p._u = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) {
    const info = gl.getActiveUniform(p, i);
    const nm = info.name.replace(/\[0\]$/, '');
    p._u[nm] = gl.getUniformLocation(p, nm);
  }
  return p;
}
const U = (p, n) => p._u[n] !== undefined ? p._u[n] : null;
function vbo(data, target) {
  const b = gl.createBuffer();
  gl.bindBuffer(target || gl.ARRAY_BUFFER, b);
  gl.bufferData(target || gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  return b;
}
function dynbuf(bytes) {
  const b = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, b);
  gl.bufferData(gl.ARRAY_BUFFER, bytes, gl.DYNAMIC_DRAW);
  return b;
}
function attr(loc, size, stride, off, div) {
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, off);
  if (div) gl.vertexAttribDivisor(loc, div);
}
function tex2d(w, h, internal, format, type, filter, wrap) {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter || gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter || gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap || gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap || gl.CLAMP_TO_EDGE);
  t._w = w; t._h = h;
  return t;
}
function fboOf(colorTex, depthTex) {
  const f = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, f);
  if (colorTex) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, colorTex, 0);
  if (depthTex) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depthTex, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return f;
}

/* ------------------------------------------------------- box geometries --- */
/* walls+roof, origin at footprint centre, y in [0,1] — for buildings */
function buildingBox() {
  const p = [], n = [], idx = [];
  const F = [
    [[-.5, 0, -.5], [.5, 0, -.5], [.5, 1, -.5], [-.5, 1, -.5], [0, 0, -1]],
    [[.5, 0, .5], [-.5, 0, .5], [-.5, 1, .5], [.5, 1, .5], [0, 0, 1]],
    [[.5, 0, -.5], [.5, 0, .5], [.5, 1, .5], [.5, 1, -.5], [1, 0, 0]],
    [[-.5, 0, .5], [-.5, 0, -.5], [-.5, 1, -.5], [-.5, 1, .5], [-1, 0, 0]],
    [[-.5, 1, -.5], [.5, 1, -.5], [.5, 1, .5], [-.5, 1, .5], [0, 1, 0]]
  ];
  F.forEach((f, fi) => {
    const b = fi * 4;
    for (let k = 0; k < 4; k++) { p.push(f[k][0], f[k][1], f[k][2]); n.push(f[4][0], f[4][1], f[4][2]); }
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  });
  return { pos: new Float32Array(p), nrm: new Float32Array(n), idx: new Uint16Array(idx) };
}
/* full cube centred on the origin — for props, vehicles, people */
function unitCube() {
  const p = [], n = [], idx = [];
  const F = [
    [[-.5, -.5, -.5], [.5, -.5, -.5], [.5, .5, -.5], [-.5, .5, -.5], [0, 0, -1]],
    [[.5, -.5, .5], [-.5, -.5, .5], [-.5, .5, .5], [.5, .5, .5], [0, 0, 1]],
    [[.5, -.5, -.5], [.5, -.5, .5], [.5, .5, .5], [.5, .5, -.5], [1, 0, 0]],
    [[-.5, -.5, .5], [-.5, -.5, -.5], [-.5, .5, -.5], [-.5, .5, .5], [-1, 0, 0]],
    [[-.5, .5, -.5], [.5, .5, -.5], [.5, .5, .5], [-.5, .5, .5], [0, 1, 0]],
    [[-.5, -.5, .5], [.5, -.5, .5], [.5, -.5, -.5], [-.5, -.5, -.5], [0, -1, 0]]
  ];
  F.forEach((f, fi) => {
    const b = fi * 4;
    for (let k = 0; k < 4; k++) { p.push(f[k][0], f[k][1], f[k][2]); n.push(f[4][0], f[4][1], f[4][2]); }
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  });
  return { pos: new Float32Array(p), nrm: new Float32Array(n), idx: new Uint16Array(idx) };
}
boot('reading the city…', 6);

/* env.js: the environment kit for the web games (Ahmedabad, Shinjuku).
   Trees, buildings, roads, traffic lights and street furniture, lake water.
   Needs three.js r147 as the global THREE, plus THREE.GLTFLoader. Nothing else.

   ENV.load('env/').then(function (env) {
     scene.add(env.lod('bld_apartment_mid'));                              // a ready model, with its levels of detail
     scene.add(env.scatter([{name: 'tree_neem_a', x: 10, z: 4}]));         // thousands of trees: instanced, nearer = finer
     scene.add(env.building(outline, {height: 14, style: 'flats'}));       // any outline dressed in the kit's walls
     scene.add(env.road([[0, 0], [60, 0], [90, 30]], {kind: '2lane'}));    // a road along any line
     var ph = env.signals(); scene.add(ph.add('signal_mast', 7, 0, 9, Math.PI)); ph.set('g', 24);
     scene.add(env.water(outline, {y: .12}));                              // moving water on any outline
   });
   and once a frame: ENV.update(dt)

   Models stand on y = 0 with their origin at their foot. Things with a front face +z. Metres, y up.
   All of it is original work made by code: use it in your games as you like.
*/
(function (root) {
  'use strict';
  var THREE = root.THREE;
  if (!THREE) { console.error('env.js needs three.js (the global THREE) loaded before it'); return; }
  var V3 = THREE.Vector3, UP = new V3(0, 1, 0), tM = new THREE.Matrix4(), tQ = new THREE.Quaternion(), tP = new V3(), tS = new V3();
  var ENV = { version: 1, ready: false, base: '', opts: {}, man: null, models: {}, node: {}, mats: {}, _mc: {}, _waters: [], _phases: [], _kinds: {}, _clock: null };

  // ---- small helpers
  function now() { return ENV._clock != null ? ENV._clock : (root.performance ? performance.now() : Date.now()) / 1000; }
  function mulberry(a) { a = a >>> 0; return function () { var t = a += 0x6D2B79F5; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function pt2(p) { return Array.isArray(p) ? [p[0], p[1]] : [p.x, p.z]; }
  function unit2(x, z) { var l = Math.hypot(x, z); return l > 1e-9 ? [x / l, z / l] : null; }
  function lin(c) { if (c == null) return null; if (Array.isArray(c)) return c; if (c.isColor) return [c.r, c.g, c.b]; var k = new THREE.Color(c).convertSRGBToLinear(); return [k.r, k.g, k.b]; }
  function area2(P) { var s = 0, i, n = P.length; for (i = 0; i < n; i++) s += P[i][0] * P[(i + 1) % n][1] - P[(i + 1) % n][0] * P[i][1]; return s / 2; }
  // outlines run the way that puts the outside on the left-hand normal (-ez, ex) of every wall
  function orient(P) { P = P.slice(); if (P.length > 1 && P[0][0] === P[P.length - 1][0] && P[0][1] === P[P.length - 1][1]) P.pop(); return area2(P) > 0 ? P.reverse() : P; }
  function edgesOf(P) { return P.map(function (a, i) { var b = P[(i + 1) % P.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-6, e = [(b[0] - a[0]) / L, (b[1] - a[1]) / L]; return { a: a, b: b, L: L, e: e, n: [-e[1], e[0]], ry: Math.atan2(-e[1], e[0]) }; }); }
  function offset(P, E, d) { return P.map(function (p, i) { var n1 = E[(i - 1 + P.length) % P.length].n, n2 = E[i].n, k = Math.max(.2, 1 + n1[0] * n2[0] + n1[1] * n2[1]); return [p[0] + (n1[0] + n2[0]) * d / k, p[1] + (n1[1] + n2[1]) * d / k]; }); }
  function inside(P, x, z) { var c = false, i, j, n = P.length; for (i = 0, j = n - 1; i < n; j = i++) if ((P[i][1] > z) !== (P[j][1] > z) && x < (P[j][0] - P[i][0]) * (z - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c; }
  function edgeDist(P, x, z) { var d = 1e9, i, n = P.length; for (i = 0; i < n; i++) { var a = P[i], b = P[(i + 1) % n], vx = b[0] - a[0], vz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * vx + (z - a[1]) * vz) / (vx * vx + vz * vz || 1))); d = Math.min(d, Math.hypot(x - a[0] - vx * t, z - a[1] - vz * t)); } return d; }
  function hashPts(P) { var h = 2166136261, i; for (i = 0; i < P.length; i++) { h = Math.imul(h ^ Math.round(P[i][0] * 10), 16777619); h = Math.imul(h ^ Math.round(P[i][1] * 10), 16777619); } return h >>> 0; }
  function prims(n) { var a = []; n.traverse(function (o) { if (o.isMesh) a.push(o); }); return a; }
  function meshNames(name) { var e = ENV.models[name]; if (!e) throw new Error('env: there is no model named ' + name); return Array.isArray(e.mesh) ? e.mesh : [e.mesh]; }
  function source(name, level) { var ns = meshNames(name), n = ENV.node[ns[Math.min(level || 0, ns.length - 1)]]; if (!n) throw new Error('env: the file that holds ' + name + ' is not loaded (' + ENV.models[name].file + ')'); return n; }

  // ---- loading
  /* ENV.load(base, opts) -> a promise of ENV. base = the folder the kit's files are in.
     opts.parts = which files: any of 'trees', 'buildings', 'roads', 'street', 'lake' (default: all of them)
     opts.tone = a number every colour is multiplied by (a game that exposes for bright sun may want .6)
     opts.shadows = false if nothing of the kit is to cast shadows
     opts.envMapIntensity, opts.anisotropy (4), opts.onProgress(fraction, part), opts.loader (your own GLTFLoader) */
  ENV.load = function (base, opts) {
    opts = opts || {}; base = base == null ? '' : '' + base; if (base && base.slice(-1) !== '/') base += '/';
    ENV.base = base; ENV.opts = opts; var loader = opts.loader || new THREE.GLTFLoader();
    return fetch(base + 'env.json', { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error('env: cannot read ' + base + 'env.json (' + r.status + ')'); return r.json(); }).then(function (man) {
      ENV.man = man; ENV.models = man.models; var parts = (opts.parts || Object.keys(man.files)).filter(function (p) { return man.files[p]; }), done = 0, got = {};
      return Promise.all(parts.map(function (p) {
        return new Promise(function (ok, bad) {
          loader.load(stamped(man.files[p]), function (g) { got[p] = g.scene; done++; if (opts.onProgress) opts.onProgress(done / parts.length, p); ok(); }, undefined, function (e) { bad(new Error('env: cannot load ' + man.files[p] + ': ' + (e && e.message || e))); });
        });
      })).then(function () { parts.forEach(function (p) { adopt(p, got[p]); }); });
    }).then(function () { ENV.ready = true; return ENV; });
  };
  // the address of one of the kit's files, with its fingerprint from the list: a rebuilt file is never read from the browser's old copy
  function stamped(f) { var s = ENV.man && ENV.man.stamps && ENV.man.stamps[f]; return ENV.base + f + (s ? '?v=' + s : ''); }
  function adopt(part, scene) {
    scene.children.slice().forEach(function (n) {
      scene.remove(n); n.position.set(0, 0, 0); n.updateMatrix(); n.userData.part = part; ENV.node[(n.userData && n.userData.name) || n.name] = n;
      n.traverse(function (o) { if (!o.isMesh) return; var water = o.material.name === 'water'; fixMat(o, part); o.castShadow = ENV.opts.shadows !== false && part !== 'roads' && !water; o.receiveShadow = true; });
    });
  }
  function fixMat(mesh, part) {
    var m = mesh.material, o = ENV.opts;
    if (m.name === 'water') { if (!ENV._wn && m.normalMap) ENV._wn = m.normalMap; mesh.material = ENV.waterMaterial(); return; }
    if (m.userData.envDone) return; m.userData.envDone = true; m.userData.envPart = part; (ENV.mats[m.name] = ENV.mats[m.name] || []).push(m);
    if (o.tone && o.tone !== 1) m.color.multiplyScalar(o.tone);
    if (o.envMapIntensity != null) m.envMapIntensity = o.envMapIntensity;
    [m.map, m.emissiveMap, m.normalMap].forEach(function (t) { if (t && !t.userData.envDone) { t.userData.envDone = true; t.anisotropy = o.anisotropy || 4; t.needsUpdate = true; } });
    if (part === 'roads') { m.polygonOffset = true; m.polygonOffsetFactor = m.polygonOffsetUnits = m.transparent ? -2 : -1; if (m.transparent) m.depthWrite = false; }      // a road wins over the ground it lies on, and its paint over the road
  }
  function kitMat(name, part) { var l = ENV.mats[name] || [], i; for (i = 0; i < l.length; i++) if (l[i].userData.envPart === part) return l[i]; return l[0]; }
  function matVC(name, off, part) {      // the kit's material of that name, for meshes made here (they carry colours in their corners)
    var src = kitMat(name, part); if (!src) throw new Error('env: no material named ' + name + ' (is the file that has it loaded?)');
    var k = name + '|' + src.uuid + (off ? '|off' : ''), m = ENV._mc[k];
    if (!m) { m = ENV._mc[k] = src.clone(); m.name = name; m.vertexColors = true; if (off) { m.polygonOffset = true; m.polygonOffsetFactor = -1; m.polygonOffsetUnits = -1; } }
    return m;
  }
  function emis(hex) { return new THREE.Color(hex).convertSRGBToLinear(); }

  /* the kit's own material of that name (shared: clone it before you change it), and the picture it wears */
  ENV.material = function (name, part) { return name === 'water' ? ENV.waterMaterial() : (kitMat(name, part) || null); };
  ENV.texture = function (name) { if (name === 'water_normal') return ENV._wn || null; var m = kitMat(name); return (m && m.map) || null; };

  // ---- ready models
  ENV.has = function (name) { return !!ENV.models[name]; };
  ENV.info = function (name) { return ENV.models[name]; };
  /* names of models: ENV.list('tree'), ENV.list('india'), ENV.list('signal'), ENV.list('bld_'), ENV.list(function (info, name) {...}) */
  ENV.list = function (f) { return Object.keys(ENV.models).filter(function (k) { var e = ENV.models[k]; return typeof f === 'function' ? f(e, k) : !f || e.cat === f || e.kind === f || e.set === f || k.indexOf(f) === 0; }); };
  /* one copy of a model (its finest level, or the level asked for). Copies share their mesh and materials */
  ENV.get = function (name, level) { var n = source(name, level), c = n.clone(); c.userData = Object.assign({}, n.userData, { model: name }); return c; };
  /* a model that swaps to its coarser levels with distance (a THREE.LOD); one without levels comes back as it is */
  ENV.lod = function (name, dists) {
    var ns = meshNames(name); if (ns.length < 2) return ENV.get(name);
    var L = new THREE.LOD(), d = dists || (ENV.models[name].cat === 'tree' ? [0, 70, 170] : [0, 130, 400]);
    ns.forEach(function (_, i) { L.addLevel(ENV.get(name, i), d[Math.min(i, d.length - 1)]); }); L.userData.model = name; return L;
  };
  ENV.place = function (name, x, y, z, ry, s, parent) { var o = ENV.lod(name); o.position.set(x || 0, y || 0, z || 0); o.rotation.y = ry || 0; if (s) o.scale.setScalar(s); if (parent) parent.add(o); return o; };
  function matrices(list) { var M = new Float32Array(list.length * 16); list.forEach(function (it, i) { var k = it.s || 1; tP.set(it.x || 0, it.y || 0, it.z || 0); tQ.setFromAxisAngle(UP, it.ry || 0); tS.set(k, k, k); tM.compose(tP, tQ, tS).toArray(M, i * 16); }); return M; }
  function colours(list) { if (!list.some(function (it) { return it.tint != null; })) return null; var C = new Float32Array(list.length * 3); list.forEach(function (it, i) { var t = lin(it.tint) || [1, 1, 1]; C[i * 3] = t[0]; C[i * 3 + 1] = t[1]; C[i * 3 + 2] = t[2]; }); return C; }
  /* every copy of one model as instanced meshes (one for each of the model's materials), for a game that has its own way of choosing
     levels of detail. items = [{x, y, z, ry, s, tint}], level = which level of the model (0 = the finest) */
  ENV.instances = function (name, items, level) {
    var M = matrices(items), C = colours(items);      // every mesh gets its own list of places: a game's own code may re-pack each one
    return prims(source(name, level)).map(function (p) { var im = new THREE.InstancedMesh(p.geometry, p.material, items.length); im.instanceMatrix.array.set(M); if (C) im.instanceColor = new THREE.InstancedBufferAttribute(C.slice(), 3); im.frustumCulled = false; im.castShadow = p.castShadow; im.receiveShadow = true; im.name = name; return im; });
  };
  /* thousands of copies in a handful of draw calls: items = [{name, x, y, z, ry, s, tint}]. Each model is drawn as one instanced mesh
     for each of its levels of detail, and the copies are dealt out between the levels again whenever the camera has moved a few
     metres: near ones fine, far ones coarse. The number of draw calls depends on how many kinds you use, not on how many copies.
     opts.dists ([0, 80, 190] = where each level starts), opts.far (beyond it nothing is drawn), opts.step (5 = metres the camera moves
     between deals), opts.shadow (true), opts.shadowLevels (2 = how many of the finest levels cast shadows). It follows whichever camera draws it; to pin it to one, set .autoUpdate = false and call
     .update(camera) yourself */
  /* The world split into square chunks, once, at build time: chunk key -> the indices of the things standing in it.
     each(cx, cz, R, fn) calls fn(i) only for things in the chunks within R of (cx, cz), so a re-pack round the player
     touches a few chunks instead of the whole city. With size = R / 2 that is the 5 x 5 chunks round the player. */
  ENV.chunks = function (xs, zs, size) {
    var m = new Map(), key = function (i, j) { return (i + 32768) * 65536 + (j + 32768); }, i, k;
    for (i = 0; i < xs.length; i++) { k = key(Math.floor(xs[i] / size), Math.floor(zs[i] / size)); (m.get(k) || m.set(k, []).get(k)).push(i); }
    return { size: size, count: m.size, each: function (cx, cz, R, fn) {
      var r = Math.ceil(R / size), ci = Math.floor(cx / size), cj = Math.floor(cz / size), a, b, l, n;
      for (a = -r; a <= r; a++) for (b = -r; b <= r; b++) { l = m.get(key(ci + a, cj + b)); if (l) for (n = 0; n < l.length; n++) fn(l[n]); }
    } };
  };
  ENV.scatter = function (items, opts) {
    opts = opts || {}; var dd = opts.dists || [0, 80, 190], t1 = dd[1] * dd[1], t2 = (dd[2] || 1e9) * (dd[2] || 1e9), far2 = opts.far ? opts.far * opts.far : Infinity, step = opts.step || 5;
    var S = new THREE.Object3D(), by = {}, sets = [], last = null;
    items.forEach(function (it) { (by[it.name] = by[it.name] || []).push(it); });
    Object.keys(by).forEach(function (name) {
      var list = by[name], n = list.length, nl = Math.min(meshNames(name).length, dd.length), set = { n: n, base: matrices(list), col: colours(list), levels: [] }, L;
      if (far2 < Infinity) set.grid = ENV.chunks(list.map(function (t) { return t.x; }), list.map(function (t) { return t.z; }), opts.far / 2);
      for (L = 0; L < nl; L++) (function (L) {
        var attr = new THREE.InstancedBufferAttribute(new Float32Array(n * 16), 16), cattr = set.col && new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3); attr.setUsage(THREE.DynamicDrawUsage); if (cattr) cattr.setUsage(THREE.DynamicDrawUsage);
        set.levels.push({ attr: attr, cattr: cattr, count: 0, meshes: prims(source(name, L)).map(function (p) {
          var im = new THREE.InstancedMesh(p.geometry, p.material, 0); im.instanceMatrix = attr; if (cattr) im.instanceColor = cattr; im.frustumCulled = false; im.visible = false; im.name = name;
          im.castShadow = opts.shadow !== false && p.castShadow && L < (opts.shadowLevels || 2); im.receiveShadow = L === 0; S.add(im); return im; }) });
      })(L);
      sets.push(set);
    });
    S.isLOD = true; S.autoUpdate = true; S.userData.count = items.length;      // isLOD: the renderer then calls update(camera) before it draws
    S.update = function (camera) {
      if (camera.isOrthographicCamera && last) return; tP.setFromMatrixPosition(camera.matrixWorld); S.worldToLocal(tP); var cx = tP.x, cz = tP.z;
      if (last && Math.abs(cx - last[0]) < step && Math.abs(cz - last[1]) < step) return; last = [cx, cz];
      sets.forEach(function (set) {
        var B = set.base, C = set.col, lv = set.levels, top = lv.length - 1, i, j, o, q, L, d, dx, dz; for (L = 0; L <= top; L++) lv[L].count = 0;
        var one = function (i) {
          o = i * 16; dx = B[o + 12] - cx; dz = B[o + 14] - cz; d = dx * dx + dz * dz; if (d > far2) return;
          L = lv[d < t1 ? 0 : d < t2 ? Math.min(1, top) : top]; q = L.count * 16; for (j = 0; j < 16; j++) L.attr.array[q + j] = B[o + j];
          if (C) { q = L.count * 3; L.cattr.array[q] = C[i * 3]; L.cattr.array[q + 1] = C[i * 3 + 1]; L.cattr.array[q + 2] = C[i * 3 + 2]; }
          L.count++;
        };
        if (set.grid) set.grid.each(cx, cz, Math.sqrt(far2), one); else for (i = 0; i < set.n; i++) one(i);
        lv.forEach(function (L) { L.attr.updateRange.count = Math.max(1, L.count) * 16; L.attr.needsUpdate = true; if (L.cattr) { L.cattr.updateRange.count = Math.max(1, L.count) * 3; L.cattr.needsUpdate = true; } L.meshes.forEach(function (m) { m.count = L.count; m.visible = L.count > 0; }); });
      });
    };
    return S;
  };
  /* the names of the tree models of a set ('india', 'temperate', 'green'), or of every tree; ENV.tree(kind, n) = the n-th shape of
     one kind ('neem', 'peepal', 'royal_palm', ...): a kind has two or three shapes, and n wraps round */
  ENV.trees = function (set) { var k = 'set:' + (set || ''); return ENV._kinds[k] || (ENV._kinds[k] = ENV.list(function (e) { return e.cat === 'tree' && (!set || e.set === set); })); };
  ENV.tree = function (kind, n) { var l = ENV._kinds[kind] || (ENV._kinds[kind] = ENV.list(function (e) { return e.cat === 'tree' && e.kind === kind; })); if (!l.length) throw new Error('env: there is no tree of the kind ' + kind); return l[Math.abs(n | 0) % l.length]; };

  // ---- meshes made here, out of the kit's materials
  function Batch(prefer) { this.parts = {}; this.prefer = prefer || ''; }      // prefer = the file ('buildings', 'roads', ...) its materials come from
  var BP = Batch.prototype;
  BP.part = function (k) { if (k.indexOf('@') < 0 && this.prefer) k += '@' + this.prefer; return this.parts[k] || (this.parts[k] = { p: [], n: [], u: [], c: [], i: [] }); };
  /* a flat polygon: corners [[x, y, z]] in order (either way round), uvs [[u, v]] with v running UP the picture, the way it faces, a colour [r, g, b] or null */
  BP.poly = function (key, pts, uvs, n, col) {
    var q = this.part(key), b = q.p.length / 3, a = pts[0], c = pts[1], e = pts[2], k;
    var cx = (c[1] - a[1]) * (e[2] - a[2]) - (c[2] - a[2]) * (e[1] - a[1]), cy = (c[2] - a[2]) * (e[0] - a[0]) - (c[0] - a[0]) * (e[2] - a[2]), cz = (c[0] - a[0]) * (e[1] - a[1]) - (c[1] - a[1]) * (e[0] - a[0]);
    var flip = cx * n[0] + cy * n[1] + cz * n[2] < 0;
    for (k = 0; k < pts.length; k++) { q.p.push(pts[k][0], pts[k][1], pts[k][2]); q.n.push(n[0], n[1], n[2]); q.u.push(uvs[k][0], 1 - uvs[k][1]); if (col) q.c.push(col[0], col[1], col[2]); else q.c.push(1, 1, 1); }
    for (k = 1; k < pts.length - 1; k++) { if (flip) q.i.push(b, b + k + 1, b + k); else q.i.push(b, b + k, b + k + 1); }
  };
  /* an upright box w (its own x) by d (its own z), turned by ry; rep = metres per repeat of the picture */
  BP.box = function (key, cx, cz, y0, y1, w, d, ry, col, rep) {
    var cs = Math.cos(ry || 0), sn = Math.sin(ry || 0), hw = w / 2, hd = d / 2, h = y1 - y0, self = this, r = rep || 2;
    function L(u, v, y) { return [cx + u * cs + v * sn, y, cz - u * sn + v * cs]; }
    [[-hw, hd, hw, hd, 0, 1, w], [hw, -hd, -hw, -hd, 0, -1, w], [hw, hd, hw, -hd, 1, 0, d], [-hw, -hd, -hw, hd, -1, 0, d]].forEach(function (f) {
      self.poly(key, [L(f[0], f[1], y0), L(f[2], f[3], y0), L(f[2], f[3], y1), L(f[0], f[1], y1)], [[0, 0], [f[6] / r, 0], [f[6] / r, h / r], [0, h / r]], [f[4] * cs + f[5] * sn, 0, -f[4] * sn + f[5] * cs], col);
    });
    this.poly(key, [L(-hw, -hd, y1), L(hw, -hd, y1), L(hw, hd, y1), L(-hw, hd, y1)], [[0, 0], [w / r, 0], [w / r, d / r], [0, d / r]], [0, 1, 0], col);
  };
  /* a flat shape of any outline [[x, z]] at height y (holes = outlines cut out of it); rep = metres per repeat */
  BP.flat = function (key, fp, y, rep, col, holes) {
    var V = function (p) { return new THREE.Vector2(p[0], p[1]); }, all = fp.slice(), self = this; (holes || []).forEach(function (h) { all = all.concat(h); });
    THREE.ShapeUtils.triangulateShape(fp.map(V), (holes || []).map(function (h) { return h.map(V); })).forEach(function (t) {
      var P = t.map(function (k) { return [all[k][0], y, all[k][1]]; }); self.poly(key, P, P.map(function (p) { return [p[0] / rep, p[2] / rep]; }), [0, 1, 0], col);
    });
  };
  /* a kit model melted into the batch (a water tank on a roof, a lamp along a road) */
  BP.model = function (name, x, y, z, ry, s, level) {
    var cs = Math.cos(ry || 0), sn = Math.sin(ry || 0), self = this; s = s || 1;
    var src = source(name, level || 0), from = src.userData.part;
    prims(src).forEach(function (m) {
      var g = m.geometry, P = g.attributes.position.array, N = g.attributes.normal.array, U = g.attributes.uv && g.attributes.uv.array, C = g.attributes.color, I = g.index.array, q = self.part(m.material.name + '@' + from), b = q.p.length / 3, k, n = P.length / 3;
      var ca = C && C.array, cs_ = C ? C.itemSize : 0, cn = ca && !(ca instanceof Float32Array) ? 1 / (ca instanceof Uint16Array ? 65535 : 255) : 1;
      for (k = 0; k < n; k++) {
        var px = P[k * 3] * s, pz = P[k * 3 + 2] * s, nx = N[k * 3], nz = N[k * 3 + 2];
        q.p.push(x + px * cs + pz * sn, y + P[k * 3 + 1] * s, z - px * sn + pz * cs); q.n.push(nx * cs + nz * sn, N[k * 3 + 1], -nx * sn + nz * cs); q.u.push(U ? U[k * 2] : 0, U ? U[k * 2 + 1] : 0);
        if (ca) q.c.push(ca[k * cs_] * cn, ca[k * cs_ + 1] * cn, ca[k * cs_ + 2] * cn); else q.c.push(1, 1, 1);
      }
      for (k = 0; k < I.length; k++) q.i.push(b + I[k]);
    });
  };
  /* the finished meshes, one per material. opts.cast (true), opts.offset (true for things lying on the ground) */
  BP.build = function (o) {
    o = o || {}; var G = new THREE.Group(), parts = this.parts;
    Object.keys(parts).forEach(function (k) {
      var q = parts[k]; if (!q.i.length) return; var g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(q.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(q.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(q.u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(q.c, 3));
      g.setIndex(q.p.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(q.i, 1) : new THREE.Uint16BufferAttribute(q.i, 1)); g.computeBoundingSphere();
      var nm = k.split('@'), m = new THREE.Mesh(g, (o.material && o.material(nm[0], nm[1])) || (nm[0] === 'water' ? ENV.waterMaterial() : matVC(nm[0], o.offset, nm[1]))); m.name = nm[0]; m.castShadow = o.cast !== false && ENV.opts.shadows !== false && nm[0] !== 'water' && nm[1] !== 'roads'; m.receiveShadow = true; G.add(m);
    });
    return G;
  };
  ENV.Batch = Batch;
  /* many placed models melted into a few meshes, one per material: for scenery that stands still (road pieces, lamps, signs, walls,
     lake edges). items = [{name, x, y, z, ry, s}]. opts.level = which level of detail to melt (0 = the finest), opts.cast (true).
     Melt by neighbourhood, not the whole city at once, so that what is behind the camera is not drawn */
  ENV.merge = function (items, o) { o = o || {}; var B = new Batch(); items.forEach(function (it) { B.model(it.name, it.x || 0, it.y || 0, it.z || 0, it.ry || 0, it.s, o.level); }); return B.build(o); };

  // ---- buildings on any outline
  var PALETTE = ['#d9c79b', '#cfa391', '#b5c1c6', '#cdbf9f', '#bfc3bd', '#e0d2b4', '#c9b49a', '#d8c0a8', '#b9c4b0', '#d6cbbf', '#c4a989', '#aebbc4', '#dcc9a0', '#c7b7a6'];
  /* a style = the facades and ground floors a building may wear, a floor's height fh, a bay's width bw, the ground floor's height gh and
     the width sw of one of its cells (a shop). side = what walls shorter than 5 m get. Add your own to ENV.styles */
  var STYLES = {
    flats:  { fac: ['fac_apartment', 'fac_apartment_b'], side: 'fac_plain', gf: ['gf_resi'], fh: 3.2, bw: 3.3, gh: 3.3, sw: 3.4 },
    mixed:  { fac: ['fac_apartment', 'fac_apartment_b'], side: 'fac_plain', gf: ['gf_shops', 'gf_shops_b'], fh: 3.2, bw: 3.3, gh: 3.6, sw: 3.5 },
    shops:  { fac: ['fac_ribbon', 'fac_plain'], side: 'fac_plain', gf: ['gf_shops', 'gf_shops_b'], fh: 3.4, bw: 3.33, gh: 3.6, sw: 3.33 },
    office: { fac: ['fac_ribbon'], side: null, gf: ['gf_showroom'], fh: 3.5, bw: 3.2, gh: 4.0, sw: 4.0 },
    mall:   { fac: ['fac_panel'], side: null, gf: ['gf_showroom'], fh: 4.5, bw: 4.0, gh: 5.0, sw: 4.0, parapet: 1.2 },
    glass:  { fac: ['fac_glass'], side: null, gf: ['gf_showroom'], fh: 3.6, bw: 3.25, gh: 4.2, sw: 3.7, parapet: .7, ptint: '#4f565e' },
    old:    { fac: ['fac_old'], side: 'fac_plain', gf: ['gf_old'], fh: 2.9, bw: 2.75, gh: 3.0, sw: 2.75 },
    house:  { fac: ['fac_plain'], side: null, gf: ['gf_house'], fh: 3.1, bw: 3.0, gh: 3.2, sw: 2.8 },
    brick:  { fac: ['fac_brick'], side: null, gf: null, fh: 3.0, bw: 3.33, gh: 0, sw: 3.33, parapet: .4, ptint: '#7d7468' }
  };
  ENV.styles = STYLES; ENV.palette = PALETTE;
  function dress(B, outline, o) {
    var fp = orient(outline.map(pt2)), st = STYLES[o.style] || STYLES.flats, R = mulberry(o.seed != null ? o.seed : hashPts(fp)), y0 = o.y || 0, n = fp.length, E = edgesOf(fp);
    var gh = st.gf ? st.gh : 0, H = o.height || (gh + (o.floors != null ? Math.max(0, o.floors - (st.gf ? 1 : 0)) : 3) * st.fh), floors = Math.max(st.gf ? 0 : 1, Math.round((H - gh) / st.fh));
    if (st.gf && H < gh + st.fh * .6) { floors = 0; gh = H; }
    var fh = floors ? (H - gh) / floors : 0, fac = o.facade || st.fac[(R() * st.fac.length) | 0], gf = st.gf ? (o.ground || st.gf[(R() * st.gf.length) | 0]) : null;
    var tint = o.tint === null ? null : lin(o.tint != null ? o.tint : PALETTE[(R() * PALETTE.length) | 0]), X = (ENV.man && ENV.man.buildings) || {}, notint = X.notint || ['fac_brick', 'fac_glass', 'fac_old'], tintgf = X.tintgf || ['gf_house', 'gf_resi'];
    /* Each building's walls stand 1.5 to 6.5 cm out from its outline, by an amount of its own: two neighbours whose outlines share an
       edge (rows of shops in the old city) had their street walls in one plane, and the two facades flickered through each other. */
    var pad = .015 + (Math.abs(hashPts(fp)) % 1009) / 1009 * .05;
    E.forEach(function (e) {
      var a = [e.a[0] + e.n[0] * pad, e.a[1] + e.n[1] * pad], b = [e.b[0] + e.n[0] * pad, e.b[1] + e.n[1] * pad], nn = [e.n[0], 0, e.n[1]], big = e.L >= (o.minWall || 5), f = big ? fac : (st.side || fac), y1 = y0 + gh, off = (R() * 4) | 0, voff = (R() * 4) | 0, go = (R() * 8) | 0;
      function q(ya, yb) { return [[a[0], ya, a[1]], [b[0], ya, b[1]], [b[0], yb, b[1]], [a[0], yb, a[1]]]; }
      if (gf) {
        if (big) { var ns = Math.max(1, Math.round(e.L / st.sw)); B.poly(gf, q(y0, y1), [[go / 8, 0], [(go + ns) / 8, 0], [(go + ns) / 8, 1], [go / 8, 1]], nn, tintgf.indexOf(gf) >= 0 ? tint : null); }
        else B.poly('plaster', q(y0, y1), [[0, 0], [e.L / 4, 0], [e.L / 4, gh / 4], [0, gh / 4]], nn, tint);
      }
      if (floors) { var nb = Math.max(1, Math.round(e.L / st.bw)); B.poly(f, q(y1, y1 + floors * fh), [[off / 4, voff / 4], [(off + nb) / 4, voff / 4], [(off + nb) / 4, (voff + floors) / 4], [off / 4, (voff + floors) / 4]], nn, notint.indexOf(f) >= 0 ? null : tint); }
    });
    var top = y0 + H, par = o.parapet != null ? o.parapet : (st.parapet != null ? st.parapet : .9); B.flat('roof_terrace', fp, top, 8);
    if (par) {
      if (st.ptint) tint = lin(st.ptint);
      var inn = offset(fp, E, -.22), din = tint ? [tint[0] * .86, tint[1] * .86, tint[2] * .86] : [.86, .86, .86];
      E.forEach(function (e, i) {
        var j = (i + 1) % n, a = fp[i], b = fp[j], ia = inn[i], ib = inn[j], t = top + par;
        B.poly('plaster', [[a[0], top, a[1]], [b[0], top, b[1]], [b[0], t, b[1]], [a[0], t, a[1]]], [[0, top / 4], [e.L / 4, top / 4], [e.L / 4, t / 4], [0, t / 4]], [e.n[0], 0, e.n[1]], tint);
        B.poly('plaster', [[a[0], t, a[1]], [b[0], t, b[1]], [ib[0], t, ib[1]], [ia[0], t, ia[1]]], [[0, 0], [e.L / 4, 0], [e.L / 4, .055], [0, .055]], [0, 1, 0], tint);
        B.poly('plaster', [[ia[0], top, ia[1]], [ib[0], top, ib[1]], [ib[0], t, ib[1]], [ia[0], t, ia[1]]], [[0, 0], [e.L / 4, 0], [e.L / 4, par / 4], [0, par / 4]], [-e.n[0], 0, -e.n[1]], din);
      });
    }
    if (o.tanks !== false && ENV.models.prop_water_tank && ENV.node.prop_water_tank) {      // what stands on roofs here: water tanks
      var cx = 0, cz = 0, span = Math.sqrt(Math.abs(area2(fp))), put = 0, want = 1 + ((R() * 3) | 0), tries = 0; fp.forEach(function (p) { cx += p[0] / n; cz += p[1] / n; });
      while (put < want && tries++ < 14) { var x = cx + (R() - .5) * span * .6, z = cz + (R() - .5) * span * .6; if (inside(fp, x, z) && edgeDist(fp, x, z) > 1.5) { B.model('prop_water_tank', x, top, z, R() * 6.283); put++; } }
    }
    return top + par;
  }
  /* one building: outline = [[x, z], ...] (either way round). opts: height (m) or floors, style ('flats', 'mixed', 'shops', 'office',
     'mall', 'glass', 'old', 'house', 'brick'), tint (a colour for its paint; null = none; left out = one picked by seed), seed, facade, ground,
     parapet (.9), tanks (true), y */
  ENV.building = function (outline, o) { var B = new Batch('buildings'), h = dress(B, outline, o || {}), G = B.build(); G.userData.height = h; return G; };
  /* one footprint dressed into a Batch of your own (new ENV.Batch('buildings')), for a game that melts its buildings its own way */
  ENV.dress = function (B, outline, o) { return dress(B, outline, o || {}); };
  /* the outline of a box-shaped plot: centre, width (along its own x), depth, turn about y. Its front faces its own +z */
  ENV.rect = function (cx, cz, w, d, ry) { var c = Math.cos(ry || 0), s = Math.sin(ry || 0); return [[-w / 2, d / 2], [w / 2, d / 2], [w / 2, -d / 2], [-w / 2, -d / 2]].map(function (p) { return [cx + p[0] * c + p[1] * s, cz - p[0] * s + p[1] * c]; }); };
  /* many at once, melted into a few meshes per 240 m cell: list = [{outline, height, style, tint, ...}] */
  ENV.buildings = function (list, o) {
    o = o || {}; var cell = o.cell || 240, cells = {}, G = new THREE.Group();
    list.forEach(function (b) { var fp = (b.outline || b.footprint || b.points).map(pt2), cx = 0, cz = 0; fp.forEach(function (p) { cx += p[0]; cz += p[1]; }); var k = Math.floor(cx / fp.length / cell) + ',' + Math.floor(cz / fp.length / cell); dress(cells[k] = cells[k] || new Batch('buildings'), fp, Object.assign({}, o, b)); });
    Object.keys(cells).forEach(function (k) { G.add(cells[k].build()); }); return G;
  };

  // ---- roads along any line
  function smooth(P, closed, step) {
    var c = new THREE.CatmullRomCurve3(P.map(function (p) { return new V3(p[0], 0, p[1]); }), closed, 'centripetal'), n = Math.max(2, Math.ceil(c.getLength() / step));
    return c.getSpacedPoints(n).slice(0, closed ? n : n + 1).map(function (v) { return [v.x, v.z]; });
  }
  function ribbon(B, pts, o) {
    var man = ENV.man.roads || {}, K = man.kinds || {}, kd = K[o.kind || '2lane'] || { cw: 7, tex: 'road_2lane', fw: 2, tile: 6 }, cw = o.width || kd.cw, c = cw / 2, tile = kd.tile || 6, tex = o.texture || kd.tex, y = o.y != null ? o.y : .03;
    var fw = o.footpath === false ? 0 : (typeof o.footpath === 'number' ? o.footpath : kd.fw), kh = (man.kerb && man.kerb.height) || .15, kw = (man.kerb && man.kerb.width) || .15, kt = kh + .02, closed = !!o.closed;
    var P = pts.map(pt2); if (o.smooth) P = smooth(P, closed, o.step || 4);
    var n = P.length, S = [], acc = 0, i;
    for (i = 0; i < n; i++) {      // every point's own left, stretched so that the road keeps its width round a bend
      var a = P[closed ? (i - 1 + n) % n : Math.max(0, i - 1)], b = P[closed ? (i + 1) % n : Math.min(n - 1, i + 1)], p = P[i], d0 = unit2(p[0] - a[0], p[1] - a[1]), d1 = unit2(b[0] - p[0], b[1] - p[1]);
      d0 = d0 || d1; d1 = d1 || d0; if (!d0) continue;
      var lx = d0[1] + d1[1], lz = -(d0[0] + d1[0]), ll = Math.hypot(lx, lz) || 1; lx /= ll; lz /= ll; var k = 1 / Math.max(.5, lx * d0[1] - lz * d0[0]);
      if (S.length) acc += Math.hypot(p[0] - S[S.length - 1].x, p[1] - S[S.length - 1].z);
      S.push({ x: p[0], z: p[1], lx: lx * k, lz: lz * k, s: acc });
    }
    function at(q, off, yy) { return [q.x + q.lx * off, yy, q.z + q.lz * off]; }
    var m = S.length, last = closed ? m : m - 1;
    for (i = 0; i < last; i++) {
      var A = S[i], Q = S[(i + 1) % m], s0 = A.s, s1 = i + 1 < m ? Q.s : acc + Math.hypot(Q.x - A.x, Q.z - A.z), e = unit2(Q.x - A.x, Q.z - A.z); if (!e) continue;
      B.poly(tex, [at(A, c, y), at(A, -c, y), at(Q, -c, y), at(Q, c, y)], [[0, s0 / tile], [1, s0 / tile], [1, s1 / tile], [0, s1 / tile]], [0, 1, 0]);
      if (fw) for (var sg = 1; sg >= -1; sg -= 2) {
        var nin = [-e[1] * sg, 0, e[0] * sg], c1 = sg * c, c2 = sg * (c + kw), c3 = sg * (c + fw);
        B.poly('kerb', [at(A, c1, y), at(Q, c1, y), at(Q, c1, y + kt), at(A, c1, y + kt)], [[s0, 0], [s1, 0], [s1, 1], [s0, 1]], nin);
        B.poly('kerb', [at(A, c1, y + kt), at(Q, c1, y + kt), at(Q, c2, y + kt), at(A, c2, y + kt)], [[s0, 1], [s1, 1], [s1, .25], [s0, .25]], [0, 1, 0]);
        B.poly('footpath', [at(A, c2, y + kh), at(Q, c2, y + kh), at(Q, c3, y + kh), at(A, c3, y + kh)], [[s0 / 2, 0], [s1 / 2, 0], [s1 / 2, (fw - kw) / 2], [s0 / 2, (fw - kw) / 2]], [0, 1, 0]);
        B.poly('concrete', [at(A, c3, 0), at(Q, c3, 0), at(Q, c3, y + kh), at(A, c3, y + kh)], [[s0 / 2, 0], [s1 / 2, 0], [s1 / 2, (y + kh) / 2], [s0 / 2, (y + kh) / 2]], [-nin[0], 0, -nin[2]]);
      }
    }
  }
  /* a road along the line points = [[x, z], ...]. opts: kind ('2lane', '4lane', '3lane', 'lane', 'dirt'), width (of the carriageway, if
     not the kind's own), footpath (false, or its width), smooth (true = round the corners), closed, y (.03 above the ground) */
  ENV.road = function (points, o) { var B = new Batch('roads'); ribbon(B, points, o || {}); return B.build({ cast: false, offset: true }); };
  /* many roads in one go: list = [{points, kind, ...}] */
  ENV.roads = function (list, o) { var B = new Batch('roads'); list.forEach(function (r) { ribbon(B, r.points || r.line || r, Object.assign({}, o || {}, Array.isArray(r) ? {} : r)); }); return B.build({ cast: false, offset: true }); };
  /* a flat patch of one of the kit's ground pictures on any outline: 'road_asphalt' where roads meet, 'footpath', 'grass', 'stone_paving' */
  ENV.ground = function (outline, material, o) { o = o || {}; var B = new Batch(o.from || 'roads'); B.flat(material || 'road_asphalt', outline.map(pt2), o.y != null ? o.y : .02, o.repeat || (material === 'footpath' ? 2 : material === 'grass' ? 4 : 8), null, o.holes); return B.build({ cast: false, offset: o.offset !== false }); };

  // ---- traffic lights
  var SEG = { '0': 'abcdef', '1': 'bc', '2': 'abged', '3': 'abgcd', '4': 'fgbc', '5': 'afgcd', '6': 'afgecd', '7': 'abc', '8': 'abcdefg', '9': 'abfgcd' };
  /* a group of lights that always show the same thing (one approach of a crossing, or both ends of one road).
       var ph = ENV.signals(); scene.add(ph.group);
       ph.add('signal_post', x, y, z, turn); ph.add('signal_ped', ...);       stand lights in the group, as many as you like
       ph.set('r' | 'a' | 'g' | 'ra' | 'flash' | 'off', secondsLeft)          red, amber, green, red + amber, amber flashing, dark
     The group's lights are melted into a few meshes, so a crossing costs a handful of draw calls. Pedestrian lights in the group show
     the walking figure while its traffic has red. Countdown boxes show secondsLeft */
  ENV.signals = function (o) {
    o = o || {}; var lit = (ENV.man.street && ENV.man.street.lit) || { red: '#ff2a14', yellow: '#ffb21c', green: '#22ff66' }, mats = {}, ph = { group: new THREE.Group(), items: [], state: 'off', power: o.power || 1.7, shown: null, dirty: false };
    var LENS = /^sig_(red|yellow|green|stop|walk|timer)$/;
    function own(name) { if (!mats[name]) { var src = kitMat(name, 'street'); mats[name] = src.clone(); mats[name].name = name; } return mats[name]; }
    function melt() { ph.dirty = false; while (ph.group.children.length) { ph.group.children[0].geometry.dispose(); ph.group.remove(ph.group.children[0]); } var B = new Batch('street'); ph.items.forEach(function (it) { B.model(it.name, it.x, it.y, it.z, it.ry, it.s); }); var G = B.build({ material: function (n) { return LENS.test(n) ? own(n) : null; } }); while (G.children.length) ph.group.add(G.children[0]); }
    function glow(name, on, hex) { var m = mats[name]; if (!m) return; if (on) m.emissive.copy(emis(hex)); else m.emissive.setRGB(0, 0, 0); m.emissiveIntensity = on ? ph.power : 1; }
    function draw(sec, hex) {
      var c = ph._cv || (ph._cv = document.createElement('canvas')), g, i; if (c.width !== 128) { c.width = 128; c.height = 64; }
      g = c.getContext('2d'); g.fillStyle = '#060606'; g.fillRect(0, 0, 128, 64); var s = sec == null ? '' : '' + Math.max(0, Math.min(99, Math.ceil(sec))); while (s.length < 2) s = ' ' + s;
      for (i = 0; i < 2; i++) {
        var x = 14 + i * 54, y = 6, w = 44, h = 52, t = 7, S7 = { a: [x + t, y, w - 2 * t, t], d: [x + t, y + h - t, w - 2 * t, t], g: [x + t, y + h / 2 - t / 2, w - 2 * t, t], f: [x, y + t, t, h / 2 - t - 2], b: [x + w - t, y + t, t, h / 2 - t - 2], e: [x, y + h / 2 + 2, t, h / 2 - t - 2], c: [x + w - t, y + h / 2 + 2, t, h / 2 - t - 2] };
        'abcdefg'.split('').forEach(function (k) { g.fillStyle = (SEG[s[i]] || '').indexOf(k) >= 0 ? hex : '#141414'; g.fillRect(S7[k][0], S7[k][1], S7[k][2], S7[k][3]); });
      }
      if (!ph._tx) { ph._tx = new THREE.CanvasTexture(c); ph._tx.flipY = false; ph._tx.encoding = THREE.sRGBEncoding; var m = own('sig_timer'); m.map = ph._tx; m.emissiveMap = ph._tx; m.emissive.set(0xffffff); m.emissiveIntensity = ph.power; m.color.set(0x202020); m.needsUpdate = true; }
      ph._tx.needsUpdate = true;
    }
    /* stand a signal model in this group (it faces +z until turned). Returns the group, so scene.add(ph.add(...)) also works */
    ph.add = function (model, x, y, z, ry, s) {
      source(model); ph.items.push({ name: model, x: x || 0, y: y || 0, z: z || 0, ry: ry || 0, s: s || 1 });
      if (!ph.dirty) { ph.dirty = true; Promise.resolve().then(function () { if (ph.dirty) melt(); }); }      // melted once, after the last add of this run of code
      return ph.group;
    };
    ph.clear = function () { ph.items.length = 0; ph.dirty = true; return ph; };
    ph.set = function (state, seconds) {
      if (ph.dirty) melt(); if (state === 'y') state = 'a'; ph.state = state; ph.seconds = seconds; var red = state === 'r' || state === 'ra', amber = state === 'a' || state === 'ra' || (state === 'flash' && (now() * 1.5) % 1 < .5), green = state === 'g';
      glow('sig_red', red, lit.red); glow('sig_yellow', amber, lit.yellow); glow('sig_green', green, lit.green);
      if (ph.people == null) { glow('sig_walk', state === 'r', lit.green); glow('sig_stop', state !== 'r' && state !== 'off' && state !== 'flash', lit.red); }
      if (mats.sig_timer) { var show = seconds == null || state === 'off' || state === 'flash' ? null : Math.ceil(seconds), key = state + ':' + show; if (key !== ph.shown) { ph.shown = key; draw(show, red ? lit.red : green ? lit.green : lit.yellow); } }
      return ph;
    };
    /* the pedestrian lights by hand: true = walk, false = stop, null = follow the traffic lights again */
    ph.walk = function (on) { ph.people = on; if (on != null) { glow('sig_walk', on, lit.green); glow('sig_stop', !on, lit.red); } return ph; };
    ENV._phases.push(ph); return ph;
  };
  /* light or darken every street lamp of the kit (their lit faces are the material lamp_glow) */
  ENV.lamps = function (on, power) {
    var hex = (ENV.man.street && ENV.man.street.lit && ENV.man.street.lit.lamp) || '#ffe9c0', all = (ENV.mats.lamp_glow || []).slice();
    Object.keys(ENV._mc).forEach(function (k) { if (k.indexOf('lamp_glow|') === 0) all.push(ENV._mc[k]); });
    all.forEach(function (m) { if (on) m.emissive.copy(emis(hex)); else m.emissive.setRGB(0, 0, 0); m.emissiveIntensity = on ? (power || 2) : 1; }); ENV.lampsOn = !!on;
  };

  /* the lines from pole to pole: poles = [{name, x, y, z, ry}] in the order the line runs (prop_electric_pole, prop_transformer).
     Every pole's lines run along its own x, so turn the poles the way the road goes. opts.sag (.55 m), opts.color */
  ENV.wires = function (poles, o) {
    o = o || {}; var P = [], sag = o.sag != null ? o.sag : .55, i, w, k;
    function at(p, w) { var W = ENV.models[p.name].wires, q = W[Math.min(w, W.length - 1)], c = Math.cos(p.ry || 0), s = Math.sin(p.ry || 0); return [p.x + q[0] * c + q[2] * s, (p.y || 0) + q[1], p.z - q[0] * s + q[2] * c]; }
    for (i = 0; i + 1 < poles.length; i++) for (w = 0; w < 5; w++) {
      var a = at(poles[i], w), b = at(poles[i + 1], w);
      for (k = 0; k < 8; k++) [k / 8, (k + 1) / 8].forEach(function (f) { P.push(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f - Math.sin(f * Math.PI) * sag, a[2] + (b[2] - a[2]) * f); });
    }
    var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); return new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: o.color != null ? o.color : 0x15171a }));
  };

  // ---- water
  /* the moving water material. Called with nothing it returns the kit's shared one (set it up with ENV.load(base, {water: {...}}));
     with opts a new one: color, roughness (.12), ripple (.35 = how strong the ripples are), speed (1), envMapIntensity (1 = how
     strongly it mirrors the sky: it needs scene.environment), offset (3 = for water laid straight on top of flat ground that is not
     cut away under it: far away it then no longer flickers against that ground). The ripples' size is set by the mesh's uvs (metres / 8) */
  ENV.waterMaterial = function (o) {
    if (!o && ENV._water) return ENV._water;
    var w = (ENV.man && ENV.man.lake && ENV.man.lake.water) || {}, own = !!o; o = o || ENV.opts.water || {};
    var tex = ENV._wn; if (!tex) { tex = ENV._wn = new THREE.TextureLoader().load(stamped((ENV.man && ENV.man.textures && ENV.man.textures.water_normal) || 'textures/water_normal.jpg')); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.flipY = false; }
    var r = o.ripple != null ? o.ripple : .35, m = new THREE.MeshStandardMaterial({ color: new THREE.Color(o.color || w.colour || '#24423c').convertSRGBToLinear(), roughness: o.roughness != null ? o.roughness : (w.roughness || .12), metalness: 0, normalMap: tex, normalScale: new THREE.Vector2(r, r) });
    if (ENV.opts.tone && ENV.opts.tone !== 1) m.color.multiplyScalar(ENV.opts.tone);
    if (o.envMapIntensity != null) m.envMapIntensity = o.envMapIntensity;
    if (o.offset) { m.polygonOffset = true; m.polygonOffsetFactor = -o.offset; m.polygonOffsetUnits = -o.offset * 3; }
    m.name = 'water'; m.userData.t = { value: 0 }; m.userData.speed = o.speed != null ? o.speed : 1;
    m.onBeforeCompile = function (sh) {      // two layers of the ripple map sliding across each other
      sh.uniforms.uEnvT = m.userData.t; var re = /texture2D\(\s*normalMap\s*,\s*(\w+)\s*\)\.xyz\s*\*\s*2\.0\s*-\s*1\.0/g, chunk = THREE.ShaderChunk.normal_fragment_maps;
      if (!re.test(chunk)) return; re.lastIndex = 0;
      sh.fragmentShader = 'uniform float uEnvT;\n' + sh.fragmentShader.replace('#include <normal_fragment_maps>', chunk.replace(re, '( texture2D( normalMap, $1 + uEnvT * vec2( .021, .013 ) ).xyz + texture2D( normalMap, $1 * 1.73 + uEnvT * vec2( -.017, .024 ) ).xyz - 1.0 )'));
    };
    m.customProgramCacheKey = function () { return 'env-water'; };
    m.onBeforeRender = function () { m.userData.t.value = now() * m.userData.speed; };
    ENV._waters.push(m); if (!own) ENV._water = m; return m;
  };
  /* moving water on any outline [[x, z], ...] (opts.holes = islands cut out of it). opts: y (.08), repeat (8 m), material */
  ENV.water = function (outline, o) {
    o = o || {}; var fp = outline.map(pt2), rep = o.repeat || 8, V = function (p) { return new THREE.Vector2(p[0], p[1]); }, all = fp.slice(), P = [], N = [], U = [], I = []; (o.holes || []).forEach(function (h) { all = all.concat(h.map(pt2)); });
    all.forEach(function (p) { P.push(p[0], 0, p[1]); N.push(0, 1, 0); U.push(p[0] / rep, p[1] / rep); });
    THREE.ShapeUtils.triangulateShape(fp.map(V), (o.holes || []).map(function (h) { return h.map(pt2).map(V); })).forEach(function (t) {
      var a = all[t[0]], b = all[t[1]], c = all[t[2]], up = (b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]) > 0; if (up) I.push(t[0], t[1], t[2]); else I.push(t[0], t[2], t[1]);
    });
    var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I);
    var m = new THREE.Mesh(g, o.material || ENV.waterMaterial()); m.position.y = o.y != null ? o.y : .08; m.receiveShadow = true; m.name = 'water'; return m;
  };
  /* a walled lake of your own shape: the kit's stone wall, coping, walk, bank and railing round the outline, and water inside.
     opts: walk (4 m wide; 0 = none), rail (true), open (the numbers of the outline's edges that get no railing: edge 0 runs from
     point 0 to point 1), level (.12), holes. The water stands above the ground: the bank is built up round it to the wall's top (1 m) */
  ENV.lake = function (outline, o) {
    o = o || {}; var W = (ENV.man && ENV.man.lake) || {}, top = (W.wall && W.wall.top) || 1, walk = (W.wall && W.wall.walk) || .9, wl = o.level != null ? o.level : ((W.water && W.water.level) || .12), ww = o.walk != null ? o.walk : 4, B = new Batch('lake');
    var raw = outline.map(pt2); if (raw.length > 1 && raw[0][0] === raw[raw.length - 1][0] && raw[0][1] === raw[raw.length - 1][1]) raw.pop();
    var rev = area2(raw) > 0, fp = rev ? raw.slice().reverse() : raw, open = {}; (o.open || []).forEach(function (i) { open[rev ? (2 * raw.length - 2 - i) % raw.length : i] = true; });
    var E = edgesOf(fp), n = fp.length, r1 = offset(fp, E, .5), r2 = offset(fp, E, .5 + ww), r3 = offset(fp, E, .5 + ww + 2.6), rr = offset(fp, E, .25), acc = 0, IRON = [.016, .03, .023];
    function q(A, ya, Bq, yb, i, j) { return [[A[i][0], ya, A[i][1]], [A[j][0], ya, A[j][1]], [Bq[j][0], yb, Bq[j][1]], [Bq[i][0], yb, Bq[i][1]]]; }
    function uvp(P, rep) { return P.map(function (p) { return [p[0] / rep, p[2] / rep]; }); }
    E.forEach(function (e, i) {
      var j = (i + 1) % n, L = e.L, nn = [e.n[0], 0, e.n[1]], P;
      B.poly('stone_wall', q(fp, 0, fp, top, i, j), [[acc / 2, 0], [(acc + L) / 2, 0], [(acc + L) / 2, top / 2], [acc / 2, top / 2]], [-nn[0], 0, -nn[2]]);
      P = q(fp, top, r1, top, i, j); B.poly('stone_paving', P, uvp(P, 1.5), [0, 1, 0]);
      B.poly('stone_paving', q(r1, walk, r1, top, i, j), [[acc / 1.5, 0], [(acc + L) / 1.5, 0], [(acc + L) / 1.5, .07], [acc / 1.5, .07]], nn);
      if (ww) { P = q(r1, walk, r2, walk, i, j); B.poly('stone_paving', P, uvp(P, 3), [0, 1, 0]); }
      P = q(r2, ww ? walk : top, r3, 0, i, j); B.poly('grass', P, uvp(P, 4), [nn[0] * .33, .94, nn[2] * .33]);
      if (o.rail !== false) {
        var k = open[i] ? 1 : Math.max(1, Math.round(L / 2.6)), a = rr[i], b = rr[j], s;
        for (s = 0; s < k; s++) { var x = a[0] + (b[0] - a[0]) * s / k, z = a[1] + (b[1] - a[1]) * s / k; B.box('stone_paving', x, z, top, top + .95, .2, .2, e.ry, null, 1.5); B.box('stone_paving', x, z, top + .95, top + 1.03, .27, .27, e.ry, null, 1.5); }
        if (!open[i]) [.85, .45].forEach(function (h) { B.box('paint', (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, top + h - .025, top + h + .025, Math.hypot(b[0] - a[0], b[1] - a[1]), .05, e.ry, IRON); });
      }
      acc += L;
    });
    var G = B.build(), w = ENV.water(fp, { y: wl, holes: o.holes }); G.add(w); G.userData.water = w; G.userData.level = wl; G.userData.top = top; G.userData.walk = walk; return G;
  };

  /* once a frame. dt = seconds since the last frame (leave it out and real time is used). Moves the water, flashes the blinkers */
  ENV.update = function (dt) {
    if (dt != null) ENV._clock = (ENV._clock == null ? 0 : ENV._clock) + dt; var t = now();
    ENV._waters.forEach(function (m) { m.userData.t.value = t * m.userData.speed; });
    ENV._phases.forEach(function (p) { if (p.state === 'flash') p.set('flash'); });
  };

  root.ENV = ENV;
})(typeof window !== 'undefined' ? window : this);

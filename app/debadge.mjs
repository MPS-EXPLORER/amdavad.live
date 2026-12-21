// Takes maker badges, lettering and number plates out of a .glb (badge parts are found by their material's name).
import {createRequire} from 'node:module';
import assert from 'node:assert';
const M = createRequire(import.meta.url)('../vendor/meshopt_decoder.js');
const COMP = {5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array}, N = {SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4};

/* drop: materials whose parts go. plain: materials that lose their picture and take this colour.
   cut: {material, inside(x, y, z)}: loose pieces of a mixed part that go when every corner is inside. */
export async function debadge(buf, {drop, plain = {}, cut}) {
  await M.ready;
  const n = buf.readUInt32LE(12), j = JSON.parse(buf.subarray(20, 20 + n)), bin = Buffer.from(buf.subarray(28 + n)), extra = [];
  const mat = p => j.materials[p.material]?.name ?? '';
  const read = i => {
    const a = j.accessors[i], v = j.bufferViews[a.bufferView], c = v.extensions?.EXT_meshopt_compression, k = N[a.type], T = COMP[a.componentType];
    assert(T, 'component type'); let b, stride;
    if (c) { stride = c.byteStride; b = new Uint8Array(c.count * stride); M.decodeGltfBuffer(b, c.count, stride, bin.subarray(c.byteOffset || 0, (c.byteOffset || 0) + c.byteLength), c.mode, c.filter); }
    else { b = new Uint8Array(bin.subarray(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength)); stride = v.byteStride || k * T.BYTES_PER_ELEMENT; }
    const out = new T(a.count * k);
    for (let e = 0; e < a.count; e++) out.set(new T(b.slice((a.byteOffset || 0) + e * stride, (a.byteOffset || 0) + e * stride + k * T.BYTES_PER_ELEMENT).buffer), e * k);
    return out;
  };
  let dropped = 0, cutTris = 0;
  if (cut) for (const m of j.meshes) for (const p of m.primitives) if (mat(p) === cut.material) {
    const pos = read(p.attributes.POSITION), idx = read(p.indices), root = new Map(), key = i => `${pos[i * 3].toFixed(4)},${pos[i * 3 + 1].toFixed(4)},${pos[i * 3 + 2].toFixed(4)}`;
    const find = k => { while (root.get(k) !== k) k = root.get(k); return k; };
    for (const i of idx) root.set(key(i), key(i));
    for (let t = 0; t < idx.length; t += 3) for (const o of [1, 2]) root.set(find(key(idx[t])), find(key(idx[t + o])));
    const ok = new Map();
    for (const i of idx) { const r = find(key(i)); ok.set(r, (ok.get(r) ?? true) && cut.inside(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2])); }
    const keep = []; for (let t = 0; t < idx.length; t += 3) if (ok.get(find(key(idx[t])))) cutTris++; else keep.push(idx[t], idx[t + 1], idx[t + 2]);
    const b = Buffer.from(new Uint32Array(keep).buffer);
    j.bufferViews.push({buffer: 0, byteOffset: Math.ceil(bin.length / 4) * 4 + extra.reduce((s, x) => s + x.length, 0), byteLength: b.length, target: 34963}); extra.push(b);
    j.accessors.push({bufferView: j.bufferViews.length - 1, componentType: 5125, count: keep.length, type: 'SCALAR'}); p.indices = j.accessors.length - 1;
  }
  j.meshes.forEach((m, i) => { const k = m.primitives.filter(p => !(mat(p) && drop.test(mat(p)))); dropped += m.primitives.length - k.length; m.primitives = k;
    if (!k.length) for (const o of j.nodes) if (o.mesh === i) delete o.mesh; });
  const live = j.meshes.map((m, i) => m.primitives.length ? i : -1).filter(i => i >= 0);   // a mesh with no parts is not valid glTF
  for (const o of j.nodes) if (o.mesh !== undefined) o.mesh = live.indexOf(o.mesh);
  j.meshes = live.map(i => j.meshes[i]);
  j.materials.forEach((m, i) => {
    if (drop.test(m.name)) j.materials[i] = {name: 'removed'};
    else if (plain[m.name]) { const q = m.pbrMetallicRoughness; assert(q.baseColorTexture, m.name); delete q.baseColorTexture; q.baseColorFactor = plain[m.name]; delete m.normalTexture; }
  });
  const used = new Set(); JSON.stringify(j.materials, (k, v) => { if (/Texture$/.test(k)) used.add(v.index); return v; });
  const src = t => t.extensions?.EXT_texture_webp?.source ?? t.source, keepImg = new Set((j.textures || []).filter((t, i) => used.has(i)).map(src));
  (j.images || []).forEach((im, i) => { im.name = 'image' + i; if (!keepImg.has(i)) { const v = j.bufferViews[im.bufferView]; bin.fill(0, v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength); } });
  assert(dropped + cutTris > 0, 'no badge found: the model has changed');
  const body = Buffer.concat([bin, Buffer.alloc(-bin.length & 3), ...extra]); j.buffers[0].byteLength = body.length;
  let js = Buffer.from(JSON.stringify(j)); js = Buffer.concat([js, Buffer.alloc(-js.length & 3, 32)]);
  const h = Buffer.alloc(20), h2 = Buffer.alloc(8); h.write('glTF'); h.writeUInt32LE(2, 4); h.writeUInt32LE(28 + js.length + body.length, 8); h.writeUInt32LE(js.length, 12); h.write('JSON', 16); h2.writeUInt32LE(body.length); h2.write('BIN\0', 4);
  return Buffer.concat([h, js, h2, body]);
}

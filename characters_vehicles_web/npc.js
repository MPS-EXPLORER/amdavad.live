/* npc.js: crowds of random NPCs built from the two MPFB character bundles (mpfb_female.glb, mpfb_male.glb).
   Needs three.js r147 as the global THREE, plus GLTFLoader. Nothing else.

   const lib = await NPC.load({female: 'mpfb_female.glb', male: 'mpfb_male.glb'});
   const crowd = lib.crowd({scene, count: 20, area: {x: 0, z: 0, radius: 15}, obstacles: [{x: 0, z: 0, r: 3}]});
   // every frame:  crowd.update(dt, camera)

   One NPC you script yourself:
   const npc = lib.create({role: 'office', sex: 'male', seed: 7});
   crowd.add(npc, 2, 4);                        // or scene.add(npc.root) and call npc.update(dt) yourself
   npc.goTo(6, -3, {run: false, then: () => npc.play('Wave')});

   Every NPC: random face, skin tone, hair, hair colour, eyebrows, eyes, height and clothes that fit its role.
   Behaviour: walks to random spots, pauses, looks around, walks over to another NPC to wave and chat;
   joggers run laps. Mocap clips walk in place, so NPCs move at the clip's own speed and the feet don't slide. */
(function () {
'use strict';
const T = THREE;
const HIDE = ['top', 'bottom', 'outfit', 'shoes', 'hat'];
const WEAR = ['hair', 'brows', 'eyes', 'lashes', 'outfit', 'top', 'bottom', 'shoes', 'hat'];
// ground speed of the mocap clips at scale 1, metres per second
const SPEED = {female: {Walk: 1.07, Run: 2.69}, male: {Walk: 1.16, Run: 2.94}};
// eyebrow styles for random looks (006 barely shows; 004 and 009 are too heavy on the women)
const BROWS = {female: ['eyebrow002', 'eyebrow003', 'eyebrow005', 'eyebrow007', 'eyebrow008', 'eyebrow010', 'eyebrow011', 'eyebrow012'],
               male: ['eyebrow001', 'eyebrow002', 'eyebrow003', 'eyebrow004', 'eyebrow005', 'eyebrow007', 'eyebrow008', 'eyebrow009',
                      'eyebrow010', 'eyebrow011', 'eyebrow012']};

// what each kind of person wears; items missing from a bundle are skipped
const ROLES = {
  casual: {weight: 5, speed: 1, pause: 0.5, social: 0.6,
    female: {full: 0.3,
      outfit: ['toigo_shift_dress', 'toigo_halter_dress_knee_length', 'toigo_keyhole_neck_dress', 'toigo_dress_with_tiered_skirt',
               'toigo_camisole_dress_with_full_skirt', 'toigo_cut_out_dress'],
      top: ['joepal_crude_t-shirt_female', 'toigo_basic_tucked_t-shirt', 'toigo_camisole_top', 'toigo_keyhole_tank_top',
            'toigo_turtleneck_halter_top', 'skalldyrssuppe_tube_top_funky_colors', 'blue_tee', 'toigo_fisherman_sweater',
            'toigo_bodice-style_top', 'striped_shirt'],
      bottom: ['jeans', 'cortu_cargo_pants', 'toigo_harem_pants', 'toigo_long_full_skirt', 'toigo_skirt_with_lace_ruffle',
               'toigo_tiered_skirt', 'toigo_tiered_mini_skirt', 'frankyaye_mini_skirt_01', 'frankyaye_mini_skirt_02',
               'denim_shorts', 'cortu_jeans_shorts'],
      shoes: ['shoes01', 'shoes02', 'shoes05', 'shoes06', 'toigo_flats', 'toigo_ballet_flats', 'toigo_mj_cloth_shoes',
              'cortu_t-bar', 'toigo_ankle_boots_female'],
      hat: 0.1, hats: ['fedora01', 'fedora_cocked', 'jujube_newsboy_cap', 'aethelraed_unraed_cloche_hat']},
    male: {full: 0.15, outfit: ['male_casualsuit01'],
      top: ['elvs_crude_t-shirt_male', 'toigo_basic_tucked_t-shirt', 'toigo_fisherman_sweater', 'long_sleeve_tee',
            'striped_shirt', 'blue_tee', 'field_jacket', 'white_tee'],
      bottom: ['jeans', 'cortu_cargo_pants'], shoes: ['shoes01', 'shoes02', 'shoes05', 'shoes06'],
      hat: 0.1, hats: ['fedora01', 'fedora_cocked', 'jujube_newsboy_cap']}},
  office: {weight: 3, speed: 1.08, pause: 0.3, social: 0.45,
    female: {full: 0.65, outfit: ['toigo_female_suit', 'toigo_female_suit_2', 'toigo_female_double-breasted_suit', 'toigo_shift_dress'],
      top: ['striped_shirt', 'toigo_basic_tucked_t-shirt', 'toigo_fisherman_sweater'],
      bottom: ['toigo_wool_pants', 'grey_skirt', 'toigo_long_full_skirt'],
      shoes: ['shoes03', 'shoes04', 'toigo_stiletto_booties', 'toigo_flats', 'toigo_ballet_flats'],
      hair: ['bob01', 'bob02', 'ponytail01', 'long01', 'braid01']},
    male: {full: 0.75, outfit: ['male_elegantsuit01', 'toigo_male_suit_3', 'toigo_male_double-breasted_suit', 'toigo_male_suit_tie_and_jacket'],
      top: ['striped_shirt', 'long_sleeve_tee', 'toigo_basic_tucked_t-shirt'], bottom: ['toigo_wool_pants'],
      shoes: ['shoes01', 'shoes03', 'shoes04'], hair: ['short02', 'short03', 'short04']}},
  student: {weight: 3, speed: 1, pause: 0.5, social: 0.75,
    female: {top: ['blue_tee', 'joepal_crude_t-shirt_female', 'toigo_basic_tucked_t-shirt', 'toigo_fisherman_sweater',
                   'striped_shirt', 'crop_top', 'toigo_keyhole_tank_top'],
      bottom: ['jeans', 'cortu_cargo_pants', 'toigo_harem_pants', 'denim_shorts', 'toigo_tiered_skirt', 'leggings'],
      shoes: ['shoes02', 'shoes05', 'shoes06', 'toigo_ankle_boots_female'], hat: 0.1, hats: ['jujube_newsboy_cap']},
    male: {top: ['blue_tee', 'white_tee', 'elvs_crude_t-shirt_male', 'long_sleeve_tee', 'field_jacket', 'toigo_basic_tucked_t-shirt'],
      bottom: ['jeans', 'cortu_cargo_pants'], shoes: ['shoes02', 'shoes05', 'shoes06'], hat: 0.12, hats: ['jujube_newsboy_cap']}},
  evening: {weight: 1.5, speed: 0.95, pause: 0.55, social: 0.75,
    female: {full: 1, outfit: ['toigo_halter_dress_midi', 'toigo_keyhole_neck_dress', 'toigo_strapless_ruffle_top_dress',
               'toigo_bodice_dress_with_lace_ruffle_skirt', 'aethelraed_flapper_dress', 'toigo_camisole_dress_with_full_skirt',
               'toigo_dress_with_tiered_skirt', 'toigo_halter_dress_knee_length'],
      shoes: ['toigo_stiletto_booties', 'toigo_ballet_flats_with_bows', 'cortu_t-bar', 'toigo_mj_cloth_shoes', 'toigo_flats'],
      hat: 0.08, hats: ['aethelraed_unraed_cloche_hat']},
    male: {full: 1, outfit: ['toigo_suit_with_dinner_jacket', 'toigo_suit_with_jacket_and_bowtie', 'toigo_male_double-breasted_suit',
               'toigo_male_suit_3'], shoes: ['shoes03', 'shoes04'], hat: 0.1, hats: ['fedora01']}},
  worker: {weight: 1.2, speed: 1, pause: 0.45, social: 0.5,
    female: {top: ['toigo_basic_tucked_t-shirt', 'blue_tee', 'striped_shirt', 'joepal_crude_t-shirt_female'],
      bottom: ['cortu_cargo_pants', 'jeans'], shoes: ['shoes01', 'shoes02', 'toigo_ankle_boots_female'],
      hair: ['ponytail01', 'braid01', 'bob02'], hat: 0.25, hats: ['jujube_newsboy_cap']},
    male: {full: 0.5, outfit: ['male_worksuit01'], top: ['field_jacket', 'white_tee', 'elvs_crude_t-shirt_male', 'long_sleeve_tee'],
      bottom: ['cortu_cargo_pants', 'jeans'], shoes: ['shoes01', 'shoes02'], hat: 0.3, hats: ['jujube_newsboy_cap']}},
  jogger: {weight: 1, speed: 1, run: true, pause: 0.12, social: 0, far: 9,
    female: {top: ['crop_top', 'blue_tee', 'joepal_crude_t-shirt_female', 'toigo_keyhole_tank_top'],
      bottom: ['leggings', 'denim_shorts', 'cortu_jeans_shorts'], shoes: ['shoes05', 'shoes06', 'shoes02'],
      hair: ['ponytail01', 'braid01', 'bob02']},
    male: {top: ['white_tee', 'blue_tee', 'elvs_crude_t-shirt_male'], bottom: ['cortu_cargo_pants', 'jeans'],
      shoes: ['shoes05', 'shoes06', 'shoes02'], hair: ['short02', 'short01', 'short03']}},
  elder: {weight: 1.2, speed: 0.78, pause: 0.65, social: 0.7, grey: true,
    female: {full: 0.3, outfit: ['toigo_shift_dress', 'toigo_halter_dress_midi'],
      top: ['toigo_fisherman_sweater', 'striped_shirt', 'toigo_basic_tucked_t-shirt'],
      bottom: ['toigo_long_full_skirt', 'toigo_tiered_skirt', 'toigo_wool_pants', 'toigo_harem_pants'],
      shoes: ['toigo_flats', 'shoes01', 'shoes04', 'toigo_mj_cloth_shoes'], hair: ['bob01', 'bob02', 'braid01'],
      hat: 0.15, hats: ['aethelraed_unraed_cloche_hat', 'fedora01']},
    male: {full: 0.2, outfit: ['toigo_male_suit_3'], top: ['toigo_fisherman_sweater', 'striped_shirt', 'field_jacket', 'long_sleeve_tee'],
      bottom: ['toigo_wool_pants'], shoes: ['shoes01', 'shoes03', 'shoes04'], bald: 0.2,
      hat: 0.35, hats: ['fedora01', 'jujube_newsboy_cap']}},
};
// looks for a street in India by default; pass {skin, hairColor, eyes} weights to change them
const DEFAULTS = {
  skin: {Fair: 1, Wheatish: 3, Brown: 3, Dark: 1.4},
  hairColor: {Black: 6, 'Dark brown': 3, Brown: 1, Auburn: 0.25, Blonde: 0.15},
  eyes: {brown: 8, brownlight: 2, green: 0.3},
  female: 0.5,
};

// friendly item names, for menus and info cards
const NAMES = {
  male_casualsuit01: 'Shirt + jeans', male_elegantsuit01: 'Suit', male_worksuit01: 'Overalls',
  shoes01: 'Brown leather', shoes02: 'Grey trainers', shoes03: 'Black formal', shoes04: 'Black loafers',
  shoes05: 'White sneakers', shoes06: 'Blue sneakers',
  long01: 'Long', ponytail01: 'Ponytail', braid01: 'Braid', bob01: 'Side bob', bob02: 'Bob',
  short02: 'Short', short01: 'Textured', short03: 'Side fringe', short04: 'Slicked back',
  fedora01: 'Fedora', fedora_cocked: 'Tilted fedora',
  blue_tee: 'Blue tee', jeans: 'Jeans', denim_shorts: 'Denim shorts', striped_shirt: 'Striped shirt',
  grey_skirt: 'Grey pencil skirt', crop_top: 'Crop top', leggings: 'Leggings', long_sleeve_tee: 'Long-sleeve tee',
  field_jacket: 'Field jacket', white_tee: 'White tee',
  'joepal_crude_t-shirt_female': 'White tee', 'toigo_basic_tucked_t-shirt': 'Grey fitted tee',
  'toigo_bodice-style_top': 'Bodice top', toigo_camisole_top: 'Pink camisole', toigo_fisherman_sweater: 'Knit sweater',
  toigo_keyhole_tank_top: 'Leopard tank top', toigo_turtleneck_halter_top: 'Halter top',
  skalldyrssuppe_tube_top_funky_colors: 'Tube top', 'elvs_crude_t-shirt_male': 'Crew-neck tee',
  cortu_cargo_pants: 'Cargo pants', cortu_jeans_shorts: 'Jean shorts', toigo_harem_pants: 'Harem pants',
  toigo_wool_pants: 'Wool trousers', frankyaye_mini_skirt_01: 'Plaid mini skirt', frankyaye_mini_skirt_02: 'Plaid pleated skirt',
  toigo_long_full_skirt: 'Long full skirt', toigo_skirt_with_lace_ruffle: 'Ruffle skirt',
  toigo_tiered_mini_skirt: 'Tiered mini skirt', toigo_tiered_skirt: 'Tiered long skirt',
  toigo_shift_dress: 'Shift dress', toigo_halter_dress_knee_length: 'Halter dress', toigo_halter_dress_midi: 'Halter midi dress',
  toigo_keyhole_neck_dress: 'Keyhole dress', toigo_cut_out_dress: 'Cut-out dress', toigo_dress_with_tiered_skirt: 'Tiered dress',
  toigo_camisole_dress_with_full_skirt: 'Camisole dress', toigo_bodice_dress_with_lace_ruffle_skirt: 'Bodice dress',
  toigo_strapless_ruffle_top_dress: 'Strapless dress', aethelraed_flapper_dress: 'Flapper dress', mindfront_kimono: 'Kimono robe',
  toigo_female_suit: 'Skirt suit', toigo_female_suit_2: 'Trouser suit', 'toigo_female_double-breasted_suit': 'Double-breasted suit',
  toigo_male_suit_3: 'Grey suit', 'toigo_male_double-breasted_suit': 'Double-breasted suit',
  toigo_male_suit_tie_and_jacket: 'Suit and tie', toigo_suit_with_dinner_jacket: 'Dinner jacket',
  toigo_suit_with_jacket_and_bowtie: 'Bow-tie suit',
  toigo_ankle_boots_female: 'Ankle boots', toigo_ballet_flats: 'Ballet flats', toigo_ballet_flats_with_bows: 'Bow flats',
  toigo_mj_cloth_shoes: 'Mary Janes', 'cortu_t-bar': 'T-bar shoes', toigo_flats: 'Flats', toigo_stiletto_booties: 'Stiletto booties',
  jujube_newsboy_cap: 'Newsboy cap', aethelraed_unraed_cloche_hat: 'Cloche hat', joepal_xmas_cap: 'Santa hat',
  brown: 'Brown', brownlight: 'Light brown', green: 'Green',
};
const nice = k => k ? (NAMES[k] || k.replace(/^eyebrow0*/, 'Brows ')) : 'None';

// ---------------------------------------------------------------- small helpers
function mulberry32(a) {
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
const pick = (rand, arr) => arr[Math.floor(rand() * arr.length)];
function pickW(rand, weights) {
  const e = Object.entries(weights).filter(([, w]) => w > 0); let s = 0;
  for (const [, w] of e) s += w;
  let x = rand() * s;
  for (const [k, w] of e) if ((x -= w) <= 0) return k;
  return e.length ? e[e.length - 1][0] : null;
}
const angDiff = (a, b) => { let d = (a - b) % (2 * Math.PI); if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; return d; };
const turnTo = (cur, want, max) => cur + Math.max(-max, Math.min(max, angDiff(want, cur)));
function meshesOf(obj) { const out = []; if (obj) obj.traverse(o => { if (o.isMesh) out.push(o); }); return out; }
function setMorph(meshes, name, v) {
  if (!name) return;
  for (const m of meshes) { const i = m.morphTargetDictionary && m.morphTargetDictionary[name]; if (i !== undefined) m.morphTargetInfluences[i] = v; }
}
function walkPair(a, b, f) { f(a, b); for (let i = 0; i < a.children.length; i++) walkPair(a.children[i], b.children[i], f); }

// clone a skinned character: geometry and clothing materials stay shared, and all meshes of one clone share
// one skeleton (SkeletonUtils.clone gives every mesh its own, which costs a bone texture per mesh)
function cloneCharacter(src) {
  const dst = src.clone(true), bone = new Map(), skel = new Map();
  walkPair(src, dst, (a, b) => bone.set(a, b));
  walkPair(src, dst, (a, b) => {
    if (!a.isSkinnedMesh) return;
    let s = skel.get(a.skeleton);
    if (!s) { s = new T.Skeleton(a.skeleton.bones.map(x => bone.get(x)), a.skeleton.boneInverses); skel.set(a.skeleton, s); }
    b.bind(s, a.bindMatrix);
  });
  return dst;
}

// Skin under worn clothes: the body has one bit mask per clothing category (bit k = that category's k-th item
// covers the vertex). An NPC's body drops every triangle on a covered vertex. NPCs in the same clothes share
// one trimmed copy; it shares the vertex data and only has its own triangle list.
function trimmedBody(t, src, bits) {
  const key = src.uuid + '|' + bits.join(',');
  let g = t.bodyGeos.get(key); if (g) return g;
  const nv = src.attributes.position.count, hid = new Uint8Array(nv);
  let any = false;
  HIDE.forEach((c, i) => {
    const k = bits[i], at = src.attributes['_hide_' + c]; if (k < 0 || !at) return;
    any = true; const a = at.array;
    for (let v = 0; v < nv; v++) if ((Math.floor(a[v] + 0.5) >> k) & 1) hid[v] = 1;
  });
  if (!any) { t.bodyGeos.set(key, src); return src; }
  const idx = src.index.array, keep = [];
  for (let f = 0; f < idx.length; f += 3) if (!hid[idx[f]] && !hid[idx[f + 1]] && !hid[idx[f + 2]]) keep.push(idx[f], idx[f + 1], idx[f + 2]);
  g = new T.BufferGeometry();
  for (const n in src.attributes) g.setAttribute(n, src.attributes[n]);
  g.morphAttributes = src.morphAttributes; g.morphTargetsRelative = src.morphTargetsRelative;
  g.setIndex(new T.BufferAttribute(nv > 65535 ? new Uint32Array(keep) : new Uint16Array(keep), 1));
  if (!src.boundingSphere) src.computeBoundingSphere();
  g.boundingSphere = src.boundingSphere; g.boundingBox = src.boundingBox;
  t.bodyGeos.set(key, g); return g;
}

// ---------------------------------------------------------------- loading
function loadTemplate(url, sex, onProgress) {
  return new Promise((res, rej) => new T.GLTFLoader().load(url, gl => {
    const scene = gl.scene;
    let meta = scene.userData.bundle;
    meta = typeof meta === 'string' ? JSON.parse(meta) : meta;
    if (!meta) return rej(new Error('no bundle metadata in ' + url));
    const skinMats = {};
    scene.traverse(o => {
      if (!o.isMesh) return;
      o.castShadow = true; o.receiveShadow = true;
      if (o.material && /^Skin_/.test(o.material.name)) skinMats[o.material.name.replace(/^Skin_/, '')] = o.material;
    });
    // the skin-tone library is only there to carry the materials
    const lib = scene.getObjectByName('SkinLibrary');
    if (lib) lib.parent.remove(lib);
    res({sex, scene, meta, skinMats, animations: gl.animations, bodyGeos: new Map(), tints: new Map()});
  }, e => onProgress && onProgress(sex, e.loaded, e.total), rej));
}

async function load(urls = {female: 'mpfb_female.glb', male: 'mpfb_male.glb'}, opts = {}) {
  const sexes = Object.keys(urls);
  const ts = await Promise.all(sexes.map(s => loadTemplate(urls[s], s, opts.onProgress)));
  const lib = {templates: {}, ROLES, NAMES, nice};
  ts.forEach(t => { lib.templates[t.sex] = t; });
  lib.sexes = sexes;
  lib.makeLook = (sex, role, rand, o) => makeLook(lib, sex, role, rand || Math.random, o);
  lib.create = (o = {}) => create(lib, o);
  lib.dress = (npc, look) => dress(npc, look);   // re-dress an NPC you already have (the game reuses a few bodies for many walkers)
  lib.crowd = (o = {}) => makeCrowd(lib, o);
  return lib;
}

// ---------------------------------------------------------------- looks
function makeLook(lib, sex, role, rand, o = {}) {
  const meta = lib.templates[sex].meta, R = (ROLES[role] || ROLES.casual)[sex] || ROLES.casual[sex];
  const has = (cat, list) => (list || Object.keys(meta[cat].items)).filter(k => k in meta[cat].items);
  const weights = (cat, w) => { const out = {}; for (const k in w) if (k in (cat ? meta[cat].items : meta.hair_colors)) out[k] = w[k]; return out; };
  const look = {};
  look.face = pick(rand, Object.keys(meta.face.items));
  look.skin = pickW(rand, weights('skin', o.skin || DEFAULTS.skin)) || meta.skin.default;
  look.hair = rand() < (R.bald || 0) ? null : pick(rand, has('hair', R.hair));
  look.hair_color = ROLES[role] && ROLES[role].grey ? (rand() < 0.85 ? 'Grey' : 'Dark brown')
    : pickW(rand, weights(null, o.hairColor || DEFAULTS.hairColor)) || 'Black';
  look.brows = pick(rand, has('brows', BROWS[sex]));
  look.eyes = pickW(rand, weights('eyes', o.eyes || DEFAULTS.eyes)) || meta.eyes.default;
  look.lashes = meta.lashes.default;
  const outs = has('outfit', R.outfit || []);
  if (outs.length && rand() < (R.full || 0)) { look.outfit = pick(rand, outs); look.top = look.bottom = null; }
  else { look.outfit = null; look.top = pick(rand, has('top', R.top)); look.bottom = pick(rand, has('bottom', R.bottom)); }
  look.shoes = pick(rand, has('shoes', R.shoes));
  const hats = has('hat', R.hats || []);
  look.hat = hats.length && rand() < (R.hat || 0) ? pick(rand, hats) : null;
  return look;
}

// put a look on an NPC: show the worn items, hide skin under them, set morphs, skin tone and hair colour
function dress(npc, look) {
  const {meta, byName} = npc, worn = {...look};
  if (worn.outfit) worn.top = worn.bottom = null;
  else { worn.top = worn.top || meta.top.default; worn.bottom = worn.bottom || meta.bottom.default; }
  for (const cat of WEAR)
    for (const [item, obj] of Object.entries(meta[cat].items))
      if (byName[obj]) byName[obj].visible = item === worn[cat];
  const bits = HIDE.map(cat => worn[cat] ? meta.body.hide_bits[cat].indexOf(worn[cat]) : -1);
  const all = npc.meshes;
  for (const k of Object.values(meta.face.items)) setMorph(all, k, 0);
  setMorph(all, meta.face.items[worn.face], 1);
  for (const k of Object.values(meta.hat.hair_morph || {})) setMorph(all, k, 0);
  if (worn.hat && meta.hat.hair_morph) setMorph(all, meta.hat.hair_morph[worn.hat], 1);
  const long = meta.shoes.tuck_with.includes(worn.outfit) || meta.shoes.tuck_with.includes(worn.bottom);
  setMorph(all, meta.shoes.tuck_morph || 'tuck', long ? 1 : 0);
  // body: skin-tone material shared by every NPC of that tone, triangles under the clothes removed
  const t = npc.template, skin = t.skinMats[worn.skin] || t.skinMats[meta.skin.default];
  for (const name of meta.body.meshes) for (const m of meshesOf(byName[name])) {
    if (!npc.bodySrc.has(m)) npc.bodySrc.set(m, m.geometry);
    m.geometry = trimmedBody(t, npc.bodySrc.get(m), bits);
    m.material = skin;
  }
  // hair colour multiplies the grey hair texture: one tinted material per item and colour, shared
  const col = meta.hair_colors[worn.hair_color] ? worn.hair_color : 'Black', rgb = meta.hair_colors[col];
  for (const cat of ['hair', 'brows']) for (const m of meshesOf(byName[meta[cat].items[worn[cat]]])) {
    if (!npc.baseMat.has(m)) npc.baseMat.set(m, m.material);
    const base = npc.baseMat.get(m), key = base.uuid + '|' + col;
    let tm = t.tints.get(key);
    if (!tm) { tm = base.clone(); tm.color.setRGB(rgb[0], rgb[1], rgb[2]); t.tints.set(key, tm); }
    m.material = tm;
  }
  npc.look = worn;
}

// ---------------------------------------------------------------- one NPC
let hitGeo = null, hitMat = null;
class NPC {
  constructor(lib, sex, look, role, scale) {
    const t = lib.templates[sex];
    this.lib = lib; this.template = t; this.sex = sex; this.meta = t.meta; this.role = role;
    this.R = ROLES[role] || ROLES.casual;
    this.root = cloneCharacter(t.scene);
    this.root.scale.setScalar(scale); this.scale = scale;
    this.root.userData.npc = this;
    this.byName = {}; this.meshes = []; this.bodySrc = new Map(); this.baseMat = new Map();
    this.root.traverse(o => { if (o.name) this.byName[o.name] = o; if (o.isMesh) this.meshes.push(o); });
    dress(this, look);
    this.mixer = new T.AnimationMixer(this.root); this.acts = {};
    for (const c of t.animations) this.acts[c.name] = this.mixer.clipAction(c);
    this.clipSpeed = {Walk: SPEED[sex].Walk * scale, Run: SPEED[sex].Run * scale};
    this.walkSpeed = this.clipSpeed.Walk * (this.R.speed || 1);
    this.runSpeed = this.clipSpeed.Run;
    // invisible capsule for clicking (the raycaster skips skinned-mesh maths this way)
    if (!hitGeo) { hitGeo = new T.CylinderGeometry(0.28, 0.28, 1.75, 8); hitGeo.translate(0, 0.875, 0); hitMat = new T.MeshBasicMaterial({visible: false}); }
    this.hit = new T.Mesh(hitGeo, hitMat); this.hit.userData.npc = this; this.root.add(this.hit);
    this.yaw = 0; this.state = 'idle'; this.timer = 0; this.path = []; this.cooldown = 5 + Math.random() * 10;
    this.ai = true; this.crowd = null; this.partner = null; this.chat = null; this.mixDt = 0;
    this.play('Idle', 0, 1, true);
  }
  get position() { return this.root.position; }
  describe() {
    const l = this.look, items = l.outfit ? [nice(l.outfit)] : [nice(l.top), nice(l.bottom)];
    return {role: this.role, sex: this.sex, height: +(this.scale * (this.sex === 'male' ? 1.75 : 1.66)).toFixed(2),
      clothes: items, shoes: nice(l.shoes), hat: l.hat ? nice(l.hat) : null, hair: l.hair ? nice(l.hair) : 'Bald',
      hair_color: l.hair_color, skin: l.skin, face: l.face, eyes: nice(l.eyes), look: {...l}};
  }
  play(name, fade = 0.3, ts = 1, randomStart = false) {
    const a = this.acts[name]; if (!a) return;
    a.timeScale = ts;
    if (this.cur === a) return;
    a.reset(); a.timeScale = ts; a.setEffectiveWeight(1);
    if (randomStart) a.time = Math.random() * a.getClip().duration;
    a.play();
    if (this.cur) { if (fade > 0) a.crossFadeFrom(this.cur, fade, false); else this.cur.stop(); }
    this.cur = a; this.curName = name;
  }
  // ---- orders
  goTo(x, z, o = {}) {
    this.leaveChat();
    this.running = !!o.run; this.then = o.then || null; this.ai = o.ai !== undefined ? o.ai : false;
    this.path = plan(this.crowd, this.root.position.x, this.root.position.z, x, z);
    [this.tx, this.tz] = this.path.shift();
    this.state = 'move'; this.progress = {d: 1e9, t: 0};
    this.play(this.running ? 'Run' : 'Walk', 0.3, 1, true);
  }
  stop(anim = 'Idle') { this.leaveChat(); this.state = 'idle'; this.ai = false; this.play(anim); }
  wander() {
    const cr = this.crowd; if (!cr) { this.state = 'idle'; this.play('Idle'); return; }
    const p = this.root.position, far = this.R.far || 3.5;
    let q = null;
    for (let i = 0; i < 12 && !q; i++) { const c = cr.randomPoint(); if (Math.hypot(c[0] - p.x, c[1] - p.z) >= far) q = c; }
    q = q || cr.randomPoint();
    this.goTo(q[0], q[1], {run: !!this.R.run, ai: true});
  }
  pause() {
    this.state = 'pause'; this.timer = 2.5 + Math.random() * 5; this.askT = 0.8 + Math.random();
    this.play(Math.random() < 0.4 ? 'LookAround' : 'Idle', 0.35, 1, false);
    this.wantsChat = this.cooldown <= 0 && Math.random() < (this.R.social || 0);
  }
  // someone standing around, or strolling by, within a few metres; people already standing are preferred
  findPartner() {
    const cr = this.crowd, p = this.root.position; let best = null, bd = 1e9;
    for (const o of cr.npcs) {
      if (o === this || !o.ai || o.cooldown > 0 || !(o.R.social > 0) || o.running) continue;
      if (o.state !== 'pause' && o.state !== 'move') continue;
      const d = o.root.position.distanceTo(p), score = d + (o.state === 'move' ? 2.5 : 0);
      if (d < 8 && score < bd) { bd = score; best = o; }
    }
    if (!best) return false;
    this.partner = best; best.partner = this;
    best.state = 'wait'; best.timer = 14; best.play('Idle', 0.35);
    this.state = 'approach'; this.gap = 1.05 + Math.random() * 0.25; this.running = false; this.path = []; this.progress = {d: 1e9, t: 0};
    this.play('Walk', 0.3, 1, true);
    return true;
  }
  startChat() {
    const b = this.partner;
    if (!b || b.partner !== this) return this.wander();
    const pair = {a: this, b, time: 0, len: 9 + Math.random() * 9, speaker: b, next: 2.2 + Math.random() * 2, wave: Math.random() < 0.7};
    this.chat = b.chat = pair; this.state = b.state = 'chat';
  }
  leaveChat() {
    const o = this.partner; if (!o && !this.chat) return;
    this.partner = null; this.chat = null; this.cooldown = 15 + Math.random() * 20;
    if (o && o.partner === this) { o.partner = null; o.chat = null; o.cooldown = 15 + Math.random() * 20; if (o.ai) o.wander(); else o.stop(); }
  }
  arrive() {
    if (this.path.length) { [this.tx, this.tz] = this.path.shift(); return; }
    if (this.state === 'approach') return this.startChat();
    if (!this.ai) { this.state = 'idle'; this.play('Idle'); const f = this.then; this.then = null; if (f) f(this); return; }
    if (Math.random() < (this.R.pause || 0.5)) this.pause(); else this.wander();
  }
  // ---- per frame
  update(dt) {
    this.think(dt);
    this.mixer.update(dt);
  }
  think(dt) {
    const p = this.root.position, cr = this.crowd;
    this.timer -= dt; this.cooldown -= dt;
    switch (this.state) {
      case 'move': case 'approach': {
        if (this.state === 'approach') {
          const b = this.partner;
          if (!b || b.partner !== this || b.state !== 'wait') { this.partner = null; this.wander(); break; }
          const q = b.root.position; let dx = p.x - q.x, dz = p.z - q.z; const d = Math.hypot(dx, dz) || 1;
          this.tx = q.x + dx / d * this.gap; this.tz = q.z + dz / d * this.gap;
        }
        const dx = this.tx - p.x, dz = this.tz - p.z, d = Math.hypot(dx, dz);
        if (d < (this.running ? 0.7 : 0.3)) { this.arrive(); break; }
        // give up on a target that isn't getting closer (someone is standing on it)
        this.progress.t += dt;
        if (d < this.progress.d - 0.4) this.progress = {d, t: 0};
        else if (this.progress.t > 5) { if (this.state === 'approach') this.leaveChat(); if (this.ai) this.wander(); else this.arrive(); break; }
        let vx = dx / d, vz = dz / d, slow = 1;
        const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
        if (cr) {
          for (const o of cr.npcs) {
            if (o === this || o === this.partner) continue;
            const q = o.root.position, ox = p.x - q.x, oz = p.z - q.z, dd = ox * ox + oz * oz;
            if (dd > 2.6 || dd < 1e-6) continue;
            const dl = Math.sqrt(dd);
            if (dl < 0.95) { const w = (0.95 - dl) / dl * 2.2; vx += ox * w; vz += oz * w; }
            // someone ahead: both keep to their right and slip past
            if (-(ox * fx + oz * fz) / dl > 0.6) { vx += -fz * 0.7; vz += fx * 0.7; slow = Math.min(slow, Math.max(0.15, (dl - 0.45) / 0.6)); }
          }
          for (const ob of cr.obstacles) {
            const ox = p.x - ob.x, oz = p.z - ob.z, dl = Math.hypot(ox, oz), R = ob.r + 0.55;
            if (dl < R && dl > 1e-6) { const w = (R - dl) / dl * 3; vx += ox * w; vz += oz * w; }
          }
        }
        const want = Math.atan2(vx, vz);
        this.yaw = turnTo(this.yaw, want, (this.running ? 4.5 : 3.2) * dt);
        const k = Math.max(0.2, Math.cos(Math.min(Math.abs(angDiff(want, this.yaw)), 1.4)));
        let sp = (this.running ? this.runSpeed : this.walkSpeed) * k * slow;
        if (!this.running && this.state === 'approach') sp *= Math.min(1, 0.45 + d);   // ease in to a stop
        p.x += Math.sin(this.yaw) * sp * dt; p.z += Math.cos(this.yaw) * sp * dt;
        const clip = this.running ? 'Run' : 'Walk';
        this.play(clip, 0.3, Math.max(0.45, Math.min(1.25, sp / this.clipSpeed[clip])));
        break;
      }
      case 'pause':
        if (this.wantsChat && (this.askT -= dt) <= 0) { this.askT = 1.2; if (this.findPartner()) { this.wantsChat = false; break; } }
        if (this.timer <= 0) this.wander();
        break;
      case 'wait': {
        const b = this.partner;
        if (!b || b.partner !== this) { this.partner = null; this.wander(); break; }
        const q = b.root.position;
        this.yaw = turnTo(this.yaw, Math.atan2(q.x - p.x, q.z - p.z), 2.5 * dt);
        if (this.timer <= 0) { this.leaveChat(); this.wander(); }
        break;
      }
      case 'chat': {
        const c = this.chat, b = this.partner;
        if (!c || !b) { this.wander(); break; }
        const q = b.root.position;
        this.yaw = turnTo(this.yaw, Math.atan2(q.x - p.x, q.z - p.z), 2.5 * dt);
        if (this === c.a) {
          c.time += dt;
          if (c.time > c.len) { const a = c.a, bb = c.b; a.leaveChat(); a.wander(); if (bb.state === 'chat') bb.wander(); break; }
          if (c.time > c.next) { c.speaker = c.speaker === c.a ? c.b : c.a; c.next = c.time + 2.5 + Math.random() * 3.5; }
        }
        if (c.wave && this === c.a && c.time < 2.0) this.play('Wave', 0.3);
        else this.play(c.speaker === this ? 'Talk' : 'Idle', 0.4);
        break;
      }
    }
    this.root.rotation.y = this.yaw;
  }
  dispose() {
    this.leaveChat();
    if (this.root.parent) this.root.parent.remove(this.root);
    this.mixer.stopAllAction(); this.mixer.uncacheRoot(this.root);
    const s = new Set(); this.root.traverse(o => { if (o.isSkinnedMesh) s.add(o.skeleton); });
    for (const k of s) k.dispose();
  }
}

function create(lib, o = {}) {
  const rand = o.seed !== undefined ? mulberry32(o.seed) : Math.random;
  const sex = o.sex || (lib.templates.female && lib.templates.male ? (rand() < (o.female ?? DEFAULTS.female) ? 'female' : 'male') : lib.sexes[0]);
  const role = o.role || pickW(rand, o.roles || Object.fromEntries(Object.entries(ROLES).map(([k, r]) => [k, r.weight])));
  const look = o.look || makeLook(lib, sex, role, rand, o);
  const scale = o.scale || (sex === 'male' ? 0.95 + rand() * 0.09 : 0.95 + rand() * 0.08) * (role === 'elder' ? 0.98 : 1);
  return new NPC(lib, sex, look, role, scale);
}

// a straight line, or one detour point beside a round obstacle in the way
function plan(cr, x0, z0, x1, z1) {
  const path = [];
  if (cr) {
    const dx = x1 - x0, dz = z1 - z0, L2 = dx * dx + dz * dz || 1;
    for (const ob of cr.obstacles) {
      const t = ((ob.x - x0) * dx + (ob.z - z0) * dz) / L2;
      if (t <= 0 || t >= 1) continue;
      const cx = x0 + dx * t, cz = z0 + dz * t, d = Math.hypot(cx - ob.x, cz - ob.z), R = ob.r + 0.8;
      if (d >= R) continue;
      let nx = cx - ob.x, nz = cz - ob.z, nl = Math.hypot(nx, nz);
      if (nl < 1e-3) { nx = -dz; nz = dx; nl = Math.hypot(nx, nz); }
      path.push([ob.x + nx / nl * (R + 0.5), ob.z + nz / nl * (R + 0.5)]);
      break;
    }
  }
  path.push([x1, z1]);
  return path;
}

// ---------------------------------------------------------------- crowds
function makeCrowd(lib, o = {}) {
  const area = o.area || {x: 0, z: 0, radius: 12};
  const crowd = {lib, npcs: [], hits: [], area, obstacles: o.obstacles || [], walkable: o.walkable || null,
                 scene: o.scene || null, frame: 0, options: o};
  const inside = (x, z) => {
    for (const ob of crowd.obstacles) if (Math.hypot(x - ob.x, z - ob.z) < ob.r + 0.7) return false;
    return crowd.walkable ? crowd.walkable(x, z) : true;
  };
  crowd.randomPoint = () => {
    for (let i = 0; i < 40; i++) {
      let x, z;
      if (area.radius) { const a = Math.random() * Math.PI * 2, r = area.radius * Math.sqrt(Math.random()); x = area.x + Math.sin(a) * r; z = area.z + Math.cos(a) * r; }
      else { x = area.minX + Math.random() * (area.maxX - area.minX); z = area.minZ + Math.random() * (area.maxZ - area.minZ); }
      if (inside(x, z)) return [x, z];
    }
    return [area.x || 0, area.z || 0];
  };
  crowd.add = (npc, x, z) => {
    if (x === undefined) [x, z] = crowd.randomPoint();
    npc.root.position.set(x, 0, z); npc.yaw = Math.random() * Math.PI * 2; npc.root.rotation.y = npc.yaw;
    npc.crowd = crowd; crowd.npcs.push(npc); crowd.hits.push(npc.hit);
    if (crowd.scene) crowd.scene.add(npc.root);
    if (npc.ai) { if (Math.random() < 0.5) npc.pause(); else npc.wander(); }
    return npc;
  };
  crowd.spawn = (n, opts = {}) => { const out = []; for (let i = 0; i < n; i++) out.push(crowd.add(lib.create({...o, ...opts, seed: undefined}))); return out; };
  crowd.remove = npc => {
    const i = crowd.npcs.indexOf(npc); if (i < 0) return;
    crowd.npcs.splice(i, 1); crowd.hits.splice(crowd.hits.indexOf(npc.hit), 1); npc.dispose(); npc.crowd = null;
  };
  crowd.clear = () => { while (crowd.npcs.length) crowd.remove(crowd.npcs[crowd.npcs.length - 1]); };
  // camera (optional): far NPCs animate at a lower rate
  crowd.update = (dt, camera) => {
    dt = Math.min(dt, 0.1); crowd.frame++;
    for (const n of crowd.npcs) n.think(dt);
    const ns = crowd.npcs, MIN = 0.55;
    for (let i = 0; i < ns.length; i++) for (let j = i + 1; j < ns.length; j++) {
      const a = ns[i].root.position, b = ns[j].root.position, dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
      if (d >= MIN || d < 1e-6) continue;
      const push = (MIN - d) / 2 / d; a.x -= dx * push; a.z -= dz * push; b.x += dx * push; b.z += dz * push;
    }
    const cp = camera && camera.position;
    for (let i = 0; i < crowd.npcs.length; i++) {
      const n = crowd.npcs[i]; n.mixDt += dt;
      const d = cp ? cp.distanceTo(n.root.position) : 0, every = d > 40 ? 4 : d > 22 ? 2 : 1;
      if ((crowd.frame + i) % every === 0) { n.mixer.update(n.mixDt); n.mixDt = 0; }
    }
  };
  if (o.count) crowd.spawn(o.count);
  return crowd;
}

window.NPC = {load, ROLES, NAMES, DEFAULTS, SPEED, nice, version: 1};
})();

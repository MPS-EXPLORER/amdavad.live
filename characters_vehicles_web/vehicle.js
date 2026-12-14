/* vehicle.js: drivable vehicles, NPC traffic and a walk / drive player for the MPFB characters (npc.js).
   Needs three.js r147 as the global THREE, GLTFLoader, and npc.js (window.NPC).

   const people = await NPC.load({female: 'mpfb_female.glb', male: 'mpfb_male.glb'});
   const cars = await VEH.load(['auto', 'taxi', 'scooter']);          // vehicle_<key>.glb next to the page
   const world = cars.world({scene, people, crowd, colliders: [{x, z, r}, {x, z, hx, hz, rot}]});
   const route = world.route([[x, z], ...], {speed: 12, merges: [...]});   // closed loop, keep-left lane centre
   const v = world.spawn('auto', {route, s: 40, driver: true, passengers: 2});
   world.spawn('scooter', {x: 3, z: 8, yaw: 0});                    // parked, nobody on it
   const player = world.player({camera, dom: renderer.domElement, sex: 'male', x: 0, z: 5});
   // every frame:  world.update(dt, camera)

   Vehicles face +Z with the origin on the ground between the axles; +X is the vehicle's left.
   People sit with the seated clips (Sit / Drive / Ride / Pedal); two-bone IK pulls their hands onto the grips,
   handlebar or steering wheel and their feet onto the floor, footboard or pedals, so a scooter rider's hands
   turn with the handlebar and a cyclist's feet go round with the cranks.
   Traffic keeps left (India), steers by pure pursuit, slows for bends, keeps a gap to whatever is on the path
   ahead (vehicles, people, the player) and gives way where it joins a ring. */
(function () {
'use strict';
const T = THREE;
const V3 = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const angDiff = (a, b) => { let d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };

/* ---------------------------------------------------------------- vehicle definitions
   Units are metres in the vehicle's own frame.
   seat.pos: the seat surface right under the sitter's pelvis.
   yaw: which way the sitter faces (0 = forward, PI/2 = towards +X).
   grips: 'wheel' puts the hands at ten-to-two on the steering wheel. 'steer' puts them on gripL / gripR, which turn with the handlebar.
   feet: {floor: y, fwd, w} puts the ankles on a floor at height y, fwd metres ahead of the pelvis and w to each side.
     {pedals: true} puts them on the cranks instead.
   interior: parts the source model lacks (cabin floor, seats, dashboard, steering wheel, handlebar). */
const DEFS = {
  taxi: {name: 'Hatchback taxi', kind: 'car', vmax: 24, accel: 3.4, brake: 8, steer: 0.62, mass: 1.0, engine: [36, 5.5],
    paint: ['#eeeeea', '#b3222c', '#c6cad0', '#24497e', '#e6b21e', '#2b2d30', '#2f6b48'],
    seats: [
      {pose: 'Drive', pos: [-0.33, 0.35, -0.04], driver: true, grips: 'wheel', feet: {floor: 0.30, fwd: 0.68, w: 0.1}},
      {pose: 'Sit', pos: [0.33, 0.35, -0.04], feet: {floor: 0.30, fwd: 0.5, w: 0.1}},
      {pose: 'Sit', pos: [-0.32, 0.37, -0.90], feet: {floor: 0.30, fwd: 0.48, w: 0.1}},
      {pose: 'Sit', pos: [0.32, 0.37, -0.90], feet: {floor: 0.30, fwd: 0.48, w: 0.1}}],
    door: [-1.2, -0.1],
    interior: {floor: [0.68, 0.30, -1.3, 0.9], seats: [[-0.33, 0.37, -0.04, 0.46], [0.33, 0.37, -0.04, 0.46], [0, 0.39, -0.90, 1.2]],
               dash: [0, 0.76, 0.72, 1.36, 0.22, 0.30], wheel: {c: [-0.33, 0.84, 0.42], axis: [0, 0.55, -0.835], r: 0.175}}},
  suv: {name: '4x4 SUV', kind: 'car', vmax: 28, accel: 4.0, brake: 8.5, steer: 0.6, mass: 1.6, engine: [32, 5],
    paint: ['#eeeeee', '#1d1f22', '#7d1d22', '#4a5a3c', '#9aa1a8', '#1e3d6b'],
    // the model's cabin is low for real people: sit them 20 cm into the cushions so heads clear the roof
    seats: [
      {pose: 'Drive', pos: [-0.41, 0.70, 0.10], driver: true, grips: 'wheel', feet: {floor: 0.64, fwd: 0.72, w: 0.1}},
      {pose: 'Sit', pos: [0.41, 0.70, 0.10], feet: {floor: 0.64, fwd: 0.5, w: 0.1}},
      {pose: 'Sit', pos: [-0.42, 0.68, -0.80], feet: {floor: 0.64, fwd: 0.48, w: 0.1}},
      {pose: 'Sit', pos: [0.42, 0.68, -0.80], feet: {floor: 0.64, fwd: 0.48, w: 0.1}}],
    door: [-1.4, 0.1]},
  bus: {name: 'City bus', kind: 'car', vmax: 15, accel: 1.6, brake: 6, steer: 0.66, mass: 6.0, engine: [24, 3.5],
    paint: ['#3f8f3a', '#b52a26', '#2a5aa8', '#d9902a'],
    seats: [{pose: 'Drive', pos: [-0.72, 1.38, 2.45], driver: true, grips: 'wheel', feet: {floor: 0.97, fwd: 0.66, w: 0.1}}],
    rows: {x: [-0.94, -0.46, 0.46, 0.94], z: [1.7, 0.9, 0.1, -0.7, -1.5, -2.3, -3.1, -3.9], y: 1.38, floor: 0.97},
    door: [1.9, 2.4],
    interior: {floor: [1.2, 0.97, -4.9, 3.4], seats: [[-0.72, 1.38, 2.45, 0.5]], rows: true,
               dash: [-0.3, 1.5, 3.25, 2.2, 0.24, 0.3], wheel: {c: [-0.72, 1.78, 2.98], axis: [0, 0.82, -0.57], r: 0.24}}},
  auto: {name: 'Auto-rickshaw', kind: 'trike', vmax: 13, accel: 2.2, brake: 6, steer: 0.7, mass: 0.5, engine: [27, 7],
    paint: ['#1f6e32', '#e2b21c', '#2a2a2a', '#1d5a8c'],
    seats: [
      {pose: 'Ride', pos: [0, 0.72, 0.16], driver: true, grips: 'steer', gripL: [0.437, 0.925, 0.75], gripR: [-0.448, 0.925, 0.75],
       feet: {floor: 0.32, fwd: 0.42, w: 0.11}},
      {pose: 'Sit', pos: [-0.33, 0.70, -0.72], feet: {floor: 0.32, fwd: 0.46, w: 0.09}},
      {pose: 'Sit', pos: [0, 0.70, -0.72], feet: {floor: 0.32, fwd: 0.46, w: 0.09}},
      {pose: 'Sit', pos: [0.33, 0.70, -0.72], feet: {floor: 0.32, fwd: 0.46, w: 0.09}}],
    door: [-1.0, -0.2]},
  tempo: {name: 'Tempo three-wheeler', kind: 'trike', vmax: 12, accel: 1.8, brake: 5.5, steer: 0.65, mass: 0.9, engine: [25, 6],
    paint: ['#2f8f3f', '#2464a8', '#c7472e'],
    seats: [
      {pose: 'Ride', pos: [0, 0.58, 0.10], driver: true, grips: 'steer', gripL: [0.23, 1.0, 0.45], gripR: [-0.23, 1.0, 0.45],
       feet: {floor: 0.55, fwd: 0.42, w: 0.11}},
      {pose: 'Sit', pos: [-0.50, 0.92, -0.55], yaw: Math.PI / 2, feet: {floor: 0.55, fwd: 0.42, w: 0.1}},
      {pose: 'Sit', pos: [0.50, 0.92, -0.90], yaw: -Math.PI / 2, feet: {floor: 0.55, fwd: 0.42, w: 0.1}},
      {pose: 'Sit', pos: [-0.50, 0.92, -1.30], yaw: Math.PI / 2, feet: {floor: 0.55, fwd: 0.42, w: 0.1}},
      {pose: 'Sit', pos: [0.50, 0.92, -1.55], yaw: -Math.PI / 2, feet: {floor: 0.55, fwd: 0.42, w: 0.1}}],
    door: [-1.0, 0.1],
    interior: {handlebar: {c: [0, 1.0, 0.45], w: 0.27, tilt: 0.45}}},
  scooter: {name: 'Scooter', kind: 'bike', vmax: 17, accel: 3.0, brake: 7, steer: 0.6, mass: 0.15, engine: [48, 8],
    paint: ['#8cc0d4', '#c8332e', '#f2efe6', '#2c2c30', '#e9c23b', '#5d9b5a'],
    seats: [
      {pose: 'Ride', pos: [0, 0.88, -0.22], driver: true, grips: 'steer', gripL: [0.38, 1.18, 0.29], gripR: [-0.38, 1.18, 0.29],
       feet: {floor: 0.29, fwd: 0.38, w: 0.1}},
      {pose: 'Sit', pos: [0, 0.90, -0.52], feet: {floor: 0.30, fwd: 0.26, w: 0.2}}],
    door: [0.8, -0.2]},
  bicycle: {name: 'Vintage bicycle', kind: 'bike', vmax: 7, accel: 1.4, brake: 4, steer: 0.6, mass: 0.08, engine: null,
    paint: null,
    seats: [{pose: 'Pedal', pos: [0, 0.92, -0.04], driver: true, grips: 'steer', gripL: [0.40, 1.01, 0.30], gripR: [-0.40, 1.01, 0.30],
             feet: {pedals: true}}],
    door: [0.75, -0.1]},
  // ---------------------------------------------------------------- famous cars: left-hand drive, so the driver sits on +X.
  // Seats fitted for the tallest NPC (scale 1.04 with hair): heads clear the roof lining by 2.5 cm and drivers' wrists
  // reach the rim; low roofs mean sitting down into the cushions (pos.y below the cushion top) more than leaning back.
  chiron: {name: 'Bugatti Chiron', kind: 'car', vmax: 58, accel: 9.5, brake: 11, steer: 0.55, mass: 2.0, engine: [30, 2.2],
    wrist: 0.08, gloss: 0.28,
    paint: ['#3aa6dd', '#c8102e', '#e8e8e8', '#f2b600', '#0f3d8a', '#5b6066'],
    seats: [
      {pose: 'Drive', pos: [0.42, 0.17, 0.3], recline: 0.06, driver: true, grips: 'wheel', feet: {floor: 0.17, fwd: 0.62, w: 0.11}},
      {pose: 'Sit', pos: [-0.42, 0.17, 0.1], recline: 0.06, feet: {floor: 0.17, fwd: 0.75, w: 0.11}}],
    door: [1.35, 0.1],
    steeringWheel: {pos: [0.43, 0.825, 0.66], axis: [0, 0.45, -0.893], r: 0.18}},
  aventador: {name: 'Lamborghini Aventador', kind: 'car', vmax: 55, accel: 9, brake: 11, steer: 0.55, mass: 1.7, engine: [28, 2.4],
    wrist: 0.08, gloss: 0.28,
    paint: ['#7fbf2a', '#f2a900', '#d22d1e', '#1c1c1e', '#e9e9e9', '#2a5fb0'],
    seats: [
      {pose: 'Drive', pos: [0.4, 0.17, 0.18], recline: 0.1, driver: true, grips: 'wheel', feet: {floor: 0.20, fwd: 0.65, w: 0.11}},
      {pose: 'Sit', pos: [-0.4, 0.15, 0.055], recline: 0.06, feet: {floor: 0.20, fwd: 0.72, w: 0.11}}],
    door: [1.35, 0.1],
    interior: {wheel: {c: [0.40, 0.70, 0.55], axis: [0, 0.45, -0.893], r: 0.17}}},
  ferrari: {name: 'Ferrari 458 Italia', kind: 'car', vmax: 52, accel: 8.5, brake: 11, steer: 0.56, mass: 1.5, engine: [34, 2.6],
    wrist: 0.08, gloss: 0.28,
    paint: ['#d0141d', '#f6c500', '#ececec', '#1b1b1d', '#1f3c88', '#9aa0a6'],
    seats: [
      {pose: 'Drive', pos: [0.36, 0.26, 0.17], recline: 0.06, driver: true, grips: 'wheel', feet: {floor: 0.36, fwd: 0.58, w: 0.11}},
      {pose: 'Sit', pos: [-0.36, 0.24, -0.005], recline: 0.06, feet: {floor: 0.36, fwd: 0.7, w: 0.11}}],
    door: [1.3, 0.0]},
  porsche: {name: 'Porsche 911 GT3', kind: 'car', vmax: 50, accel: 8, brake: 11.5, steer: 0.57, mass: 1.4, engine: [38, 2.8],
    wrist: 0.08, gloss: 0.28,
    paint: ['#eeeeee', '#c4161c', '#f2c200', '#1f3f7a', '#a8acb0', '#1c1c1e'],
    seats: [
      {pose: 'Drive', pos: [0.445, 0.3, -0.225], recline: 0.06, driver: true, grips: 'wheel', feet: {floor: 0.16, fwd: 0.785, w: 0.11}},
      {pose: 'Sit', pos: [-0.43, 0.3, -0.225], recline: 0.06, feet: {floor: 0.16, fwd: 0.725, w: 0.11}}],
    door: [1.3, -0.1]},
  mustang: {name: '1968 Ford Mustang GT', kind: 'car', vmax: 40, accel: 5.5, brake: 8, steer: 0.6, mass: 1.5, engine: [26, 2.6],
    wrist: 0.08, gloss: 0.28,
    paint: ['#34452f', '#b3121b', '#1b1d22', '#e9e4d6', '#2b4f8c', '#c9a227'],
    seats: [
      {pose: 'Drive', pos: [0.41, 0.3, -0.15], recline: 0.06, driver: true, grips: 'wheel', feet: {floor: 0.29, fwd: 0.72, w: 0.11}},
      {pose: 'Sit', pos: [-0.41, 0.28, -0.15], recline: 0.06, feet: {floor: 0.29, fwd: 0.62, w: 0.11}},
      {pose: 'Sit', pos: [0.36, 0.26, -0.85], recline: 0.06, feet: {floor: 0.28, fwd: 0.43, w: 0.1}},
      {pose: 'Sit', pos: [-0.36, 0.26, -0.85], recline: 0.06, feet: {floor: 0.28, fwd: 0.43, w: 0.1}}],
    door: [1.2, -0.2]},
  bmw: {name: 'BMW M4', kind: 'car', vmax: 48, accel: 7.5, brake: 10.5, steer: 0.57, mass: 1.6, engine: [32, 2.8],
    wrist: 0.08, gloss: 0.28,
    paint: ['#f2f2f2', '#1e5bb8', '#d9b300', '#1c1c1e', '#8a8f96', '#b01e23'],
    seats: [
      {pose: 'Drive', pos: [0.4, 0.25, 0.1], recline: 0.1, driver: true, grips: 'wheel', feet: {floor: 0.16, fwd: 0.65, w: 0.11}},
      {pose: 'Sit', pos: [-0.4, 0.29, 0], recline: 0.34, feet: {floor: 0.16, fwd: 0.68, w: 0.11}},
      {pose: 'Sit', pos: [0.36, 0.25, -0.78], recline: 0.06, feet: {floor: 0.17, fwd: 0.4, w: 0.1}},
      {pose: 'Sit', pos: [-0.36, 0.25, -0.805], recline: 0.06, feet: {floor: 0.17, fwd: 0.425, w: 0.1}}],
    door: [1.2, -0.1],
    interior: {wheel: {c: [0.40, 0.80, 0.48], axis: [0, 0.5, -0.866], r: 0.18}}},
  audi: {name: 'Audi R8', kind: 'car', vmax: 50, accel: 8, brake: 11, steer: 0.56, mass: 1.6, engine: [30, 2.6],
    wrist: 0.08, gloss: 0.28,
    paint: ['#f0f0f0', '#b31b1b', '#1c1c1e', '#3d5a80', '#9aa0a6', '#e3b505'],
    seats: [
      {pose: 'Drive', pos: [0.38, 0.28, 0.125], recline: 0.06, driver: true, grips: 'wheel', feet: {floor: 0.16, fwd: 0.655, w: 0.11}},
      {pose: 'Sit', pos: [-0.38, 0.26, 0], recline: 0.06, feet: {floor: 0.16, fwd: 0.72, w: 0.11}}],
    door: [1.3, 0.0],
    // the source is a bare shell: cabin floor, bucket seats, dash, wheel and the wall to the engine bay
    interior: {floor: [0.78, 0.16, -0.7, 1.05], seats: [[0.38, 0.28, 0.125, 0.5, 0.06], [-0.38, 0.26, 0.0, 0.5, 0.06]],
               dash: [0, 0.70, 0.88, 1.5, 0.24, 0.36], boxes: [[0, 0.62, -0.62, 1.56, 0.92, 0.05], [0, 0.32, 0.25, 0.24, 0.3, 1.0]],
               wheel: {c: [0.38, 0.78, 0.52], axis: [0, 0.5, -0.866], r: 0.18}}},
};

/* ---------------------------------------------------------------- loading */
function loadOne(key, url, opts = {}) {
  return new Promise((res, rej) => new T.GLTFLoader().load(url, gl => {
    const root = gl.scene.children.find(o => o.userData && o.userData.veh) ||
                 gl.scene.children.find(o => /^vehicle_/.test(o.name)) || gl.scene;
    let meta = root.userData.veh; meta = typeof meta === 'string' ? JSON.parse(meta) : (meta || {});
    if (!meta.wheels) meta = Object.assign(metaFromNodes(root), meta);
    res(prepTemplate(key, root, meta, opts));
  }, e => opts.onProgress && opts.onProgress(key, e.loaded, e.total), rej));
}

// A plain File > Export > glTF from Blender leaves out custom properties (the "veh" extras), so measure the same
// numbers from the model: wheel_<slot> pivots and their tyre radius, the steering_wheel pivot, its axis (local +Y)
// and rim radius, and the overall size.
function metaFromNodes(root) {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert(), meta = {wheels: {}}, local = new T.Matrix4(), p = V3();
  const boxIn = (frame, obj) => {     // bounding box of obj's meshes in frame's local space
    const b = new T.Box3(), fi = frame.matrixWorld.clone().invert();
    obj.traverse(o => {
      if (!o.isMesh) return;
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      b.union(o.geometry.boundingBox.clone().applyMatrix4(local.multiplyMatrices(fi, o.matrixWorld)));
    });
    return b;
  };
  root.traverse(o => {
    const m = /^wheel_([A-Z]+)$/.exec(o.name); if (!m) return;
    const b = boxIn(root, o.getObjectByName('spin_' + m[1]) || o);
    meta.wheels[m[1]] = {pos: o.getWorldPosition(V3()).applyMatrix4(inv).toArray(), r: +(Math.max(b.max.y - b.min.y, b.max.z - b.min.z) / 2).toFixed(4)};
  });
  const sw = root.getObjectByName('steering_wheel');
  if (sw) {
    const q = new T.Quaternion();
    new T.Matrix4().multiplyMatrices(inv, sw.matrixWorld).decompose(V3(), q, V3());
    const b = boxIn(sw, sw);
    meta.steering_wheel = {pos: sw.getWorldPosition(p).applyMatrix4(inv).toArray(), axis: V3(0, 1, 0).applyQuaternion(q).toArray(),
                           r: +(Math.max(b.max.x - b.min.x, b.max.z - b.min.z) / 2).toFixed(4)};
  }
  const b = boxIn(root, root);
  meta.size = b.getSize(V3()).toArray(); meta.bbox = {min: b.min.toArray(), max: b.max.toArray()};
  return meta;
}

async function load(keys = Object.keys(DEFS), opts = {}) {
  const base = opts.base || '';
  const list = Array.isArray(keys) ? keys.map(k => [k, base + 'vehicle_' + k + '.glb']) : Object.entries(keys);
  const ts = await Promise.all(list.map(([k, u]) => loadOne(k, u, opts)));
  const lib = {templates: {}, DEFS};
  ts.forEach(t => { lib.templates[t.key] = t; });
  lib.keys = ts.map(t => t.key);
  lib.world = (o = {}) => makeWorld(lib, o);
  return lib;
}

const MAT = {};
function stdMat(name, color, o = {}) {
  if (!MAT[name]) MAT[name] = new T.MeshStandardMaterial({name, color, roughness: o.rough ?? 0.6, metalness: o.metal ?? 0});
  return MAT[name];
}
function box(w, h, d, x, y, z, mat) { const m = new T.Mesh(new T.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; return m; }
// a seat: cushion with its top at y, the sitter's pelvis at z, and a slightly reclined backrest behind
function seatMesh(x, y, z, w, mat, recline) {
  const g = new T.Group();
  g.add(box(w, 0.12, 0.48, x, y - 0.06, z + 0.12, mat));
  if (recline === undefined) { const back = box(w, 0.6, 0.1, x, y + 0.3, z - 0.2, mat); back.rotation.x = -0.18; g.add(back); }
  else {
    // a bucket seat leaning back with its sitter: the backrest hinges at the rear of the cushion
    const a = recline + 0.08, back = box(w, 0.7, 0.1, x, y + 0.35 * Math.cos(a), z - 0.2 - 0.35 * Math.sin(a), mat);
    back.rotation.x = -a; g.add(back);
  }
  return g;
}

// opts.envMap: an environment texture (PMREM) for the vehicles' paint, chrome and glass to reflect
function prepTemplate(key, root, meta, opts = {}) {
  const def = DEFS[key] || {name: key, kind: meta.kind || 'car', seats: [], vmax: 15, accel: 3, brake: 6, steer: 0.6, mass: 1, door: [-1.2, 0]};
  root.position.set(0, 0, 0); root.rotation.set(0, 0, 0); root.scale.set(1, 1, 1); root.updateMatrixWorld(true);
  const byName = {}; root.traverse(o => { if (o.name) byName[o.name] = o; });
  root.traverse(o => {
    if (!o.isMesh) return;
    o.castShadow = true; o.receiveShadow = true;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (!m) continue;
      if (/^glass/i.test(m.name)) {
        m.transparent = true; m.opacity = 0.36; m.depthWrite = false; m.color.setRGB(0.07, 0.09, 0.1);
        m.roughness = 0.05; m.metalness = 0.2; o.castShadow = false;
      } else if (/^lamp_front/.test(m.name)) { m.emissive = new T.Color(0xfff3d6); m.emissiveIntensity = 0.35; }
      else if (/^lamp_rear/.test(m.name)) { m.emissive = new T.Color(0x8a0d0d); m.emissiveIntensity = 0.4; }
      else if (def.gloss && /^paint/.test(m.name)) m.roughness = Math.min(m.roughness, def.gloss);   // showroom paint
    }
  });
  // chassis: everything that pitches and rolls on the springs; the wheels stay outside it
  const chassis = new T.Group(); chassis.name = 'chassis';
  root.add(chassis);
  for (const n of ['body', 'steer', 'steering_wheel']) if (byName[n]) chassis.attach(byName[n]);
  // where the source's steering wheel object is not just the rim (column, stalks threw its axis off), re-pivot it
  // about the rim's real centre and axis so it turns true and the hands find the rim
  if (def.steeringWheel && byName.steering_wheel) {
    const sw = def.steeringWheel, mesh = byName.steering_wheel, piv = new T.Group();
    piv.name = 'steering_wheel'; mesh.name = 'steering_wheel_mesh';
    piv.position.set(...sw.pos); piv.quaternion.setFromUnitVectors(V3(0, 1, 0), V3(...sw.axis).normalize());
    chassis.add(piv); root.updateMatrixWorld(true); piv.attach(mesh);
    byName.steering_wheel = piv; meta.steering_wheel = {pos: sw.pos, axis: sw.axis, r: sw.r};
  }
  const wheelNames = Object.keys(byName).filter(n => /^wheel_/.test(n));
  // ---- interiors the source models lack
  const it = def.interior || {};
  const cloth = stdMat('veh_seat', 0x2a2522, {rough: 0.85}), plastic = stdMat('veh_plastic', 0x1c1c1e, {rough: 0.55});
  const metal = stdMat('veh_metal', 0x3a3b3e, {rough: 0.4, metal: 0.6});
  if (it.floor) { const [hw, y, z0, z1] = it.floor; chassis.add(box(hw * 2, 0.04, z1 - z0, 0, y - 0.02, (z0 + z1) / 2, plastic)); }
  for (const [x, y, z, w, rec] of it.seats || []) chassis.add(seatMesh(x, y, z, w, cloth, rec));
  if (it.rows && def.rows) for (const z of def.rows.z) for (const x of def.rows.x) chassis.add(seatMesh(x, def.rows.y, z, 0.42, cloth));
  if (it.dash) { const [x, y, z, w, h, d] = it.dash; chassis.add(box(w, h, d, x, y, z, plastic)); }
  for (const [x, y, z, w, h, d] of it.boxes || []) chassis.add(box(w, h, d, x, y, z, plastic));
  if (it.wheel && !byName.steering_wheel) {
    const {c, axis, r} = it.wheel;
    const sw = new T.Group(); sw.name = 'steering_wheel';
    const rim = new T.Mesh(new T.TorusGeometry(r, 0.017, 8, 28), plastic); rim.rotation.x = Math.PI / 2; sw.add(rim);
    sw.add(new T.Mesh(new T.CylinderGeometry(0.045, 0.05, 0.05, 12), plastic));
    for (const a of [Math.PI / 2, Math.PI * 7 / 6, -Math.PI / 6]) {
      const sp = new T.Mesh(new T.BoxGeometry(r, 0.012, 0.03), plastic);
      sp.position.set(Math.cos(a) * r / 2, 0, Math.sin(a) * r / 2); sp.rotation.y = -a; sw.add(sp);
    }
    const col = new T.Mesh(new T.CylinderGeometry(0.03, 0.035, 0.45, 8), plastic); col.position.y = -0.24; sw.add(col);
    sw.traverse(o => { if (o.isMesh) o.castShadow = true; });
    sw.position.set(...c); sw.quaternion.setFromUnitVectors(V3(0, 1, 0), V3(...axis).normalize());
    chassis.add(sw); byName.steering_wheel = sw;
    meta.steering_wheel = {pos: c, axis, r};
  }
  if (it.handlebar) {
    // its own pivot, turning about a column tilted back by `tilt`
    const {c, w, tilt} = it.handlebar;
    const bar = new T.Group(); bar.name = 'steer_bar'; bar.position.set(...c); bar.rotation.x = -(tilt || 0);
    const tube = new T.Mesh(new T.CylinderGeometry(0.016, 0.016, w * 2, 8), metal); tube.rotation.z = Math.PI / 2; bar.add(tube);
    for (const s of [-1, 1]) { const g = new T.Mesh(new T.CylinderGeometry(0.021, 0.021, 0.11, 8), plastic); g.rotation.z = Math.PI / 2; g.position.x = s * (w - 0.04); bar.add(g); }
    const col = new T.Mesh(new T.CylinderGeometry(0.02, 0.024, 0.55, 8), metal); col.position.y = -0.28; bar.add(col);
    bar.traverse(o => { if (o.isMesh) o.castShadow = true; });
    chassis.add(bar); byName.steer_bar = bar;
  }
  if (opts.envMap) root.traverse(o => {
    if (o.isMesh) for (const m of Array.isArray(o.material) ? o.material : [o.material])
      if (m && m.isMeshStandardMaterial) { m.envMap = opts.envMap; m.envMapIntensity = opts.envMapIntensity ?? 1; }
  });
  root.updateMatrixWorld(true);
  // ---- seats, grips, feet: empties parented to whatever moves them
  const seats = def.seats.map((s, i) => ({...s, i}));
  if (def.rows) for (const z of def.rows.z) for (const x of def.rows.x)
    seats.push({pose: 'Sit', pos: [x, def.rows.y, z], i: seats.length, feet: {floor: def.rows.floor, fwd: 0.44, w: 0.1}});
  const anchor = (parent, p, name) => { const o = new T.Object3D(); o.name = name; o.position.copy(parent.worldToLocal(V3(...p))); parent.add(o); return o; };
  for (const s of seats) {
    // recline tips the sitter back about the seat point (after the yaw), the hip joint staying on the cushion
    const a = new T.Object3D(); a.name = 'seat_' + s.i; a.position.set(...s.pos); a.rotation.set(-(s.recline || 0), s.yaw || 0, 0, 'YXZ');
    chassis.add(a);
    let gl = s.gripL, gr = s.gripR, gparent = chassis;
    if (s.grips === 'steer') gparent = byName.steer_bar || byName.steer || chassis;
    if (s.grips === 'wheel' && meta.steering_wheel) {
      // ten-to-two on the rim
      const sw = meta.steering_wheel, c = V3(...sw.pos), n = V3(...sw.axis).normalize();
      const up = V3(0, 1, 0).addScaledVector(n, -n.y).normalize(), side = V3().crossVectors(n, up).normalize();
      // def.wrist: the IK puts the wrist on the target, so aim it that far short of the rim, towards the driver
      const r = sw.r * 0.97, gp = sx => c.clone().addScaledVector(side, sx * r * 0.87).addScaledVector(up, r * 0.48).addScaledVector(n, def.wrist || 0);
      const pa = gp(1), pb = gp(-1);
      [gl, gr] = pa.x > pb.x ? [pa.toArray(), pb.toArray()] : [pb.toArray(), pa.toArray()];
      gparent = byName.steering_wheel || chassis;
    }
    if (gl) { anchor(gparent, gl, 'grip_' + s.i + '_L'); anchor(gparent, gr, 'grip_' + s.i + '_R'); }
    if (s.feet && s.feet.floor !== undefined) {
      const f = s.feet, cy = Math.cos(s.yaw || 0), sy = Math.sin(s.yaw || 0), ankle = f.floor + 0.075;
      for (const [side, sx] of [['L', 1], ['R', -1]]) {
        const lx = sx * f.w, lz = f.fwd;   // seat frame: +X the sitter's left, +Z ahead
        anchor(chassis, [s.pos[0] + lx * cy + lz * sy, ankle, s.pos[2] - lx * sy + lz * cy], 'foot_' + s.i + '_' + side);
      }
    }
  }
  // bicycle: the pedals ride on the front wheel; find them in the spin mesh (geometry out beyond the hub)
  if (def.seats.some(s => s.feet && s.feet.pedals) && byName.spin_F) {
    const g = byName.spin_F.geometry, p = g.attributes.position, sums = {L: V3(), R: V3()}, cnt = {L: 0, R: 0};
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i); if (Math.abs(x) < 0.11) continue;
      const k = x > 0 ? 'L' : 'R'; sums[k].x += x; sums[k].y += p.getY(i); sums[k].z += p.getZ(i); cnt[k]++;
    }
    for (const k of ['L', 'R']) {
      const o = new T.Object3D(); o.name = 'pedal_' + k; o.position.copy(sums[k].multiplyScalar(1 / Math.max(1, cnt[k])));
      byName.spin_F.add(o);
    }
  }
  // collision circles along the length
  const bb = new T.Box3().setFromObject(byName.body || root);
  for (const n of wheelNames) bb.expandByObject(byName[n]);
  const size = bb.getSize(V3()), ctr = bb.getCenter(V3());
  const width = size.x, length = size.z, n = Math.max(1, Math.round(length / width));
  const r = width / 2 * 0.95, circles = [];
  for (let i = 0; i < n; i++) circles.push({z: n === 1 ? ctr.z : ctr.z - length / 2 + r + (length - 2 * r) * i / (n - 1), r});
  const zs = Object.values(meta.wheels || {}).map(w => w.pos[2]);
  const L = zs.length > 1 ? Math.max(...zs) - Math.min(...zs) : 2;
  return {key, def, root, meta, seats, circles, size, length, width, L, height: size.y, front: bb.max.z, rear: bb.min.z,
          wheelNames, paints: new Map()};
}

/* ---------------------------------------------------------------- two-bone IK (world space) */
const _a = V3(), _b = V3(), _c = V3(), _d = V3(), _p = V3(), _k = V3(), _t = V3();
const _q = new T.Quaternion(), _wq = new T.Quaternion(), _pq = new T.Quaternion(), _inv = new T.Matrix4();
function aimBone(bone, from, to) {
  if (from.lengthSq() < 1e-10 || to.lengthSq() < 1e-10) return;
  _q.setFromUnitVectors(from.normalize(), to.normalize());
  bone.getWorldQuaternion(_wq); bone.parent.getWorldQuaternion(_pq);
  bone.quaternion.copy(_pq.invert().multiply(_q).multiply(_wq));
  bone.updateMatrixWorld(true);
}
function twoBone(A, B, C, target, pole) {
  A.getWorldPosition(_a); B.getWorldPosition(_b); C.getWorldPosition(_c);
  const la = _a.distanceTo(_b), lb = _b.distanceTo(_c);
  _d.subVectors(target, _a); let dist = _d.length(); if (dist < 1e-5) return;
  _d.multiplyScalar(1 / dist);
  dist = clamp(dist, Math.abs(la - lb) + 1e-3, (la + lb) * 0.999);
  _p.subVectors(pole, _a); _p.addScaledVector(_d, -_p.dot(_d));
  if (_p.lengthSq() < 1e-8) _p.set(0, 1, 0).addScaledVector(_d, -_d.y);
  _p.normalize();
  const cosA = clamp((la * la + dist * dist - lb * lb) / (2 * la * dist), -1, 1), sinA = Math.sqrt(1 - cosA * cosA);
  _k.copy(_a).addScaledVector(_d, la * cosA).addScaledVector(_p, la * sinA);
  aimBone(A, _b.clone().sub(_a), _k.clone().sub(_a));
  B.getWorldPosition(_b); C.getWorldPosition(_c);
  aimBone(B, _c.clone().sub(_b), _a.clone().addScaledVector(_d, dist).sub(_b));
}

/* ---------------------------------------------------------------- one vehicle */
const UP = V3(0, 1, 0), PED_OFF = V3(0, 0.08, -0.05);
class Vehicle {
  constructor(world, t, o = {}) {
    this.world = world; this.t = t; this.def = t.def; this.key = t.key; this.kind = t.def.kind;
    this.group = new T.Group(); this.group.name = 'veh_' + t.key;
    this.tilt = t.root.clone(true); this.group.add(this.tilt);
    this.n = {}; this.tilt.traverse(c => { if (c.name) this.n[c.name] = c; });
    this.chassis = this.n.chassis;
    this.color = null;
    const col = o.color || (t.def.paint ? t.def.paint[Math.floor(Math.random() * t.def.paint.length)] : null);
    if (col) this.paint(col);
    this.wheels = t.wheelNames.map(n => ({node: this.n[n], spin: this.n[n.replace('wheel_', 'spin_')],
      r: ((t.meta.wheels || {})[n.replace('wheel_', '')] || {r: 0.3}).r, front: /^wheel_F/.test(n)}));
    this.steerNodes = ['steer', 'steer_bar'].filter(k => this.n[k]).map(k => ({node: this.n[k], q0: this.n[k].quaternion.clone(), k: 1}));
    if (this.n.steering_wheel) this.steerNodes.push({node: this.n.steering_wheel, q0: this.n.steering_wheel.quaternion.clone(), k: 2.6});
    this.seats = t.seats.map(s => ({def: s, anchor: this.n['seat_' + s.i], npc: null, ik: null}));
    this.x = o.x || 0; this.z = o.z || 0; this.yaw = o.yaw || 0;
    this.v = 0; this.steer = 0; this.kappa = 0; this.accel = 0; this.lean = 0; this.pitch = 0; this.roll = 0;
    this.ctl = {throttle: 0, steer: 0, brake: 0};
    this.route = null; this.homeRoute = null; this.s = 0; this.idx = 0; this.wait = 0; this.cruise = 1; this.honkT = 0;
    this.off = 0; this.offWant = 0; this.avoid = null; this.blockT = 0;
    this.circles = t.circles.map(c => ({z: c.z, r: c.r, x: 0, wz: 0, obst: {x: 0, z: 0, r: c.r + 0.1, vehicle: this}}));
    this.sync(0);
  }
  get position() { return this.group.position; }
  paint(hex) {
    const t = this.t; let m = t.paints.get(hex);
    this.tilt.traverse(o => {
      if (!o.isMesh) return;
      const arr = Array.isArray(o.material);
      (arr ? o.material : [o.material]).forEach((mm, i) => {
        if (!mm || !/^paint/.test(mm.name)) return;
        if (!m) {
          m = mm.clone(); m.color.set(hex);
          if (this.def.gloss) m.color.convertSRGBToLinear();   // the palette is sRGB hex: as linear it washes red out to pink
          t.paints.set(hex, m);
        }
        if (arr) o.material[i] = m; else o.material = m;
      });
    });
    this.color = hex;
  }
  driverSeat() { return this.seats.findIndex(s => s.def.driver); }
  driver() { const i = this.driverSeat(); return i >= 0 ? this.seats[i].npc : null; }
  freeSeats() { return this.seats.filter(s => !s.npc && !s.def.driver); }
  occupants() { return this.seats.filter(s => s.npc).map(s => s.npc); }
  // ---- people
  // a driver slides the seat forward until the wheel is in reach (shorter people have shorter arms); at most 15 cm
  fitSeat(s, i, npc) {
    s.anchor.position.fromArray(s.def.pos);
    this.group.updateMatrixWorld(true);
    const b = npc.byName, w = n => b[n].getWorldPosition(V3());
    if (!b.upperarm_l || !b.lowerarm_l || !b.hand_l) return;
    const arm = w('upperarm_l').distanceTo(w('lowerarm_l')) + w('lowerarm_l').distanceTo(w('hand_l'));
    let need = 0;
    for (const [side, sfx] of [['L', '_l'], ['R', '_r']]) {
      const g = this.n['grip_' + i + '_' + side];
      if (g && b['upperarm' + sfx]) need = Math.max(need, w('upperarm' + sfx).distanceTo(g.getWorldPosition(V3())) - 0.94 * arm);
    }
    if (need > 0) { s.anchor.position.z += Math.min(0.15, need * 1.25); s.anchor.updateMatrixWorld(true); }
  }
  seat(npc, i) {
    const s = this.seats[i]; if (!s || s.npc) return false;
    s.npc = npc; npc.vehicle = this; npc.seatIndex = i;
    s.anchor.add(npc.root); npc.root.position.set(0, 0, 0); npc.root.rotation.set(0, 0, 0); npc.yaw = 0;
    npc.play(s.def.pose, 0); npc.mixer.update(0.01);
    if (s.def.grips === 'wheel') this.fitSeat(s, i, npc);
    const b = npc.byName, sfx = {L: '_l', R: '_r'}, pedals = s.def.feet && s.def.feet.pedals;
    s.ik = [];
    for (const side of ['L', 'R']) {
      const sx = side === 'L' ? 1 : -1;
      const g = this.n['grip_' + i + '_' + side], f = pedals ? this.n['pedal_' + side] : this.n['foot_' + i + '_' + side];
      if (g) s.ik.push({a: b['upperarm' + sfx[side]], b: b['lowerarm' + sfx[side]], c: b['hand' + sfx[side]], t: g, pole: V3(sx * 0.6, -0.5, -0.3)});
      if (f) s.ik.push({a: b['thigh' + sfx[side]], b: b['calf' + sfx[side]], c: b['foot' + sfx[side]], t: f, pole: V3(sx * 0.1, 0.3, 1.0), off: pedals ? PED_OFF : null});
    }
    s.ik = s.ik.filter(k => k.a && k.b && k.c && k.t);
    npc.mixDt = 0; s.fresh = true;
    return true;
  }
  unseat(i) {
    const s = this.seats[i]; if (!s || !s.npc) return null;
    const npc = s.npc; s.npc = null; s.ik = null; npc.vehicle = null;
    s.anchor.remove(npc.root);
    return npc;
  }
  // a point in the vehicle's own frame (x left, z forward) to world x, z
  toWorld(x, z) { const c = Math.cos(this.yaw), s = Math.sin(this.yaw); return [this.x + x * c + z * s, this.z - x * s + z * c]; }
  lock() { return this.def.steer / (1 + (this.v / 11) ** 2 * (this.kind === 'bike' ? 2.2 : 1.0)); }
  // ---- physics: kinematic bicycle model with arcade acceleration
  step(dt) {
    const d = this.def, c = this.ctl, vmax = d.vmax, vrev = vmax * 0.3;
    let a = 0;
    if (c.throttle > 0) a = this.v < -0.2 ? d.brake * c.throttle : d.accel * c.throttle * (1 - Math.max(0, this.v) / vmax);
    else if (c.throttle < 0) a = this.v > 0.2 ? d.brake * c.throttle : d.accel * 0.6 * c.throttle * (1 - Math.max(0, -this.v) / vrev);
    if (c.brake > 0) a -= Math.sign(this.v) * d.brake * 1.2 * c.brake;
    a -= Math.sign(this.v) * (0.25 + 0.0035 * this.v * this.v);   // rolling resistance and drag
    const v0 = this.v; this.v += a * dt;
    if (c.throttle === 0 && (Math.sign(this.v) !== Math.sign(v0) || Math.abs(this.v) < 0.03)) this.v = 0;
    this.accel = (this.v - v0) / Math.max(dt, 1e-4);
    this.steer += clamp(c.steer * this.lock() - this.steer, -2.4 * dt, 2.4 * dt);
    const L = this.t.L, beta = Math.atan(0.5 * Math.tan(this.steer));
    this.kappa = Math.tan(this.steer) / L;
    this.yaw += this.v * Math.cos(beta) * this.kappa * dt;
    this.x += this.v * Math.sin(this.yaw + beta) * dt; this.z += this.v * Math.cos(this.yaw + beta) * dt;
  }
  sync(dt) {
    this.group.position.set(this.x, 0, this.z); this.group.rotation.y = this.yaw;
    const lat = this.v * this.v * this.kappa, k = Math.min(1, dt * 6);
    if (this.kind === 'bike') {
      const up = this.seats.some(s => s.npc) || Math.abs(this.v) > 0.5;
      const want = up ? -Math.atan(clamp(lat / 9.81, -0.75, 0.75)) : -0.12;   // on the side stand when parked
      this.lean += (want - this.lean) * (dt ? k : 1); this.tilt.rotation.z = this.lean;
    } else {
      const wantR = clamp(lat * 0.012 / Math.max(0.5, this.def.mass ** 0.3), -0.05, 0.05), wantP = clamp(-this.accel * 0.005, -0.03, 0.03);
      this.roll += (wantR - this.roll) * k; this.pitch += (wantP - this.pitch) * k;
      this.chassis.rotation.set(this.pitch, 0, this.roll);
    }
    for (const w of this.wheels) {
      if (w.spin) w.spin.rotation.x += this.v * dt / w.r;
      if (w.front && this.kind === 'car') w.node.rotation.y = this.steer;
    }
    for (const s of this.steerNodes) s.node.quaternion.copy(s.q0).multiply(_q.setFromAxisAngle(UP, this.steer * s.k));
    const sn = Math.sin(this.yaw), cs = Math.cos(this.yaw);
    for (const c of this.circles) { c.x = this.x + sn * c.z; c.wz = this.z + cs * c.z; c.obst.x = c.x; c.obst.z = c.wz; }
  }
  // seated people: animation (less often far away) then hands and feet onto their targets
  animate(dt, camPos) {
    const dist = camPos ? camPos.distanceTo(this.group.position) : 0, every = dist > 50 ? 4 : dist > 28 ? 2 : 1;
    let ready = false;
    for (const s of this.seats) {
      if (!s.npc) continue;
      const npc = s.npc; npc.mixDt += dt;
      if (!s.fresh && (this.world.frame + s.def.i) % every) continue;
      s.fresh = false;
      npc.mixer.update(npc.mixDt); npc.mixDt = 0;
      if (dist > 45 || !s.ik.length) continue;
      if (!ready) { this.group.updateMatrixWorld(true); ready = true; }
      npc.root.updateMatrixWorld(true);
      _inv.copy(s.anchor.matrixWorld).invert();
      for (const k of s.ik) {
        k.t.getWorldPosition(_t);
        if (k.off) _t.add(_p.copy(k.off).transformDirection(s.anchor.matrixWorld).multiplyScalar(k.off.length()));
        const pole = k.a.getWorldPosition(V3()).applyMatrix4(_inv).add(k.pole).applyMatrix4(s.anchor.matrixWorld);
        twoBone(k.a, k.b, k.c, _t.clone(), pole);
      }
    }
  }
}

/* ---------------------------------------------------------------- routes: closed lane-centre polylines */
class Route {
  constructor(pts, o = {}) {
    this.pts = pts; this.closed = o.closed !== false; this.speed = o.speed || 12; this.name = o.name || '';
    const n = pts.length; this.cum = [0];
    for (let i = 1; i <= (this.closed ? n : n - 1); i++) {
      const a = pts[i - 1], b = pts[i % n]; this.cum.push(this.cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
    }
    this.len = this.cum[this.cum.length - 1];
    // speed limit from the curvature (turning angle over a few points), lateral grip ~2.6 m/s²
    const K = 3;
    this.lim = pts.map((p, i) => {
      const a = pts[(i - K + n) % n], b = pts[(i + K) % n];
      const h1 = Math.atan2(p[0] - a[0], p[1] - a[1]), h2 = Math.atan2(b[0] - p[0], b[1] - p[1]);
      const ds = Math.hypot(p[0] - a[0], p[1] - a[1]) + Math.hypot(b[0] - p[0], b[1] - p[1]) || 1;
      const k = Math.abs(angDiff(h2, h1)) / (ds / 2);
      return Math.min(this.speed, Math.sqrt(2.6 / Math.max(k, 1e-4)));
    });
    // right-hand normal of each segment, for paths shifted sideways (going round something parked)
    this.nrm = pts.map((p, i) => { const b = pts[(i + 1) % n], dx = b[0] - p[0], dz = b[1] - p[1], l = Math.hypot(dx, dz) || 1; return [-dz / l, dx / l]; });
    // merges: {i} = point index where this route joins traffic from elsewhere
    this.merges = (o.merges || []).map(m => ({s: this.cum[m.i], x: pts[m.i][0], z: pts[m.i][1], r: m.r || 8}));
  }
  wrap(s) { return this.closed ? ((s % this.len) + this.len) % this.len : clamp(s, 0, this.len); }
  seg(s) { s = this.wrap(s); let lo = 0, hi = this.cum.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (this.cum[m] <= s) lo = m; else hi = m; } return [lo, s]; }
  at(s) {
    const [i, ss] = this.seg(s), n = this.pts.length, a = this.pts[i], b = this.pts[(i + 1) % n];
    const t = (ss - this.cum[i]) / ((this.cum[i + 1] - this.cum[i]) || 1);
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  }
  heading(s) { const a = this.at(s - 0.5), b = this.at(s + 0.5); return Math.atan2(b[0] - a[0], b[1] - a[1]); }
  atOff(s, off) { const p = this.at(s); if (!off) return p; const n = this.nrm[this.seg(s)[0]]; return [p[0] + n[0] * off, p[1] + n[1] * off]; }
  project(x, z, hint) {
    const n = this.pts.length; let best = 1e18, bs = 0, bi = hint;
    for (let k = -6; k <= 30; k++) {
      const i = ((hint + k) % n + n) % n; if (!this.closed && i === n - 1) continue;
      const a = this.pts[i], b = this.pts[(i + 1) % n], dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz || 1;
      const t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / L2, 0, 1);
      const d = (a[0] + dx * t - x) ** 2 + (a[1] + dz * t - z) ** 2;
      if (d < best) { best = d; bs = this.cum[i] + Math.sqrt(L2) * t; bi = i; }
    }
    return [bs, bi, Math.sqrt(best)];
  }
  limitAhead(s, dist) { let v = 1e9; for (let d = 0; d <= dist; d += 2) v = Math.min(v, this.lim[this.seg(s + d)[0]]); return v; }
  nearest(x, z) { let best = 1e18, bs = 0, bi = 0; for (let i = 0; i < this.pts.length; i += 20) { const [s, ii, d] = this.project(x, z, i); if (d < best) { best = d; bs = s; bi = ii; } } return [bs, bi, best]; }
}

/* ---------------------------------------------------------------- sound: horns and the player's engine */
let AC = null;
function audio() { if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { AC = null; } } return AC; }
function hornSound(kind, vol = 0.05, len = 0) {
  const ac = audio(); if (!ac || ac.state !== 'running') return null;
  const g = ac.createGain(); g.gain.value = 0; g.connect(ac.destination);
  const f = {bike: 520, trike: 450, car: 400, bus: 280}[kind] || 400;
  const os = [f, f * 1.26].map(fr => { const x = ac.createOscillator(); x.type = 'square'; x.frequency.value = fr; x.connect(g); x.start(); return x; });
  g.gain.setTargetAtTime(vol, ac.currentTime, 0.01);
  const stop = () => { g.gain.setTargetAtTime(0, ac.currentTime, 0.02); setTimeout(() => { os.forEach(x => x.stop()); g.disconnect(); }, 200); };
  if (len) setTimeout(stop, len * 1000);
  return stop;
}

/* ---------------------------------------------------------------- world */
function makeWorld(lib, o = {}) {
  const W = {lib, scene: o.scene, people: o.people, crowd: o.crowd || null, vehicles: [], colliders: o.colliders || [],
             frame: 0, routes: [], walkers: [], DEFS};
  W.route = (pts, opts) => { const r = new Route(pts, opts); W.routes.push(r); return r; };
  W.spawn = (key, opts = {}) => {
    const t = lib.templates[key]; if (!t) throw new Error('vehicle not loaded: ' + key);
    const v = new Vehicle(W, t, opts);
    if (opts.route) {
      const r = opts.route; v.route = v.homeRoute = r;
      if (opts.s !== undefined) { const p = r.at(opts.s); v.x = p[0]; v.z = p[1]; v.yaw = r.heading(opts.s); v.s = opts.s; v.idx = r.seg(opts.s)[0]; }
      else [v.s, v.idx] = r.nearest(v.x, v.z);
      v.cruise = opts.cruise || 0.8 + Math.random() * 0.25;
    }
    W.scene.add(v.group);
    if (W.crowd) for (const c of v.circles) W.crowd.obstacles.push(c.obst);
    const ppl = W.people;
    if (ppl && opts.driver) v.seat(opts.driver.root ? opts.driver : ppl.create(opts.driverOpts || {roles: {casual: 3, worker: 3, office: 1, elder: 1}}), v.driverSeat());
    if (ppl && opts.passengers) {
      const free = v.freeSeats();
      for (let k = 0; k < Math.min(opts.passengers, free.length); k++) {
        const s = free.splice(Math.floor(Math.random() * free.length), 1)[0];
        v.seat(ppl.create({}), v.seats.indexOf(s));
      }
    }
    v.sync(0);
    W.vehicles.push(v);
    return v;
  };
  W.remove = v => {
    for (let i = 0; i < v.seats.length; i++) { const n = v.unseat(i); if (n) n.dispose(); }
    if (W.crowd) W.crowd.obstacles = W.crowd.obstacles.filter(ob => ob.vehicle !== v);
    W.scene.remove(v.group); W.vehicles.splice(W.vehicles.indexOf(v), 1);
  };
  W.honk = (v, len = 0.35) => {
    const cam = W.camera; if (!cam) return;
    const d = cam.position.distanceTo(v.group.position); if (d > 45) return;
    hornSound(v.key === 'bus' ? 'bus' : v.kind, 0.045 * Math.min(1, 6 / Math.max(6, d)), len);
  };
  // ---- AI driving: pure pursuit along the route, speed from bends and whatever is on the path ahead
  const P = [];   // path samples ahead: [x, z, distance]
  function drive(v, dt) {
    const r = v.route, L = v.t.L, h = v.yaw;
    const rx = v.x - Math.sin(h) * L / 2, rz = v.z - Math.cos(h) * L / 2;
    const [s, i] = r.project(rx, rz, v.idx); v.s = s; v.idx = i;
    // sideways offset of the path (+ = right): eased in and out while going round something parked in the lane
    v.off += clamp(v.offWant - v.off, -1.4 * dt, 1.4 * dt);
    const look = clamp(3 + 0.45 * Math.abs(v.v), 4, 12) + L * 0.5;
    const tp = r.atOff(s + look, v.off), Ld = Math.hypot(tp[0] - rx, tp[1] - rz) || 1;
    const alpha = angDiff(Math.atan2(tp[0] - rx, tp[1] - rz), h);
    const steer = Math.atan2(2 * L * Math.sin(alpha), Ld);
    let vt = Math.min(v.def.vmax, r.speed) * v.cruise;
    const stopping = v.v * v.v / (2 * v.def.brake * 0.6) + 6;
    vt = Math.min(vt, r.limitAhead(s, stopping) * Math.min(1.08, v.cruise + 0.12));
    // sample my path ahead, from the front of the vehicle
    const s0 = s + L / 2, front = v.t.front, half = v.t.width / 2;
    let blame = null;
    P.length = 0;
    for (let d = front + 0.5; d < front + 30; d += 1.5) { const p = r.atOff(s0 + d, v.off + (v.offWant - v.off) * Math.min(1, d / 8)); P.push([p[0], p[1], d - front]); }
    let gapV = 1e9, gapVel = 0;
    for (const o of W.vehicles) {
      if (o === v || Math.abs(o.x - v.x) > 40 || Math.abs(o.z - v.z) > 40) continue;
      for (const c of o.circles) {
        const thr = (c.r + half + 0.25) ** 2;
        for (const p of P) {
          if (p[2] - c.r > gapV) break;
          if ((c.x - p[0]) ** 2 + (c.wz - p[1]) ** 2 < thr) {
            const g = p[2] - c.r;
            if (g < gapV) { gapV = g; gapVel = Math.max(0, o.v * Math.cos(angDiff(o.yaw, h))); blame = o; }
            break;
          }
        }
      }
    }
    if (gapV < 1e9) vt = Math.min(vt, Math.max(0, (gapV - 2.0) * 0.9 + gapVel * 0.7));
    for (const w of W.walkers) {
      if (Math.abs(w.x - v.x) > 32 || Math.abs(w.z - v.z) > 32) continue;
      const thr = (half + 0.75) ** 2;
      for (const p of P) if ((w.x - p[0]) ** 2 + (w.z - p[1]) ** 2 < thr) {
        vt = Math.min(vt, Math.max(0, (p[2] - 2.5) * 0.8));
        if (w === W.playerPos && !blame) blame = 'player';
        break;
      }
    }
    // give way where the route joins a ring: wait while something else is crossing the merge point
    for (const m of r.merges) {
      let toM = m.s - s0; if (r.closed) toM = ((toM % r.len) + r.len) % r.len;
      if (toM > 18 || toM < front - 0.5) continue;
      for (const o of W.vehicles) {
        if (o === v || (o.route === r && o.s > s0 - 2 && o.s < s0 + 40) || (!o.driver() && !o.playerDriven)) continue;
        const d = Math.hypot(o.x - m.x, o.z - m.z);
        if (d < m.r + o.t.length / 2 && (Math.abs(o.v) > 0.5 || d < 4)) {
          // only traffic that is coming towards the merge point or standing on it
          const towards = (m.x - o.x) * Math.sin(o.yaw) + (m.z - o.z) * Math.cos(o.yaw);
          if (towards > -o.t.length / 2 - 1.5) { vt = Math.min(vt, Math.max(0, (toM - front - 1.5) * 0.7)); break; }
        }
      }
    }
    // something standing still in the lane (a parked vehicle, the player): honk, then go round it on the right
    const byPlayer = blame === 'player' || (blame && blame.playerDriven);
    const still = blame === 'player' || (blame && Math.abs(blame.v) < 0.3 && (blame.playerDriven || !blame.driver()));
    if (vt < 0.3 && v.v < 0.3) {
      v.wait += dt;
      if ((byPlayer || still) && v.wait > 1.2 && (v.honkT -= dt) <= 0) { W.honk(v); v.honkT = 3 + Math.random() * 3; }
      if (still && !v.avoid && (v.blockT += dt) > 2.5) {
        const o = blame === 'player' ? {x: W.playerPos.x, z: W.playerPos.z, w: 0.7} : {x: blame.x, z: blame.z, w: blame.t.width};
        const [so] = r.project(o.x, o.z, v.idx), lp = r.at(so), nn = r.nrm[r.seg(so)[0]];
        const lat = (o.x - lp[0]) * nn[0] + (o.z - lp[1]) * nn[1];
        v.offWant = clamp(lat + o.w / 2 + v.t.width / 2 + 0.6, 0, 3.6);
        v.avoid = {obj: blame === 'player' ? W.playerObj : blame, s: so, t: 0};
      }
      if (v.wait > 8 && !still) vt = 1.0;
    } else { v.wait = 0; v.blockT = 0; v.honkT = Math.min(v.honkT, 0.5); }
    if (v.avoid) {
      // back in lane once it is behind us (or after a while)
      const a = v.avoid; a.t += dt;
      const op = a.obj.pos ? a.obj.pos() : a.obj, [so, , dd] = r.project(op.x, op.z, v.idx);
      let behind = s - so; if (r.closed) behind = ((behind + r.len / 2) % r.len + r.len) % r.len - r.len / 2;
      if (behind > 3 || dd > 6 || a.t > 20) { v.avoid = null; v.offWant = 0; }
    }
    const err = vt - v.v;
    v.ctl.throttle = clamp(err * 0.8, -1, 1); v.ctl.brake = err < -3 ? 0.5 : 0;
    v.ctl.steer = clamp(steer / Math.max(0.05, v.lock()), -1, 1);
  }
  // ---- collisions
  function resolve(dt) {
    const vs = W.vehicles;
    for (let i = 0; i < vs.length; i++) for (let j = i + 1; j < vs.length; j++) {
      const A = vs[i], B = vs[j];
      if (Math.hypot(A.x - B.x, A.z - B.z) > (A.t.length + B.t.length) / 2 + 0.5) continue;
      let hit = false;
      for (const a of A.circles) for (const b of B.circles) {
        const dx = b.x - a.x, dz = b.wz - a.wz, d = Math.hypot(dx, dz), m = a.r + b.r;
        if (d >= m || d < 1e-5) continue;
        const nx = dx / d, nz = dz / d, over = m - d, wa = B.def.mass / (A.def.mass + B.def.mass), wb = 1 - wa;
        A.x -= nx * over * wa; A.z -= nz * over * wa; B.x += nx * over * wb; B.z += nz * over * wb;
        const va = A.v * (Math.sin(A.yaw) * nx + Math.cos(A.yaw) * nz), vb = B.v * (Math.sin(B.yaw) * nx + Math.cos(B.yaw) * nz);
        if (va > 0.3) A.v *= 0.6;
        if (vb < -0.3) B.v *= 0.6;
        hit = true;
      }
      if (hit) { A.sync(0); B.sync(0); }
    }
    for (const v of vs) {
      let hit = false;
      for (const c of v.circles) for (const k of W.colliders) {
        if (k.r !== undefined) {
          const px = c.x - k.x, pz = c.wz - k.z, d = Math.hypot(px, pz);
          if (d < k.r + c.r && d > 1e-5) { const o2 = k.r + c.r - d; v.x += px / d * o2; v.z += pz / d * o2; hit = true; v.sync(0); }
          continue;
        }
        const cs = Math.cos(k.rot || 0), sn = Math.sin(k.rot || 0), rx = c.x - k.x, rz = c.wz - k.z;
        const lx = rx * cs - rz * sn, lz = rx * sn + rz * cs;
        if (Math.abs(lx) > k.hx + c.r || Math.abs(lz) > k.hz + c.r) continue;
        const qx = clamp(lx, -k.hx, k.hx), qz = clamp(lz, -k.hz, k.hz), dx = lx - qx, dz = lz - qz, d = Math.hypot(dx, dz);
        if (d >= c.r) continue;
        let nx, nz, o2;
        if (d > 1e-5) { nx = dx / d; nz = dz / d; o2 = c.r - d; }
        else { const ex = k.hx - Math.abs(lx), ez = k.hz - Math.abs(lz); if (ex < ez) { nx = Math.sign(lx) || 1; nz = 0; o2 = ex + c.r; } else { nx = 0; nz = Math.sign(lz) || 1; o2 = ez + c.r; } }
        v.x += (nx * cs + nz * sn) * o2; v.z += (-nx * sn + nz * cs) * o2; hit = true; v.sync(0);
      }
      if (hit) v.v *= Math.pow(0.03, dt);
    }
    // people are pushed out of vehicles; ploughing through people slows a vehicle right down
    if (W.crowd) for (const v of vs) for (const c of v.circles) for (const n of W.crowd.npcs) {
      const q = n.root.position, dx = q.x - c.x, dz = q.z - c.wz, d = Math.hypot(dx, dz), m = c.r + 0.3;
      if (d < m && d > 1e-5) { q.x += dx / d * (m - d); q.z += dz / d * (m - d); if (Math.abs(v.v) > 1.5) v.v *= Math.pow(0.05, dt); }
    }
  }
  // a traffic vehicle the player left behind gets a new driver once the player is away
  function reclaim(v, dt) {
    if (!v.homeRoute || v.playerDriven || v.driver() || !W.people) return;
    v.abandonT = (v.abandonT || 0) + dt;
    const pp = W.playerObj ? W.playerObj.pos() : null;
    if (v.abandonT < 10 || (pp && Math.hypot(pp.x - v.x, pp.z - v.z) < 14)) return;
    const [s, i, d] = v.homeRoute.nearest(v.x, v.z);
    if (d > 4 || Math.abs(angDiff(v.homeRoute.heading(s), v.yaw)) > 0.6) return;
    v.route = v.homeRoute; v.s = s; v.idx = i; v.abandonT = 0; v.off = v.offWant = 0; v.avoid = null;
    v.seat(W.people.create({roles: {casual: 3, worker: 3}}), v.driverSeat());
  }
  W.update = (dt, camera) => {
    dt = Math.min(dt, 0.05); W.frame++; W.camera = camera || W.camera;
    W.playerPos = W.playerObj && !W.playerObj.vehicle ? W.playerObj.pos() : null;
    W.walkers = W.playerPos ? [W.playerPos] : [];
    if (W.crowd) for (const n of W.crowd.npcs) W.walkers.push(n.root.position);
    for (const v of W.vehicles) {
      if (v.route && !v.playerDriven && v.driver()) drive(v, dt);
      else if (!v.playerDriven) { v.ctl.throttle = 0; v.ctl.steer = 0; v.ctl.brake = v.v !== 0 ? 1 : 0; reclaim(v, dt); }
      v.step(dt); v.sync(dt);
    }
    resolve(dt);
    if (W.playerObj) W.playerObj.update(dt);
    const cp = W.camera ? W.camera.position : null;
    for (const v of W.vehicles) v.animate(dt, cp);
  };
  W.player = (po = {}) => { W.playerObj = makePlayer(W, po); return W.playerObj; };
  return W;
}

/* ---------------------------------------------------------------- player: walk, get in, drive */
function makePlayer(W, o) {
  const ppl = W.people, cam = o.camera, dom = o.dom || document.body;
  const P = {vehicle: null, keys: {}, yaw: o.yaw || 0, camYaw: o.camYaw ?? (o.yaw || 0) + Math.PI, camPitch: 0.3, zoom: 1,
             dragT: 0, mode: 'chase', listeners: [], engine: null};
  P.npc = ppl.create(o.look ? {sex: o.sex, look: o.look} : {sex: o.sex || 'male', role: o.role || 'casual', seed: o.seed});
  P.npc.root.position.set(o.x || 0, 0, o.z || 0); P.npc.root.rotation.y = P.yaw; W.scene.add(P.npc.root);
  P.pos = () => P.npc.root.position;
  P.setLook = (sex, seed) => {
    const old = P.npc, v = P.vehicle, p = old.root.position.clone();
    const n = ppl.create({sex, role: 'casual', seed});
    if (v) { const i = old.seatIndex; v.unseat(i); old.dispose(); v.seat(n, i); }
    else { old.dispose(); n.root.position.copy(p); n.root.rotation.y = P.yaw; W.scene.add(n.root); n.play('Idle', 0); }
    P.npc = n;
  };
  // ---- input
  const on = (el, ev, f, opt) => { el.addEventListener(ev, f, opt); P.listeners.push([el, ev, f]); };
  on(window, 'keydown', e => {
    if (e.target && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
    const ac = audio(); if (ac && ac.state === 'suspended') ac.resume();
    const k = e.key.toLowerCase(); P.keys[k] = true;
    if (k === 'e' && !e.repeat) P.toggle();
    if (k === 'c' && !e.repeat) P.mode = P.mode === 'chase' ? 'near' : 'chase';
    if (k === 'h' && !e.repeat && P.vehicle && !P.hornStop) P.hornStop = hornSound(P.vehicle.key === 'bus' ? 'bus' : P.vehicle.kind);
    if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) e.preventDefault();
  });
  const hornOff = () => { if (P.hornStop) { P.hornStop(); P.hornStop = null; } };
  on(window, 'keyup', e => { const k = e.key.toLowerCase(); P.keys[k] = false; if (k === 'h') hornOff(); });
  on(window, 'blur', () => { P.keys = {}; hornOff(); });
  let drag = null;
  on(dom, 'pointerdown', e => { drag = {x: e.clientX, y: e.clientY}; const ac = audio(); if (ac && ac.state === 'suspended') ac.resume(); });
  on(window, 'pointerup', () => { drag = null; });
  on(window, 'pointermove', e => {
    if (!drag) return;
    P.camYaw -= (e.clientX - drag.x) * 0.006; P.camPitch = clamp(P.camPitch + (e.clientY - drag.y) * 0.004, -0.1, 1.25);
    drag = {x: e.clientX, y: e.clientY}; P.dragT = 2.5;
  });
  on(dom, 'wheel', e => { P.zoom = clamp(P.zoom * (e.deltaY > 0 ? 1.1 : 0.9), 0.45, 3); e.preventDefault(); }, {passive: false});
  // ---- engine: a filtered sawtooth that rises with speed
  function engineOn(v) {
    const ac = audio(); if (!ac || !v.def.engine) return;
    const g = ac.createGain(), f = ac.createBiquadFilter(), x = ac.createOscillator();
    x.type = 'sawtooth'; f.type = 'lowpass'; f.frequency.value = 420; g.gain.value = 0;
    x.connect(f); f.connect(g); g.connect(ac.destination); x.start();
    g.gain.setTargetAtTime(0.035, ac.currentTime, 0.2);
    P.engine = {g, x, base: v.def.engine[0], k: v.def.engine[1]};
  }
  function engineOff() {
    const e = P.engine; if (!e) return; P.engine = null;
    e.g.gain.setTargetAtTime(0, AC.currentTime, 0.1); setTimeout(() => { e.x.stop(); e.g.disconnect(); }, 500);
  }
  // ---- getting on and off
  P.nearest = () => {
    const p = P.pos(); let best = null, bd = 1e9;
    for (const v of W.vehicles) {
      if (v.driverSeat() < 0) continue;
      for (const c of v.circles) { const d = Math.hypot(c.x - p.x, c.wz - p.z) - c.r; if (d < bd) { bd = d; best = v; } }
    }
    return bd < 1.7 ? best : null;
  };
  P.toggle = () => {
    if (P.vehicle) return P.exit();
    const v = P.nearest(); if (!v) return;
    const di = v.driverSeat(), old = v.seats[di].npc;
    if (old) {   // the driver climbs out and walks off
      v.unseat(di);
      const [x, z] = v.toWorld(v.def.door[0] * 1.15, v.def.door[1]);
      old.root.rotation.set(0, 0, 0);
      if (W.crowd) { W.crowd.add(old, x, z); old.wander(); }
      else { W.scene.add(old.root); old.root.position.set(x, 0, z); old.play('Idle'); }
    }
    W.scene.remove(P.npc.root);
    v.seat(P.npc, di); v.playerDriven = true; v.route = null; v.v = Math.min(v.v, 2);
    P.vehicle = v; P.camYaw = v.yaw + Math.PI; P.dragT = 0;
    engineOn(v);
  };
  P.exit = () => {
    const v = P.vehicle; if (Math.abs(v.v) > 2.5) return false;
    v.unseat(P.npc.seatIndex); v.playerDriven = false; v.v = 0; v.ctl = {throttle: 0, steer: 0, brake: 0}; v.abandonT = 0;
    const [x, z] = v.toWorld(v.def.door[0], v.def.door[1]);
    W.scene.add(P.npc.root); P.npc.root.position.set(x, 0, z); P.npc.root.rotation.set(0, v.yaw, 0); P.yaw = v.yaw;
    P.npc.play('Idle', 0.2); P.npc.mixer.update(0.01);
    P.vehicle = null; hornOff(); engineOff();
    return true;
  };
  // ---- per frame
  const tgt = V3(), want = V3();
  P.update = dt => {
    const k = P.keys, fwd = (k.w || k.arrowup ? 1 : 0) - (k.s || k.arrowdown ? 1 : 0), side = (k.a || k.arrowleft ? 1 : 0) - (k.d || k.arrowright ? 1 : 0);
    P.dragT -= dt;
    if (P.vehicle) {
      const v = P.vehicle;
      v.ctl.throttle = fwd; v.ctl.steer = side; v.ctl.brake = k[' '] ? 1 : 0;
      if (P.dragT <= 0) P.camYaw += angDiff(v.yaw + Math.PI, P.camYaw) * Math.min(1, dt * 2.5);
      if (P.engine) P.engine.x.frequency.setTargetAtTime(P.engine.base + Math.abs(v.v) * P.engine.k * (1 + 0.25 * Math.max(0, fwd)), AC.currentTime, 0.08);
    } else {
      const npc = P.npc, p = npc.root.position;
      let mx = 0, mz = 0;
      if (fwd || side) {   // camera-relative: forward is away from the camera
        const cy = P.camYaw + Math.PI, f = [Math.sin(cy), Math.cos(cy)], l = [f[1], -f[0]];
        mx = f[0] * fwd + l[0] * side; mz = f[1] * fwd + l[1] * side;
        const n = Math.hypot(mx, mz); mx /= n; mz /= n;
      }
      const run = !!k.shift, clip = run ? 'Run' : 'Walk', sp = (fwd || side) ? npc.clipSpeed[clip] * (run ? 1 : 1.1) : 0;
      if (sp) {
        const w = Math.atan2(mx, mz);
        P.yaw += clamp(angDiff(w, P.yaw), -9 * dt, 9 * dt);
        const kk = Math.max(0.3, Math.cos(Math.min(Math.abs(angDiff(w, P.yaw)), 1.3)));
        p.x += Math.sin(P.yaw) * sp * kk * dt; p.z += Math.cos(P.yaw) * sp * kk * dt;
        npc.play(clip, 0.2, clamp(sp * kk / npc.clipSpeed[clip], 0.5, 1.3));
      } else npc.play('Idle', 0.25);
      for (const c of W.colliders) {
        if (c.r !== undefined) { const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz), m = c.r + 0.3; if (d < m && d > 1e-5) { p.x += dx / d * (m - d); p.z += dz / d * (m - d); } continue; }
        const cs = Math.cos(c.rot || 0), sn = Math.sin(c.rot || 0), lx = (p.x - c.x) * cs - (p.z - c.z) * sn, lz = (p.x - c.x) * sn + (p.z - c.z) * cs;
        if (Math.abs(lx) < c.hx + 0.3 && Math.abs(lz) < c.hz + 0.3) {
          const ex = c.hx + 0.3 - Math.abs(lx), ez = c.hz + 0.3 - Math.abs(lz);
          let nx = 0, nz = 0; if (ex < ez) nx = (Math.sign(lx) || 1) * ex; else nz = (Math.sign(lz) || 1) * ez;
          p.x += nx * cs + nz * sn; p.z += -nx * sn + nz * cs;
        }
      }
      for (const v of W.vehicles) for (const c of v.circles) {
        const dx = p.x - c.x, dz = p.z - c.wz, d = Math.hypot(dx, dz), m = c.r + 0.3;
        if (d < m && d > 1e-5) { p.x += dx / d * (m - d); p.z += dz / d * (m - d); }
      }
      if (W.crowd) for (const n of W.crowd.npcs) {
        const q = n.root.position, dx = p.x - q.x, dz = p.z - q.z, d = Math.hypot(dx, dz);
        if (d < 0.55 && d > 1e-5) { const push = (0.55 - d) / 2 / d; p.x += dx * push; p.z += dz * push; q.x -= dx * push; q.z -= dz * push; }
      }
      npc.root.rotation.y = P.yaw;
      npc.mixer.update(dt);
      if (P.dragT <= 0 && sp && fwd >= 0) P.camYaw += angDiff(P.yaw + Math.PI, P.camYaw) * Math.min(1, dt * 0.9);
    }
    // ---- camera: behind and above, follows the heading unless the mouse moved it lately
    if (cam && !P.camOff) {
      const v = P.vehicle;
      let dist, base;
      if (v) {
        tgt.set(v.x, v.t.height * 0.72, v.z);
        dist = (P.mode === 'chase' ? Math.max(4.6, v.t.length * 1.2 + 2.6) : Math.max(2.8, v.t.length * 0.75)) * P.zoom;
        base = P.mode === 'chase' ? 0.06 : -0.08;
      } else { const p = P.pos(); tgt.set(p.x, 1.5 * P.npc.scale, p.z); dist = 3.8 * P.zoom; base = -0.05; }
      const pitch = clamp(P.camPitch + base, -0.1, 1.3);
      want.set(tgt.x + Math.sin(P.camYaw) * Math.cos(pitch) * dist, tgt.y + Math.sin(pitch) * dist, tgt.z + Math.cos(P.camYaw) * Math.cos(pitch) * dist);
      want.y = Math.max(want.y, 0.35);
      if (!P.camInit) { cam.position.copy(want); P.camInit = true; }
      cam.position.lerp(want, Math.min(1, dt * (v ? 7 : 9)));
      cam.lookAt(tgt);
    }
  };
  P.hint = () => {
    if (P.vehicle) {
      const v = P.vehicle, kmh = Math.round(Math.abs(v.v) * 3.6);
      return `<b>${v.def.name}</b> · ${kmh} km/h &nbsp;&nbsp; W/S drive · A/D steer · Space brake · H horn · C camera · ${Math.abs(v.v) > 2.5 ? 'slow down to get out' : 'E get out'}`;
    }
    const v = P.nearest();
    return v ? `<b>E</b> ${v.driver() ? 'take over the' : 'get on the'} ${v.def.name.toLowerCase()}` : 'WASD walk · Shift run · drag to look · scroll to zoom · walk up to a vehicle to get on';
  };
  P.dispose = () => { for (const [el, ev, f] of P.listeners) el.removeEventListener(ev, f); hornOff(); engineOff(); };
  return P;
}

window.VEH = {load, DEFS, Route, version: 1};
})();

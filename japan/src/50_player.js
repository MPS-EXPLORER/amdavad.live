/* ======================================================================== */
/*  INPUT                                                                   */
/* ======================================================================== */
const K = {};
const MOUSE = { dx: 0, dy: 0, locked: false };
addEventListener('keydown', e => {
  if (e.code === 'Tab') e.preventDefault();
  K[e.code] = true;
  if (e.code === 'Escape') togglePause();
  if (GAME.phase !== 'play') return;
  if (e.code === 'KeyF') tryEnterExit();
  if (e.code === 'KeyE') tryInteract();
  if (e.code === 'KeyC') { CAM.free = !CAM.free; toast(CAM.free ? 'Free camera' : 'Chase camera'); }
  if (e.code === 'KeyM') { AUD.muted = !AUD.muted; toast(AUD.muted ? 'Sound off' : 'Sound on'); }
  if (e.code === 'KeyH') { HUDON = !HUDON; $('hud').classList.toggle('on', HUDON); }
  if (e.code === 'KeyR') resetVehicle();
});
addEventListener('keyup', e => { K[e.code] = false; });
addEventListener('blur', () => { for (const k in K) K[k] = false; });

cv.addEventListener('click', () => {
  if (GAME.phase === 'play' && !MOUSE.locked) cv.requestPointerLock();
  AUD.start();
});
document.addEventListener('pointerlockchange', () => {
  MOUSE.locked = document.pointerLockElement === cv;
  $('crosshair').style.display = MOUSE.locked && CAM.free ? 'block' : 'none';
});
addEventListener('mousemove', e => {
  if (!MOUSE.locked) return;
  MOUSE.dx += e.movementX; MOUSE.dy += e.movementY;
});
addEventListener('wheel', e => {
  if (GAME.phase !== 'play') return;
  CAM.want = clamp(CAM.want * (1 + Math.sign(e.deltaY) * 0.1), 3.0, 46);
}, { passive: true });

/* ======================================================================== */
/*  PLAYER                                                                  */
/* ======================================================================== */
const PL = {
  x: SPAWN.x + Math.cos(SPAWN.a) * 0, y: 0, z: SPAWN.z,
  vx: 0, vy: 0, vz: 0, yaw: SPAWN.a, air: 0, phase: 0, speed: 0, inCar: false
};
{   /* step off the carriageway onto the pavement */
  const sx = Math.cos(SPAWN.a + Math.PI / 2), sz = -Math.sin(SPAWN.a + Math.PI / 2);
  PL.x = SPAWN.x + sx * 9; PL.z = SPAWN.z + sz * 9;
  const p = { x: PL.x, y: 1, z: PL.z };
  for (let i = 0; i < 24 && collide(p, 1.2); i++) { /* nudged out by collide() */ }
  PL.x = p.x; PL.z = p.z;
}
const PL_R = 0.42, WALK = 2.5, RUN = 6.4, GRAV = 22.0;

/* ======================================================================== */
/*  THE TAXI                                                                */
/* ======================================================================== */
const CAR = {
  x: SPAWN.x, z: SPAWN.z, y: 0, yaw: SPAWN.a, spd: 0, steer: 0, wheel: 0,
  drift: 0, brake: 0, horn: 0, bump: 0
};
const CAR_L = 4.42, CAR_W = 1.80, CAR_MAX = 30.5, CAR_REV = -7.0;

function resetVehicle() {
  /* drop the taxi back on the nearest drivable lane, pointing along it */
  let bd = 1e9, bi = -1, bt = 0;
  const o = {};
  for (let i = 0; i < DRIVE.length; i++) {
    if (DRIVE[i].tier > 3) continue;
    const steps = Math.max(2, Math.min(8, Math.floor(DRIVE[i].len / 60)));
    for (let s = 0; s <= steps; s++) {
      const t = DRIVE[i].len * s / steps;
      lineAt(i, t, o);
      const d = (o.x - PL.x) ** 2 + (o.z - PL.z) ** 2;
      if (d < bd) { bd = d; bi = i; bt = t; }
    }
  }
  if (bi >= 0) {
    lineAt(bi, bt, o);
    const sx = o.dz, sz = -o.dx;
    CAR.x = o.x + sx * DRIVE[bi].hw * 0.45; CAR.z = o.z + sz * DRIVE[bi].hw * 0.45;
    CAR.yaw = Math.atan2(o.dx, o.dz); CAR.spd = 0;
    toast('Taxi returned to the street');
  }
}

/* ======================================================================== */
/*  CAMERA                                                                  */
/* ======================================================================== */
const CAM = {
  yaw: SPAWN.a + Math.PI, pitch: 0.17, dist: 7.2, want: 7.2, free: false,
  x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 0, fov: Math.PI / 3.1,
  fx: SPAWN.x, fy: 60, fz: SPAWN.z, shake: 0
};

function cameraRayClear(tx, ty, tz, dirx, diry, dirz, want) {
  /* march out from the target and stop just short of the first wall */
  let d = 0.6;
  for (; d < want; d += 0.42) {
    const px = tx + dirx * d, py = ty + diry * d, pz = tz + dirz * d;
    if (py < 0.6 || solidAt(px, py, pz, 0.55)) break;
  }
  return Math.max(1.4, d - 0.3);
}

function updateCamera(dt) {
  const sens = 0.0023;
  CAM.yaw -= MOUSE.dx * sens;
  CAM.pitch = clamp(CAM.pitch + MOUSE.dy * sens, -0.62, 1.34);
  MOUSE.dx = MOUSE.dy = 0;

  if (CAM.free) {
    const sp = (K.ShiftLeft || K.ShiftRight ? 90 : 26) * dt;
    const fx = Math.sin(CAM.yaw) * Math.cos(CAM.pitch), fy = -Math.sin(CAM.pitch),
          fz = Math.cos(CAM.yaw) * Math.cos(CAM.pitch);
    const rx = Math.cos(CAM.yaw), rz = -Math.sin(CAM.yaw);
    let mx = 0, mz = 0, my = 0;
    if (K.KeyW) { mx += fx; my += fy; mz += fz; }
    if (K.KeyS) { mx -= fx; my -= fy; mz -= fz; }
    if (K.KeyA) { mx -= rx; mz -= rz; }
    if (K.KeyD) { mx += rx; mz += rz; }
    if (K.Space) my += 1;
    if (K.ControlLeft) my -= 1;
    CAM.fx += mx * sp; CAM.fy = clamp(CAM.fy + my * sp, 1.5, 1400); CAM.fz += mz * sp;
    CAM.x = CAM.fx; CAM.y = CAM.fy; CAM.z = CAM.fz;
    CAM.tx = CAM.x + fx; CAM.ty = CAM.y + fy; CAM.tz = CAM.z + fz;
    return;
  }

  const ride = PL.inCar;
  const tx = ride ? CAR.x : PL.x;
  const tz = ride ? CAR.z : PL.z;
  const ty = (ride ? CAR.y + 1.35 : PL.y + 1.45);
  CAM.want = clamp(CAM.want, 3.0, 46);
  let want = ride ? Math.max(CAM.want, 7.6) : CAM.want;
  want += (ride ? Math.abs(CAR.spd) * 0.085 : 0);
  let pitch = CAM.pitch, d = 0, dirx = 0, diry = 0, dirz = 0, dl = 1;
  for (let attempt = 0; attempt < 3; attempt++) {
    const cp = Math.cos(pitch);
    dirx = -Math.sin(CAM.yaw) * cp; diry = Math.sin(pitch) + 0.22; dirz = -Math.cos(CAM.yaw) * cp;
    dl = Math.hypot(dirx, diry, dirz) || 1;
    d = cameraRayClear(tx, ty, tz, dirx / dl, diry / dl, dirz / dl, want);
    if (d > want * 0.74 || pitch > 1.0) break;
    pitch = Math.min(1.12, pitch + 0.34);          /* climb over whatever is in the way */
  }
  d = Math.max(d, 2.6);
  CAM.dist += (d - CAM.dist) * Math.min(1, dt * (d < CAM.dist ? 22 : 7));
  const sh = CAM.shake;
  CAM.x = tx + dirx / dl * CAM.dist + (Math.random() - 0.5) * sh;
  CAM.y = Math.max(0.55, ty + diry / dl * CAM.dist) + (Math.random() - 0.5) * sh;
  CAM.z = tz + dirz / dl * CAM.dist + (Math.random() - 0.5) * sh;
  CAM.tx = tx; CAM.ty = ty + 0.25; CAM.tz = tz;
  CAM.shake *= Math.pow(0.02, dt);
  CAM.fx = CAM.x; CAM.fy = CAM.y; CAM.fz = CAM.z;
}

/* ======================================================================== */
/*  SIMULATION                                                              */
/* ======================================================================== */
function stepPlayer(dt) {
  const run = K.ShiftLeft || K.ShiftRight;
  let ix = 0, iz = 0;
  if (K.KeyW) iz += 1; if (K.KeyS) iz -= 1;
  if (K.KeyA) ix -= 1; if (K.KeyD) ix += 1;
  const mag = Math.hypot(ix, iz);
  const target = mag > 0.01 ? (run ? RUN : WALK) : 0;
  let wx = 0, wz = 0;
  if (mag > 0.01) {
    ix /= mag; iz /= mag;
    const fx = Math.sin(CAM.yaw), fz = Math.cos(CAM.yaw);
    wx = fx * iz + fz * ix; wz = fz * iz - fx * ix;
    const l = Math.hypot(wx, wz) || 1; wx /= l; wz /= l;
    PL.yaw = angWrap(PL.yaw + angWrap(Math.atan2(wx, wz) - PL.yaw) * Math.min(1, dt * 13));
  }
  const acc = PL.air > 0 ? 7 : 26;
  PL.vx += (wx * target - PL.vx) * Math.min(1, dt * acc);
  PL.vz += (wz * target - PL.vz) * Math.min(1, dt * acc);
  if (K.Space && PL.air <= 0) { PL.vy = 7.0; PL.air = 1; AUD.blip(560, 0.05, 0.05); }
  PL.vy -= GRAV * dt;
  PL.y += PL.vy * dt;
  if (PL.y <= 0) { PL.y = 0; PL.vy = 0; PL.air = 0; }
  const p = { x: PL.x + PL.vx * dt, y: PL.y, z: PL.z + PL.vz * dt };
  if (collide(p, PL_R)) {
    /* slide along the wall rather than stopping dead */
    const n = [collide.nx, collide.nz];
    const vn = PL.vx * n[0] + PL.vz * n[1];
    if (vn < 0) { PL.vx -= n[0] * vn; PL.vz -= n[1] * vn; }
  }
  PL.x = clamp(p.x, MINX + 4, MAXX - 4); PL.z = clamp(p.z, MINZ + 4, MAXZ - 4);
  PL.speed = Math.hypot(PL.vx, PL.vz);
  PL.phase += PL.speed * dt * (run ? 1.5 : 2.0);
  if (PL.speed > 0.6 && PL.air <= 0) {
    const st = Math.floor(PL.phase / Math.PI);
    if (st !== PL._st) { PL._st = st; AUD.step(run); }
  }
}

function stepCar(dt) {
  const thr = (K.KeyW ? 1 : 0) - (K.KeyS ? 1 : 0);
  const steerIn = (K.KeyA ? 1 : 0) - (K.KeyD ? 1 : 0);
  const hand = !!K.Space;
  const boost = (K.ShiftLeft || K.ShiftRight) ? 1.34 : 1.0;
  const sp = CAR.spd;
  const grip = hand ? 0.35 : 1.0;

  /* engine / brake */
  if (thr > 0) CAR.spd += (sp < 0 ? 26 : 10.5 * (1 - Math.abs(sp) / (CAR_MAX * boost) * 0.82)) * dt;
  else if (thr < 0) CAR.spd -= (sp > 0.4 ? 22 : 9.0) * dt;
  else CAR.spd -= sp * 1.05 * dt;
  if (hand) CAR.spd -= sp * 1.9 * dt;
  CAR.spd = clamp(CAR.spd, CAR_REV, CAR_MAX * boost);
  CAR.brake = thr < 0 && sp > 1 ? 1 : hand ? 1 : 0;

  /* steering falls off with speed, as a heavy sedan does */
  const maxSteer = lerp(0.52, 0.13, clamp(Math.abs(sp) / 26, 0, 1));
  CAR.steer += (steerIn * maxSteer - CAR.steer) * Math.min(1, dt * 9);
  const turn = CAR.steer * (sp / (1 + Math.abs(sp) * 0.055)) * 0.42 * grip;
  CAR.yaw += turn * dt * (sp < -0.1 ? -1 : 1) * 2.1;
  CAR.drift = lerp(CAR.drift, hand && Math.abs(sp) > 6 ? Math.abs(turn) * 2.2 : 0, Math.min(1, dt * 6));

  const fx = Math.sin(CAR.yaw), fz = Math.cos(CAR.yaw);
  let nx = CAR.x + fx * sp * dt, nz = CAR.z + fz * sp * dt;
  /* two probes so a corner clips instead of swallowing the car */
  let hitAny = false;
  for (const off of [CAR_L * 0.34, -CAR_L * 0.34]) {
    const p = { x: nx + fx * off, y: 0.8, z: nz + fz * off };
    if (collide(p, CAR_W * 0.52)) {
      nx = p.x - fx * off; nz = p.z - fz * off;
      hitAny = true;
    }
  }
  if (hitAny) {
    const hard = Math.abs(CAR.spd) > 9;
    CAR.spd *= Math.abs(CAR.spd) > 2 ? 0.42 : 0;
    if (performance.now() - (CAR._lastHit || 0) > 280) {
      CAR._lastHit = performance.now();
      CAM.shake = Math.min(0.5, Math.abs(sp) * 0.016);
      AUD.crash(hard);
      if (hard) GAME.bumps++;
    }
  }
  CAR.x = clamp(nx, MINX + 5, MAXX - 5); CAR.z = clamp(nz, MINZ + 5, MAXZ - 5);
  CAR.wheel += CAR.spd * dt / 0.33;
  if (PL.inCar) { PL.x = CAR.x; PL.z = CAR.z; PL.y = 0; }
}

function tryEnterExit() {
  if (PL.inCar) {
    const sx = Math.cos(CAR.yaw), sz = -Math.sin(CAR.yaw);
    const p = { x: CAR.x + sx * 2.1, y: 1, z: CAR.z + sz * 2.1 };
    collide(p, 0.6);
    PL.x = p.x; PL.z = p.z; PL.y = 0; PL.vx = PL.vz = 0;
    PL.inCar = false; CAR.spd *= 0.2;
    $('speedo').style.display = 'none';
    AUD.door();
  } else {
    if (Math.hypot(PL.x - CAR.x, PL.z - CAR.z) < 3.8) {
      PL.inCar = true; CAM.want = Math.max(CAM.want, 8.0);
      $('speedo').style.display = 'block';
      AUD.door();
    }
  }
}

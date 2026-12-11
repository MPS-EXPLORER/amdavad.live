/* ======================================================================== */
/*  CITY LIFE — traffic and people on the real street network              */
/* ======================================================================== */
const CARCOL = [
  [0.86, 0.87, 0.88], [0.80, 0.81, 0.83], [0.10, 0.11, 0.12], [0.26, 0.28, 0.32],
  [0.52, 0.10, 0.12], [0.10, 0.22, 0.46], [0.36, 0.40, 0.36], [0.70, 0.72, 0.74],
  [0.92, 0.90, 0.86], [0.18, 0.34, 0.30]
];
const SKIN = [[0.86, 0.72, 0.60], [0.74, 0.58, 0.46], [0.92, 0.80, 0.70], [0.56, 0.42, 0.33]];
const CLOTH = [
  [0.12, 0.13, 0.16], [0.18, 0.20, 0.26], [0.30, 0.31, 0.34], [0.55, 0.14, 0.16],
  [0.14, 0.28, 0.48], [0.72, 0.70, 0.66], [0.22, 0.34, 0.26], [0.42, 0.22, 0.34]
];

const TRAF = [], PEDS = [];
const _o = {};

function randDriveNear(x, z, maxTier, radius) {
  for (let tries = 0; tries < 36; tries++) {
    const i = (Math.random() * DRIVE.length) | 0;
    const L = DRIVE[i];
    if (L.tier > maxTier) continue;
    const t = Math.random() * L.len;
    lineAt(i, t, _o);
    if (Math.hypot(_o.x - x, _o.z - z) < radius) return { li: i, t };
  }
  return null;
}
function spawnCar(x, z, far) {
  const s = randDriveNear(x, z, 4, far || 420);
  if (!s) return null;
  const c = CARCOL[(Math.random() * CARCOL.length) | 0];
  const kind = Math.random();
  return {
    li: s.li, t: s.t, dir: Math.random() < 0.5 ? 1 : -1,
    spd: 0, want: 7 + Math.random() * 9, col: c, wheel: 0,
    van: kind > 0.82, kei: kind < 0.30, x: 0, z: 0, yaw: 0, brake: 0
  };
}
function spawnPed(x, z, far) {
  const s = randDriveNear(x, z, 6, far || 220);
  if (!s) return null;
  return {
    li: s.li, t: s.t, dir: Math.random() < 0.5 ? 1 : -1,
    side: Math.random() < 0.5 ? 1 : -1,
    spd: 1.05 + Math.random() * 0.75, phase: Math.random() * 10,
    cloth: CLOTH[(Math.random() * CLOTH.length) | 0],
    skin: SKIN[(Math.random() * SKIN.length) | 0],
    hat: Math.random() < 0.18, bag: Math.random() < 0.45,
    x: 0, z: 0, yaw: 0
  };
}
function setTrafficCount(n) {
  while (TRAF.length > n) TRAF.pop();
  while (TRAF.length < n) { const c = spawnCar(CAM.fx, CAM.fz, 520); if (!c) break; TRAF.push(c); }
  const pn = Math.round(n * 1.5);
  while (PEDS.length > pn) PEDS.pop();
  while (PEDS.length < pn) { const p = spawnPed(CAM.fx, CAM.fz, 260); if (!p) break; PEDS.push(p); }
}

function stepTraffic(dt) {
  const ex = PL.inCar ? CAR.x : PL.x, ez = PL.inCar ? CAR.z : PL.z;
  for (let i = 0; i < TRAF.length; i++) {
    const c = TRAF[i];
    const L = DRIVE[c.li];
    /* keep to the left, as Japan does */
    lineAt(c.li, c.t, _o);
    const sx = _o.dz * c.dir, sz = -_o.dx * c.dir;
    c.x = _o.x + sx * Math.min(L.hw * 0.46, 4.2);
    c.z = _o.z + sz * Math.min(L.hw * 0.46, 4.2);
    c.yaw = Math.atan2(_o.dx * c.dir, _o.dz * c.dir);

    /* slow down for whatever is in front */
    let want = c.want;
    const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw);
    for (let j = 0; j < TRAF.length; j++) {
      if (j === i) continue;
      const o = TRAF[j];
      const dx = o.x - c.x, dz = o.z - c.z;
      const ahead = dx * fx + dz * fz;
      if (ahead > 0.5 && ahead < 11 && Math.abs(dx * fz - dz * fx) < 2.0) { want = Math.min(want, ahead * 0.55); }
    }
    const dpx = CAR.x - c.x, dpz = CAR.z - c.z;
    if (PL.inCar) {
      const ahead = dpx * fx + dpz * fz;
      if (ahead > 0.5 && ahead < 12 && Math.abs(dpx * fz - dpz * fx) < 2.2) want = Math.min(want, ahead * 0.4);
    }
    c.brake = want < c.spd - 1 ? 1 : 0;
    c.spd += clamp(want - c.spd, -14 * dt, 5 * dt);
    c.spd = Math.max(0, c.spd);
    c.t += c.spd * dt * c.dir;
    c.wheel += c.spd * dt / 0.32;

    if (c.t > L.len || c.t < 0) {
      const nx = nextLine(c.li, c.t > L.len ? 1 : 0);
      if (nx) {
        c.li = nx[0];
        c.dir = nx[1] === 0 ? 1 : -1;
        c.t = nx[1] === 0 ? 0.5 : DRIVE[c.li].len - 0.5;
      } else { c.dir *= -1; c.t = clamp(c.t, 0.5, L.len - 0.5); }
    }
    if ((c.x - ex) ** 2 + (c.z - ez) ** 2 > 620 * 620) {
      const n2 = spawnCar(ex, ez, 430);
      if (n2) TRAF[i] = n2;
    }
    /* the taxi shoves traffic around rather than driving through it */
    if (PL.inCar) {
      const d = Math.hypot(dpx, dpz);
      if (d < 3.0 && d > 0.01) {
        const push = (3.0 - d) * 0.5;
        CAR.x -= dpx / d * push; CAR.z -= dpz / d * push;
        c.spd *= 0.6;
        if (Math.abs(CAR.spd) > 7 && performance.now() - (CAR._lastHit || 0) > 300) {
          CAR._lastHit = performance.now(); CAR.spd *= 0.55;
          CAM.shake = 0.12; AUD.crash(false); GAME.bumps++;
        }
      }
    }
  }
  for (let i = 0; i < PEDS.length; i++) {
    const p = PEDS[i], L = DRIVE[p.li];
    lineAt(p.li, p.t, _o);
    const sx = _o.dz * p.side, sz = -_o.dx * p.side;
    const off = Math.min(L.hw + 1.3, L.hw + 1.3);
    p.x = _o.x + sx * off; p.z = _o.z + sz * off;
    p.yaw = Math.atan2(_o.dx * p.dir, _o.dz * p.dir);
    p.t += p.spd * dt * p.dir;
    p.phase += p.spd * dt * 2.3;
    if (p.t > L.len || p.t < 0) {
      const nx = nextLine(p.li, p.t > L.len ? 1 : 0);
      if (nx) { p.li = nx[0]; p.dir = nx[1] === 0 ? 1 : -1; p.t = nx[1] === 0 ? 0.4 : DRIVE[p.li].len - 0.4; }
      else { p.dir *= -1; p.t = clamp(p.t, 0.4, L.len - 0.4); }
    }
    if ((p.x - ex) ** 2 + (p.z - ez) ** 2 > 300 * 300) {
      const n2 = spawnPed(ex, ez, 230);
      if (n2) PEDS[i] = n2;
    }
  }
}

/* ======================================================================== */
/*  MODELS — everything the player sees up close, as boxes                  */
/* ======================================================================== */
function drawPerson(x, z, yaw, phase, cloth, skin, hat, bag, y0) {
  const y = y0 || 0;
  const sw = Math.sin(phase), sw2 = Math.sin(phase + Math.PI);
  const bob = Math.abs(Math.cos(phase)) * 0.035;
  const c = cloth, s = skin;
  /* legs */
  dyn(x, y + 0.42, z, yaw, 0.165, 0.84, 0.19, sw * 0.62, 0.12, 0.13, 0.17, 0);
  dyn(x, y + 0.42, z, yaw, 0.165, 0.84, 0.19, sw2 * 0.62, 0.12, 0.13, 0.17, 0);
  /* torso + head */
  dyn(x, y + 1.14 + bob, z, yaw, 0.40, 0.62, 0.25, 0, c[0], c[1], c[2], 0);
  dyn(x, y + 1.42 + bob, z, yaw, 0.30, 0.10, 0.22, 0, c[0] * 1.1, c[1] * 1.1, c[2] * 1.1, 0);
  dyn(x, y + 1.60 + bob, z, yaw, 0.21, 0.24, 0.21, 0, s[0], s[1], s[2], 0);
  dyn(x, y + 1.70 + bob, z, yaw, 0.225, 0.09, 0.225, 0, hat ? 0.85 : 0.10, hat ? 0.84 : 0.09, hat ? 0.80 : 0.10, 0);
  /* arms */
  dyn(x, y + 1.10 + bob, z, yaw, 0.12, 0.56, 0.14, sw2 * 0.5, c[0] * 0.9, c[1] * 0.9, c[2] * 0.9, 0);
  dyn(x, y + 1.10 + bob, z, yaw, 0.12, 0.56, 0.14, sw * 0.5, c[0] * 0.9, c[1] * 0.9, c[2] * 0.9, 0);
  if (bag) {
    const bx = Math.cos(yaw) * 0.30, bz = -Math.sin(yaw) * 0.30;
    dyn(x + bx, y + 0.80 + bob + sw * 0.05, z + bz, yaw, 0.30, 0.26, 0.11, 0, 0.22, 0.17, 0.14, 0);
  }
}

function drawCarModel(x, z, yaw, col, wheel, brake, isTaxi, night, reverse) {
  const bw = isTaxi ? 1.78 : 1.70, bl = isTaxi ? 4.42 : 4.16;
  const c = col;
  const fx = Math.sin(yaw), fz = Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);
  /* sills, body, shoulder, greenhouse */
  dyn(x, 0.40, z, yaw, bw * 0.98, 0.26, bl * 0.97, 0, c[0] * 0.5, c[1] * 0.5, c[2] * 0.52, 0);
  dyn(x, 0.62, z, yaw, bw, 0.34, bl, 0,
    isTaxi ? 0.90 : c[0], isTaxi ? 0.84 : c[1], isTaxi ? 0.54 : c[2], 0);   /* cream lower door */
  dyn(x, 0.86, z, yaw, bw, 0.22, bl, 0, c[0], c[1], c[2], 0);
  dyn(x, 1.00, z, yaw, bw * 0.97, 0.20, bl * 0.90, 0, c[0] * 1.08, c[1] * 1.08, c[2] * 1.08, 0);
  dyn(x - fx * 0.22, 1.30, z - fz * 0.22, yaw, bw * 0.88, 0.50, bl * 0.42, 0,
    c[0] * 0.9, c[1] * 0.9, c[2] * 0.9, 0);
  /* glass: windscreen, rear screen, side lights */
  dyn(x + fx * 0.72, 1.30, z + fz * 0.72, yaw, bw * 0.80, 0.42, 0.10, 0, 0.10, 0.13, 0.17, 0);
  dyn(x - fx * 1.18, 1.30, z - fz * 1.18, yaw, bw * 0.78, 0.38, 0.10, 0, 0.10, 0.13, 0.17, 0);
  for (const b of [-1, 1])
    dyn(x - fx * 0.22 + rx * b * bw * 0.45, 1.30, z - fz * 0.22 + rz * b * bw * 0.45, yaw,
      0.08, 0.36, bl * 0.36, 0, 0.10, 0.13, 0.17, 0);
  /* wheels */
  for (const [a, b] of [[bl * 0.30, 1], [bl * 0.30, -1], [-bl * 0.32, 1], [-bl * 0.32, -1]]) {
    dyn(x + fx * a + rx * b * bw * 0.50, 0.33, z + fz * a + rz * b * bw * 0.50, yaw,
      0.22, 0.62, 0.62, wheel, 0.042, 0.045, 0.050, 0);
  }
  /* lamps */
  const lamp = night ? 2.1 : 0.10;
  for (const b of [-1, 1]) {
    dyn(x + fx * (bl * 0.49) + rx * b * bw * 0.32, 0.74, z + fz * (bl * 0.49) + rz * b * bw * 0.32,
      yaw, 0.40, 0.22, 0.09, 0, 1.0, 0.97, 0.90, lamp);
    dyn(x - fx * (bl * 0.49) + rx * b * bw * 0.33, 0.78, z - fz * (bl * 0.49) + rz * b * bw * 0.33,
      yaw, 0.38, 0.20, 0.09, 0, 1.0, 0.10, 0.07, brake ? 3.0 : (night ? 1.1 : 0.45));
  }
  if (reverse) dyn(x - fx * (bl * 0.48), 0.78, z - fz * (bl * 0.48), yaw, 0.24, 0.16, 0.08, 0, 1, 1, 1, 1.8);
  if (isTaxi) {
    /* the 行灯 roof sign and the 空車 lamp */
    dyn(x + fx * 0.05, 1.63, z + fz * 0.05, yaw, 0.60, 0.26, 0.34, 0,
      1.0, 0.88, 0.48, night ? 1.6 : 0.5);
    dyn(x + fx * (bl * 0.26), 1.14, z + fz * (bl * 0.26), yaw, 0.26, 0.11, 0.05, 0,
      1.0, 0.18, 0.12, GAME.fare ? 0.15 : 1.4);
  }
}

/* ======================================================================== */
/*  NIGHT LIGHTING — pools under the lamps, headlights, shop spill          */
/* ======================================================================== */
function emitLights(night) {
  const ex = CAM.fx, ez = CAM.fz;
  if (night > 0.02) {
    const R = 190, R2 = R * R;
    for (let i = 0; i < LAMPS.length; i += 3) {
      const x = LAMPS[i], z = LAMPS[i + 1], h = LAMPS[i + 2];
      const d2 = (x - ex) ** 2 + (z - ez) ** 2;
      if (d2 > R2) continue;
      const f = 1 - d2 / R2;
      pool(x, 0.30, z, h * 0.92, 1.0, 0.86, 0.60, 0.42 * night * f);
      if (d2 < 3600) pool(x, h - 0.1, z, 2.0, 1.0, 0.90, 0.68, 0.38 * night);
    }
    for (let i = 0; i < VENDS.length; i += 2) {
      const x = VENDS[i], z = VENDS[i + 1];
      const d2 = (x - ex) ** 2 + (z - ez) ** 2;
      if (d2 > 14000) continue;
      pool(x, 0.26, z, 3.4, 0.92, 0.96, 1.0, 0.38 * night);
    }
  }
  /* headlight wash on the road */
  const hl = (x, z, yaw, night2, big) => {
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    pool(x + fx * 7.0, 0.22, z + fz * 7.0, big ? 9 : 7, 1.0, 0.95, 0.85, 0.62 * night2);
    pool(x - fx * 2.6, 0.22, z - fz * 2.6, 3.4, 1.0, 0.18, 0.12, 0.5 * night2);
  };
  if (night > 0.05) {
    if (PL.inCar || Math.hypot(CAR.x - ex, CAR.z - ez) < 160) hl(CAR.x, CAR.z, CAR.yaw, night, true);
    for (const c of TRAF) {
      if ((c.x - ex) ** 2 + (c.z - ez) ** 2 > 230 * 230) continue;
      hl(c.x, c.z, c.yaw, night, false);
    }
  }
}

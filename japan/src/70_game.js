/* ======================================================================== */
/*  GAME STATE, FARES, HUD, SOUND                                           */
/* ======================================================================== */
const GAME = {
  phase: 'boot', tod: 7.33, todRate: 24 / 960, cash: 0, fares: 0, bumps: 0,
  fare: null, drawDist: 1300, shadows: true, bloom: true, stats: false,
  traffic: 55, renderScale: 1, best: 0
};
let HUDON = true;

/* ------------------------------------------------------------- sound ---- */
const AUD = {
  ctx: null, muted: false, on: false,
  start() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const c = this.ctx = new AC();
    this.master = c.createGain(); this.master.gain.value = 0.9; this.master.connect(c.destination);
    /* two seconds of noise, reused for everything rough */
    const len = c.sampleRate * 2;
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + w * 0.22) * 0.94; d[i] = last; }
    this.noise = buf;
    /* city ambience */
    const amb = c.createBufferSource(); amb.buffer = buf; amb.loop = true;
    const af = c.createBiquadFilter(); af.type = 'lowpass'; af.frequency.value = 520;
    this.ambG = c.createGain(); this.ambG.gain.value = 0.0;
    amb.connect(af).connect(this.ambG).connect(this.master); amb.start();
    /* engine: two detuned saws through a lowpass */
    this.engG = c.createGain(); this.engG.gain.value = 0;
    this.engF = c.createBiquadFilter(); this.engF.type = 'lowpass'; this.engF.frequency.value = 760;
    this.engF.connect(this.engG).connect(this.master);
    this.o1 = c.createOscillator(); this.o1.type = 'sawtooth'; this.o1.frequency.value = 60;
    this.o2 = c.createOscillator(); this.o2.type = 'square'; this.o2.frequency.value = 90;
    const g2 = c.createGain(); g2.gain.value = 0.35;
    this.o1.connect(this.engF); this.o2.connect(g2).connect(this.engF);
    this.o1.start(); this.o2.start();
    this.on = true;
  },
  tick(dt, night) {
    if (!this.on) return;
    const t = this.ctx.currentTime;
    const want = this.muted ? 0 : lerp(0.045, 0.022, night);
    this.ambG.gain.setTargetAtTime(want, t, 0.6);
    const sp = PL.inCar ? Math.abs(CAR.spd) : 0;
    const rev = 58 + sp * 7.4;
    this.o1.frequency.setTargetAtTime(rev, t, 0.08);
    this.o2.frequency.setTargetAtTime(rev * 1.5, t, 0.08);
    this.engF.frequency.setTargetAtTime(420 + sp * 46, t, 0.1);
    const eg = this.muted || !PL.inCar ? 0 : 0.030 + Math.min(sp / CAR_MAX, 1) * 0.055;
    this.engG.gain.setTargetAtTime(eg, t, 0.12);
  },
  blip(f, dur, gain, type) {
    if (!this.on || this.muted) return;
    const c = this.ctx, t = c.currentTime;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type || 'sine'; o.frequency.value = f;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master); o.start(t); o.stop(t + dur + 0.02);
  },
  burst(dur, gain, freq, q) {
    if (!this.on || this.muted) return;
    const c = this.ctx, t = c.currentTime;
    const s = c.createBufferSource(); s.buffer = this.noise;
    s.playbackRate.value = 0.8 + Math.random() * 0.5;
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q || 1;
    const g = c.createGain();
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(this.master);
    s.start(t, Math.random()); s.stop(t + dur + 0.02);
  },
  step(run) { this.burst(0.07, run ? 0.075 : 0.045, 1700, 1.4); },
  crash(hard) { this.burst(hard ? 0.34 : 0.14, hard ? 0.30 : 0.13, hard ? 220 : 520, 0.7);
    if (hard) this.blip(90, 0.3, 0.14, 'square'); },
  door() { this.burst(0.11, 0.10, 380, 1.1); },
  cash() { [784, 988, 1319].forEach((f, i) => setTimeout(() => this.blip(f, 0.22, 0.10, 'triangle'), i * 85)); },
  alert() { this.blip(330, 0.14, 0.09, 'square'); }
};

/* ------------------------------------------------------------- toasts --- */
function toast(msg, cls) {
  const box = $('toasts');
  const d = document.createElement('div');
  d.className = 'toast' + (cls ? ' ' + cls : '');
  d.innerHTML = msg;
  box.appendChild(d);
  setTimeout(() => { d.classList.add('out'); setTimeout(() => d.remove(), 520); }, cls === 'big' ? 2400 : 1900);
  while (box.children.length > 4) box.firstChild.remove();
}

/* -------------------------------------------------------------- fares --- */
function pickPlace(fromX, fromZ, lo, hi) {
  const cand = [];
  for (const p of PLACES) {
    const d = Math.hypot(p.x - fromX, p.z - fromZ);
    if (d >= lo && d <= hi) cand.push(p);
  }
  if (!cand.length) return PLACES[(Math.random() * PLACES.length) | 0];
  return cand[(Math.random() * cand.length) | 0];
}
function newFare() {
  const px = PL.inCar ? CAR.x : PL.x, pz = PL.inCar ? CAR.z : PL.z;
  const up = pickPlace(px, pz, 90, 1100);
  const down = pickPlace(up.x, up.z, 420, 2400);
  GAME.fare = {
    stage: 'pickup', up, down, dwell: 0,
    dist: Math.hypot(down.x - up.x, down.z - up.z), limit: 0, left: 0,
    reward: 0, bumpsAt: GAME.bumps
  };
  AUD.alert();
  toast('New fare &mdash; ' + up.n, '');
}
function stepFare(dt) {
  const f = GAME.fare;
  if (!f) return;
  const px = PL.inCar ? CAR.x : PL.x, pz = PL.inCar ? CAR.z : PL.z;
  const tgt = f.stage === 'pickup' ? f.up : f.down;
  const d = Math.hypot(tgt.x - px, tgt.z - pz);
  const slow = PL.inCar ? Math.abs(CAR.spd) < 3.2 : true;
  const near = d < (PL.inCar ? 16 : 11);
  if (near && slow) f.dwell += dt; else f.dwell = 0;

  if (f.stage === 'pickup' && (f.dwell > 0.3 || (near && K.KeyE))) {
    f.stage = 'drop';
    f.limit = f.dist / 8.6 + 52;
    f.left = f.limit;
    f.reward = Math.round(240 + f.dist * 2.15);
    AUD.door(); AUD.blip(660, 0.18, 0.09, 'triangle');
    toast('Passenger aboard &mdash; ' + f.down.n + ' &middot; &yen;' + f.reward.toLocaleString(), '');
  } else if (f.stage === 'drop') {
    f.left -= dt;
    if (f.dwell > 0.45 || (near && K.KeyE && slow)) {
      const hit = GAME.bumps - f.bumpsAt;
      const pen = Math.min(f.reward * 0.5, hit * 60);
      const got = Math.max(60, Math.round(f.reward - pen + Math.max(0, f.left) * 2.4));
      GAME.cash += got; GAME.fares++;
      if (got > GAME.best) GAME.best = got;
      AUD.cash();
      toast('Fare paid &nbsp;&yen;' + got.toLocaleString() +
        (pen > 0 ? ' <span style="color:#ff9a8a">&minus;&yen;' + Math.round(pen) + ' damage</span>' : ''),
        'big yen');
      GAME.fare = null;
      setTimeout(() => { if (GAME.phase === 'play') newFare(); }, 1600);
    } else if (f.left <= 0) {
      toast('Passenger gave up and walked', '');
      AUD.blip(180, 0.4, 0.1, 'sawtooth');
      GAME.fare = null;
      setTimeout(() => { if (GAME.phase === 'play') newFare(); }, 1400);
    }
  }
}

/* ---------------------------------------------------------------- HUD --- */
const PHASES = [[0, 'Night'], [5, 'Dawn'], [7.5, 'Morning'], [11, 'Midday'],
  [15, 'Afternoon'], [16.6, 'Golden hour'], [18, 'Dusk'], [19.5, 'Night']];
function phaseName(t) { let n = 'Night'; for (const [h, s] of PHASES) if (t >= h) n = s; return n; }
function fmtClock(t) {
  const h = Math.floor(t) % 24, m = Math.floor((t - Math.floor(t)) * 60);
  return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
}
let hudAcc = 0;
function updateHUD(dt) {
  hudAcc += dt;
  if (hudAcc < 0.1) return;
  hudAcc = 0;
  const px = PL.inCar ? CAR.x : PL.x, pz = PL.inCar ? CAR.z : PL.z;
  const a = nearestArea(px, pz), p = nearestPlace(px, pz);
  $('place').textContent = a ? a.n : 'Tokyo';
  $('placesub').textContent = p ? (p.k === 'street' ? 'near ' + p.n : p.n) : '—';
  $('clock').textContent = fmtClock(GAME.tod);
  $('phase').textContent = phaseName(GAME.tod);
  $('cash').textContent = '¥' + GAME.cash.toLocaleString();

  const f = GAME.fare;
  if (f) {
    const tgt = f.stage === 'pickup' ? f.up : f.down;
    const d = Math.hypot(tgt.x - px, tgt.z - pz);
    $('objk').textContent = f.stage === 'pickup' ? 'Pick up' : 'Drop off';
    $('objt').textContent = tgt.n + (tgt.k && tgt.k !== 'district' ? '  ·  ' + tgt.k : '');
    let s = (d > 950 ? (d / 1000).toFixed(2) + ' km' : Math.round(d) + ' m') + ' away';
    if (f.stage === 'drop') s += '  ·  <b>' + Math.max(0, f.left).toFixed(0) + ' s</b>  ·  ¥' + f.reward.toLocaleString();
    else s += PL.inCar ? '  ·  pull up and stop' : '  ·  walk there or take the taxi';
    $('objd').innerHTML = s;
    $('objbar').style.display = f.stage === 'drop' ? 'block' : 'none';
    if (f.stage === 'drop') {
      const r = clamp(f.left / f.limit, 0, 1);
      $('objbarf').style.width = (r * 100).toFixed(1) + '%';
      $('objbarf').style.background = r < 0.25 ? '#e8503a' : r < 0.5 ? '#ffc24a' : '#59d8ff';
    }
  } else {
    $('objk').textContent = 'Free roam';
    $('objt').textContent = GAME.fares ? GAME.fares + ' fares · ¥' + GAME.cash.toLocaleString() : 'Looking for a fare';
    $('objd').innerHTML = 'Bunkyo · Chiyoda · Shinjuku';
    $('objbar').style.display = 'none';
  }

  if (PL.inCar) {
    const kmh = Math.abs(CAR.spd) * 3.6;
    $('spd').innerHTML = Math.round(kmh) + '<span>KM/H</span>';
    $('gear').textContent = CAR.spd < -0.4 ? 'Reverse' : Math.abs(CAR.spd) < 0.3 ? 'Idling'
      : K.Space ? 'Handbrake' : kmh > 78 ? 'Flying' : 'Driving';
    $('spdbarf').style.width = clamp(kmh / 118 * 100, 0, 100) + '%';
  }
  /* the prompt that tells you what the nearest key does */
  const pr = $('prompt');
  if (!PL.inCar && Math.hypot(PL.x - CAR.x, PL.z - CAR.z) < 4.2) {
    pr.style.display = 'block'; $('promptt').textContent = 'Get into the taxi';
  } else if (PL.inCar && Math.abs(CAR.spd) < 0.6) {
    pr.style.display = 'block'; $('promptt').textContent = 'Step out';
  } else pr.style.display = 'none';

  if (GAME.stats) {
    $('stats').style.display = 'block';
    $('stats').textContent =
      PERF.ms.toFixed(1) + ' ms  ·  ' + Math.round(1000 / Math.max(PERF.ms, 0.01)) + ' fps  ·  ' +
      STAT.calls + ' draws  ·  ' + (STAT.inst / 1000).toFixed(1) + 'k instances  ·  ' +
      TRAF.length + ' cars  ·  ' + PEDS.length + ' people';
  } else $('stats').style.display = 'none';
}

/* ------------------------------------------------------------ minimap --- */
const MM = $('mm'), MMG = MM.getContext('2d');
function drawMinimap() {
  const S = MM.width, half = S / 2;
  const span = 560;                             /* metres across the minimap */
  const sc = MMB._sc, px = PL.inCar ? CAR.x : PL.x, pz = PL.inCar ? CAR.z : PL.z;
  const sx = (px - MINX) * sc, sz = (pz - MINZ) * sc;
  const src = span * sc;
  MMG.clearRect(0, 0, S, S);
  MMG.fillStyle = '#0a0d13'; MMG.fillRect(0, 0, S, S);
  MMG.drawImage(MMB, sx - src / 2, sz - src / 2, src, src, 0, 0, S, S);
  const toMM = (x, z) => [(x - px) / span * S + half, (z - pz) / span * S + half];

  /* fare markers */
  const f = GAME.fare;
  if (f) {
    const tgt = f.stage === 'pickup' ? f.up : f.down;
    const [mx, my] = toMM(tgt.x, tgt.z);
    const cx = clamp(mx, 12, S - 12), cy = clamp(my, 12, S - 12);
    MMG.beginPath(); MMG.arc(cx, cy, 11, 0, TAU);
    MMG.fillStyle = f.stage === 'pickup' ? 'rgba(255,194,74,.28)' : 'rgba(89,216,255,.28)';
    MMG.fill();
    MMG.beginPath(); MMG.arc(cx, cy, 5.5, 0, TAU);
    MMG.fillStyle = f.stage === 'pickup' ? '#ffc24a' : '#59d8ff'; MMG.fill();
    if (mx !== cx || my !== cy) { MMG.strokeStyle = 'rgba(255,255,255,.35)'; MMG.lineWidth = 1.5;
      MMG.beginPath(); MMG.moveTo(half, half); MMG.lineTo(cx, cy); MMG.stroke(); }
  }
  /* the taxi, when you are not in it */
  if (!PL.inCar) {
    const [mx, my] = toMM(CAR.x, CAR.z);
    if (mx > 0 && mx < S && my > 0 && my < S) {
      MMG.fillStyle = '#ffe08a';
      MMG.fillRect(mx - 3.5, my - 3.5, 7, 7);
    }
  }
  /* traffic, as faint dots */
  MMG.fillStyle = 'rgba(200,210,225,.5)';
  for (const c of TRAF) {
    const [mx, my] = toMM(c.x, c.z);
    if (mx > 0 && mx < S && my > 0 && my < S) MMG.fillRect(mx - 1.4, my - 1.4, 2.8, 2.8);
  }
  /* the player arrow */
  const yaw = PL.inCar ? CAR.yaw : PL.yaw;
  MMG.save(); MMG.translate(half, half); MMG.rotate(-yaw);
  MMG.beginPath(); MMG.moveTo(0, -12); MMG.lineTo(8, 9); MMG.lineTo(0, 4.5); MMG.lineTo(-8, 9);
  MMG.closePath();
  MMG.fillStyle = '#e8503a'; MMG.fill();
  MMG.strokeStyle = 'rgba(255,255,255,.85)'; MMG.lineWidth = 1.6; MMG.stroke();
  MMG.restore();
}

/* --------------------------------------------------------- pause menu --- */
function togglePause() {
  if (GAME.phase === 'boot') return;
  if (GAME.phase === 'play') {
    GAME.phase = 'pause'; $('menu').classList.add('on');
    if (document.pointerLockElement) document.exitPointerLock();
  } else {
    GAME.phase = 'play'; $('menu').classList.remove('on');
  }
}
function bindUI() {
  const sync = () => {
    $('oTime').value = fmtClock(GAME.tod);
    $('oDist').value = GAME.drawDist + ' m';
    $('oRes').value = Math.round(GAME.renderScale * 100) + '%';
    $('oTraf').value = GAME.traffic;
    $('sTime').value = GAME.tod;
  };
  $('sTime').oninput = e => { GAME.tod = +e.target.value % 24; sync(); };
  $('sDist').oninput = e => { GAME.drawDist = +e.target.value; sync(); };
  $('sRes').oninput = e => { GAME.renderScale = +e.target.value; resize(); sync(); };
  $('sTraf').oninput = e => { GAME.traffic = +e.target.value; setTrafficCount(GAME.traffic); sync(); };
  $('bResume').onclick = togglePause;
  $('bShadow').onclick = function () { GAME.shadows = !GAME.shadows; this.classList.toggle('on', GAME.shadows); };
  $('bBloom').onclick = function () { GAME.bloom = !GAME.bloom; this.classList.toggle('on', GAME.bloom); };
  $('bFree').onclick = function () { CAM.free = !CAM.free; this.classList.toggle('on', CAM.free); };
  $('bStats').onclick = function () { GAME.stats = !GAME.stats; this.classList.toggle('on', GAME.stats); };
  $('bSnap').onclick = () => {
    PL.x = SPAWN.coreX; PL.z = SPAWN.coreZ; PL.y = 0;
    const p = { x: PL.x, y: 1, z: PL.z }; collide(p, 1.4); PL.x = p.x; PL.z = p.z;
    CAR.x = PL.x + 6; CAR.z = PL.z; CAR.spd = 0;
    resetVehicle();
    togglePause();
    toast('Downtown');
  };
  sync();
}

/* --------------------------------------------------------- interaction -- */
function tryInteract() {
  if (!GAME.fare) { newFare(); return; }
  /* E is handled inside stepFare; this is just the nudge for an early call */
}

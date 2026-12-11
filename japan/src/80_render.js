/* ======================================================================== */
/*  RENDER                                                                  */
/* ======================================================================== */
const PERF = { ms: 16, samples: [], since: 0, level: 2, t0: performance.now(), hold: 0 };
const LEVELS = [
  { shadow: 512,  dist: 650,  detail: 0.0, bloom: false, res: 0.78 },
  { shadow: 1024, dist: 900,  detail: 1.0, bloom: true,  res: 0.90 },
  { shadow: 2048, dist: 1300, detail: 1.0, bloom: true,  res: 1.00 },
  { shadow: 2048, dist: 1900, detail: 1.0, bloom: true,  res: 1.00 }
];
function applyLevel(l) {
  PERF.level = clamp(l, 0, 3);
  const L = LEVELS[PERF.level];
  GAME.drawDist = L.dist;
  if (SH.size !== L.shadow) makeShadow(L.shadow);
  if (GAME.renderScale !== L.res) { GAME.renderScale = L.res; resize(); }
  $('sDist').value = GAME.drawDist; $('oDist').value = GAME.drawDist + ' m';
  $('sRes').value = GAME.renderScale; $('oRes').value = Math.round(GAME.renderScale * 100) + '%';
}

let VW = 1, VH = 1;
function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(320, Math.floor(cv.clientWidth * dpr * GAME.renderScale));
  const h = Math.max(240, Math.floor(cv.clientHeight * dpr * GAME.renderScale));
  cv.width = w; cv.height = h; VW = w; VH = h;
  resizeTargets(w, h);
}
addEventListener('resize', resize);

const IDENT = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
function inv4(m) {
  const a00=m[0],a01=m[1],a02=m[2],a03=m[3], a10=m[4],a11=m[5],a12=m[6],a13=m[7],
        a20=m[8],a21=m[9],a22=m[10],a23=m[11], a30=m[12],a31=m[13],a32=m[14],a33=m[15];
  const b00=a00*a11-a01*a10, b01=a00*a12-a02*a10, b02=a00*a13-a03*a10,
        b03=a01*a12-a02*a11, b04=a01*a13-a03*a11, b05=a02*a13-a03*a12,
        b06=a20*a31-a21*a30, b07=a20*a32-a22*a30, b08=a20*a33-a23*a30,
        b09=a21*a32-a22*a31, b10=a21*a33-a23*a31, b11=a22*a33-a23*a32;
  let det = b00*b11-b01*b10+b02*b09+b03*b08-b04*b07+b05*b06;
  if(!det) return IDENT;
  det = 1.0/det;
  const o = m4();
  o[0]=(a11*b11-a12*b10+a13*b09)*det;  o[1]=(a02*b10-a01*b11-a03*b09)*det;
  o[2]=(a31*b05-a32*b04+a33*b03)*det;  o[3]=(a22*b04-a21*b05-a23*b03)*det;
  o[4]=(a12*b08-a10*b11-a13*b07)*det;  o[5]=(a00*b11-a02*b08+a03*b07)*det;
  o[6]=(a32*b02-a30*b05-a33*b01)*det;  o[7]=(a20*b05-a22*b02+a23*b01)*det;
  o[8]=(a10*b10-a11*b08+a13*b06)*det;  o[9]=(a01*b08-a00*b10-a03*b06)*det;
  o[10]=(a30*b04-a31*b02+a33*b00)*det; o[11]=(a21*b02-a20*b04-a23*b00)*det;
  o[12]=(a11*b07-a10*b09-a12*b06)*det; o[13]=(a00*b09-a01*b07+a02*b06)*det;
  o[14]=(a31*b01-a30*b03-a32*b00)*det; o[15]=(a20*b03-a21*b01+a22*b00)*det;
  return o;
}

const TYPECOL = new Float32Array(16 * 3);
TYPES.forEach((t, i) => {
  const c = TYPE_COLOR[t] || [0.7, 0.7, 0.7];
  TYPECOL[i * 3] = c[0]; TYPECOL[i * 3 + 1] = c[1]; TYPECOL[i * 3 + 2] = c[2];
});

let shadowVP = IDENT, EYE = new Float32Array(3);
function setCommon(p, detail) {
  gl.uniform3fv(U(p, 'uEye'), EYE);
  gl.uniform3fv(U(p, 'uSunDir'), SUN.dir);
  gl.uniform3fv(U(p, 'uSunCol'), SUN.col);
  gl.uniform3fv(U(p, 'uSkyCol'), SUN.sky);
  gl.uniform3fv(U(p, 'uGroundCol'), SUN.gnd);
  gl.uniform3fv(U(p, 'uFogCol'), SUN.fog);
  gl.uniform1f(U(p, 'uFogDens'), SUN.fogDens);
  gl.uniform1f(U(p, 'uNight'), SUN.night);
  gl.uniform1f(U(p, 'uGold'), SUN.gold);
  gl.uniform1f(U(p, 'uTime'), TNOW);
  gl.uniform1f(U(p, 'uShadowOn'), (GAME.shadows && SH.ok) ? 1 : 0);
  gl.uniform1f(U(p, 'uShadowTexel'), 1 / SH.size);
  gl.uniformMatrix4fv(U(p, 'uShadowVP'), false, shadowVP);
  gl.uniform1i(U(p, 'uShadowTex'), 0);
  if (detail !== undefined) gl.uniform1f(U(p, 'uDetail'), detail);
}

let TNOW = 0;
function renderShadow(cx, cz) {
  if (!GAME.shadows || !SH.ok) { shadowVP = IDENT; return; }
  const R = PERF.level <= 1 ? 230 : 330;
  const texel = R * 2 / SH.size;
  const sx = Math.round(cx / texel) * texel, sz = Math.round(cz / texel) * texel;
  const d = SUN.dir;
  const eye = [sx + d[0] * 700, d[1] * 700, sz + d[2] * 700];
  const up = Math.abs(d[1]) > 0.98 ? [0, 0, 1] : [0, 1, 0];
  shadowVP = mul(ortho(-R, R, -R, R, 1, 1500), lookAt(eye, [sx, 0, sz], up));
  const planes = frustum(shadowVP);

  gl.bindFramebuffer(gl.FRAMEBUFFER, SH.fb);
  gl.viewport(0, 0, SH.size, SH.size);
  gl.clear(gl.DEPTH_BUFFER_BIT);
  gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
  gl.disable(gl.BLEND);
  gl.disable(gl.CULL_FACE);

  gl.useProgram(P_SHB);
  gl.uniformMatrix4fv(U(P_SHB, 'uVP'), false, shadowVP);
  gl.bindVertexArray(VAO_BLD);
  drawCells(planes, sx, sz, R * 1.55, cellMaxH, cellStart, cellCount,
    bindBldOffset, n => gl.drawElementsInstanced(gl.TRIANGLES, G_BLD.idx.length, gl.UNSIGNED_SHORT, 0, n));
  gl.useProgram(P_SHP);
  gl.uniformMatrix4fv(U(P_SHP, 'uVP'), false, shadowVP);
  gl.bindVertexArray(VAO_SP);
  drawCells(planes, sx, sz, Math.min(R, 200), SPSET.maxY, SPSET.start, SPSET.count,
    o => bindPropOffset(spInst, o),
    n => gl.drawElementsInstanced(gl.TRIANGLES, G_CUBE.idx.length, gl.UNSIGNED_SHORT, 0, n));
  if (dynN) {
    gl.bindVertexArray(VAO_DYN);
    bindPropOffset(dynInst, 0);
    gl.drawElementsInstanced(gl.TRIANGLES, G_CUBE.idx.length, gl.UNSIGNED_SHORT, 0, dynN);
  }
  gl.bindVertexArray(null);
}

function renderScene(VP, planes, detail) {
  const cx = CAM.x, cz = CAM.z;
  const dist = GAME.drawDist;

  /* sky first, as a backdrop at far depth */
  gl.depthMask(false); gl.disable(gl.DEPTH_TEST);
  gl.useProgram(P_SKY);
  setCommon(P_SKY);
  gl.uniformMatrix4fv(U(P_SKY, 'uInvVP'), false, inv4(VP));
  gl.uniform3fv(U(P_SKY, 'uEyeS'), EYE);
  gl.uniform3fv(U(P_SKY, 'uZenith'), SUN.zen);
  gl.uniform3fv(U(P_SKY, 'uHoriz'), SUN.hor);
  gl.uniform1f(U(P_SKY, 'uMoonUp'), SUN.moonUp);
  gl.bindVertexArray(VAO_FS);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  gl.depthMask(true); gl.enable(gl.DEPTH_TEST);

  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, SH.tex);

  /* ground, then the road network */
  gl.disable(gl.CULL_FACE);
  gl.useProgram(P_ROAD);
  setCommon(P_ROAD, detail);
  gl.uniformMatrix4fv(U(P_ROAD, 'uVP'), false, VP);
  gl.bindVertexArray(VAO_GND);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  gl.bindVertexArray(VAO_ROAD);
  gl.drawArrays(gl.TRIANGLES, 0, RVERTS);

  /* buildings */
  gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); gl.frontFace(gl.CW);
  gl.useProgram(P_BLD);
  setCommon(P_BLD, detail);
  gl.uniformMatrix4fv(U(P_BLD, 'uVP'), false, VP);
  gl.uniform3fv(U(P_BLD, 'uTypeCol'), TYPECOL);
  gl.bindVertexArray(VAO_BLD);
  drawCells(planes, cx, cz, dist, cellMaxH, cellStart, cellCount,
    bindBldOffset, n => gl.drawElementsInstanced(gl.TRIANGLES, G_BLD.idx.length, gl.UNSIGNED_SHORT, 0, n));

  gl.useProgram(P_ROOF);
  setCommon(P_ROOF, detail);
  gl.uniformMatrix4fv(U(P_ROOF, 'uVP'), false, VP);
  gl.bindVertexArray(VAO_ROOF);
  drawCells(planes, cx, cz, Math.min(dist, 900), cellMaxH, cellStart, cellCount,
    bindBldOffset, n => gl.drawElementsInstanced(gl.TRIANGLES, G_ROOF.idx.length, gl.UNSIGNED_SHORT, 0, n));

  /* props */
  gl.useProgram(P_PROP);
  setCommon(P_PROP);
  gl.uniformMatrix4fv(U(P_PROP, 'uVP'), false, VP);
  gl.bindVertexArray(VAO_SP);
  drawCells(planes, cx, cz, Math.min(dist, 520), SPSET.maxY, SPSET.start, SPSET.count,
    o => bindPropOffset(spInst, o),
    n => gl.drawElementsInstanced(gl.TRIANGLES, G_CUBE.idx.length, gl.UNSIGNED_SHORT, 0, n));
  if (dynN) {
    gl.bindVertexArray(VAO_DYN);
    bindPropOffset(dynInst, 0);
    gl.drawElementsInstanced(gl.TRIANGLES, G_CUBE.idx.length, gl.UNSIGNED_SHORT, 0, dynN);
    STAT.calls++;
  }

  /* additive: lamp pools, headlights, then the fare beacon */
  gl.disable(gl.CULL_FACE);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false);
  if (poolN) {
    gl.useProgram(P_POOL);
    gl.uniformMatrix4fv(U(P_POOL, 'uVP'), false, VP);
    gl.bindVertexArray(VAO_POOL);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, poolN);
    STAT.calls++;
  }
  const f = GAME.fare;
  if (f) {
    const tgt = f.stage === 'pickup' ? f.up : f.down;
    const d = Math.hypot(CAM.x - tgt.x, CAM.z - tgt.z);
    const fade = clamp((d - 2.4) / 7.0, 0, 1);          /* never wash the screen from inside */
    if (fade > 0.002) {
      gl.useProgram(P_BEAC);
      gl.uniformMatrix4fv(U(P_BEAC, 'uVP'), false, VP);
      gl.uniform3f(U(P_BEAC, 'uAt'), tgt.x, 0, tgt.z);
      gl.uniform1f(U(P_BEAC, 'uH'), 46);
      gl.uniform1f(U(P_BEAC, 'uR'), 2.6);
      gl.uniform1f(U(P_BEAC, 'uFade'), fade);
      gl.uniform1f(U(P_BEAC, 'uTimeB'), TNOW);
      if (f.stage === 'pickup') gl.uniform3f(U(P_BEAC, 'uCol'), 1.0, 0.76, 0.28);
      else gl.uniform3f(U(P_BEAC, 'uCol'), 0.35, 0.85, 1.0);
      gl.bindVertexArray(VAO_BEAC);
      gl.drawElements(gl.TRIANGLES, G_BEAC.idx.length, gl.UNSIGNED_SHORT, 0);
      STAT.calls++;
    }
  }
  gl.depthMask(true); gl.disable(gl.BLEND);
  gl.bindVertexArray(null);
}

function postProcess() {
  /* resolve MSAA into a sampleable texture */
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, FB.msFB);
  gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, FB.resFB);
  gl.blitFramebuffer(0, 0, VW, VH, 0, 0, VW, VH, gl.COLOR_BUFFER_BIT, gl.NEAREST);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  const useBloom = GAME.bloom && LEVELS[PERF.level].bloom;
  gl.bindVertexArray(VAO_FS);
  gl.disable(gl.DEPTH_TEST);
  if (useBloom) {
    /* bright pass into half res */
    gl.bindFramebuffer(gl.FRAMEBUFFER, FB.b1aFB);
    gl.viewport(0, 0, FB.b1a._w, FB.b1a._h);
    gl.useProgram(P_BRT);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, FB.res);
    gl.uniform1i(U(P_BRT, 'uSrc'), 0);
    gl.uniform1f(U(P_BRT, 'uThr'), SUN.bloomThr);
    gl.uniform1f(U(P_BRT, 'uKnee'), 0.75);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    const blur = (srcTex, dstFB, w, h, dx, dy) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, dstFB);
      gl.viewport(0, 0, w, h);
      gl.useProgram(P_BLR);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, srcTex);
      gl.uniform1i(U(P_BLR, 'uSrc'), 0);
      gl.uniform2f(U(P_BLR, 'uDir'), dx / w, dy / h);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
    blur(FB.b1a, FB.b1bFB, FB.b1b._w, FB.b1b._h, 1, 0);
    blur(FB.b1b, FB.b1aFB, FB.b1a._w, FB.b1a._h, 0, 1);
    /* quarter res for the wide halo */
    blur(FB.b1a, FB.b2aFB, FB.b2a._w, FB.b2a._h, 1.6, 0);
    blur(FB.b2a, FB.b2bFB, FB.b2b._w, FB.b2b._h, 0, 1.6);
  }

  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.viewport(0, 0, VW, VH);
  gl.useProgram(P_CMP);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, FB.res);
  gl.uniform1i(U(P_CMP, 'uSrc'), 0);
  gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, useBloom ? FB.b1a : FB.res);
  gl.uniform1i(U(P_CMP, 'uBloom1'), 1);
  gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, useBloom ? FB.b2b : FB.res);
  gl.uniform1i(U(P_CMP, 'uBloom2'), 2);
  gl.uniform1f(U(P_CMP, 'uExposure'), SUN.exposure);
  gl.uniform1f(U(P_CMP, 'uBloomAmt'), useBloom ? lerp(0.26, 0.52, SUN.night) : 0);
  gl.uniform1f(U(P_CMP, 'uLift'), SUN.lift);
  gl.uniform1f(U(P_CMP, 'uGain'), SUN.gain);
  gl.uniform1f(U(P_CMP, 'uVig'), 0.30);
  gl.uniform1f(U(P_CMP, 'uNightC'), SUN.night);
  gl.uniform1f(U(P_CMP, 'uGrain'), lerp(0.0025, 0.006, SUN.night));
  gl.uniform1f(U(P_CMP, 'uTimeC'), TNOW % 100);
  gl.uniform2f(U(P_CMP, 'uPx'), 1 / VW, 1 / VH);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  gl.bindVertexArray(null);
  gl.enable(gl.DEPTH_TEST);
}

/* ======================================================================== */
/*  THE LOOP                                                                */
/* ======================================================================== */
let last = performance.now(), acc = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const raw = Math.min((now - last) / 1000, 0.25);
  last = now;
  TNOW = now / 1000;
  const playing = GAME.phase === 'play';
  const dt = playing ? raw : 0;

  /* clock */
  if (playing) {
    if (K.KeyT) GAME.tod -= raw * 2.2;
    if (K.KeyY) GAME.tod += raw * 2.2;
    GAME.tod += dt * GAME.todRate;                        /* hours of game time per second */
    GAME.tod = (GAME.tod % 24 + 24) % 24;
  }
  updateSun(GAME.tod);

  /* simulate on a fixed step so physics never explodes on a long frame */
  if (playing) {
    acc += dt;
    let steps = 0;
    while (acc > 1 / 120 && steps < 4) {
      const h = Math.min(acc, 1 / 60);
      if (PL.inCar) stepCar(h); else stepPlayer(h);
      stepTraffic(h);
      stepFare(h);
      acc -= h; steps++;
    }
    if (acc > 0.5) acc = 0;
  }
  updateCamera(dt);

  /* fill the dynamic instance buffer */
  dynN = 0; poolN = 0;
  const night = SUN.night;
  if (!(PL.inCar && !CAM.free)) {
    drawPerson(PL.x, PL.z, PL.yaw, PL.phase, [0.13, 0.14, 0.19], SKIN[0], false, true, PL.y);
  }
  drawCarModel(CAR.x, CAR.z, CAR.yaw, [0.07, 0.075, 0.09], CAR.wheel, CAR.brake, true,
    night > 0.22, PL.inCar && CAR.spd < -0.4);
  const ex = CAM.fx, ez = CAM.fz;
  for (const c of TRAF) {
    if ((c.x - ex) ** 2 + (c.z - ez) ** 2 > 420 * 420) continue;
    drawCarModel(c.x, c.z, c.yaw, c.col, c.wheel, c.brake, false, night > 0.22, false);
  }
  for (const p of PEDS) {
    if ((p.x - ex) ** 2 + (p.z - ez) ** 2 > 230 * 230) continue;
    drawPerson(p.x, p.z, p.yaw, p.phase, p.cloth, p.skin, p.hat, p.bag, 0);
  }
  emitLights(night);
  if (dynN) {
    gl.bindBuffer(gl.ARRAY_BUFFER, dynInst);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, dynData, 0, dynN * 12);
  }
  if (poolN) {
    gl.bindBuffer(gl.ARRAY_BUFFER, poolInst);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, poolData, 0, poolN * 8);
  }

  /* ---- draw ---- */
  STAT.cells = 0; STAT.calls = 0; STAT.inst = 0;
  EYE[0] = CAM.x; EYE[1] = CAM.y; EYE[2] = CAM.z;
  /* centre the shadow box where the camera is actually looking at the ground */
  let sfx = CAM.tx, sfz = CAM.tz;
  {
    const dx = CAM.tx - CAM.x, dy = CAM.ty - CAM.y, dz = CAM.tz - CAM.z;
    const dl = Math.hypot(dx, dy, dz) || 1;
    if (dy < -0.02) {
      const t = Math.min(CAM.y / (-dy / dl), 260);
      sfx = CAM.x + dx / dl * t; sfz = CAM.z + dz / dl * t;
    }
  }
  renderShadow(sfx, sfz);

  const asp = VW / VH;
  const fov = PL.inCar ? CAM.fov * (1 + Math.min(Math.abs(CAR.spd) / CAR_MAX, 1) * 0.09) : CAM.fov;
  const VP = mul(persp(fov, asp, 0.22, Math.max(9000, GAME.drawDist * 4)),
    lookAt([CAM.x, CAM.y, CAM.z], [CAM.tx, CAM.ty, CAM.tz], [0, 1, 0]));
  const planes = frustum(VP);

  gl.bindFramebuffer(gl.FRAMEBUFFER, FB.msFB);
  gl.viewport(0, 0, VW, VH);
  gl.clearColor(SUN.hor[0], SUN.hor[1], SUN.hor[2], 1);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  renderScene(VP, planes, LEVELS[PERF.level].detail);
  postProcess();

  /* ---- hud ---- */
  PERF.ms = PERF.ms * 0.9 + (raw * 1000) * 0.1;
  if (playing) { updateHUD(raw); drawMinimap(); AUD.tick(raw, night); }

  /* auto quality: ignore warm-up, judge the median of 150 frames, allow promotion */
  if (now - PERF.t0 > 7000) {
    PERF.samples.push(raw * 1000);
    if (PERF.samples.length >= 150) {
      PERF.samples.sort((a, b) => a - b);
      const med = PERF.samples[75];
      PERF.samples.length = 0;
      if (PERF.hold > 0) PERF.hold--;
      else if (med > 27 && PERF.level > 0) { applyLevel(PERF.level - 1); PERF.hold = 2; }
      else if (med < 12.5 && PERF.level < 3) { applyLevel(PERF.level + 1); PERF.hold = 4; }
    }
  }
}

/* ======================================================================== */
/*  START                                                                   */
/* ======================================================================== */
boot('ready', 100);
resize();
bindUI();
updateSun(GAME.tod);
setTrafficCount(GAME.traffic);
applyLevel(2);
$('play').disabled = false;
$('play').textContent = 'Start driving';
BOOT.msg.textContent = NB.toLocaleString() + ' buildings · ' + RL.length.toLocaleString() +
  ' streets · ' + Math.round(roadMetres / 1000) + ' km of road · ' + NSP.toLocaleString() + ' props';
$('play').onclick = () => {
  AUD.start();
  $('boot').classList.add('gone');
  setTimeout(() => { $('boot').style.display = 'none'; }, 600);
  GAME.phase = 'play';
  $('hud').classList.add('on');
  cv.requestPointerLock();
  newFare();
  toast('F to get in the taxi', 'big');
};
requestAnimationFrame(frame);

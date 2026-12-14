/* weather.js: the sky, the sun's day, the weather, the wind and the air, for the environment kit.
   Needs three.js r147 as the global THREE. Load it after env.js (it also works without the kit).

   var sky = ENV.atmosphere({ scene: scene, renderer: renderer, sun: yourSunLight });      // Ahmedabad, today, 9 in the morning
   sky.set({ hour: 6.6, weather: 'rain', wind: 25, windFrom: 225, aqi: 160 });
   and once a frame: sky.update(dt, camera);

   What it does:
     the sun's real path for the place and the day (sunrise, noon, sunset), the moon and stars at night
     the sky's colours through the day: the orange glow where the sun rises and sets, and the pink band opposite it
     clouds that drift with the wind; clear, fair, cloudy, overcast, haze, fog, drizzle, rain, storm, dust
     rain that slants with the wind, wet roads, lightning
     air quality (India's 0 to 500 index): smog along the horizon, a dimmer and redder sun, a shorter view
     wind that sways the kit's trees and roughens its water
     sunlight, sky light and fog set to match; the sky given to water and glass to mirror
   All of it is original work made by code.
*/
(function (root) {
  'use strict';
  var THREE = root.THREE;
  if (!THREE) { if (root.console) console.error('weather.js needs three.js (the global THREE) loaded before it'); return; }
  var ENV = root.ENV || (root.ENV = {}), RAD = Math.PI / 180, V3 = THREE.Vector3;
  function lin(hex) { return new THREE.Color(hex).convertSRGBToLinear(); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function mixc(out, a, b, t) { return out.copy(a).lerp(b, clamp(t, 0, 1)); }

  /* the weathers. cover = how much of the sky is cloud, dark = how heavy the cloud is, rain = how hard it rains,
     vis = how far you can see (metres), wind = the least wind that goes with it (km/h), tint = the colour of its haze */
  var WEATHER = {
    clear:    { cover: .04, dark: 0,   rain: 0,   vis: 30000, wind: 0,  tint: '#cfd8df', label: 'Clear' },
    fair:     { cover: .30, dark: .05, rain: 0,   vis: 24000, wind: 0,  tint: '#cfd8df', label: 'Fair' },
    cloudy:   { cover: .58, dark: .2,  rain: 0,   vis: 18000, wind: 0,  tint: '#c8d0d8', label: 'Cloudy' },
    overcast: { cover: .96, dark: .5,  rain: 0,   vis: 11000, wind: 0,  tint: '#bcc3ca', label: 'Overcast' },
    haze:     { cover: .12, dark: 0,   rain: 0,   vis: 3200,  wind: 0,  tint: '#c9bda6', label: 'Haze' },
    fog:      { cover: .35, dark: .15, rain: 0,   vis: 170,   wind: 0,  tint: '#c7cdd1', label: 'Fog' },
    drizzle:  { cover: .90, dark: .5,  rain: .22, vis: 4000,  wind: 0,  tint: '#b7bfc7', label: 'Drizzle' },
    rain:     { cover: 1,   dark: .7,  rain: .65, vis: 1500,  wind: 12, tint: '#a9b2bb', label: 'Rain' },
    storm:    { cover: 1,   dark: .92, rain: 1,   vis: 800,   wind: 45, tint: '#8f99a5', label: 'Thunderstorm', storm: 1 },
    dust:     { cover: .2,  dark: .1,  rain: 0,   vis: 480,   wind: 40, tint: '#c9a46b', label: 'Dust storm' }
  };
  /* the sky by the sun's height above the horizon (degrees): zenith, horizon, the sun's light, how strong the sun is,
     how strong the sky's own light is, how much glow there is where the sun rises or sets */
  var KEYS = [
    [-18, '#02040a', '#070b16', '#8fa0d8', 0,   .10, 0],
    [-8,  '#0a1230', '#2a2748', '#8fa0d8', 0,   .14, .3],
    [-3,  '#1d2f5e', '#b06a5a', '#ff8a4a', 0,   .28, .85],
    [0,   '#2e4f8c', '#f0935a', '#ff7a2e', .12, .42, 1],
    [4,   '#3c68ad', '#f6b98a', '#ff9a4e', .42, .6,  .85],
    [10,  '#3a72c0', '#ecd0b0', '#ffc890', .72, .8,  .4],
    [22,  '#2866be', '#c6d9ee', '#fff0d8', 1,   1,   .05],
    [90,  '#225fb8', '#c2d8ee', '#fff4e2', 1,   1,   0]
  ].map(function (k) { return [k[0], lin(k[1]), lin(k[2]), lin(k[3]), k[4], k[5], k[6]]; });
  var AQI = [[50, 'Good'], [100, 'Satisfactory'], [200, 'Moderate'], [300, 'Poor'], [400, 'Very poor'], [500, 'Severe']];
  var COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

  /* where the sun is. lat, lon in degrees, tz = hours ahead of Greenwich, day = day of the year (1 to 365), hour = clock time.
     -> el (degrees above the horizon), az (degrees from north, clockwise), and the clock times of sunrise, noon and sunset */
  function solar(lat, lon, tz, day, hour) {
    var dec = 23.44 * RAD * Math.sin(2 * Math.PI * (284 + day) / 365), ph = lat * RAD, B = 2 * Math.PI * (day - 81) / 364;
    var shift = (tz * 15 - lon) / 15 - (9.87 * Math.sin(2 * B) - 7.53 * Math.cos(B) - 1.5 * Math.sin(B)) / 60;      // the clock is this many hours ahead of the sun
    var H = (hour - shift - 12) * 15 * RAD, el = Math.asin(clamp(Math.sin(ph) * Math.sin(dec) + Math.cos(ph) * Math.cos(dec) * Math.cos(H), -1, 1));
    var az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(ph) - Math.tan(dec) * Math.cos(ph)) + Math.PI;
    var c = (Math.sin(-.833 * RAD) - Math.sin(ph) * Math.sin(dec)) / (Math.cos(ph) * Math.cos(dec)), H0 = Math.acos(clamp(c, -1, 1)) / RAD / 15;
    return { el: el / RAD, az: ((az / RAD) % 360 + 360) % 360, rise: 12 - H0 + shift, noon: 12 + shift, set: 12 + H0 + shift };
  }
  function dayOfYear(d) { d = d || new Date(); return Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(d.getFullYear(), 0, 0)) / 864e5); }
  /* India's air quality index from fine dust (PM2.5, micrograms in a cubic metre) */
  function aqiFromPM25(p) {
    var T = [[0, 0], [30, 50], [60, 100], [90, 200], [120, 300], [250, 400], [380, 500]], i;
    for (i = 1; i < T.length; i++) if (p <= T[i][0]) return Math.round(T[i - 1][1] + (p - T[i - 1][0]) / (T[i][0] - T[i - 1][0]) * (T[i][1] - T[i - 1][1]));
    return 500;
  }
  function aqiLabel(a) { for (var i = 0; i < AQI.length; i++) if (a <= AQI[i][0]) return AQI[i][1]; return 'Severe'; }
  function aqiVis(a) { return 32000 * Math.pow(.0195, clamp(a - 40, 0, 460) / 460); }      // 32 km in clean air, 600 m at 500
  function clock(h) { h = ((h % 24) + 24) % 24; var m = Math.round(h * 60) % 1440; return ('0' + Math.floor(m / 60)).slice(-2) + ':' + ('0' + m % 60).slice(-2); }

  var SKY_VS = 'varying vec3 vD; void main() { vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); gl_Position.z = gl_Position.w; }';   // pinned to the far plane, as three's own background is: the water's mirror camera clips everything below the river, and without this it clipped the sky away and the river reflected black
  var SKY_FS = [
    'uniform vec3 uZen; uniform vec3 uHor; uniform vec3 uGnd; uniform vec3 uSunDir; uniform vec3 uMoonDir; uniform vec3 uSunCol; uniform vec3 uGlow; uniform vec3 uPink;',
    'uniform vec3 uHaze; uniform vec3 uCloudLit; uniform vec3 uCloudDark; uniform float uGlowK; uniform float uHazeK; uniform float uCover; uniform float uStars;',
    'uniform float uFlash; uniform float uTime; uniform float uSunK; uniform float uMoonK; uniform float uGain; uniform vec2 uDrift; varying vec3 vD;',
    'float h21( vec2 p ) { vec3 a = fract( vec3( p.xyx ) * .1031 ); a += dot( a, a.yzx + 33.33 ); return fract( ( a.x + a.y ) * a.z ); }',
    'float vn( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( h21( i ), h21( i + vec2( 1.0, 0.0 ) ), f.x ), mix( h21( i + vec2( 0.0, 1.0 ) ), h21( i + vec2( 1.0, 1.0 ) ), f.x ), f.y ); }',
    'float fbm( vec2 p ) { float a = .5, s = 0.0; for ( int i = 0; i < 5; i ++ ) { s += a * vn( p ); p = p * 2.03 + vec2( 17.1, 9.2 ); a *= .5; } return s / .96875; }',
    'void main() {',
    '  vec3 d = normalize( vD ); float up = max( d.y, 0.0 );',
    '  vec3 c = mix( uHor, uZen, pow( up, mix( .45, .26, uGlowK ) ) );',      // when the sun is low its colour keeps to the horizon and the sky overhead stays blue
    '  vec2 sh = normalize( uSunDir.xz + vec2( 1e-5 ) ); float toSun = dot( normalize( d.xz + vec2( 1e-5 ) ), sh );',      // 1 = looking the sun's way
    '  c = mix( c, uGlow, clamp( uGlowK * exp( - up * 5.5 ) * pow( toSun * .5 + .5, 2.5 ), 0.0, 1.0 ) );',                     // the glow where the sun rises or sets
    '  c = mix( c, uPink, clamp( uGlowK * exp( - abs( up - .15 ) * 8.0 ) * ( .22 + .5 * ( .5 - toSun * .5 ) ), 0.0, 1.0 ) );', // and the pink band, strongest opposite the sun
    '  if ( uStars > .01 && d.y > 0.0 ) { vec2 sp = d.xz / ( d.y + .35 ) * 90.0; vec2 id = floor( sp ); float r = h21( id );',
    '    vec2 o = fract( sp ) - .5 - ( vec2( h21( id + 3.1 ), h21( id + 7.7 ) ) - .5 ) * .6;',
    '    c += vec3( step( .93, r ) * ( 1.0 - smoothstep( 0.0, .09, length( o ) ) ) * ( .6 + .4 * sin( uTime * ( 2.0 + r * 4.0 ) + r * 60.0 ) ) ) * uStars * smoothstep( 0.0, .25, d.y ); }',
    '  float s = max( dot( d, uSunDir ), 0.0 ); c += uSunCol * uSunK * ( smoothstep( .99962, .99984, s ) * 12.0 + pow( s, 420.0 ) * 1.2 + pow( s, 12.0 ) * .14 );',
    '  float m = max( dot( d, uMoonDir ), 0.0 ); c += vec3( .75, .8, 1.0 ) * uMoonK * ( smoothstep( .9997, .99985, m ) * 2.2 + pow( m, 300.0 ) * .12 );',
    '  float den = 0.0;',
    '  if ( d.y > - .02 && uCover > .01 ) {',
    '    vec2 q = d.xz / ( up + .3 ) * 2.4 + uDrift; float n = fbm( q ), th = mix( .78, .2, uCover );',
    '    den = smoothstep( th, th + .2, n ) * smoothstep( - .02, .16, d.y );',
    '    float lit = clamp( ( n - fbm( q + sh * .3 ) ) * 3.2 + .55, 0.0, 1.0 );',                                         // thinner towards the sun = its lit side
    '    c = mix( c, mix( uCloudDark, uCloudLit, lit * ( 1.0 - den * .4 ) ), den ); }',
    '  c = mix( c, uHaze, clamp( uHazeK * exp( - up * mix( 9.0, .6, uHazeK ) ), 0.0, 1.0 ) );',                    // haze, smog and fog lie along the horizon
    '  if ( d.y < 0.0 ) c = mix( c, uGnd, smoothstep( 0.0, .22, - d.y ) );',
    '  c += uFlash * vec3( .7, .78, 1.0 ) * ( .3 + den * .7 );',
    '  gl_FragColor = vec4( c * uGain, 1.0 );',
    '  #include <tonemapping_fragment>',
    '  #include <encodings_fragment>',
    '}'].join('\n');
  var RAIN_VS = [
    'attribute float aEnd; uniform vec3 uOff; uniform vec3 uBox; uniform vec3 uVel; uniform float uLen; varying float vA;',
    'void main() {',
    '  vec3 p = mod( position * uBox + uOff - cameraPosition + uBox * .5, uBox ) - uBox * .5 + cameraPosition;',      // the same drops stay round the camera wherever it goes
    '  p -= normalize( uVel ) * uLen * aEnd;',
    '  vA = ( 1.0 - smoothstep( uBox.x * .3, uBox.x * .5, length( p.xz - cameraPosition.xz ) ) ) * ( 1.0 - aEnd * .75 );',
    '  gl_Position = projectionMatrix * viewMatrix * vec4( p, 1.0 );',
    '}'].join('\n');
  var RAIN_FS = 'uniform vec3 uCol; uniform float uAlpha; uniform float uGain; varying float vA;\nvoid main() { gl_FragColor = vec4( uCol * uGain, uAlpha * vA );\n #include <tonemapping_fragment>\n #include <encodings_fragment>\n}';

  // ---- the wind in the kit's trees: every tree leans and swings from its foot, more the higher up, each in its own time
  var WIND = { value: new THREE.Vector4(1, 0, 0, 0) };      // the wind's way (x, z), its strength, the time
  var SWAY = { leaf: 1, leafcore: 1, twig: 1, frond: 1, bark: 0, plain: 0 };
  var SWAY_GLSL = [
    '#include <begin_vertex>',
    '#ifdef USE_INSTANCING',
    '  mat4 envM = modelMatrix * instanceMatrix;',
    '#else',
    '  mat4 envM = modelMatrix;',
    '#endif',
    '{ float envK = max( length( envM[ 1 ].xyz ), 1e-4 ), envH = max( transformed.y, 0.0 ) * envK, envPh = envM[ 3 ].x * .19 + envM[ 3 ].z * .27, envT = uEnvWind.w;',
    '  vec2 envL = ( transposeMat3( mat3( envM ) ) * vec3( uEnvWind.x, 0.0, uEnvWind.y ) ).xz / ( envK * envK );',      // the wind's way in the tree's own frame
    '  float envG = .55 + .45 * sin( envT * 1.3 + envPh ) + .22 * sin( envT * 2.9 + envPh * 2.3 );',
    '  transformed.xz += envL * ( envH * envH * .0032 * uEnvWind.z * envG + ENV_FLUTTER * uEnvWind.z * smoothstep( 1.2, 3.0, envH ) * sin( envT * 5.3 + envPh + transformed.x * 2.7 + transformed.y * 1.9 + transformed.z * 2.3 ) ); }'
  ].join('\n');
  function swayPatch(m) {
    if (m._envSway || m.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile) return false;
    var flutter = SWAY[m.name] ? '.022' : '0.0'; m._envSway = true;      // on the material itself, not in userData: a copy of it must be given the wind again
    m.onBeforeCompile = function (sh) { sh.uniforms.uEnvWind = WIND; sh.vertexShader = 'uniform vec4 uEnvWind;\n#define ENV_FLUTTER ' + flutter + '\n' + sh.vertexShader.replace('#include <begin_vertex>', SWAY_GLSL); };
    m.customProgramCacheKey = function () { return 'env-sway' + flutter; }; m.needsUpdate = true; return true;
  }
  /* make the kit's trees move in the wind (the sky does this by itself). Also for your own tree materials: ENV.sway([material, ...]) */
  ENV.sway = function (list) {
    var n = 0;
    if (list) { list.forEach(function (m) { if (swayPatch(m)) n++; }); return n; }
    Object.keys(SWAY).forEach(function (k) { ((ENV.mats && ENV.mats[k]) || []).forEach(function (m) { if (m.userData.envPart === 'trees' && swayPatch(m)) n++; }); });
    Object.keys(ENV._mc || {}).forEach(function (k) { var m = ENV._mc[k]; if (SWAY[m.name] != null && m.userData.envPart === 'trees' && swayPatch(m)) n++; });
    return n;
  };

  /* ENV.atmosphere(opts) -> the sky.
     opts.scene (needed), opts.renderer (for the sky that water and glass mirror), opts.sun and opts.sky (your own DirectionalLight and
     HemisphereLight; left out, they are made), opts.sunPower (2.6) and opts.skyPower (.6) = their strength at clear noon,
     opts.lat (23.03), opts.lon (72.58), opts.tz (5.5) = Ahmedabad, opts.day (day of the year; today), opts.north (0 = north is -z; degrees),
     opts.hour (9), opts.weather ('clear'), opts.wind (8 km/h), opts.windFrom (225 = from the south-west), opts.aqi (60),
     opts.dayLength (0 = the clock stands still; else the real seconds one whole day takes),
     opts.fog (true = it sets scene.fog), opts.fogFar (5000 = the farthest the fog ever ends), opts.env (true = it sets scene.environment),
     opts.lamps (true = it lights the kit's street lamps at night), opts.sway (true), opts.wet (true = rain darkens the kit's roads),
     opts.rain (9000 = the most streaks of rain; 0 = none), opts.ease (4 = seconds a change of weather takes),
     opts.dome (false = the sky is not drawn: keep your own), opts.lights (false = no lights are made: read the colours and
     strengths it works out from sky.sun and sky.light, and the light's direction from sky.lightDir).
     For a game that has its own sun, clock and exposure: opts.gain (1 = how bright the sky and the rain are drawn), opts.stars and
     opts.moon (false = it draws none), sky.set({sunDir: vector}) makes the sky follow the game's sun instead of the real one
     (null gives it back), sky.dim.sun and sky.dim.sky say how much light the weather lets through, to multiply the game's own lights by */
  ENV.atmosphere = function (o) {
    o = o || {}; if (!o.scene) throw new Error('weather: ENV.atmosphere needs opts.scene');
    var scene = o.scene, sky = { opts: o, weather: 'clear', hour: o.hour != null ? o.hour : 9, day: o.day || dayOfYear(), dayLength: o.dayLength || 0, night: false, flash: 0, exposure: 1, onThunder: null, onNight: null };
    var lat = o.lat != null ? o.lat : 23.03, lon = o.lon != null ? o.lon : 72.58, tz = o.tz != null ? o.tz : 5.5, north = (o.north || 0) * RAD;
    var sunPower = o.sunPower != null ? o.sunPower : 2.6, skyPower = o.skyPower != null ? o.skyPower : .6, ease = o.ease != null ? o.ease : 4;
    var sun = o.sun, hemi = o.sky;
    if (!sun) { sun = new THREE.DirectionalLight(0xffffff, sunPower); if (o.lights !== false) scene.add(sun, sun.target); }
    if (!hemi) { hemi = new THREE.HemisphereLight(0xcfe2ff, 0x6b6454, skyPower); if (o.lights !== false) scene.add(hemi); }
    sky.sun = sun; sky.light = hemi; sky.sunDir = new V3(0, 1, 0); sky.moonDir = new V3(0, 1, 0); sky.lightDir = new V3(.4, .8, .45).normalize();

    // what the weather is now (S) and what it is turning into (G)
    var S = { cover: .04, dark: 0, rain: 0, lvis: Math.log(30000), wind: 8, from: 225, aqi: 60, storm: 0, tint: lin('#cfd8df') }, G = { cover: .04, dark: 0, rain: 0, lvis: Math.log(30000), wind: 8, from: 225, aqi: 60, storm: 0, tint: lin('#cfd8df') };
    sky.goal = G;      // what the weather is turning into: cover, dark, rain, wind, from, aqi
    sky.dim = { sun: 1, sky: 1 };      // how much of the sunlight and of the sky's light the weather lets through (1 in clear, clean air)
    sky.stamp = ''; var fixed = null;      // stamp changes whenever the sky has changed enough to see: time to refresh what you derive from it
    var own = {}, userWind = o.wind != null ? o.wind : 8, drift = new THREE.Vector2(0, 0), wet = 0, tWind = 0, tAll = 0, nextFlash = 6, scan = 0, sol = null;

    // ---- the sky itself: one sphere round the camera, drawn before everything else
    var U = { uZen: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uGnd: { value: new THREE.Color() }, uSunDir: { value: sky.sunDir }, uMoonDir: { value: sky.moonDir },
      uSunCol: { value: new THREE.Color() }, uGlow: { value: lin('#ff8a3c') }, uPink: { value: lin('#f08fb4') }, uHaze: { value: new THREE.Color() }, uCloudLit: { value: new THREE.Color() }, uCloudDark: { value: new THREE.Color() },
      uGlowK: { value: 0 }, uHazeK: { value: 0 }, uCover: { value: 0 }, uStars: { value: 0 }, uFlash: { value: 0 }, uTime: { value: 0 }, uSunK: { value: 1 }, uMoonK: { value: 0 }, uGain: { value: o.gain != null ? o.gain : 1 }, uDrift: { value: drift } };
    var mat = new THREE.ShaderMaterial({ uniforms: U, vertexShader: SKY_VS, fragmentShader: SKY_FS, side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false });
    var dome = new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), mat); dome.frustumCulled = false; dome.renderOrder = -1000; dome.name = 'sky'; dome.onBeforeRender = function (r, sc, cam) { dome.position.setFromMatrixPosition(cam.matrixWorld); dome.updateMatrixWorld(); };   /* centred on whichever camera draws it: the riverfront draws with its camera slid onto the curve (up to 444 m), and the water's mirror camera sits below the river, so a dome left at the player's camera ends up behind them and the sky goes black */ dome.visible = o.dome !== false; scene.add(dome); sky.dome = dome; sky.uniforms = U;
    var envScene = new THREE.Scene(), pmrem = o.renderer && o.env !== false ? new THREE.PMREMGenerator(o.renderer) : null, envRT = null, envSig = '', envAt = -9;
    envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), mat));
    if (o.fog !== false && !(scene.fog && scene.fog.isFog)) scene.fog = new THREE.Fog(0xffffff, 400, 4000);

    // ---- rain: streaks in a box that goes with the camera
    var RN = o.rain != null ? o.rain : 9000, rain = null, RU = null, rOff = new V3();
    if (RN > 0) {
      var P = new Float32Array(RN * 6), E = new Float32Array(RN * 2), i, x, y, z;
      for (i = 0; i < RN; i++) { x = Math.random(); y = Math.random(); z = Math.random(); P.set([x, y, z, x, y, z], i * 6); E[i * 2 + 1] = 1; }
      var rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(P, 3)); rg.setAttribute('aEnd', new THREE.BufferAttribute(E, 1));
      RU = { uOff: { value: rOff }, uBox: { value: new V3(36, 26, 36) }, uVel: { value: new V3(0, -10, 0) }, uLen: { value: .5 }, uCol: { value: new THREE.Color() }, uAlpha: { value: .3 }, uGain: U.uGain };
      rain = new THREE.LineSegments(rg, new THREE.ShaderMaterial({ uniforms: RU, vertexShader: RAIN_VS, fragmentShader: RAIN_FS, transparent: true, depthWrite: false, fog: false }));
      rain.frustumCulled = false; rain.visible = false; rain.renderOrder = 50; rain.name = 'rain'; scene.add(rain); sky.rain = rain;
    }

    var k = { zen: new THREE.Color(), hor: new THREE.Color(), sun: new THREE.Color(), sunK: 0, skyK: 0, glow: 0 }, tc = new THREE.Color(), tc2 = new THREE.Color();
    var GREY = lin('#9aa1a8'), CLOUD_D = lin('#8e99a8'), CLOUD_H = lin('#454a54'), CLOUD_O = lin('#b3b9c0'), WARM = lin('#ff9f7a'), DUSK = lin('#5d4468'), SMOG = lin('#a8977c'), MOON = lin('#aab8ff'), REDSUN = lin('#ff8a4a'), WHITE = new THREE.Color(1, 1, 1);
    function keys(el) {
      var i = 1; while (i < KEYS.length - 1 && el > KEYS[i][0]) i++; var a = KEYS[i - 1], b = KEYS[i], t = clamp((el - a[0]) / (b[0] - a[0]), 0, 1);
      mixc(k.zen, a[1], b[1], t); mixc(k.hor, a[2], b[2], t); mixc(k.sun, a[3], b[3], t); k.sunK = a[4] + (b[4] - a[4]) * t; k.skyK = a[5] + (b[5] - a[5]) * t; k.glow = a[6] + (b[6] - a[6]) * t;
    }
    function dirOf(az, el, out) { var a = az * RAD + north, e = el * RAD; return out.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)); }

    // ---- everything that follows from the hour and the weather
    function apply() {
      sol = solar(lat, lon, tz, sky.day, sky.hour); var el = sol.el, az = sol.az;
      if (fixed) { el = Math.asin(clamp(fixed.y, -1, 1)) / RAD; az = (Math.atan2(fixed.x, -fixed.z) - north) / RAD; }      // a game with its own sun: the sky follows it
      keys(el); dirOf(az, el, sky.sunDir); dirOf(az + 180, clamp(-el, -30, 62), sky.moonDir);
      var vis = Math.min(Math.exp(S.lvis), aqiVis(S.aqi)), smog = clamp((S.aqi - 40) / 360, 0, 1), thick = clamp(1 - Math.log(vis / 150) / Math.log(20000 / 150), 0, 1), cov = S.cover * (.35 + .65 * S.dark);
      var dl = clamp(k.skyK, 0, 1), glow = k.glow * (1 - .75 * cov) * (1 - .5 * thick);
      // the sky's colours: greyer under heavy cloud and in dirty air
      tc.copy(GREY).multiplyScalar(dl * (1 - .45 * S.dark)); U.uZen.value.copy(k.zen).lerp(tc, clamp(cov * .9 + smog * .45, 0, 1)); U.uHor.value.copy(k.hor).lerp(tc, clamp(cov * .85, 0, 1));
      U.uGnd.value.copy(U.uHor.value).multiplyScalar(.5);
      tc.copy(S.tint).lerp(SMOG, smog * .7).multiplyScalar(.12 + .88 * dl); U.uHaze.value.copy(U.uHor.value).lerp(tc, clamp(.35 + thick * .6 + smog * .4, 0, 1)); U.uHazeK.value = clamp(Math.max(thick, smog * .75), 0, 1);
      // clouds: white by day, warm and pink when the sun is low, heavy grey before rain
      tc.copy(WHITE).lerp(CLOUD_O, S.dark).multiplyScalar(.08 + .92 * dl); tc2.copy(WARM).lerp(U.uPink.value, .45); U.uCloudLit.value.copy(tc).lerp(tc2, clamp(glow * .8, 0, 1));
      tc.copy(CLOUD_D).lerp(CLOUD_H, S.dark).multiplyScalar(.06 + .94 * dl); U.uCloudDark.value.copy(tc).lerp(DUSK, clamp(glow * .55, 0, 1));
      U.uCover.value = S.cover; U.uGlowK.value = glow; U.uStars.value = o.stars === false ? 0 : clamp((-el - 4) / 8, 0, 1) * (1 - S.cover) * (1 - thick); U.uFlash.value = sky.flash;
      // the sun and the moon: what they look like, and the light they give
      var sunDim = (1 - S.cover * (.55 + .4 * S.dark)) * (1 - .55 * smog) * (1 - .8 * thick), skyDim = (1 - cov * .45) * (1 - .25 * smog);
      sky.dim.sun = sunDim; sky.dim.sky = skyDim; sky.smog = smog; sky.thick = thick;
      var sunK = k.sunK * sunDim, moonK = clamp((-el - 3) / 7, 0, 1);
      U.uSunCol.value.copy(k.sun).lerp(REDSUN, smog * .5); U.uSunK.value = clamp((el + 2.5) / 2.5, 0, 1) * (1 - .6 * smog) * (1 - .9 * thick); U.uMoonK.value = o.moon === false ? 0 : moonK * (1 - .8 * thick);
      var skyK = k.skyK * skyDim, moonL = .08 * moonK * (1 - .6 * S.cover) * (1 - .6 * thick);
      if (sunK >= moonL) { sun.color.copy(U.uSunCol.value); sun.intensity = sunPower * sunK; dirOf(az, Math.max(el, 7), sky.lightDir); }
      else { sun.color.copy(MOON); sun.intensity = sunPower * moonL; dirOf(az + 180, clamp(-el, 14, 62), sky.lightDir); }
      tc.copy(U.uZen.value).lerp(U.uHor.value, .55); var mx = Math.max(tc.r, tc.g, tc.b, 1e-4); hemi.color.copy(tc).multiplyScalar(1 / mx); hemi.intensity = skyPower * skyK + sky.flash * 1.6;
      sky.exposure = 1 + .25 * clamp((-el) / 10, 0, 1);
      if (scene.fog && scene.fog.isFog && o.fog !== false) { var far = Math.min(vis, o.fogFar || 5000); scene.fog.far = far; scene.fog.near = far * clamp(vis / 20000, .02, .15); scene.fog.color.copy(U.uHaze.value).lerp(U.uHor.value, .25); }
      if (rain) { RU.uCol.value.setRGB(.62, .68, .76).multiplyScalar(.18 + .82 * dl + sky.flash); }
      var night = el < -4; if (night !== sky.night) { sky.night = night; if (sky.onNight) sky.onNight(night); }
      sky.visibility = vis; sky.elevation = el; sky.azimuth = ((az % 360) + 360) % 360; sky.sunrise = sol.rise; sky.sunset = sol.set; sky.noon = sol.noon;
    }
    function wetRoads() {
      if (o.wet === false || !ENV.mats) return; var all = [];
      Object.keys(ENV.mats).forEach(function (n) { if (/^(road_|footpath|kerb)/.test(n)) ENV.mats[n].forEach(function (m) { if (m.userData.envPart === 'roads') all.push(m); }); });
      Object.keys(ENV._mc || {}).forEach(function (n) { var m = ENV._mc[n]; if (/^(road_|footpath|kerb)/.test(m.name) && m.userData.envPart === 'roads') all.push(m); });
      all.forEach(function (m) { var d = m.userData.envDry || (m.userData.envDry = { r: m.roughness, c: m.color.clone() }); m.roughness = d.r + (.28 - d.r) * wet * .9; m.color.copy(d.c).multiplyScalar(1 - .3 * wet); });
    }

    /* change the sky: any of hour (0 to 24), day (of the year), weather (a name from ENV.weathers), wind (km/h), windFrom (degrees: 0 = from
       the north, 90 = from the east), aqi (0 to 500), dayLength; and to set by hand what a weather sets: cover, dark, rain, visibility.
       instant: true jumps there at once instead of easing */
    sky.set = function (c) {
      c = c || {};
      if (c.sunDir !== undefined) fixed = c.sunDir ? (fixed || new V3()).copy(c.sunDir).normalize() : null; if (c.gain != null) U.uGain.value = c.gain;
      if (c.hour != null) sky.hour = ((c.hour % 24) + 24) % 24; if (c.day != null) sky.day = c.day; if (c.dayLength != null) sky.dayLength = c.dayLength;
      if (c.weather != null) { if (!WEATHER[c.weather]) throw new Error('weather: there is no weather named ' + c.weather); sky.weather = c.weather; own = {}; }
      ['cover', 'dark', 'rain', 'visibility'].forEach(function (n) { if (c[n] != null) own[n] = c[n]; });
      if (c.wind != null) userWind = c.wind; if (c.windFrom != null) G.from = ((c.windFrom % 360) + 360) % 360; if (c.aqi != null) G.aqi = clamp(c.aqi, 0, 500);
      var w = WEATHER[sky.weather]; G.cover = own.cover != null ? own.cover : w.cover; G.dark = own.dark != null ? own.dark : w.dark; G.rain = own.rain != null ? own.rain : w.rain;
      G.lvis = Math.log(own.visibility != null ? own.visibility : w.vis); G.storm = w.storm ? 1 : 0; G.tint = lin(w.tint); G.wind = Math.max(userWind, w.wind);
      if (c.instant) { ['cover', 'dark', 'rain', 'lvis', 'wind', 'from', 'aqi', 'storm'].forEach(function (n) { S[n] = G[n]; }); S.tint.copy(G.tint); wet = G.rain > .05 ? 1 : 0; wetRoads(); envSig = ''; }
      apply(); return sky;
    };

    /* once a frame. dt = seconds since the last frame, camera = the one you draw with */
    sky.update = function (dt, camera) {
      dt = Math.min(dt || 0, .25); tAll += dt; var a = 1 - Math.exp(-dt / Math.max(ease, .01));
      if (sky.dayLength > 0) sky.hour = (sky.hour + dt * 24 / sky.dayLength) % 24;
      ['cover', 'dark', 'rain', 'lvis', 'wind', 'aqi', 'storm'].forEach(function (n) { S[n] += (G[n] - S[n]) * a; }); S.tint.lerp(G.tint, a);
      var df = ((G.from - S.from + 540) % 360) - 180; S.from = (S.from + df * a + 360) % 360;
      // the wind: where it blows to, and its gusts
      var ms = S.wind / 3.6, to = (S.from + 180) * RAD + north, wx = Math.sin(to), wz = -Math.cos(to), gust = 1 + .3 * Math.sin(tAll * .31) + .18 * Math.sin(tAll * .83 + 1.7);
      sky.windVec = sky.windVec || new V3(); sky.windVec.set(wx * ms * gust, 0, wz * ms * gust);
      tWind += dt * (.7 + ms * .09); WIND.value.set(wx, wz, clamp(ms * gust / 7, .04, 4), tWind);
      drift.x -= wx * (ms + 1.5) * dt * .006; drift.y -= wz * (ms + 1.5) * dt * .006; U.uTime.value = tAll;
      if (o.sway !== false && ENV.mats && (scan -= dt) <= 0) { scan = 2; ENV.sway(); }
      (ENV._waters || []).forEach(function (m) { var b = m.userData.envCalm || (m.userData.envCalm = { s: m.userData.speed, n: m.normalScale.x }); m.userData.speed = b.s * (.6 + ms * .11); m.normalScale.setScalar(Math.min(1.4, b.n * (.75 + ms * .05 + S.rain * .5))); });
      // lightning
      if (S.storm > .5) { nextFlash -= dt; if (nextFlash <= 0) { nextFlash = 2.5 + Math.random() * 9; sky.flash = 1; sky._again = Math.random() < .6 ? .12 : 0; if (sky.onThunder) sky.onThunder(.6 + Math.random() * 4); } }
      if (sky._again > 0) { sky._again -= dt; if (sky._again <= 0) sky.flash = Math.max(sky.flash, .7); }
      sky.flash *= Math.exp(-dt * 9); if (sky.flash < .004) sky.flash = 0;
      apply();
      // rain, and how wet the roads are
      if (rain) {
        var n = Math.floor(RN * clamp(S.rain, 0, 1)); rain.visible = n > 20;
        if (rain.visible) { var fall = 6 + 6 * S.rain, v = RU.uVel.value.set(sky.windVec.x * .65, -fall, sky.windVec.z * .65), B = RU.uBox.value; rain.geometry.setDrawRange(0, n * 2); RU.uLen.value = .25 + .4 * S.rain; RU.uAlpha.value = .3 + .2 * S.rain;
          rOff.x = (rOff.x + v.x * dt) % B.x; rOff.y = (rOff.y + v.y * dt) % B.y; rOff.z = (rOff.z + v.z * dt) % B.z; }
      }
      var w0 = wet; wet = clamp(wet + (S.rain > .05 ? dt / 6 : -dt / 40), 0, 1); if (Math.abs(wet - (sky._wet || 0)) > .02 || (w0 !== wet && (wet === 0 || wet === 1))) { sky._wet = wet; wetRoads(); }
      sky.wet = wet;
      if (o.lamps !== false && ENV.lamps && ENV.ready && sky._lamps !== sky.night) { sky._lamps = sky.night; ENV.lamps(sky.night); }
      if (camera) dome.position.setFromMatrixPosition(camera.matrixWorld);
      // the sky that water and glass mirror: made again when it has changed enough to see
      var sig = Math.round((fixed ? sky.elevation * .6 + sky.azimuth * .1 : sky.hour * 5)) + '|' + Math.round(S.cover * 12) + '|' + Math.round(S.lvis * 3) + '|' + Math.round(S.aqi / 40) + '|' + Math.round(S.dark * 6); sky.stamp = sig;
      if (pmrem && tAll - envAt > 1.2) {
        if (sig !== envSig) { envSig = sig; envAt = tAll; var f = U.uFlash.value; U.uFlash.value = 0; var rt = pmrem.fromScene(envScene, 0, .1, 100); U.uFlash.value = f; if (envRT) envRT.dispose(); envRT = rt; scene.environment = rt.texture; }
      }
      return sky;
    };

    /* the wind at a place, in metres a second (x, z = where it blows to): for kites, flags, smoke, boats */
    sky.windAt = function (x, z, out) { var g = 1 + .25 * Math.sin(tAll * .6 + x * .013 + z * .017); return (out || new V3()).copy(sky.windVec || new V3()).multiplyScalar(g); };
    /* what the sky is doing, as numbers and words for your own screen */
    sky.info = function () {
      var el = sky.elevation, am = sky.hour < sky.noon, a = Math.round(S.aqi);
      var phase = el < -8 ? 'Night' : el < -1 ? (am ? 'Dawn' : 'Dusk') : el < 6 ? (am ? 'Sunrise' : 'Sunset') : el < 14 ? (am ? 'Morning' : 'Golden hour') : 'Day';
      return { hour: sky.hour, time: clock(sky.hour), phase: phase, night: sky.night, sunrise: clock(sky.sunrise), sunset: clock(sky.sunset), noon: clock(sky.noon), elevation: el, azimuth: sky.azimuth,
        weather: sky.weather, label: WEATHER[sky.weather].label, cover: S.cover, rain: S.rain, wet: wet, wind: Math.round(S.wind), windFrom: Math.round(S.from), windName: COMPASS[Math.round(S.from / 45) % 8],
        aqi: a, aqiLabel: aqiLabel(a), visibility: Math.round(sky.visibility), temperature: sky.temperature, humidity: sky.humidity };
    };
    sky.text = function () {
      var i = sky.info(), v = i.visibility >= 1000 ? (i.visibility >= 10000 ? Math.round(i.visibility / 1000) : (i.visibility / 1000).toFixed(1)) + ' km' : Math.round(i.visibility / 10) * 10 + ' m';
      return i.time + ' ' + i.phase + ' · ' + i.label + (i.temperature != null ? ' ' + Math.round(i.temperature) + '°C' : '') + ' · wind ' + i.wind + ' km/h from the ' + i.windName + ' · air ' + i.aqi + ' ' + i.aqiLabel + ' · you can see ' + v + ' · sunrise ' + i.sunrise + ', sunset ' + i.sunset;
    };
    /* today's real weather and air for the place, from the free Open-Meteo service (it is sent the place's latitude and longitude, nothing
       else). opts.clock = false keeps your own hour. -> a promise of sky.info(). See CREDITS.txt for Open-Meteo's terms */
    sky.live = function (c) {
      c = c || {}; var la = c.lat != null ? c.lat : lat, lo = c.lon != null ? c.lon : lon, q = 'latitude=' + la + '&longitude=' + lo + '&timezone=auto';
      return Promise.all([
        fetch('https://api.open-meteo.com/v1/forecast?' + q + '&current=temperature_2m,relative_humidity_2m,precipitation,weather_code,cloud_cover,wind_speed_10m,wind_direction_10m').then(function (r) { if (!r.ok) throw new Error('weather: Open-Meteo answered ' + r.status); return r.json(); }),
        fetch('https://air-quality-api.open-meteo.com/v1/air-quality?' + q + '&current=pm2_5,pm10,us_aqi').then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; })
      ]).then(function (res) {
        var w = res[0].current || {}, air = (res[1] && res[1].current) || {}, code = w.weather_code, name, set = {};
        name = code === 0 ? 'clear' : code === 1 ? 'fair' : code === 2 ? 'cloudy' : code === 3 ? 'overcast' : code === 45 || code === 48 ? 'fog' : code >= 51 && code <= 57 ? 'drizzle' : code >= 95 ? 'storm' : (code >= 61 && code <= 67) || (code >= 80 && code <= 82) ? 'rain' : 'overcast';
        if (air.pm2_5 != null) { set.aqi = aqiFromPM25(air.pm2_5); if (set.aqi > 200 && (name === 'clear' || name === 'fair')) name = 'haze'; }
        set.weather = name; if (w.wind_speed_10m != null) set.wind = w.wind_speed_10m; if (w.wind_direction_10m != null) set.windFrom = w.wind_direction_10m;
        if (c.clock !== false && typeof w.time === 'string') { var t = /T(\d+):(\d+)/.exec(w.time), d = new Date(w.time); if (t) set.hour = +t[1] + t[2] / 60; if (!isNaN(d)) set.day = dayOfYear(d); }
        sky.temperature = w.temperature_2m; sky.humidity = w.relative_humidity_2m; sky.pm25 = air.pm2_5; sky.usAqi = air.us_aqi; sky.liveAt = w.time;
        sky.set(set); return sky.info();
      });
    };
    sky.dispose = function () { scene.remove(dome); if (rain) { scene.remove(rain); rain.geometry.dispose(); rain.material.dispose(); } dome.geometry.dispose(); mat.dispose(); if (envRT) envRT.dispose(); if (pmrem) pmrem.dispose(); };

    sky.set({ weather: o.weather || 'clear', wind: userWind, windFrom: o.windFrom != null ? o.windFrom : 225, aqi: o.aqi != null ? o.aqi : 60, instant: true });
    return sky;
  };
  ENV.weathers = WEATHER; ENV.solar = solar; ENV.aqiFromPM25 = aqiFromPM25; ENV.aqiLabel = aqiLabel;
})(typeof window !== 'undefined' ? window : this);

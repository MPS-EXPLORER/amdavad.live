// Copies the game into app/www for the Android app, leaving out what must not or need not ship in it.
import {cpSync, readFileSync, writeFileSync, rmSync, readdirSync, statSync, existsSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert';
import {debadge} from './debadge.mjs';
import {max} from './max.mjs';

const APP = fileURLToPath(new URL('.', import.meta.url)), ROOT = join(APP, '..'), WWW = join(APP, 'www');
const SHIP = ['index.html', 'about.html', 'contact.html', 'privacy.html', 'terms.html', 'manifest.webmanifest',
  'assets', 'characters_vehicles_web', 'icons', 'map', 'vendor'];
// BlendSwap "fan art, no commercial use": a new name does not change that, so they stay out
const NO_COMMERCIAL = ['chiron', 'aventador', 'bmw'];
// CC BY 3.0 and CC0 models (commercial use allowed), shipped without badges and under invented names.
// key: the model's name in this repository; entry: its line in the game's GARAGE (the id finds its cabin in KITCAR)
const SPORTS = {
  ferrari: {file: 'sport1', fix: {drop: /^(FerrariHorse|FerrariText|Engine_FerrariText|Ferrari_Badge|PinifarniaLogo|Logo_Hood|Logo_Wheel|Numberplate_ins|numberplate_outs)/},
    entry: "price:4500000,name:'Sabarmati GT',short:'Sabarmati',max:56,accel:17.5,pal:['#d0141d','#f6c500','#ececec','#1b1b1d','#1f3c88','#9aa0a6']"},
  porsche: {file: 'sport2', fix: {drop: /^(porsche logo|porsche|GT3 texture|license plate)$/, plain: {'recaro sport darkgrey': [.03, .03, .03, 1], brake: [.6, .02, .02, 1]}},
    entry: "price:3500000,name:'Kankaria Sport',short:'Kankaria',max:53,accel:16.5,pal:['#eeeeee','#c4161c','#f2c200','#1f3f7a','#a8acb0','#1c1c1e']"},
  audi: {file: 'sport3', fix: {drop: /^$/, cut: {material: 'cromado', inside: (x, y, z) => Math.abs(x) < .1 && Math.abs(z) > 1.5 && y > .55 && y < .85}},
    entry: "price:3000000,name:'Heritage V10',short:'Heritage',max:54,accel:16.5,pal:['#f0f0f0','#b31b1b','#1c1c1e','#3d5a80','#9aa0a6','#e3b505']"},
  mustang: {file: 'sport4',
    entry: "price:1200000,name:'Ashram Road Fastback',short:'Fastback',max:45,accel:13,pal:['#34452f','#b3121b','#1b1d22','#e9e4d6','#2b4f8c','#c9a227']"},
};

rmSync(WWW, {recursive: true, force: true});
for (const f of SHIP) cpSync(join(ROOT, f), join(WWW, f), {recursive: true});
const model = c => join(WWW, `characters_vehicles_web/vehicle_${c}.glb`);
for (const c of NO_COMMERCIAL) rmSync(model(c));
for (const [c, {file, fix}] of Object.entries(SPORTS)) {
  const glb = readFileSync(model(c));
  writeFileSync(model(file), fix ? await debadge(glb, fix) : glb);
  rmSync(model(c));
}

// fails the build when the game's text has changed, so a car or credit cannot slip back in unnoticed
let html = readFileSync(join(WWW, 'index.html'), 'utf8');
const swap = (from, to) => { assert.equal(html.split(from).length, 2, `index.html: expected exactly once: ${from}`); html = html.replace(from, () => to); };
swap('const FANART=true;', 'const FANART=false;');
swap(" {id:'karosa',price:800000", Object.entries(SPORTS).map(([id, {file, entry}]) =>
  ` {id:'${id}',file:'characters_vehicles_web/vehicle_${file}.glb',kit:true,show:true,pack:'cars',${entry}},\n`).join('') + " {id:'karosa',price:800000");
swap('Sports cars from BlendSwap, changed:', 'Sports cars from BlendSwap, changed: badges and number plates removed, renamed for this game,');
swap('<script src="/live/loader.js"></script>',
  '<a id="legalNav" href="/privacy.html" style="position:fixed;left:8px;bottom:6px;z-index:99998;font:11px system-ui,sans-serif;color:#fff;opacity:.55;text-decoration:none">Privacy</a>');
// an Android WebView keeps playing sound after Home is pressed, so pause it while the app is hidden
swap('<meta charset="utf-8">', `<meta charset="utf-8">
<script>window.AudioContext=window.webkitAudioContext=class extends AudioContext{constructor(...a){super(...a);document.addEventListener('visibilitychange',()=>document.hidden?this.suspend():this.resume())}}</script>`);
for (const name of ['Bugatti Chiron with', 'Lamborghini Aventador (For', 'BMW M4” by']) {
  const lines = html.split('\n'), hit = lines.filter(l => l.includes(name) && l.includes('blendswap.com'));
  assert.equal(hit.length, 1, `credits: expected one line for ${name}`);
  html = lines.filter(l => l !== hit[0]).join('\n');
}
html = max(html, (h, a, b) => { assert.equal(h.split(a).length, 2, `index.html: expected exactly once: ${a}`); return h.replace(a, () => b); }, WWW, APP);
writeFileSync(join(WWW, 'index.html'), html);
for (const f of ['about.html', 'contact.html', 'privacy.html', 'terms.html', 'manifest.webmanifest'])
  writeFileSync(join(WWW, f), readFileSync(join(WWW, f), 'utf8').replaceAll('Ahmedabad · One Day', 'amdavad.life'));
assert(!existsSync(join(WWW, 'live')));

const size = d => readdirSync(d, {withFileTypes: true}).reduce((n, e) => n + (e.isDirectory() ? size(join(d, e.name)) : statSync(join(d, e.name)).size), 0);
console.log(`app/www: ${(size(WWW) / 1e6).toFixed(1)} MB`);

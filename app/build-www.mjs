// Copies the game into app/www for the Android app, leaving out what must not or need not ship in it.
import {cpSync, readFileSync, writeFileSync, rmSync, readdirSync, statSync, existsSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert';

const APP = fileURLToPath(new URL('.', import.meta.url)), ROOT = join(APP, '..'), WWW = join(APP, 'www');
const SHIP = ['index.html', 'about.html', 'contact.html', 'privacy.html', 'terms.html', 'manifest.webmanifest',
  'assets', 'characters_vehicles_web', 'icons', 'map', 'vendor'];
// chiron, aventador, bmw: BlendSwap "fan art, no commercial use". The other four: branded cars no game code loads.
const CARS = ['chiron', 'aventador', 'bmw', 'ferrari', 'porsche', 'audi', 'mustang'];

rmSync(WWW, {recursive: true, force: true});
for (const f of SHIP) cpSync(join(ROOT, f), join(WWW, f), {recursive: true});
for (const c of CARS) rmSync(join(WWW, `characters_vehicles_web/vehicle_${c}.glb`));

// fails the build when the game's text has changed, so a car or credit cannot slip back in unnoticed
let html = readFileSync(join(WWW, 'index.html'), 'utf8');
const swap = (from, to) => { assert.equal(html.split(from).length, 2, `index.html: expected exactly once: ${from}`); html = html.replace(from, () => to); };
swap('const FANART=true;', 'const FANART=false;');
swap('<script src="/live/loader.js"></script>',
  '<a id="legalNav" href="/privacy.html" style="position:fixed;left:8px;bottom:6px;z-index:99998;font:11px system-ui,sans-serif;color:#fff;opacity:.55;text-decoration:none">Privacy</a>');
// an Android WebView keeps playing sound after Home is pressed, so pause it while the app is hidden
swap('<meta charset="utf-8">', `<meta charset="utf-8">
<script>window.AudioContext=window.webkitAudioContext=class extends AudioContext{constructor(...a){super(...a);document.addEventListener('visibilitychange',()=>document.hidden?this.suspend():this.resume())}}</script>`);
for (const name of ['Bugatti Chiron with', 'Lamborghini Aventador (For', 'BMW M4” by', 'Ferrari 458', 'Porsche GT3', 'Audi R8', '1968 Mustang']) {
  const lines = html.split('\n'), hit = lines.filter(l => l.includes(name) && l.includes('blendswap.com'));
  assert.equal(hit.length, 1, `credits: expected one line for ${name}`);
  html = lines.filter(l => l !== hit[0]).join('\n');
}
writeFileSync(join(WWW, 'index.html'), html);
assert(!existsSync(join(WWW, 'live')));

const size = d => readdirSync(d, {withFileTypes: true}).reduce((n, e) => n + (e.isDirectory() ? size(join(d, e.name)) : statSync(join(d, e.name)).size), 0);
console.log(`app/www: ${(size(WWW) / 1e6).toFixed(1)} MB`);

// The optional downloads: takes their files out of app/www, writes them to app/packs (committed: the app downloads them from GitHub, and the same files can go on the website as /packs) and returns the list for the game.
import {readFileSync, writeFileSync, rmSync, mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join} from 'node:path';

const map = (...n) => n.map(x => `map/${x}.json`), car = n => `characters_vehicles_web/vehicle_sport${n}.glb`;
// lv: the story runs up to this level once the pack is in. need: the pack that has to come first
export const PACKS = [
  {id: 'city', name: 'The whole city', lv: 11, sub: 'Old city, Manek Chowk, Kankaria and its zoo, both river banks, the village · story levels 2 to 11', paths: ['assets/zoo/zoo_animals.glb']},
  {id: 'south', name: 'Narol, Sabarmati, Bapunagar', lv: 14, need: 'city', sub: 'Three new areas · Season 5 Teen Dhande, levels 12 to 14', paths: map('narol', 'sabarmati', 'bapunagar')},
  {id: 'east', name: 'East Amdavad', lv: 17, need: 'south', sub: 'Nikol, Naroda, Vastral, Vatva · Season 6 Kaali Raat, levels 15 to 17', paths: map('nikol', 'naroda', 'vastral', 'vatva')},
  {id: 'cars', name: 'Sports cars', sub: 'Sabarmati GT, Kankaria Sport, Heritage V10, Ashram Road Fastback · buy them in the Garage with mission money', paths: [1, 2, 3, 4].map(car)},
];

export function packs(www, app) {
  const out = join(app, 'packs');
  rmSync(out, {recursive: true, force: true}); mkdirSync(out);
  return PACKS.map(({paths, ...p}) => ({...p, files: paths.map(path => {
    const f = join(www, path), raw = readFileSync(f), json = path.endsWith('.json');
    // Android hands a JSON file over already parsed, so its hash is of the text JSON.stringify makes from it
    const body = json ? Buffer.from(JSON.stringify(JSON.parse(raw))) : raw, sha = createHash('sha256').update(body).digest('hex');
    writeFileSync(join(out, `${sha.slice(0, 16)}.${json ? 'json' : 'glb'}`), body);
    rmSync(f);
    return {path, sha, size: raw.length, ...(json && {box: JSON.parse(raw).box})};
  })}));
}

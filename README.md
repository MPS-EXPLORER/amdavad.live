# Ahmedabad · One Day

A 3D browser game: one day as an 18-year-old in Ahmedabad, from the Sabarmati
Riverfront to the village of Singarva on the city's edge.

**Live:** https://amdavad.life/

## What this repository is

The whole game, as a plain static site. **The repository root is the web root** —
upload everything here and the game opens at the address you upload it to.

```
index.html             the entire game: markup, styles and code in one file
assets/singarva/       Blender models (.glb) and textures
assets/env/            the environment kit: trees, buildings' facades, street lamps, traffic lights,
                         lake water, sky and weather (env.js, weather.js; see its README.txt)
vendor/three/          three.js r147 (MIT), served with the game so it needs no CDN
map/                   OpenStreetMap-derived data
  city.json              67,707 Ahmedabad building footprints, roads, metro, stations
  region.json            the wider region
  riverfront.json        the Sabarmati Riverfront
  singarva.json          the village
icons/                 app icons
manifest.webmanifest   installable-web-app metadata
.htaccess              Apache MIME types and caching
```

No build step and no server code. three.js r147 ships in `vendor/three/`; only the fonts come from
Google Fonts, and without a connection the game falls back to system fonts.

## The whole of Gujarat (branch `gujarat-full`)

The same game in more cities: Ahmedabad, Surat, Vadodara, Rajkot, Gandhinagar, Bhavnagar, Jamnagar, Junagadh, Dwarka, Somnath, Bhuj, Anand, Bharuch, Navsari, Valsad, Vapi, Nadiad, Mehsana, Palanpur, Morbi, Porbandar, Surendranagar, Godhra, Patan, Amreli, Botad, Himmatnagar, Dahod, Ekta Nagar, Gandhidham, Ankleshwar, Gondal, Jetpur, Kalol, Deesa, Mahuva, Modasa, Chhota Udepur, Ahwa, Saputara, Lunawada, Vyara, Rajpipla, Khambhalia, Tharad. Ahmedabad is unchanged, apart from two portals.

- **Play:** double-click `START-GAME.bat`, pick a city from the row under the title. `http://localhost:8090/?city=surat` opens one directly.
- **Travel in the game:** walk into the ring of light at the city's main railway station or GSRTC bus stand, press **E**, buy a ticket. Short of money? The duty pass is free.
- **Every city has:** its real streets and building outlines, all 40 missions on its own streets, thanas, garage, properties, city bus, landmarks, GPS and full map.
- **Travels with you:** money, cars, phone, looks, settings. **Kept per city:** story, side case, properties, kites, day tasks.
- **Portals** stand on the nearest clear plot to the real station or bus stand, not exactly on it.
- **Fares:** `docs/FARES.md` (sources, and which ones are estimates). **How it is built:** `docs/GUJARAT-DESIGN.md`.
- **Add or change a city:** edit `tools/gujarat/config.py`, `areas.py`, `sites.py`, then run `tools/gujarat/index.py` once and `tools/gujarat/make.sh <city> <cache> <index>` (Python with pyarrow, shapely, scipy).

What is real and what is not: streets, water, outlines and place names come from open map data (OpenStreetMap contributors, ODbL; Microsoft and Google outlines). Most building heights are estimates. Along built-up lanes with no mapped house, houses are filled in. Landmarks are simple models made for this game, not surveys. Some story spots carry the name of an area but stand on the nearest suitable road.

The first twelve cities were set up by hand. In the others the area names were picked by a program from the town's own map, so some are small societies or parks, and where the map had no more names the game says plain things like "Station Area" or "Highway Naka". Those towns have no Gujarati names for most areas. Ekta Nagar is tiny: its thanas and bus stand stand several kilometres apart on the nearest main roads.

Ahwa, Saputara, Lunawada and Tharad have only a bus portal. The map shows no railway at the first two and Tharad, and only a piece of track near Lunawada with no passenger trains that we know of. Where the map marks no station or bus stand, the portal's position is approximate (the nearest railway track, or the town centre): for example Deesa, Modasa and Khambhalia stations, and the stands at Kalol, Chhota Udepur, Ahwa, Lunawada, Khambhalia and Tharad. The ground is flat everywhere, so hill towns like Saputara have hills only as scenery at the edge.

## Run it on your computer

**1. Get the right branch — not `main`.**

```bash
git clone -b Graphical-Improvement--Mehul https://github.com/MPS-EXPLORER/amdavad.live
```

Already have a clone? Bring it onto the branch:

```bash
git fetch origin
git checkout Graphical-Improvement--Mehul
git pull
```

`git clone` without `-b`, and GitHub's **Download ZIP** button, both give you `main`.

**2. Serve it — don't double-click `index.html`.**

- **Windows:** double-click **`START-GAME.bat`**. It serves the folder and opens the
  browser at http://localhost:8090/. Keep its window open while you play.
  (Port 8090, not 8080, so it does not clash with other local servers.)
- **VS Code:** right-click `index.html` → **Open with Live Server**.
- **Anywhere with Node:** `npx http-server -p 8090 -c-1 .` then open http://localhost:8090/

Opened straight from disk (`file://`), the browser refuses to load the map data and the
city never appears.

**3. Check you're on the new build.** The title screen shows, in amber:

> NEW BUILD · 11 Dec 2026 · Graphical-Improvement--Mehul

If it doesn't, you're running an old copy — press **Ctrl+Shift+R** to reload without the
browser cache, and check step 1.

**4. To demo what's new:** start the day, press **Esc**, then **Showcase**. Each button
demonstrates one improvement: voices, the metro, the Discover tour, the city police,
and the character chooser.

## Deploying

Upload the contents of this repository to the web root. Keep the folder names exactly
as they are — the game finds its files by these paths.

- **Hostinger / cPanel:** upload and extract, or point Git auto-deploy at this
  repository with the document root as the target directory.
- **Netlify:** drag the folder onto app.netlify.com/drop.
- **itch.io:** zip the folder, upload as an HTML project, viewport 1280×720, tick
  "Mobile friendly" (landscape) and "Fullscreen button".

Open the address in a browser. That is the whole deployment.

## Notes for anyone editing index.html

- It uses **CRLF** line endings throughout. Tools that rewrite it as LF turn the diff
  into a full-file rewrite; convert back before committing.
- The game runs inside one `(function(){ 'use strict'; … })()`, so nothing is exposed
  on `window`. To inspect it from a console or a headless browser, add a hook just
  before the closing `})();`.
- The environment kit (`assets/env/`) dresses the whole map: every tree, building facade, street lamp, traffic light, the lake water, the
  sky and the weather (O key, or Menu → Weather). It is original work made by code for this game (see its `CREDITS.txt`). Open the game
  with `?nokit` to see it without the kit. The old low-poly neem trees (`assets/city/props/tree_neem*.glb`) are gone.
- Map data is © OpenStreetMap contributors, ODbL.
- Building outlines west of Paldi that OpenStreetMap lacks are from Microsoft Global ML Building Footprints, ODbL.
- The auto rickshaw (`characters_vehicles_web/vehicle_auto.glb`) is "Auto Rickshaw" by ramaswamy1984 (BlendSwap), CC BY-SA 3.0, modified. Its line in the game's Credits must stay. The other everyday vehicles in that folder are CC0 (see its `CREDITS.txt`).
- The MakeHuman (MPFB) people, CC0: `characters_vehicles_web/mpfb_male.glb` and `mpfb_female.glb` carry the full wardrobe of the BlendSwap characters pack plus the game's seated poses (Sit, Drive, Ride, Pedal). Desktop walkers near the camera each get their own look from it. Phones load only the hero's body, from the smaller `mpfb_*_lite.glb` copies with fewer clothes.
- The seven sports cars in the Najikk Garage (`characters_vehicles_web/vehicle_chiron|aventador|ferrari|porsche|audi|bmw|mustang.glb`) are BlendSwap models, CC BY 3.0 or CC0, each credited in Menu → Credits. Three of them (Chiron, Aventador, BMW M4) are marked by BlendSwap "fan art, no commercial use": if the game ever earns money, set `FANART=false` in `index.html` and they and their credit lines go. In the game they go by their real names (Bugatti Chiron, Ferrari 458 Italia and so on), and the models carry the makers' badges: both are the makers' trademarks, used here only to name and show the cars.

- Traffic models from BlendSwap (`characters_vehicles_web/vehicle_citybus|lorry|pickup|police|impala|taurus|jeep.glb`): CC BY or CC0, each credited in Menu → Credits and in that folder's `CREDITS.txt`. The CC BY credit lines must stay. The city bus replaces the old Karosa bus close up and far away (the Karosa file still loads as the placeholder until the new model arrives).

## Credits still to add before publishing

The city bus (`assets/singarva/karosa.glb`, from BlendSwap) is a third-party model. Its in-game name is
generic, but its author and licence are not yet in the game's Credits (Menu → Credits). Add its source and licence there, or replace the
model, before the game is published. Check the models' textures for maker badges too.

## Working together (so merges do not lose anyone's work)

1. Before you start: `git pull origin main` into your branch, then work.
2. After every pull or merge: run `node tools/verify.js`. It checks that each component (night lights, staged loading,
   mission result screen, Narol, tracker, ...) is still in the code, and names the one that was dropped.
3. If you change or replace a component that someone else owns, add a one-line comment at the top of it
   (`/* CHANGED by <name> <date>: <what, why> */`) and tell them. Add your own component to the list in `tools/verify.js`.
4. If a merge conflicts, keep both sides: the two usually touched the same line for different reasons.

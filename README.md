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
cars/                  the drivable cars, as JSON meshes (generic names: see Credits below)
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
- Map data is © OpenStreetMap contributors, ODbL.

## Credits still to add before publishing

The six sports cars in `cars/` and the city bus (`assets/singarva/karosa.glb`, from BlendSwap) are
third-party models. Their in-game names are now generic, but their authors and licences are not yet
in the game's Credits (Menu → Credits). Add each model's source and licence there, or replace the
model, before the game is published. Check the models' textures for maker badges too.

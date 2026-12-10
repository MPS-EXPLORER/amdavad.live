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
cars/                  the drivable cars, as JSON meshes
map/                   OpenStreetMap-derived data
  city.json              67,707 Ahmedabad building footprints, roads, metro, stations
  region.json            the wider region
  riverfront.json        the Sabarmati Riverfront
  singarva.json          the village
icons/                 app icons
manifest.webmanifest   installable-web-app metadata
.htaccess              Apache MIME types and caching
```

No build step and no server code. `index.html` loads three.js r147 and Google Fonts
from public CDNs, so the game needs an internet connection but no backend.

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

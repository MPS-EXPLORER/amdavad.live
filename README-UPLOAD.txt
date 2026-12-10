AHMEDABAD - HOW TO PUT THE GAME ON THE INTERNET
=================================================

This folder is the whole game. It is plain HTML, so any web host works.

Quickest: itch.io (free, made for browser games)
  1. itch.io > Upload new project. Kind of project: HTML.
  2. Upload singarva-website.zip and tick "This file will be played in the browser".
  3. Embed options: Viewport 1280 x 720, tick "Mobile friendly" (orientation: landscape)
     and "Fullscreen button". Save, then View page.

Or Netlify: drag this whole folder onto app.netlify.com/drop and you get an address.

Your own website:

1. Upload EVERYTHING inside this folder (index.html and the folders assets,
   cars, icons, map, plus manifest.webmanifest and .htaccess) to your website.
   - At the top of your site:  the game opens at  https://yoursite.com/
   - In a folder, e.g. "game": the game opens at  https://yoursite.com/game/
   Keep the folders exactly as they are; the game finds its files by these names.

2. Open the address in a browser. That's it.

Zip upload: if your host's File Manager can extract zips (cPanel, Hostinger),
upload singarva-website.zip and click Extract instead of uploading files one by one.

Free hosting that works: Netlify (drag this folder onto app.netlify.com/drop),
GitHub Pages, Cloudflare Pages, Vercel.

Notes
- The game needs internet: it loads the 3D engine (three.js) and fonts from public CDNs.
- It must be opened through a web address (https://...), not by double-clicking
  index.html on your computer: browsers block loading the models from a file.
- Phones: Android plays full screen and sideways when you tap Start. On iPhone,
  tap Share > Add to Home Screen and open it from the home screen for full screen.
- Size: about 41 MB (20.5 MB zipped). A first visit downloads about 42 MB (less on hosts
  that compress files); after that the browser keeps it.
- Credits that must stay visible when you publish (they are in the game's Menu > Credits):
  map data (c) OpenStreetMap contributors (ODbL); buildings from Google Open Buildings (CC BY 4.0).

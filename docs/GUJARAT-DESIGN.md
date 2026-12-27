# Gujarat: one game, many cities

Ahmedabad stays exactly as it is. Another city is a *pack* that the same engine loads: `index.html?city=surat`.

- `map/cities.js`      small table read before the game starts: every city's frame, hub, thanas, story places, names, stations, bus stand, fares
- `map/cities/<id>/`   the city's own map in the formats the engine already reads
  - `region.json`      main roads with names, water, places, trees, fields (GPS, traffic and the full map use these)
  - `city.json`, `btypes.json`   smaller streets; hospitals, temples, pumps, markets for the map's badges
  - `city3/*.bin`      every building outline, trees (same format as tools/city3_export.py)
- `tools/gujarat/`     the scripts that make a pack from Overture Maps (OpenStreetMap, Microsoft, Google outlines)

Frame: the home village (map/singarva.json) stands at the origin in every city; `geo0` is the real latitude/longitude of that spot,
so real places fall in their real positions relative to each other. x east, z south, metres.

The Sabarmati strip is Ahmedabad's only. In another city `RF` is a small stand-in (no river): the Crime Branch, the maidan, the kitli
and the garage stand on plots picked beside real roads. `RL()` and the other fixed places go through the city's place table.

Saves: story, side case, property, patang and day tasks are kept per city. Money, cars, phone, looks and settings travel with you.

Portals: the main railway station and the GSRTC bus stand of each city. Fares: `fares` in map/cities.js, sources in docs/FARES.md.

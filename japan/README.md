# Tokyo · One Day

A playable 3D Tokyo, built on the same idea as the Ahmedabad game but written from scratch
for the Japanese city data. **Nothing in this folder touches the Ahmedabad game** — it lives
entirely under `japan/` and shares no code, assets or build step with the root site.

Open `tokyo-one-day.html`. One file, 2.8 MB, no network, no CDN, no build step. It runs from a
plain `file://` path.

## What it is

Central Tokyo — Bunkyo, Chiyoda and Shinjuku — from **56,115 real OpenStreetMap building
footprints** and **7,721 streets**, as a third-person game. You walk, you get into a taxi, and
you run fares across the ward against the clock.

| | |
| --- | --- |
| Move / drive | `W` `A` `S` `D` |
| Look | mouse (click the canvas to capture it) |
| Sprint / boost | `Shift` |
| Jump / handbrake | `Space` |
| Enter or leave the taxi | `F` |
| Take or hand over the fare | `E` (it also happens automatically if you stop on the marker) |
| Wind time back / forward | `T` / `Y` |
| Free camera | `C` |
| Sound on/off · hide HUD | `M` · `H` |
| Menu | `Esc` |

A full day runs in about sixteen minutes of play, so the city goes through dawn, midday,
golden hour and night while you drive.

## Why it does not look like the viewer pages

The `*.html` tiles in the `japan` folder on disk are an orbit viewer: flat-shaded boxes, one
light, no shadows. Three things account for most of the difference here.

**1. The heights were missing.** Only **4,791 of 56,115 buildings** in this tile carry a
surveyed height in OpenStreetMap — 8.5%. Every other building was a flat 5 m box, which is why
the viewer reads as a car park with lids on it. The remaining **51,324 are given a plausible
height** from the building's type, its footprint area and how close it sits to a trunk road
(`coreness()` in `src/20_world.js`, from a 64 m distance field over the tier 0–2 roads). Tall
along the avenues, low in the back streets, wide-and-low for anything with a station-sized
footprint. Small houses, sheds and shrines also get **gable roofs** instead of flat lids.

Those heights are a *guess* and the file says so. The 4,791 real ones are used as-is.

**2. The lighting.** A moving sun on Tokyo's latitude for a December day, a 2048² shadow map
with 3×3 PCF, hemispheric sky ambient, aerial-perspective fog, ACES tone mapping, bloom, and a
grade that lifts the black point. At night the windows light up one pane at a time, the shop
fronts spill onto the pavement, vertical neon signs come on, and the street lamps put real
pools of light on the asphalt.

**3. The street.** Roads are drawn as graded ribbons with kerbs, lane markings and wheel
polish; the lamp posts, utility poles, vending machines, traffic signals and rooftop water
tanks are instanced along the real network — 68,018 props in all. Traffic and pedestrians
follow the actual road polylines, keeping left.

## How it is put together

Hand-written WebGL2 — no three.js, no libraries at all.

- Buildings are one instanced box per footprint, sorted into 220 m cells; each frame only the
  cells inside the view frustum are drawn, as merged runs. Facades are procedural in the
  fragment shader (storeys, panes, mullions, shop fronts, awnings, neon, weathering), fading
  out with distance so nothing aliases.
- Collision is a 26 m uniform grid of oriented rectangles; the chase camera ray-marches out
  from the player and climbs over anything in the way rather than clipping through it.
- Sound is synthesised in WebAudio at runtime — engine, footsteps, city ambience. No audio files.

### Rebuilding it, or building another city

`src/` holds the engine in parts. The page is the engine spliced around the `const DATA = …`
line that each generated tile already carries, so any tile in the Japan set can be made
playable:

```bash
python3 src/mkgame.py <tile>.html <output>.html ["Title"] ["Subtitle"]
# e.g.
python3 src/mkgame.py kyoto-mid-mid.html kyoto-one-day.html "Kyoto · One Day" "Nakagyō and Shimogyo"
```

The tile files themselves are not committed here — they are ~165 MB across the Japan set and
live in the `japan` folder on disk.

## Source

OpenStreetMap via OpenFreeMap vector tiles, ODbL. Area, street, junction and bridge names come
from the same extract, Japanese names included.

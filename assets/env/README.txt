ENVIRONMENT KIT FOR THE WEB GAMES
=================================
Trees, buildings, roads, traffic lights with their structures, street furniture, lake
water, and the sky with its weather, made for the Ahmedabad game (three.js r147). 164 models, 90,427 triangles at the
finest level, 27.5 MB unpacked. Everything is original work made by code: see CREDITS.txt.


WHAT IS IN THE FOLDER
---------------------
  Run demo.bat        double-click to see the kit (needs Python; opens your browser)
  index.html          the demo: a small town built from the kit, and every model one by one
  env.js              the helper your game loads: one global, ENV
  weather.js          the sky: sunrise to sunset, clouds, rain, storm, fog, wind, air quality
  env.json            the list of every model: size, triangles, notes, where things attach
  env_trees.glb       57 trees   26 kinds, 2 or 3 shapes of each, 3 levels of detail   11.5 MB
  env_buildings.glb   24 models  19 buildings, compound wall, gate, 2 hoardings, tank   3.6 MB
  env_roads.glb       24 models  12 road pieces and 12 road paintings                   2.1 MB
  env_street.glb      46 models  7 traffic lights, 4 lamps, 19 signs, bus stop, 15 props 1.6 MB
  env_lake.glb        13 models  2 lakes, edge pieces, jetty, boats, lotus, reeds, rocks 0.9 MB
  textures/           the 48 pictures the models wear, as separate files. The .glb files
                      carry their own copies; these are for your own meshes. Keep the folder
                      beside env.js (it reads the water's ripple picture from there when the
                      lake file is not loaded).
  CREDITS.txt         where everything comes from and how you may use it


SEE IT FIRST
------------
Double-click "Run demo.bat". Buttons along the top fly to the crossing, the street, the
lake, the park lake, the village pond and the riverfront; All models
lists all 164 with their size, triangle count and the line of code that places each one.
Add ?tone=.6 to the address to see the kit as a game exposed for bright sun would show it.

The "Sky and weather" box on the right drives weather.js: drag the clock through the day
(Sunrise, Noon, Sunset and Night jump there, Run the day plays a whole day in two minutes),
pick the weather, set the wind and where it blows from, and slide the air quality from
clean to severe smog. "Ahmedabad now" fetches the city's real weather and air this minute
(it needs the internet; see CREDITS.txt).


THE KIT'S RULES
---------------
  * Metres. y is up. Every model stands on y = 0 with its origin at its foot.
  * Anything with a front faces +z. To face the direction (dx, dz): turn = Math.atan2(dx, dz).
  * Traffic keeps left. A signal mast stands at the driver's LEFT kerb and its arm reaches
    over the road. Arrows and words on the road are painted for a driver heading +z.
  * Straight road pieces are 24 m long and run along z. Junction pieces list their arms in
    ENV.info(name).ports as [x, z, dirx, dirz] and their stop lines in .stops.
  * Trees have 3 levels of detail (a typical tree: about 1,200 / 400 / 90 triangles), the
    bigger buildings 2.
  * Names: tree_neem_a, bld_apartment_mid, road_2lane_cross, signal_mast, lamp_single,
    sign_stop, prop_bench, lake_round ... The full list is at the end of this file.


USING IT IN A GAME
------------------
1. Copy this whole folder into the game, for example to  assets/env/
2. After the three.js and GLTFLoader script lines add:
       <script src="assets/env/env.js"></script>
3. Load it once, before you build the world:
       ENV.load('assets/env/').then(function () { ...build with ENV here... });
4. Once a frame (it moves the water and flashes the blinkers):
       ENV.update(dt);

Ready models
    scene.add(ENV.place('bld_apartment_mid', x, 0, z, turn));     // swaps its levels by distance
    scene.add(ENV.merge([{name: 'lamp_single', x: 0, z: 0, ry: 0}, {name: 'prop_bench', x: 4, z: 2}]));
                               // many still things melted into a few meshes: do it by neighbourhood

Trees by the thousand (a handful of draw calls; near ones fine, far ones coarse)
    var items = [{name: 'tree_neem_a', x: 10, z: 4, ry: 1.2, s: 1.1}, ...];
    scene.add(ENV.scatter(items, {far: 1300}));
    ENV.trees('india')           the names of the Indian trees ('temperate', 'green', or all)
    ENV.tree('neem', i)          the i-th shape of one kind

Buildings on any outline (walls, shop fronts, parapet and roof tanks are dressed for you)
    scene.add(ENV.building([[0, 0], [18, 0], [18, 12], [0, 12]], {floors: 5, style: 'mixed'}));
    scene.add(ENV.buildings(list));         // list = [{outline, floors or height, style, tint}]
    ENV.rect(cx, cz, w, d, turn)            // the outline of a box-shaped plot
    styles: flats, mixed (flats over shops), shops, office, mall, glass, old, house, brick

Roads
    scene.add(ENV.merge([{name: 'road_2lane_cross', x: 0, z: 0}, {name: 'road_2lane_straight', x: 0, z: 23.5}]));
    scene.add(ENV.road([[0, 0], [60, 0], [90, 30]], {kind: '2lane', smooth: true}));   // along any line
    kinds: 2lane (7 m), 3lane (10.5), 4lane (14), lane (4, no footpath), dirt (4)
    Roads along a line do not cut each other where they cross: end them at a junction piece,
    or lay them with footpath: false and cover the meeting with ENV.ground(outline, 'road_asphalt').

Traffic lights
    var ns = ENV.signals(); scene.add(ns.group);          // one group = lights that show the same thing
    ns.add('signal_mast', x, .15, z, turn);               // .15 = on top of the kerb
    ns.add('signal_ped', x2, .15, z2, turn2);             // shows the walking figure while ns has red
    ns.set('g', 12);                                      // 'r', 'a', 'g', 'flash', 'off'; 12 = seconds on the countdown box
    Lamps: ENV.lamps(true) lights every street lamp of the kit, ENV.lamps(false) darkens them.
    Power lines: scene.add(ENV.wires([{name: 'prop_electric_pole', x: 0, z: 0, ry: 0}, ...]));

Lake and water
    scene.add(ENV.place('lake_round', x, 0, z));          // the ready lake, 99 m across
    scene.add(ENV.lake(outline, {walk: 4}));              // your own shape: wall, railing, walk, water
    scene.add(ENV.water(outline, {y: .08}));              // moving water alone, on any outline
    The water mirrors the sky if the scene has scene.environment set.


SKY, WEATHER, WIND AND AIR (weather.js)
---------------------------------------
One more script line, after env.js:
       <script src="assets/env/weather.js"></script>

    var sky = ENV.atmosphere({scene: scene, renderer: renderer, sun: yourSunLight, sky: yourHemisphereLight});
    sky.set({hour: 17.7, weather: 'cloudy', wind: 20, windFrom: 225, aqi: 180});
    // once a frame, with the camera you draw with:
    sky.update(dt, camera);
    // your shadow light follows the sun (or the moon at night):
    sun.position.copy(sun.target.position).addScaledVector(sky.lightDir, 300);

What you get
  * The sun's real path for the place and the date. It starts as Ahmedabad (lat 23.03,
    lon 72.58, clock 5.5 hours ahead of Greenwich) on today's date: in mid December the sun
    rises at 07:14 and sets at 17:57, in late June at 05:55 and 19:28. sky.sunrise,
    sky.sunset and sky.noon hold the clock hours; sky.set({hour: sky.sunset - .2}) is sunset.
  * The sky's colours through the day: blue by day, the orange glow on the horizon where
    the sun rises and sets, the pink band opposite it, pink and gold clouds, then dusk,
    stars that twinkle and the moon.
  * Weather, by name: clear, fair, cloudy, overcast, haze, fog, drizzle, rain, storm, dust.
    A change eases in over a few seconds (instant: true jumps). Clouds drift with the wind.
    Rain falls round the camera and slants with the wind; it darkens the kit's roads and
    makes them shine, and they dry slowly afterwards. A storm adds lightning: set
    sky.onThunder = function (seconds) {...} to play your thunder sound that much later.
  * Wind, in km/h, and the compass direction it comes FROM (0 north, 90 east, 225 south-
    west). It sways the kit's trees (more the higher up, each tree in its own time),
    quickens and roughens the kit's water, slants the rain and moves the clouds.
    sky.windAt(x, z) gives the wind there in metres a second, for kites, flags and smoke.
  * Air quality on India's 0 to 500 index: 0-50 Good, 51-100 Satisfactory, 101-200 Moderate,
    201-300 Poor, 301-400 Very poor, 401-500 Severe. Dirty air lays brown-grey smog along
    the horizon, dims and reddens the sun, greys the blue and shortens how far you see
    (about 27 km at 60, 5 km at 250, under 1 km at 450). ENV.aqiFromPM25(35) turns a fine-
    dust reading into the index.
  * Light to match: your sun light's colour and strength, the sky light, the fog's colour
    and distance (scene.fog), and the sky as scene.environment for water and glass to
    mirror. sky.night turns true after dusk and the kit's street lamps light themselves;
    sky.onNight = function (isNight) {...} tells you, for windows and headlights.
  * A real-time clock if you want one: sky.set({dayLength: 1200}) runs a whole day in
    20 minutes; 0 stops it.
  * Words for your screen: sky.text() gives one line ("17:44 Sunset - Cloudy - wind 14 km/h
    from the SW - air 90 Satisfactory ..."), sky.info() the same as separate values.
  * Today's real weather: sky.live() asks the free Open-Meteo service for the place's
    weather, wind and fine dust this minute and sets the sky to it. Only the latitude and
    longitude are sent. Nothing is fetched unless you call it. Read CREDITS.txt first.

Its options (all optional except scene)
    scene, renderer, sun, sky           your scene, renderer and lights (lights are made if left out)
    sunPower 2.6, skyPower .6           the lights' strength at clear noon
    lat, lon, tz, day, north            the place, the day of the year, and which way is north
                                        (0 = north is -z; give degrees to turn it)
    hour, weather, wind, windFrom, aqi  where it starts
    dayLength                           real seconds for one day (0 = the clock stands still)
    fog, env, lamps, sway, wet          false = leave scene.fog / scene.environment / the
                                        lamps / the trees / the roads alone
    fogFar 5000                         the farthest the fog ever ends: set it to your draw distance
    dome, lights                        false = do not draw the sky / do not make lights
    gain 1, stars, moon                 how bright the sky is drawn (for a game with its own
                                        exposure); false = draw no stars / no moon
    rain 9000                           the most rain streaks (0 = no rain drawn)

Good to know
    * The sky is drawn first and writes no depth, so it never hides anything and needs no
      far-plane care. Take your own sky mesh or scene.background out, or pass dome: false.
    * Shadows do not sway with the trees; in a light wind it does not show.
    * Rain is drawn, not simulated: it falls through roofs. Hide it indoors with
      sky.rain.visible = false after sky.update.
    * Your own tree materials can sway too: ENV.sway([material, ...]).
    * weather.js also works without env.js (it only needs three.js); then the tree, road and
      lamp parts simply do nothing.


IN THE AHMEDABAD GAME (singarva.html)
-------------------------------------
The game already loads three.js r147 and GLTFLoader, so steps 1 to 4 above are all it needs.
Since 14 December 2026 the game uses the kit for its TREES, its LAKE WATER and its SKY AND
WEATHER: see the block "ENVIRONMENT KIT" in singarva.html (KIT, loadKit, kitTree, kitFinish,
kitWeather, kitFrame). It loads assets/env/ (env.js, weather.js, env.json, env_trees.glb,
textures/water_normal.jpg); with those files missing, or ?nokit in the address, the game
runs as it did before. The BUILDINGS, ROADS and TRAFFIC LIGHTS recipes below are matched to
the game's map data but have NOT been run inside the game: it still draws its own.

  Trees        MAPR.trees holds [x, z, size, kind]. To keep the game's sizes (about 7 m at size 1):
                 var KIND = [['neem', 'peepal', 'mango', 'gulmohar'], ['babul', 'banyan'], ['mango', 'ashoka', 'neem']];
                 var items = MAPR.trees.map(function (t, i) {
                   var k = KIND[t[3] || 0], name = ENV.tree(k[i % k.length], i);
                   return {name: name, x: t[0], z: t[1], ry: i * 2.4, s: t[2] * 7 / ENV.info(name).height};
                 });
                 scene.add(ENV.scatter(items, {far: 1300}));
               in place of the trunk-and-blob trees of buildRegionNature().
               (The game does this in kitTree(), with five kinds only: every kind is 8 draw
               calls. tone: .8 suits its trees; shadowLevels: 1 keeps tree shadows near.)
               For the game's own addLod / shadowSplit instead: ENV.instances(name, list, level)
               gives plain InstancedMesh objects, one for each material of the model.

  Buildings    MAPR.buildings holds [x, z, w, d, turn]:
                 var list = MAPR.buildings.map(function (b, i) {
                   return {outline: ENV.rect(b[0], b[1], b[2], b[3], -b[4]), floors: 2 + i * 7 % 5,
                           style: ['flats', 'mixed', 'shops', 'house'][i % 4], seed: i};
                 });
                 scene.add(ENV.buildings(list));     // melted into a few meshes per 240 m cell

  Roads        The game's own road builder already joins its map roads at crossings: keep it for
               the map. Use the kit's pieces for places you lay out by hand, and its paint, signs,
               lamps and traffic lights on any road. A map road as a kit road, if you want one:
                 ENV.road(polyOf(r).pts, {kind: '2lane', width: r[0]})

  Traffic      sigState(a) already answers 'g', 'a' or 'r', which is what a group takes:
  lights         group.set(sigState(a), secondsLeft);
               Make two groups for each junction (one for each phase) and stand a signal_mast at the
               left kerb of every approach. For a driver heading (dx, dz), with (x, z) the middle
               of the road at the stop line and k = half the carriageway's width + .85:
                 group.add('signal_mast', x + dz * k, .15, z - dx * k, Math.atan2(-dx, -dz));
               Hide far junctions with group.group.visible = false.

  Water        MAPR.water holds {p: [x0, z0, x1, z1, ...]}. Moving water in place of the still sheet:
                 var still = ENV.waterMaterial({offset: 3});      // it lies on flat ground
                 MAPR.water.forEach(function (w) {
                   var o = []; for (var i = 0; i < w.p.length; i += 2) o.push([w.p[i], w.p[i + 1]]);
                   scene.add(ENV.water(o, {y: .05, material: still}));
                 });

  Sky and weather  The game keeps its own clock, sun, lights and exposure; the kit's sky is
                 drawn in place of the game's and follows the game's sun:
                   ENV.atmosphere({scene, lights: false, fog: false, env: false, lamps: false,
                                   stars: false, moon: false, gain: 2.2})
                   sky.set({sunDir: sunDir, hour: h})         in applyTime()
                   sun.intensity = clearWeatherValue * sky.dim.sun      every frame (kitFrame)
                   scene.fog.density = Math.max(own, 1.73 / sky.visibility)
                 The fog's colour and the mirrored sky come from the kit's sky because the
                 game's skyScene now holds the kit's sky material. Things the game hides by
                 distance (farCull) must leave the rain and the sky alone.
                 In play: the Sky row on the title screen, the O key, or the weather button.

  Good to know
    * tone: the game is exposed for bright sun and light colours burn white in it. Start with
      tone: .6 and change it by eye (it multiplies every colour of the kit).
    * Shadows: the game refreshes its shadow map by hand, so the kit's things join the next
      refresh. Pass shadows: false to ENV.load if the kit should cast none.
    * Road pieces and road paint are drawn with a small depth offset, so they win over flat
      ground at y = 0. If the ground still flickers through them far away, place them 2 to 3 cm
      higher. Things that stand on a footpath (lamps, signals, signs, benches) go at y = .15,
      the kerb's height.
    * The ready lakes stand ABOVE flat ground: the water is at .12 and the wall's top at 1 m,
      with a grass bank built up round them. Nothing has to be dug.
    * A browser keeps old copies of files. env.js asks for each model file with its fingerprint
      from env.json, so a rebuilt kit always shows; if env.js itself changes, press Ctrl+F5.


EVERY CALL
----------
  ENV.load(folder, opts)        opts: parts ['trees', 'buildings', 'roads', 'street', 'lake'], tone,
                                shadows, envMapIntensity, anisotropy, onProgress(fraction, part),
                                loader, water {color, roughness, ripple, speed, envMapIntensity, offset}
  ENV.list(filter)              names: ENV.list('tree'), ('india'), ('signal'), ('lamp'), ('bld_')
  ENV.info(name)                size, tris, height, note, and where things attach
  ENV.get(name, level)          one copy of a model at one level of detail
  ENV.lod(name, [0, 70, 170])   a copy that swaps levels with distance
  ENV.place(name, x, y, z, turn, scale, parent)
  ENV.merge(items, {level})     many placed models melted into one mesh for each material
  ENV.scatter(items, {dists: [0, 80, 190], far, step: 5, shadow})
  ENV.instances(name, items, level)
  ENV.trees(set), ENV.tree(kind, n)
  ENV.building(outline, {height or floors, style, tint, seed, facade, ground, parapet, tanks, y})
  ENV.buildings(list, {cell: 240}), ENV.rect(cx, cz, w, d, turn), ENV.styles, ENV.palette
  ENV.road(points, {kind, width, footpath, smooth, closed, y}), ENV.roads(list)
  ENV.ground(outline, 'road_asphalt' | 'footpath' | 'grass' | 'stone_paving', {y, repeat, holes})
  ENV.signals() -> group        .group, .add(model, x, y, z, turn), .set(state, seconds),
                                .walk(true | false | null), .clear()
  ENV.lamps(on, power), ENV.wires(poles, {sag, color})
  ENV.waterMaterial(opts), ENV.water(outline, {y, repeat, holes, material})
  ENV.lake(outline, {walk, rail, open: [edge numbers without railing], level, holes})
  ENV.material(name), ENV.texture(name)        the kit's own, for your meshes (clone before changing)
  ENV.update(dt)
  ENV.atmosphere(opts) -> sky   .set({hour, day, weather, wind, windFrom, aqi, dayLength, instant,
                                cover, dark, rain, visibility}), .update(dt, camera), .info(),
                                .text(), .windAt(x, z), .live({lat, lon, clock}), .dispose();
                                .set({sunDir: vector}) follows a game's own sun, .set({gain: n});
                                .dim.sun, .dim.sky (light the weather lets through), .stamp,
                                .hour, .sunrise, .sunset, .noon, .night, .sunDir, .lightDir, .sun,
                                .light, .dome, .rain, .flash, .wet, .exposure, .onThunder, .onNight
  ENV.weathers, ENV.solar(lat, lon, tz, day, hour), ENV.aqiFromPM25(pm), ENV.aqiLabel(aqi),
  ENV.sway(materials)
Each one is explained above its code in env.js and weather.js.


THE MODELS
----------
Trees (env_trees.glb): tree_<kind>_a, _b and for some _c
  india      neem, peepal, banyan, mango, gulmohar, gulmohar_bloom, amaltas_bloom, ashoka, babul,
             coconut_palm, date_palm, royal_palm, bush_bougainvillea, bush_green
  temperate  broadleaf_autumn, camphor, cedar, cherry_bare, giant, ginkgo, maple, pine, plane, zelkova
  green      avenue_green, broadleaf_green

Buildings (env_buildings.glb)
  bld_apartment_low (4 floors), bld_apartment_mid (7), bld_apartment_tall (13), bld_shop_row,
  bld_shop_corner, bld_office_glass, bld_office_concrete, bld_mall, bld_school, bld_hospital,
  bld_bungalow, bld_house_small, bld_pol_house, bld_village_house, bld_shed, bld_temple,
  bld_water_tower, bld_tea_stall, bld_petrol_pump, prop_compound_wall, prop_gate,
  prop_hoarding_a, prop_hoarding_b, prop_water_tank

Roads (env_roads.glb)
  road_2lane_straight, road_2lane_bend, road_2lane_cross, road_2lane_tee, road_roundabout,
  road_4lane_straight, road_4lane_cross, road_4lane_tee, road_divided_straight,
  road_lane_straight, road_dirt_straight, road_speed_breaker
  mark_zebra_7m, mark_zebra_14m, mark_stop_line, mark_yellow_box, mark_arrow_straight,
  mark_arrow_left, mark_arrow_right, mark_arrow_straight_left, mark_arrow_straight_right,
  mark_slow, mark_school, mark_bus_stop

Traffic lights, lamps, signs, street (env_street.glb)
  signal_post, signal_mast (arm over the road, countdown box), signal_mast_h, signal_ped,
  signal_blinker, signal_head_v, signal_head_h
  lamp_single, lamp_double, lamp_old, lamp_highmast
  sign_stop, sign_giveway, sign_speed30, sign_speed40, sign_speed60, sign_noparking,
  sign_noentry, sign_parking, sign_hump, sign_crossing, sign_keepleft, sign_ahead,
  sign_turnleft, sign_turnright, sign_nohorn, sign_school, sign_direction_a,
  sign_direction_b, sign_gantry
  bus_stop, prop_barricade, prop_cone, prop_bollard, prop_divider_block, prop_railing,
  prop_bench, prop_dustbin_twin, prop_electric_pole, prop_transformer, prop_tree_guard,
  prop_milestone, prop_police_booth, prop_planter, prop_letterbox, prop_hand_pump

Lake and water (env_lake.glb)
  lake_round (walled lake with steps, island and pavilion), pond_village, lake_edge and
  lake_ghat (10 m pieces for a riverfront), lake_jetty, water_tile (100 m of plain water),
  boat_row, boat_pedal, lotus_patch, reed_clump, rock_a, rock_b, rock_group

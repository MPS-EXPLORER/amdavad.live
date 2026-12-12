# Ahmedabad Street – Unreal Engine game kit

49 game-ready static meshes for an Ahmedabad-style city, two assembled levels, and LODs, exported from
Blender as FBX. Every asset is one mesh (`SM_*`) with embedded textures, `UCX_` collision and a ground-level pivot.

## Folders (`Unreal/`)

| Folder | Assets |
|---|---|
| `Buildings/` | SM_Building_A_Cream_5F, B_Peach_7F, C_PaleYellow_4F, D_BlueGrey_9F, E_White_6F, F_Terracotta_11F (apartments with balconies, lit windows, shop shutters + signboards, rooftop water tanks) |
| `Road/` | SM_Road_Main_Straight_10m, SM_Road_Main_Crossing_10m (zebra + stop lines), SM_Road_Cross_Straight_10m, SM_Road_Junction, SM_SpeedBreaker_LaneWidth, SM_Barricade_Police, SM_ManholeCover |
| `Props/` | SM_StreetLight_DoubleArm, SM_TrafficSignal_Red / _Green, SM_TrafficSignal_Overhead_Red, SM_Tree_Neem |
| `StreetLife/` | SM_ChaiStall, SM_PaniPuriCart, SM_VegetableThela, SM_Cow_Zebu, SM_Dog_Indie, SM_BusStopShelter, SM_Hoarding_Billboard_1–3, SM_ElectricPole_Transformer, SM_BRT_MedianStation |
| `Vehicles/` | SM_Car_Hatchback (+ _Red, _Silver, _Blue, _Black), SM_AutoRickshaw (green/yellow), SM_AutoRickshaw_BlackYellow, SM_Motorcycle, SM_Tempo_ChhotaHathi, SM_Truck_Decorated ("HORN OK PLEASE"), SM_Bus_BRT_Generic, SM_Bus_AMTS_Red, SM_Scooter |
| `OldCity/` | SM_PolHouse_A_Indigo_3F, SM_PolHouse_B_Ochre_2F, SM_PolHouse_C_Pink_3F (carved jharokha balconies, clay-tile roofs, otla plinths), SM_PolGate_Darwaja, SM_Chabutro_BirdFeeder, SM_Temple_Small, SM_PolLane_StonePaving_10m |
| `LODs/` | `<asset>_LOD1.fbx` (~50 % triangles) and `<asset>_LOD2.fbx` (~20 %) for every asset over 200 triangles |
| `Level/` | `Ahmedabad_Street_Level.fbx` (194 placed pieces + 20 streetlamp spot lights), `Ahmedabad_Pol_Lane_Level.fbx` (36 pieces) |
| `Textures/` | the same textures as PNG (already embedded in the FBX files) |

**Second pass (`build_game_assets_2.py`):**

| Folder | Assets |
|---|---|
| `Drivable/` | Skeletal meshes for Chaos Vehicles: SK_Car_Hatchback_Drivable, SK_AutoRickshaw_Drivable (3 wheels), SK_Motorcycle_Drivable (2 wheels), SK_Bus_BRT_Drivable, SK_Bus_AMTS_Red_Drivable |
| `Characters/` | SK_NPC_Man_Kurta, SK_NPC_Woman_Saree, SK_NPC_Woman_Kurti, SK_NPC_Kid_School, SK_NPC_ChaiWala, SK_NPC_TrafficCop, each with **Walk** (30 frames, in place) and **Idle** (60 frames) animations |
| `Landmarks/` | SM_Riverfront_Promenade_20m (two-level riverwalk, ghat steps, railings, lawn), SM_Sabarmati_Water_20m, SM_PromenadeLamp, SM_Bench, SM_StepWell_Vav_Plaza (24 m, 6 tiers, 4 chhatris), SM_Kite_Patang_RedYellow / GreenWhite / BluePink / OrangePurple, SM_Firki_StringSpool |
| `Monsoon/` | SM_RoadWet_* (wet versions of all four road modules), SM_Puddle_A/B/C, SM_Umbrella_Open_Black / Floral (pivot at the grip), SM_Tarpaulin_Awning, SM_Tarpaulin_CartCover |
| `Level/` | + `Ahmedabad_Street_Level_MonsoonNight.fbx` (wet roads, 26 puddles, umbrellas, tarps, lamp lights), `Ahmedabad_Uttarayan_Level.fbx` (kites flying over terraces on manja strings, firkis, kites on terraces and caught in power lines), `Ahmedabad_Riverfront_Level.fbx` (160 m promenade + water + lamps + benches + vav plaza) |

**Third pass (`build_game_assets_3.py`):**

| Folder | Assets |
|---|---|
| `Buildings/` | SM_Building_G_OldArched_3F (arched windows, green shutters, chhajja sunshades), SM_Building_H_Commercial_GlassFront_5F (curtain-glass front, signage band), SM_ShopHouse_A_ChaiNashta / B_Kariyana / C_Farsan / D_PanParlour (narrow 2-storey bazaar shops) |
| `Vehicles/` | SM_Scooter_Modern_ActivaStyle (generic, no branding), SM_Bicycle, SM_Chhakda |
| `Characters/` | SK_NPC_Man_Office, SK_NPC_Elder_Kediyu (with topi and walking stick), SK_NPC_Woman_ChaniyaCholi (same skeleton, Walk + Idle) |
| `StreetLife/` | SM_StringLights_12m (festoon bulbs), SM_Awning_Cloth_3m, SM_ClothStall, SM_BazaarLane_10m |
| `Level/` | + `Ahmedabad_Bazaar_Level.fbx` (80 m bazaar: shophouses with bilingual signboards, awnings, string lights, stalls, parked scooters and motorcycles, chhakda, cow) |
| `Level/Layouts/` | One JSON per level (Street, PolLane, Street_MonsoonNight, Uttarayan, Riverfront, Bazaar): every placed piece with asset name, folder and transform, plus streetlamp lights and the bazaar's NPC spots. Used by `unreal_auto_import.py`. |
| `Level/Meshes/` | Level-only meshes: SM_PowerLines_Level, SM_ManjaStrings_Level |

**Signboards:** Gujarati + English shop boards (ચા નાસ્તો / CHAI NASHTA, કરિયાણા સ્ટોર, મેડિકલ સ્ટોર, કાપડ ભંડાર, મીઠાઈ,
ફરસાણ, મોબાઇલ રિપેરિંગ, હાર્ડવેર, પાન પાર્લર, જ્વેલર્સ) are drawn by `make_signboards.ps1` with Windows' own text engine,
so the Gujarati is shaped correctly. They glow faintly at night. To add a sign, add a line to that script and run it again.

`Ahmedabad_GameAssets.blend` is the source scene with every asset and all six levels.

## One-click import into Unreal (`unreal_auto_import.py`)
1. In Unreal: *Edit ▸ Plugins*, enable **Python Editor Script Plugin**, then restart the editor.
2. Open `unreal_auto_import.py` and check `KIT` at the top points to this kit's `Unreal` folder.
3. *Tools ▸ Execute Python Script…* and pick the file. Expect 10–30 minutes. The Output Log shows `[AhmedabadKit]` lines.
4. Result in `/Game/Ahmedabad/`: one folder per category, LODs attached, drivable vehicles with physics assets, all NPCs
   on one shared skeleton (the first one brings the Walk and Idle animations), translucent vehicle glass, and six maps
   in `/Game/Ahmedabad/Maps` built from the layouts. Each map includes the streetlamp spot lights, and the bazaar map
   includes NPCs playing Walk or Idle.

**Untested:** the script was written without access to Unreal, so expect to adjust it. If a map comes in mirrored or
rotated, change `FLIP_Y`, `YAW_SIGN` or `ROLL_SIGN` at the top, set `IMPORT_ASSETS = False`, and run it again to rebuild
only the maps. If your engine ignores the import options (newer versions use Interchange), turn off
*Project Settings ▸ Interchange ▸ FBX* import. The script tries to do this itself.

### Conventions
- **Scale:** real-world metres in Blender; the FBX unit scale makes them import at the right size in Unreal (cm).
- **Pivots:** on the ground. Buildings, props and vehicles are centred. Road and lane modules start at x = 0 and
  run 10 m along +X, centred across. The junction is centred.
- **Facing:** buildings, pol houses, shops and the bus stop have their fronts toward −Y. Vehicles, the cow and the dog
  face +X. The signal lamps face −X.
- **Sizes:** main road 31 m wide with footpaths (two 10.5 m carriageways, 2 m median, 4 m footpaths); cross road
  18 m plus footpaths; pol lane 4.5 m.

## Import into Unreal Engine 5

1. **Assets:** drag a folder of FBX files into the Content Browser. In the import dialog:
   - *Import Uniform Scale* **1.0**, *Convert Scene* **on**.
   - *Auto Generate Collision* **off**: the `UCX_` boxes in each file become the collision.
   - *Material Import Method* **Create New Materials**, *Import Textures* **on**.
2. **LODs:** open a static mesh, then in *LOD Settings* set *Number of LODs* to 3 and use
   *LOD Import ▸ Import LOD Level 1 / 2* with the matching files from `LODs/`.
   (Or skip these files and let Unreal build LODs itself with *LOD Group*.)
3. **Levels:** **File ▸ Import Into Level…** and pick a file from `Level/`. Every piece becomes its own actor.
   The street level also brings in 20 spot lights under the streetlamp heads. Their brightness won't match your
   project's exposure, so adjust *Intensity* (start around 5,000–8,000 cd with Lumen on).
4. **Snapping:** set grid snap to 1000 (10 m) to chain road and lane modules.

## Drivable vehicles (Chaos Vehicles)
- Import the `Drivable/` FBX files as **Skeletal Mesh** (leave *Import Animations* off). The armature object is called
  `Armature`, so Unreal uses `root` as the top bone.
- Bones: `root` plus one bone per wheel at the hub. Cars and buses have `wheel_fl`, `wheel_fr`, `wheel_rl`, `wheel_rr`.
  The auto has `wheel_f`, `wheel_rl`, `wheel_rr`. The motorcycle has `wheel_f`, `wheel_r`. The wheels are skinned only
  to their own bones, so they spin on their own.
- Setup: create a *Physics Asset* (one body on `root`), then a Blueprint from **WheeledVehiclePawn**. Set its mesh, and in
  *Chaos Vehicle Movement ▸ Wheel Setups* add one wheel class per bone with the bone names above.
  Wheel radii: car 31 cm, auto 22 cm, motorcycle 33 cm, BRT bus 50 cm, AMTS bus about 64 cm.
- Chaos is built for 4 wheels. The 3-wheel auto works with 3 wheel setups. The motorcycle needs a custom balance setup
  (or 2 extra hidden outrigger wheels).
- Vehicles face +X (Unreal's forward).

## NPCs
- The six characters share **one bone layout** (`root, pelvis, spine, head, upperarm/lowerarm/thigh/calf _l/_r`).
  Import `SK_NPC_Man_Kurta` first with *Import Animations* on. Import the others with *Skeleton* set to the skeleton
  that import created, so all six share it and share the animations.
- The animations come in as `…Walk` and `…Idle`. Walk is in place: drive the speed from your Character Blueprint.
  Both loop.
- Style: low-poly and blocky. Each body part follows one bone rigidly, so the joints don't stretch or bend like a
  professionally skinned character. They face +X, so rotate the mesh −90° yaw inside a standard Character Blueprint.
- The chai-wala's kettle is part of the right forearm. To attach the umbrella to a hand, use its grip pivot on a socket
  on `lowerarm_l` or `lowerarm_r`.

## After import
- **Glow:** emissive materials make windows, lamp lenses, signboards, the CHAI and BUS STOP signs, signals,
  headlights and tail lights glow. Turn on Lumen for the glow to bounce.
- **Glass:** car, bus, cart and bus-stop glass has opacity 0.35–0.45. If it imports opaque, set the material's
  *Blend Mode* to **Translucent**.
- **Signals:** swap `M_Signal_Red_On/Off`, `M_Signal_Amber_Off` and `M_Signal_Green_On/Off` to change states.
- **Power lines:** the sagging wires exist only in the street level (`SM_PowerLines_Level`), because they depend on
  where the poles stand.
- **Buildings:** window lights come from a 4-bay × 4-floor tiling texture, so the pattern repeats every 4 floors.
- **LOD2:** on a few small vehicles and the temple, the 20 % version shifts a few cm at the base. It only shows up close,
  where LOD0 is in use anyway.

## Credits / licences
- Bus `SM_Bus_AMTS_Red` and `SK_Bus_AMTS_Red_Drivable`: "Colorable Bus (Rigged)" (Karosa C734), BlendSwap #16380, **CC-BY**. Repainted red.
- Scooter `SM_Scooter`: "Scooter Textured" by MajorNightmare, from the original by kateregga, BlendSwap #26525, **CC-BY**.
- Everything else was made for this project. The BRT bus and station use a generic white-and-blue scheme, not an
  official livery. No real logos are used.

CC-BY means crediting the authors above wherever you publish a game that uses those two models.

## Rebuild
Run the passes in order. Each pass adds to the .blend the previous pass wrote, so always start again from pass 1.
```
powershell -File make_signboards.ps1
blender -b --factory-startup --python build_game_assets.py -- <out_dir> <scooter.blend> <bus.blend>
blender -b <out_dir>/Ahmedabad_GameAssets.blend --python build_game_assets_2.py -- <out_dir> <bus.blend>
blender -b <out_dir>/Ahmedabad_GameAssets.blend --python build_game_assets_3.py -- <out_dir>
blender -b --factory-startup --python verify_fbx.py -- <out_dir>
blender -b --factory-startup --python verify_skeletal.py -- <out_dir>
blender -b <out_dir>/Ahmedabad_GameAssets.blend --python render_previews.py -- <preview_dir>
blender -b <out_dir>/Ahmedabad_GameAssets.blend --python render_previews_2.py -- <preview_dir>
```

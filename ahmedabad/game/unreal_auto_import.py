"""Ahmedabad kit -> Unreal Engine 5 auto-importer.

Run inside the Unreal Editor (needs the "Python Editor Script Plugin"):
  Tools > Execute Python Script...  and pick this file
  (or in the Output Log, switch the command line to "Python" and type:  exec(open(r"<path>\\unreal_auto_import.py").read()) )

What it does
  1. Imports every static mesh FBX (Buildings, Road, Props, StreetLife, Vehicles, OldCity, Landmarks, Monsoon, Level/Meshes)
     with real-world scale, embedded textures, the UCX_ collision from the files (no auto collision).
  2. Attaches LOD1/LOD2 from Unreal/LODs to every mesh that has them.
  3. Imports the drivable vehicles as skeletal meshes (with physics assets).
  4. Imports the NPCs on ONE shared skeleton; the first NPC brings the Walk and Idle animations.
  5. Makes vehicle / cart / bus-stop glass translucent.
  6. Builds one map per level from Level/Layouts/*.json: static mesh actors, streetlamp spot lights, and (bazaar)
     NPCs playing Walk or Idle.

This script was written without access to Unreal, so it is untested. Every step logs what it does and carries on
if one item fails. If the levels come in mirrored or rotated, change FLIP_Y / YAW_SIGN / ROLL_SIGN below and run
again with IMPORT_ASSETS = False (rebuilds only the maps).
"""
import json, math, os
import unreal

# ------------------------------------------------------------------ settings
KIT = r"E:\renders\ahmedabad\game\Unreal"       # folder that holds Buildings/, Road/, ... , Level/
DEST = "/Game/Ahmedabad"                          # where everything goes in the Content Browser
IMPORT_ASSETS = True                              # False = only (re)build the maps from already-imported assets
BUILD_LEVELS = True
STATIC_FOLDERS = ["Buildings", "Road", "Props", "StreetLife", "Vehicles", "OldCity", "Landmarks", "Monsoon", "Level/Meshes"]
FLIP_Y = True        # Blender is right-handed, Unreal left-handed: Blender (x, y, z) m -> Unreal (x, -y, z) cm
YAW_SIGN = -1.0      # Blender rotation about Z -> Unreal yaw
ROLL_SIGN = -1.0     # Blender rotation about X -> Unreal roll (only kites use it)
LAMP_CANDELA = 1500.0
LAMP_RADIUS_CM = 3500.0
GLASS_KEYWORDS = ("VehicleGlass", "CartGlass", "Bus_Glass", "Bus2_Glass")
GLASS_OPACITY = 0.4

tools = unreal.AssetToolsHelpers.get_asset_tools()
eal = unreal.EditorAssetLibrary

def log(msg):
    unreal.log("[AhmedabadKit] " + str(msg))

def warn(msg):
    unreal.log_warning("[AhmedabadKit] " + str(msg))

# Newer engine versions send FBX through Interchange, which ignores the FbxImportUI options below. Use the classic importer.
for cvar in ("Interchange.FeatureFlags.Import.FBX false", "Interchange.FeatureFlags.Import.FBX.ToLevel false"):
    try:
        unreal.SystemLibrary.execute_console_command(None, cvar)
    except Exception as ex:
        warn(f"could not set {cvar}: {ex}")

def fbx_ui(skeletal=False, skeleton=None, animations=False):
    ui = unreal.FbxImportUI()
    ui.set_editor_property("import_mesh", True)
    ui.set_editor_property("import_as_skeletal", skeletal)
    ui.set_editor_property("mesh_type_to_import",
                           unreal.FBXImportType.FBXIT_SKELETAL_MESH if skeletal else unreal.FBXImportType.FBXIT_STATIC_MESH)
    ui.set_editor_property("import_materials", True)
    ui.set_editor_property("import_textures", True)
    ui.set_editor_property("import_animations", animations)
    ui.set_editor_property("create_physics_asset", skeletal)
    ui.set_editor_property("automated_import_should_detect_type", False)
    if skeleton is not None:
        ui.set_editor_property("skeleton", skeleton)
    sm = ui.get_editor_property("static_mesh_import_data")
    for k, v in (("combine_meshes", True), ("auto_generate_collision", False), ("generate_lightmap_u_vs", True),
                 ("import_uniform_scale", 1.0), ("convert_scene", True)):
        try: sm.set_editor_property(k, v)
        except Exception as ex: warn(f"static option {k}: {ex}")
    sk = ui.get_editor_property("skeletal_mesh_import_data")
    for k, v in (("import_uniform_scale", 1.0), ("convert_scene", True)):
        try: sk.set_editor_property(k, v)
        except Exception as ex: warn(f"skeletal option {k}: {ex}")
    an = ui.get_editor_property("anim_sequence_import_data")
    try: an.set_editor_property("convert_scene", True)
    except Exception: pass
    return ui

def import_fbx(path, dest, ui):
    t = unreal.AssetImportTask()
    for k, v in (("filename", path), ("destination_path", dest), ("automated", True), ("save", True),
                 ("replace_existing", True), ("options", ui)):
        t.set_editor_property(k, v)
    tools.import_asset_tasks([t])
    return list(t.get_editor_property("imported_object_paths") or [])

def asset_path(folder, name):
    return f"{DEST}/{folder.replace('/', '_')}/{name}.{name}"

def load(folder, name):
    p = asset_path(folder, name)
    return unreal.load_asset(p) if eal.does_asset_exist(p.split(".")[0]) else None

# ------------------------------------------------------------------ 1-2) static meshes + LODs
def import_lods(mesh, name):
    for i in (1, 2):
        f = os.path.join(KIT, "LODs", f"{name}_LOD{i}.fbx")
        if not os.path.exists(f):
            continue
        done = False
        for owner in ("subsystem", "library"):
            try:
                if owner == "subsystem":
                    unreal.get_editor_subsystem(unreal.StaticMeshEditorSubsystem).import_lod(mesh, i, f)
                else:
                    unreal.EditorStaticMeshLibrary.import_lod(mesh, i, f)
                done = True; break
            except Exception:
                continue
        if not done:
            warn(f"LOD{i} not attached to {name} (do it by hand: Static Mesh editor > LOD Import)")

def import_static():
    for folder in STATIC_FOLDERS:
        src = os.path.join(KIT, folder)
        if not os.path.isdir(src):
            continue
        dest = f"{DEST}/{folder.replace('/', '_')}"
        files = sorted(f for f in os.listdir(src) if f.lower().endswith(".fbx"))
        log(f"importing {len(files)} static meshes from {folder}")
        with unreal.ScopedSlowTask(len(files), f"Ahmedabad kit: {folder}") as task:
            task.make_dialog(True)
            for f in files:
                if task.should_cancel():
                    return
                task.enter_progress_frame(1, f)
                name = f[:-4]
                try:
                    import_fbx(os.path.join(src, f), dest, fbx_ui())
                    mesh = load(folder, name)
                    if mesh:
                        import_lods(mesh, name)
                    else:
                        warn(f"imported {f} but could not load {asset_path(folder, name)}")
                except Exception as ex:
                    warn(f"failed {f}: {ex}")

# ------------------------------------------------------------------ 3-4) skeletal: drivable vehicles and NPCs
def import_skeletal():
    src = os.path.join(KIT, "Drivable")
    for f in sorted(os.listdir(src)) if os.path.isdir(src) else []:
        if f.lower().endswith(".fbx"):
            try:
                import_fbx(os.path.join(src, f), f"{DEST}/Drivable", fbx_ui(skeletal=True))
                log(f"drivable {f}")
            except Exception as ex:
                warn(f"failed {f}: {ex}")
    src = os.path.join(KIT, "Characters")
    files = sorted(f for f in os.listdir(src) if f.lower().endswith(".fbx")) if os.path.isdir(src) else []
    first = "SK_NPC_Man_Kurta.fbx"
    if first in files:
        files.remove(first); files.insert(0, first)
    skeleton = None
    for f in files:
        try:
            if skeleton is None:
                import_fbx(os.path.join(src, f), f"{DEST}/Characters", fbx_ui(skeletal=True, animations=True))
                mesh = load("Characters", f[:-4])
                skeleton = mesh.get_editor_property("skeleton") if mesh else None
                log(f"NPC {f} imported with animations; shared skeleton = {skeleton.get_path_name() if skeleton else None}")
            else:
                import_fbx(os.path.join(src, f), f"{DEST}/Characters", fbx_ui(skeletal=True, skeleton=skeleton))
                log(f"NPC {f} on the shared skeleton")
        except Exception as ex:
            warn(f"failed {f}: {ex}")

# ------------------------------------------------------------------ 5) translucent glass
def fix_glass():
    mel = unreal.MaterialEditingLibrary
    for p in eal.list_assets(DEST, recursive=True, include_folder=False):
        name = p.split("/")[-1].split(".")[0]
        if not any(k in name for k in GLASS_KEYWORDS):
            continue
        m = unreal.load_asset(p)
        if not isinstance(m, unreal.Material):
            continue
        try:
            m.set_editor_property("blend_mode", unreal.BlendMode.BLEND_TRANSLUCENT)
            c = mel.create_material_expression(m, unreal.MaterialExpressionConstant, -300, 300)
            c.set_editor_property("r", GLASS_OPACITY)
            mel.connect_material_property(c, "", unreal.MaterialProperty.MP_OPACITY)
            mel.recompile_material(m); eal.save_loaded_asset(m)
            log(f"glass -> translucent: {name}")
        except Exception as ex:
            warn(f"glass fix failed for {name}: {ex}")

# ------------------------------------------------------------------ 6) maps from the JSON layouts
def to_ue_location(loc):
    x, y, z = loc
    return unreal.Vector(x * 100.0, (-y if FLIP_Y else y) * 100.0, z * 100.0)

def to_ue_rotation(rot):
    rx, ry, rz = (math.degrees(a) for a in rot)
    return unreal.Rotator(roll=rx * ROLL_SIGN, pitch=ry, yaw=rz * YAW_SIGN)

def find_anim(keyword):
    for p in eal.list_assets(f"{DEST}/Characters", recursive=True, include_folder=False):
        a = unreal.load_asset(p)
        if isinstance(a, unreal.AnimSequence) and keyword.lower() in p.lower():
            return a
    return None

def build_levels():
    les = unreal.get_editor_subsystem(unreal.LevelEditorSubsystem)
    eas = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
    lay_dir = os.path.join(KIT, "Level", "Layouts")
    anims = {"Walk": find_anim("Walk"), "Idle": find_anim("Idle")}
    cache = {}
    for jf in sorted(os.listdir(lay_dir)):
        if not jf.endswith(".json"):
            continue
        data = json.load(open(os.path.join(lay_dir, jf), encoding="utf-8"))
        map_path = f"{DEST}/Maps/{jf[:-5]}"
        try:
            les.new_level(map_path)
        except Exception as ex:
            warn(f"could not create {map_path}: {ex}"); continue
        made = missing = 0
        for it in data["items"]:
            loc = to_ue_location(it["location"]); rot = to_ue_rotation(it.get("rotation", [0, 0, 0]))
            try:
                if it["type"] == "spot_light":
                    a = eas.spawn_actor_from_class(unreal.SpotLight, loc, unreal.Rotator(roll=0, pitch=-90, yaw=0))
                    comp = a.get_component_by_class(unreal.SpotLightComponent)
                    comp.set_editor_property("intensity_units", unreal.LightUnits.CANDELAS)
                    comp.set_editor_property("intensity", LAMP_CANDELA)
                    comp.set_editor_property("attenuation_radius", LAMP_RADIUS_CM)
                    comp.set_editor_property("outer_cone_angle", min(80.0, it.get("cone_deg", 110) / 2))
                    c = it.get("color", [1, 0.82, 0.55])
                    comp.set_editor_property("light_color", unreal.Color(int(c[0] * 255), int(c[1] * 255), int(c[2] * 255), 255))
                    made += 1; continue
                key = (it["folder"], it["asset"])
                if key not in cache:
                    cache[key] = load(*key)
                asset = cache[key]
                if asset is None:
                    missing += 1; continue
                a = eas.spawn_actor_from_object(asset, loc, rot)
                sc = it.get("scale", [1, 1, 1]); a.set_actor_scale3d(unreal.Vector(sc[0], sc[1], sc[2]))
                if it["type"] == "skeletal_npc":
                    comp = a.get_component_by_class(unreal.SkeletalMeshComponent)
                    anim = anims.get(it.get("animation", "Idle"))
                    if comp and anim:
                        comp.set_editor_property("animation_mode", unreal.AnimationMode.ANIMATION_SINGLE_NODE)
                        comp.override_animation_data(anim, True, True, 0.0, 1.0)
                made += 1
            except Exception as ex:
                warn(f"{jf}: {it.get('asset', it['type'])}: {ex}")
        # a sky so the map is not black
        for cls in (unreal.DirectionalLight, unreal.SkyLight, unreal.SkyAtmosphere, unreal.ExponentialHeightFog):
            try:
                eas.spawn_actor_from_class(cls, unreal.Vector(0, 0, 500), unreal.Rotator(pitch=-35, yaw=40, roll=0))
            except Exception:
                pass
        les.save_current_level()
        log(f"map {map_path}: {made} actors, {missing} missing assets")

# ------------------------------------------------------------------ run
if IMPORT_ASSETS:
    import_static()
    import_skeletal()
    fix_glass()
    eal.save_directory(DEST, only_if_is_dirty=True, recursive=True)
if BUILD_LEVELS:
    build_levels()
log("done")

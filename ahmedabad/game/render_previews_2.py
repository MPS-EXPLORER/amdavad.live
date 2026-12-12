"""Previews for pass 2: new-asset lineup, NPCs (posed), a walk-cycle strip, and the monsoon-night,
Uttarayan and riverfront levels.
Usage: blender -b Ahmedabad_GameAssets.blend --python render_previews_2.py -- <out_dir> [percent] [samples]"""
import bpy, sys, math, os
import numpy as np
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:]
out = argv[0]; pct = int(argv[1]) if len(argv) > 1 else 100; spp = int(argv[2]) if len(argv) > 2 else 48
s = bpy.context.scene
for o in s.objects:
    o.hide_render = True

w = bpy.data.worlds.new("Sky"); w.use_nodes = True; s.world = w
nt = w.node_tree; sky = nt.nodes.new("ShaderNodeTexSky")
for a, v in (("sky_type", 'NISHITA'), ("sun_elevation", math.radians(38)), ("sun_rotation", math.radians(215))):
    try: setattr(sky, a, v)
    except Exception: pass
nt.links.new(sky.outputs["Color"], nt.nodes["Background"].inputs["Color"])
bg = nt.nodes["Background"]; bg.inputs["Strength"].default_value = 0.12
sun = bpy.data.lights.new("PreviewSun", 'SUN'); sun.energy = 1.4; sun.angle = math.radians(1.5)
so = bpy.data.objects.new("PreviewSun", sun); s.collection.objects.link(so); so.rotation_euler = (math.radians(52), 0, math.radians(215))

s.render.engine = 'CYCLES'; s.cycles.samples = spp; s.cycles.use_denoising = True
s.render.resolution_x, s.render.resolution_y, s.render.resolution_percentage = 1920, 1080, pct
s.view_settings.view_transform = 'AgX'
try: s.render.image_settings.media_type = 'IMAGE'
except Exception: pass
s.render.image_settings.file_format = 'PNG'

def cam(name, loc, tgt, lens):
    cd = bpy.data.cameras.new(name); cd.lens = lens; cd.clip_end = 5000
    c = bpy.data.objects.new(name, cd); s.collection.objects.link(c)
    c.location = loc; c.rotation_euler = (Vector(tgt) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    return c

def render(fname, camera):
    s.camera = camera; s.render.filepath = os.path.join(out, fname)
    bpy.ops.render.render(write_still=True); print("PREVIEW2", fname)

def floor(at, size=600, col=(0.32, 0.32, 0.33)):
    bpy.ops.mesh.primitive_plane_add(size=size, location=at)
    f = bpy.context.active_object
    m = bpy.data.materials.new("PrevFloor"); m.use_nodes = True
    m.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (*col, 1)
    f.data.materials.append(m); return f

# ---------- 1) lineup: landmarks, monsoon, drivable vehicles
OFF = Vector((0, -4000, 0)); fl = floor(OFF)
rows = [({"Landmarks"}, 22), ({"Monsoon"}, 6), ({"Drivable"}, -8)]
made = [fl]
for folders, y in rows:
    objs = [o for o in s.objects if o.type == 'MESH' and "kit_folder" in o and o["kit_folder"] in folders
            and not o.name.startswith("SM_Sabarmati")]
    objs.sort(key=lambda o: o.dimensions.x)
    gap = 2.5; total = sum(o.dimensions.x for o in objs) + gap * (len(objs) - 1); x = -total / 2
    for o in objs:
        c = o.copy(); c.parent = None
        for m in list(c.modifiers):
            if m.type == 'ARMATURE': c.modifiers.remove(m)
        s.collection.objects.link(c); c.hide_render = False
        c.matrix_world = __import__("mathutils").Matrix.Translation(OFF + Vector((x + o.dimensions.x / 2, y, 0)))
        made.append(c); x += o.dimensions.x + gap
render("preview_lineup_flavour_monsoon_vehicles.png", cam("C1", OFF + Vector((0, -70, 32)), OFF + Vector((0, 8, 2)), 28))
for o in made:
    o.hide_render = True

# ---------- 2) NPCs posed (three walking, three idle)
OFF2 = Vector((0, -5000, 0)); fl2 = floor(OFF2)
walk = bpy.data.actions.get("Walk"); idle = bpy.data.actions.get("Idle")
npcs = [n for n in ("SK_NPC_Man_Kurta", "SK_NPC_Woman_Saree", "SK_NPC_Woman_Kurti", "SK_NPC_Kid_School",
                    "SK_NPC_ChaiWala", "SK_NPC_TrafficCop")]
def set_action(ao, act):
    ao.animation_data_create(); ao.animation_data.action = act
    try:
        if act.slots and ao.animation_data.action_slot is None:
            ao.animation_data.action_slot = act.slots[0]
    except Exception:
        pass
for i, n in enumerate(npcs):
    mesh = bpy.data.objects[n]; ao = mesh.parent
    ao.location = OFF2 + Vector((0, (i - 2.5) * 1.1, 0)); ao.rotation_euler = (0, 0, -0.5)
    set_action(ao, walk if i % 2 == 0 else idle)
    mesh.hide_render = False
s.frame_set(9)
render("preview_npcs.png", cam("C2", OFF2 + Vector((5.2, -2.2, 1.6)), OFF2 + Vector((0, 0, 0.95)), 35))

# ---------- 3) walk-cycle strip: the man in kurta at four frames, side view
for n in npcs:
    bpy.data.objects[n].hide_render = True
man = bpy.data.objects["SK_NPC_Man_Kurta"]; man.hide_render = False
man.parent.location = OFF2; man.parent.rotation_euler = (0, 0, 0); set_action(man.parent, walk)
c3 = cam("C3", OFF2 + Vector((0, -4.2, 1.0)), OFF2 + Vector((0, 0, 0.9)), 50)
s.render.resolution_x, s.render.resolution_y = 480, 1080
tiles = []
for f in (1, 8, 16, 23):
    s.frame_set(f); s.camera = c3; s.render.filepath = os.path.join(out, f"_walk_{f}.png")
    bpy.ops.render.render(write_still=True)
    img = bpy.data.images.load(os.path.join(out, f"_walk_{f}.png"))
    w_, h_ = img.size; a = np.array(img.pixels[:], np.float32).reshape(h_, w_, 4); tiles.append(a)
    bpy.data.images.remove(img); os.remove(os.path.join(out, f"_walk_{f}.png"))
strip = np.concatenate(tiles, axis=1)
im = bpy.data.images.new("strip", strip.shape[1], strip.shape[0], alpha=True)
im.pixels.foreach_set(strip.ravel()); im.filepath_raw = os.path.join(out, "preview_npc_walk_cycle.png"); im.file_format = 'PNG'; im.save()
print("PREVIEW2 preview_npc_walk_cycle.png")
s.render.resolution_x, s.render.resolution_y = 1920, 1080
man.hide_render = True; fl2.hide_render = True; fl.hide_render = True

# ---------- 4) levels
ground = floor(Vector((0, 0, -0.3)), 1200, (0.22, 0.18, 0.13))
def show_coll(name, flag):
    for o in bpy.data.collections[name].objects:
        o.hide_render = not flag

show_coll("MonsoonLevel", True)
so.hide_render = True; bg.inputs["Strength"].default_value = 0.004
s.view_settings.exposure = 0.8
render("preview_level_monsoon_night.png", cam("C4", (-62, -8.5, 1.7), (-20, 2, 3), 24))
show_coll("MonsoonLevel", False); so.hide_render = False; bg.inputs["Strength"].default_value = 0.12; s.view_settings.exposure = 0.0

show_coll("UttarayanLevel", True)
# stand on a terrace that has a firki (spool) and look up along its string toward the kite
spools = [o for o in bpy.data.collections["UttarayanLevel"].objects if o.name.startswith("SM_Firki")]
sp = sorted(spools, key=lambda o: o.location.x)[len(spools) // 2]
eye = sp.location + Vector((-7.0, -6.0, 2.6))
render("preview_level_uttarayan.png", cam("C5", eye, sp.location + Vector((12, 10, 14)), 22))
show_coll("UttarayanLevel", False)

show_coll("RiverfrontLevel", True); ground.hide_render = True
render("preview_level_riverfront.png", cam("C6", (-55, -4.8, 1.7), (20, 1.5, 3.0), 24))
render("preview_level_vav_plaza.png", cam("C7", (-16, 12, 18), (0, 32, -2), 28))

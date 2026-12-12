"""Preview renders of the game kit (daylight): asset lineups per group, the main street level and the pol lane.
Usage: blender -b Ahmedabad_GameAssets.blend --python render_previews.py -- <out_dir> [percent] [samples]"""
import bpy, sys, math, os
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:]
out = argv[0]; pct = int(argv[1]) if len(argv) > 1 else 100; spp = int(argv[2]) if len(argv) > 2 else 64
s = bpy.context.scene
for o in s.objects:
    if o.name.startswith("UCX_"):
        o.hide_render = True

w = bpy.data.worlds.new("Day"); w.use_nodes = True; s.world = w
nt = w.node_tree; sky = nt.nodes.new("ShaderNodeTexSky")
for a, v in (("sky_type", 'NISHITA'), ("sun_elevation", math.radians(38)), ("sun_rotation", math.radians(215))):
    try: setattr(sky, a, v)
    except Exception: pass
nt.links.new(sky.outputs["Color"], nt.nodes["Background"].inputs["Color"])
nt.nodes["Background"].inputs["Strength"].default_value = 0.12
sun = bpy.data.lights.new("Sun", 'SUN'); sun.energy = 1.4; sun.angle = math.radians(1.5)
so = bpy.data.objects.new("Sun", sun); s.collection.objects.link(so)
so.rotation_euler = (math.radians(52), 0, math.radians(215))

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

level = bpy.data.collections["Level"]; pol = bpy.data.collections["PolLevel"]
assets = [o for o in s.objects if o.type == 'MESH' and o.name.startswith("SM_") and "kit_folder" in o]
for o in assets:
    o.hide_render = True
for o in list(level.objects) + list(pol.objects):
    o.hide_render = True
for o in level.objects:
    if o.type == 'LIGHT':
        o.hide_render = True                     # daylight previews: streetlamp spots off

def show(objs, flag):
    for o in objs:
        o.hide_render = not flag

def lineup(fname, groups, off, cam_dist, cam_h, lens):
    """groups: list of (folders, y) rows. Places copies of the assets in rows, renders, removes them."""
    bpy.ops.mesh.primitive_plane_add(size=600, location=off)
    fl = bpy.context.active_object
    fm = bpy.data.materials.new("PreviewFloor"); fm.use_nodes = True
    fm.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.32, 0.32, 0.33, 1)
    fl.data.materials.append(fm)
    made = [fl]
    for folders, y in groups:
        objs = sorted([o for o in assets if o["kit_folder"] in folders], key=lambda o: o.dimensions.x)
        gap = 2.0 if any(f in ("Vehicles", "StreetLife") for f in folders) else 4.0
        total = sum(o.dimensions.x for o in objs) + gap * (len(objs) - 1)
        x = -total / 2
        for o in objs:
            c = o.copy(); s.collection.objects.link(c); c.hide_render = False
            c.location = off + Vector((x + o.dimensions.x / 2, y, 0)); c.rotation_euler = (0, 0, 0)
            made.append(c); x += o.dimensions.x + gap
    c = cam("Cam_" + fname, off + Vector((0, -cam_dist, cam_h)), off + Vector((0, 6, 2)), lens)
    s.camera = c; s.render.filepath = os.path.join(out, fname)
    bpy.ops.render.render(write_still=True)
    for o in made:
        bpy.data.objects.remove(o, do_unlink=True)
    print("PREVIEW", fname)

lineup("preview_lineup_core.png", [({"Buildings"}, 40), ({"Road"}, 8), ({"Props"}, -14)], Vector((0, -800, 0)), 95, 48, 30)
lineup("preview_lineup_streetlife_traffic.png", [({"StreetLife"}, 12), ({"Vehicles"}, -6)], Vector((0, -1600, 0)), 62, 26, 28)
lineup("preview_lineup_oldcity.png", [({"OldCity"}, 0)], Vector((0, -2400, 0)), 58, 18, 30)

# ---- levels
bpy.ops.mesh.primitive_plane_add(size=900, location=(0, 0, -0.3))
g = bpy.context.active_object
gm = bpy.data.materials.new("Dirt"); gm.use_nodes = True
gm.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.22, 0.18, 0.13, 1)
g.data.materials.append(gm)
show([o for o in level.objects if o.type != 'LIGHT'], True)
s.camera = cam("LevelCam", (-95, -6, 42), (15, 0, 2), 26); s.render.filepath = os.path.join(out, "preview_level.png")
bpy.ops.render.render(write_still=True); print("PREVIEW preview_level.png")
s.camera = cam("StreetCam", (-62, -RH_ if False else -8.5, 1.7) if False else (-62, -8.5, 1.7), (-20, 2, 3), 24)
s.render.filepath = os.path.join(out, "preview_level_street.png")
bpy.ops.render.render(write_still=True); print("PREVIEW preview_level_street.png")
show(level.objects, False)

# pol lane level sits at the origin too; move the ground under it and look down the lane from the gate
show(pol.objects, True)
s.camera = cam("PolCam", (7, -1.0, 1.7), (40, 0.4, 4.5), 22); s.render.filepath = os.path.join(out, "preview_pol_lane.png")
bpy.ops.render.render(write_still=True); print("PREVIEW preview_pol_lane.png")

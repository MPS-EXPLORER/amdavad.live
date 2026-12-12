"""Previews for pass 3: the bazaar level (with NPCs placed from its layout) and a lineup of the new assets.
Usage: blender -b Ahmedabad_GameAssets.blend --python render_previews_3.py -- <out_dir> [percent] [samples]"""
import bpy, sys, math, os, json
from mathutils import Vector, Matrix

argv = sys.argv[sys.argv.index("--") + 1:]
out = argv[0]; pct = int(argv[1]) if len(argv) > 1 else 100; spp = int(argv[2]) if len(argv) > 2 else 48
s = bpy.context.scene
for o in s.objects:
    o.hide_render = True
w = bpy.data.worlds.new("Sky"); w.use_nodes = True; s.world = w
nt = w.node_tree; sky = nt.nodes.new("ShaderNodeTexSky")
for a, v in (("sky_type", 'NISHITA'), ("sun_elevation", math.radians(9)), ("sun_rotation", math.radians(250))):
    try: setattr(sky, a, v)
    except Exception: pass
nt.links.new(sky.outputs["Color"], nt.nodes["Background"].inputs["Color"]); nt.nodes["Background"].inputs["Strength"].default_value = 0.18
sun = bpy.data.lights.new("PSun", 'SUN'); sun.energy = 1.6; sun.color = (1.0, 0.78, 0.55); sun.angle = math.radians(1.5)
so = bpy.data.objects.new("PSun", sun); s.collection.objects.link(so); so.rotation_euler = (math.radians(81), 0, math.radians(250))
s.render.engine = 'CYCLES'; s.cycles.samples = spp; s.cycles.use_denoising = True
s.render.resolution_x, s.render.resolution_y, s.render.resolution_percentage = 1920, 1080, pct
s.view_settings.view_transform = 'AgX'
try: s.render.image_settings.media_type = 'IMAGE'
except Exception: pass

def cam(name, loc, tgt, lens):
    cd = bpy.data.cameras.new(name); cd.lens = lens; cd.clip_end = 3000
    c = bpy.data.objects.new(name, cd); s.collection.objects.link(c)
    c.location = loc; c.rotation_euler = (Vector(tgt) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); return c

# bazaar + NPCs from the layout file
for o in bpy.data.collections["BazaarLevel"].objects:
    o.hide_render = False
lay = json.load(open(os.path.join(os.path.dirname(bpy.data.filepath), "Level", "Layouts", "Ahmedabad_Bazaar.json"), encoding="utf-8"))
for it in lay["items"]:
    if it["type"] != "skeletal_npc":
        continue
    mesh = bpy.data.objects[it["asset"]]; ao = mesh.parent
    ao.location = it["location"]; ao.rotation_euler = it["rotation"]; mesh.hide_render = False
    act = bpy.data.actions[it["animation"]]; ao.animation_data_create(); ao.animation_data.action = act
    try:
        if act.slots: ao.animation_data.action_slot = act.slots[0]
    except Exception: pass
s.frame_set(9)
bpy.ops.mesh.primitive_plane_add(size=600, location=(40, 0, -0.3))
g = bpy.context.active_object; gm = bpy.data.materials.new("G"); gm.use_nodes = True
gm.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.2, 0.17, 0.13, 1); g.data.materials.append(gm)
s.camera = cam("BazaarCam", (2.0, -2.2, 1.65), (40, 0.6, 3.2), 22); s.render.filepath = os.path.join(out, "preview_level_bazaar.png")
bpy.ops.render.render(write_still=True); print("PREVIEW3 bazaar")
s.camera = cam("SignCam", (9.5, 0.5, 2.2), (12.0, -6.0, 2.9), 28); s.render.filepath = os.path.join(out, "preview_bazaar_signboards.png")
bpy.ops.render.render(write_still=True); print("PREVIEW3 signboards")

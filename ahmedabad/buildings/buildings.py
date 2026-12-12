"""Procedural dusk city block in Blender (original models, no downloads).
Usage: blender -b --factory-startup --python buildings.py -- out.png out.blend|- percent samples [seed]"""
import bpy, sys, math, random
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
out_png = argv[0] if argv else "//buildings.png"
out_blend = argv[1] if len(argv) > 1 else "-"
pct = int(argv[2]) if len(argv) > 2 else 100
samples = int(argv[3]) if len(argv) > 3 else 128
seed = int(argv[4]) if len(argv) > 4 else 7
rnd = random.Random(seed)

bpy.ops.wm.read_factory_settings(use_empty=True)
s = bpy.context.scene
FLOOR = 3.2   # storey height (m)

# ---------- materials ----------
def principled(name, col, rough=0.5, metal=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    p = m.node_tree.nodes["Principled BSDF"]
    p.inputs["Base Color"].default_value = (*col, 1)
    p.inputs["Roughness"].default_value = rough
    p.inputs["Metallic"].default_value = metal
    return m

def facade(name, wall, glass_dark, win_w, win_h, bay, lit_ratio, warm=(1.0, 0.72, 0.42)):
    """Wall with a grid of windows; some rooms lit. Uses object coordinates so it tiles on every face."""
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; N = nt.nodes; L = nt.links
    out = N["Material Output"]; wallb = N["Principled BSDF"]
    wallb.inputs["Base Color"].default_value = (*wall, 1); wallb.inputs["Roughness"].default_value = 0.8
    glass = N.new("ShaderNodeBsdfPrincipled")
    glass.inputs["Base Color"].default_value = (*glass_dark, 1)
    glass.inputs["Roughness"].default_value = 0.06; glass.inputs["Metallic"].default_value = 0.6
    tc = N.new("ShaderNodeTexCoord"); sep = N.new("ShaderNodeSeparateXYZ"); L.new(tc.outputs["Object"], sep.inputs[0])
    def mathn(op, a, b=None):
        n = N.new("ShaderNodeMath"); n.operation = op
        for i, v in enumerate((a, b)):
            if v is None: continue
            if isinstance(v, (int, float)): n.inputs[i].default_value = v
            else: L.new(v, n.inputs[i])
        return n.outputs[0]
    hor = mathn('ADD', sep.outputs["X"], sep.outputs["Y"])          # runs along any wall face
    u = mathn('FRACT', mathn('DIVIDE', hor, bay)); v = mathn('FRACT', mathn('DIVIDE', sep.outputs["Z"], FLOOR))
    mu = mathn('LESS_THAN', mathn('ABSOLUTE', mathn('SUBTRACT', u, 0.5)), win_w / 2)
    mv = mathn('LESS_THAN', mathn('ABSOLUTE', mathn('SUBTRACT', v, 0.55)), win_h / 2)
    win = mathn('MULTIPLY', mu, mv)
    # per-room random value
    cell = N.new("ShaderNodeCombineXYZ")
    L.new(mathn('FLOOR', mathn('DIVIDE', hor, bay)), cell.inputs["X"])
    L.new(mathn('FLOOR', mathn('DIVIDE', sep.outputs["Z"], FLOOR)), cell.inputs["Y"])
    cell.inputs["Z"].default_value = rnd.random() * 100
    wn = N.new("ShaderNodeTexWhiteNoise"); wn.noise_dimensions = '3D'; L.new(cell.outputs[0], wn.inputs["Vector"])
    lit = mathn('LESS_THAN', wn.outputs["Value"], lit_ratio)
    warmth = N.new("ShaderNodeMix"); warmth.data_type = 'RGBA'
    L.new(wn.outputs["Color"], warmth.inputs["Factor"])
    warmth.inputs["A"].default_value = (*warm, 1); warmth.inputs["B"].default_value = (1.0, 0.86, 0.62, 1)
    emit = N.new("ShaderNodeEmission"); L.new(warmth.outputs["Result"], emit.inputs["Color"])
    L.new(mathn('MULTIPLY', lit, 0.7), emit.inputs["Strength"])
    room = N.new("ShaderNodeAddShader"); L.new(glass.outputs[0], room.inputs[0]); L.new(emit.outputs[0], room.inputs[1])
    mix = N.new("ShaderNodeMixShader"); L.new(win, mix.inputs["Fac"])
    L.new(wallb.outputs[0], mix.inputs[1]); L.new(room.outputs[0], mix.inputs[2])
    L.new(mix.outputs[0], out.inputs["Surface"])
    return m

roof_m = principled("Roof", (0.06, 0.06, 0.065), 0.7)
trim_m = principled("Trim", (0.12, 0.12, 0.13), 0.4, 0.5)
asphalt = principled("Asphalt", (0.025, 0.025, 0.028), 0.35)
pave = principled("Pavement", (0.11, 0.11, 0.115), 0.6)
line_m = principled("RoadLine", (0.7, 0.62, 0.35), 0.5)

STYLES = [  # wall, glass, window w, window h, bay width, lit ratio
    ("Concrete", (0.32, 0.30, 0.28), (0.02, 0.03, 0.04), 0.62, 0.55, 2.4, 0.38),
    ("Brick",    (0.30, 0.12, 0.08), (0.02, 0.025, 0.03), 0.45, 0.50, 2.0, 0.45),
    ("GlassBlue",(0.05, 0.07, 0.09), (0.03, 0.06, 0.09), 0.92, 0.80, 1.6, 0.30),
    ("Sand",     (0.45, 0.38, 0.28), (0.02, 0.03, 0.04), 0.55, 0.55, 2.6, 0.40),
    ("Slate",    (0.16, 0.17, 0.19), (0.02, 0.03, 0.035), 0.70, 0.62, 2.0, 0.35),
]
fac_m = {st[0]: facade("Facade_" + st[0], *st[1:]) for st in STYLES}

def box(name, cx, cy, w, d, z0, h, mat):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(cx, cy, z0 + h / 2))
    o = bpy.context.active_object; o.name = name; o.scale = (w, d, h)
    bpy.ops.object.transform_apply(scale=True)
    o.data.materials.append(mat)
    return o

def roof_bits(cx, cy, w, d, top):
    box("Parapet", cx, cy, w + 0.3, d + 0.3, top, 0.5, trim_m)
    box("RoofSlab", cx, cy, w - 0.2, d - 0.2, top, 0.55, roof_m)
    for _ in range(rnd.randint(1, 3)):     # AC units / stair housings
        uw, ud = rnd.uniform(1.5, 3.5), rnd.uniform(1.5, 3.0)
        box("RoofUnit", cx + rnd.uniform(-w / 3, w / 3), cy + rnd.uniform(-d / 3, d / 3), uw, ud, top + 0.5,
            rnd.uniform(1.0, 2.6), trim_m)

def tower(i, cx, cy, w, d, floors, style, kind):
    m = fac_m[style]; h = floors * FLOOR
    box(f"B{i}_ground", cx, cy, w + 0.4, d + 0.4, 0, FLOOR * 1.2, trim_m)      # podium / shopfront band
    box(f"B{i}_body", cx, cy, w, d, FLOOR * 1.2, h - FLOOR * 1.2, m)
    top = h
    if kind == "stepped":                     # setbacks like an art-deco tower
        for k in range(2):
            w, d = w * 0.72, d * 0.72; add = rnd.randint(4, 7) * FLOOR
            box(f"B{i}_step{k}", cx, cy, w, d, top, add, m); top += add
        box(f"B{i}_spire", cx, cy, 0.6, 0.6, top, 9, trim_m); top_spire = True
    elif kind == "crown":
        box(f"B{i}_crown", cx, cy, w * 1.04, d * 1.04, top, 1.6, trim_m)
    roof_bits(cx, cy, w, d, top)

# ---------- city block: two rows along a street (street runs along X at y=0) ----------
layout = [  # x, y, width, depth, floors, style, kind
    (-34, 16, 14, 12, 9,  "Brick",    "plain"),
    (-18, 17, 13, 14, 22, "Concrete", "crown"),
    (-2,  18, 15, 15, 34, "GlassBlue","plain"),
    (15,  17, 13, 13, 26, "Slate",    "stepped"),
    (30,  16, 12, 12, 12, "Sand",     "plain"),
    (44,  16, 12, 12, 6,  "Brick",    "plain"),
    (-26, -18, 16, 12, 14, "Sand",    "crown"),
    (-8,  -19, 14, 14, 8,  "Concrete","plain"),
    (8,   -20, 16, 14, 18, "Slate",   "crown"),
    (26,  -18, 12, 12, 5,  "Brick",   "plain"),
]
for i, (x, y, w, d, f, st, kind) in enumerate(layout):
    tower(i, x, y, w, d, f, st, kind)

# Street, pavements, lane markings
box("Road", 6, 0, 160, 14, -0.1, 0.1, asphalt)
box("Pavement_N", 6, 10, 160, 6, -0.1, 0.25, pave)
box("Pavement_S", 6, -10, 160, 6, -0.1, 0.25, pave)
box("Ground", 6, 0, 400, 400, -0.3, 0.2, asphalt)
for k in range(-40, 50, 6):
    box("Lane", k, 0, 3, 0.18, 0.0, 0.02, line_m)
# Street lamps (warm point lights on poles)
lamp_m = bpy.data.materials.new("LampGlow"); lamp_m.use_nodes = True
lg = lamp_m.node_tree.nodes["Principled BSDF"]
lg.inputs["Emission Color"].default_value = (1.0, 0.75, 0.45, 1); lg.inputs["Emission Strength"].default_value = 25
for k in range(-36, 50, 14):
    for side in (-1, 1):
        x = k + (7 if side < 0 else 0); y = 8 * side
        box("Pole", x, y, 0.18, 0.18, 0, 6.5, trim_m)
        box("LampHead", x, y - 0.8 * side, 0.6, 1.4, 6.4, 0.25, lamp_m)
        L = bpy.data.lights.new("StreetLight", 'POINT'); L.energy = 900; L.color = (1.0, 0.74, 0.45); L.shadow_soft_size = 0.4
        lo = bpy.data.objects.new("StreetLight", L); s.collection.objects.link(lo); lo.location = (x, y - 0.8 * side, 6.0)

# ---------- dusk sky + low sun ----------
w = bpy.data.worlds.new("Dusk"); w.use_nodes = True; s.world = w
nt = w.node_tree; sky = nt.nodes.new("ShaderNodeTexSky")
try:
    sky.sky_type = 'NISHITA'
except Exception:
    pass
for attr, val in (("sun_elevation", math.radians(1.5)), ("sun_rotation", math.radians(250)), ("altitude", 50.0)):
    if hasattr(sky, attr):
        setattr(sky, attr, val)
nt.links.new(sky.outputs["Color"], nt.nodes["Background"].inputs["Color"])
nt.nodes["Background"].inputs["Strength"].default_value = 0.14
sun = bpy.data.lights.new("Sun", 'SUN'); sun.energy = 0.18; sun.color = (1.0, 0.6, 0.38); sun.angle = math.radians(2)
so = bpy.data.objects.new("Sun", sun); s.collection.objects.link(so)
so.rotation_euler = (math.radians(87), 0, math.radians(250))

# ---------- camera: street level, looking down the street at the taller row ----------
cd = bpy.data.cameras.new("Cam"); cd.lens = 28; cd.clip_end = 2000
cam = bpy.data.objects.new("Cam", cd); s.collection.objects.link(cam); s.camera = cam
cam.location = (-118, -52, 22)
target = Vector((4, 4, 38))
cam.rotation_euler = (target - cam.location).to_track_quat('-Z', 'Y').to_euler()
cd.shift_y = 0.07

s.render.engine = 'CYCLES'; s.cycles.samples = samples; s.cycles.use_denoising = True
s.render.resolution_x, s.render.resolution_y, s.render.resolution_percentage = 1920, 1080, pct
s.view_settings.view_transform = 'AgX'
for look in ("AgX - Punchy", "Punchy"):
    try:
        s.view_settings.look = look; break
    except Exception:
        pass
try:
    s.render.image_settings.media_type = 'IMAGE'
except Exception:
    pass
s.render.image_settings.file_format = 'PNG'
s.render.filepath = out_png
if out_blend != "-":
    bpy.ops.wm.save_as_mainfile(filepath=out_blend)
bpy.ops.render.render(write_still=True)
print("DONE", out_png)

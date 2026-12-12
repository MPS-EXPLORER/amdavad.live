"""Ahmedabad-style street at dusk, built from scratch in Blender (original models).
Divided road with black-yellow median kerbs, lane markings, junction with zebra crossing and
traffic signals, footpaths with painted kerbs and trees, double-arm median streetlights,
mid-rise apartments with balconies, ground-floor shops with lit signboards, rooftop water tanks.
Optional: parked scooters appended from the BlendSwap 'Scooter Textured' model (CC-BY, MajorNightmare/kateregga).
Usage: blender -b --factory-startup --python ahmedabad_street.py -- out.png out.blend|- percent samples [scooter.blend]"""
import bpy, sys, math, random
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
out_png = argv[0] if argv else "//ahmedabad.png"
out_blend = argv[1] if len(argv) > 1 else "-"
pct = int(argv[2]) if len(argv) > 2 else 100
samples = int(argv[3]) if len(argv) > 3 else 128
scooter_path = argv[4] if len(argv) > 4 else ""
bus_path = argv[5] if len(argv) > 5 else ""
rnd = random.Random(11)

bpy.ops.wm.read_factory_settings(use_empty=True)
s = bpy.context.scene
col = s.collection
FLOOR = 3.1

# ---------------- layout (road runs along X) ----------------
CW = 10.5            # one carriageway width
MED = 2.0            # median width
RH = CW + MED / 2    # road half-width = 11.5
FP = 4.0             # footpath width
KERB_H = 0.22
JX, JW = 62.0, 18.0  # junction centre x and cross-road width
X0, X1 = -170.0, 190.0

# ---------------- helpers ----------------
def mat(name, rgb, rough=0.5, metal=0.0, emit=None, strength=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    p = m.node_tree.nodes["Principled BSDF"]
    p.inputs["Base Color"].default_value = (*rgb, 1)
    p.inputs["Roughness"].default_value = rough
    p.inputs["Metallic"].default_value = metal
    if emit:
        p.inputs["Emission Color"].default_value = (*emit, 1)
        p.inputs["Emission Strength"].default_value = strength
    return m

def box(name, cx, cy, cz0, w, d, h, m, rot=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(cx, cy, cz0 + h / 2), rotation=(0, 0, rot))
    o = bpy.context.active_object; o.name = name; o.scale = (w, d, h)
    bpy.ops.object.transform_apply(scale=True)
    o.data.materials.append(m)
    return o

def cyl(name, cx, cy, cz0, r, h, m, verts=16, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=h, location=(cx, cy, cz0 + h / 2), rotation=rot)
    o = bpy.context.active_object; o.name = name; o.data.materials.append(m)
    return o

def node_math(nt, op, a, b=None):
    n = nt.nodes.new("ShaderNodeMath"); n.operation = op
    for i, v in enumerate((a, b)):
        if v is None: continue
        if isinstance(v, (int, float)): n.inputs[i].default_value = v
        else: nt.links.new(v, n.inputs[i])
    return n.outputs[0]

def striped(name, c1, c2, period, axis="X", rough=0.6):
    """Alternating paint bands along an axis (Indian kerb paint)."""
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree
    p = nt.nodes["Principled BSDF"]; p.inputs["Roughness"].default_value = rough
    tc = nt.nodes.new("ShaderNodeTexCoord"); sp = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Object"], sp.inputs[0])
    band = node_math(nt, 'LESS_THAN', node_math(nt, 'FRACT', node_math(nt, 'DIVIDE', sp.outputs[axis], period)), 0.5)
    mix = nt.nodes.new("ShaderNodeMix"); mix.data_type = 'RGBA'
    nt.links.new(band, mix.inputs["Factor"])
    mix.inputs["A"].default_value = (*c1, 1); mix.inputs["B"].default_value = (*c2, 1)
    nt.links.new(mix.outputs["Result"], p.inputs["Base Color"])
    return m

def tiles(name, c1, c2, size):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree
    p = nt.nodes["Principled BSDF"]; p.inputs["Roughness"].default_value = 0.75
    tc = nt.nodes.new("ShaderNodeTexCoord"); ch = nt.nodes.new("ShaderNodeTexChecker")
    ch.inputs["Scale"].default_value = 1.0 / size
    ch.inputs["Color1"].default_value = (*c1, 1); ch.inputs["Color2"].default_value = (*c2, 1)
    nt.links.new(tc.outputs["Generated"], ch.inputs["Vector"])
    mp = nt.nodes.new("ShaderNodeMapping")
    nt.links.new(tc.outputs["Object"], mp.inputs["Vector"]); nt.links.new(mp.outputs[0], ch.inputs["Vector"])
    nt.links.new(ch.outputs["Color"], p.inputs["Base Color"])
    return m

def facade(name, wall, lit_ratio, bay=2.4, win_w=0.5, win_h=0.5):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; N = nt.nodes; L = nt.links
    wb = N["Principled BSDF"]; wb.inputs["Base Color"].default_value = (*wall, 1); wb.inputs["Roughness"].default_value = 0.85
    gl = N.new("ShaderNodeBsdfPrincipled"); gl.inputs["Base Color"].default_value = (0.02, 0.025, 0.03, 1)
    gl.inputs["Roughness"].default_value = 0.08; gl.inputs["Metallic"].default_value = 0.5
    tc = N.new("ShaderNodeTexCoord"); sp = N.new("ShaderNodeSeparateXYZ"); L.new(tc.outputs["Object"], sp.inputs[0])
    hor = node_math(nt, 'ADD', sp.outputs["X"], sp.outputs["Y"])
    u = node_math(nt, 'FRACT', node_math(nt, 'DIVIDE', hor, bay))
    v = node_math(nt, 'FRACT', node_math(nt, 'DIVIDE', sp.outputs["Z"], FLOOR))
    mu = node_math(nt, 'LESS_THAN', node_math(nt, 'ABSOLUTE', node_math(nt, 'SUBTRACT', u, 0.5)), win_w / 2)
    mv = node_math(nt, 'LESS_THAN', node_math(nt, 'ABSOLUTE', node_math(nt, 'SUBTRACT', v, 0.55)), win_h / 2)
    win = node_math(nt, 'MULTIPLY', mu, mv)
    cell = N.new("ShaderNodeCombineXYZ")
    L.new(node_math(nt, 'FLOOR', node_math(nt, 'DIVIDE', hor, bay)), cell.inputs["X"])
    L.new(node_math(nt, 'FLOOR', node_math(nt, 'DIVIDE', sp.outputs["Z"], FLOOR)), cell.inputs["Y"])
    cell.inputs["Z"].default_value = rnd.random() * 100
    wn = N.new("ShaderNodeTexWhiteNoise"); wn.noise_dimensions = '3D'; L.new(cell.outputs[0], wn.inputs["Vector"])
    lit = node_math(nt, 'LESS_THAN', wn.outputs["Value"], lit_ratio)
    tint = N.new("ShaderNodeMix"); tint.data_type = 'RGBA'; L.new(wn.outputs["Color"], tint.inputs["Factor"])
    tint.inputs["A"].default_value = (1.0, 0.70, 0.40, 1); tint.inputs["B"].default_value = (0.95, 0.95, 0.85, 1)  # warm bulbs / tube lights
    em = N.new("ShaderNodeEmission"); L.new(tint.outputs["Result"], em.inputs["Color"])
    L.new(node_math(nt, 'MULTIPLY', lit, 0.9), em.inputs["Strength"])
    room = N.new("ShaderNodeAddShader"); L.new(gl.outputs[0], room.inputs[0]); L.new(em.outputs[0], room.inputs[1])
    mx = N.new("ShaderNodeMixShader"); L.new(win, mx.inputs["Fac"])
    L.new(wb.outputs[0], mx.inputs[1]); L.new(room.outputs[0], mx.inputs[2])
    L.new(mx.outputs[0], N["Material Output"].inputs["Surface"])
    return m

# ---------------- materials ----------------
asphalt = mat("Asphalt", (0.03, 0.03, 0.033), 0.45)
white_paint = mat("WhitePaint", (0.75, 0.75, 0.72), 0.5)
yellow_paint = mat("YellowPaint", (0.75, 0.55, 0.05), 0.5)
kerb_by = striped("Kerb_BlackYellow", (0.02, 0.02, 0.02), (0.80, 0.60, 0.04), 1.0, "X")
kerb_by_y = striped("Kerb_BlackYellow_Y", (0.02, 0.02, 0.02), (0.80, 0.60, 0.04), 1.0, "Y")
paver = tiles("Paver", (0.32, 0.20, 0.16), (0.24, 0.24, 0.24), 0.4)
median_soil = mat("MedianSoil", (0.08, 0.06, 0.04), 0.9)
grass = mat("Shrubs", (0.05, 0.12, 0.03), 0.8)
pole_m = mat("PoleGrey", (0.35, 0.36, 0.37), 0.35, 0.8)
black_m = mat("SignalBlack", (0.01, 0.01, 0.01), 0.4)
lamp_glow = mat("LampGlow", (1, 1, 1), 0.3, emit=(1.0, 0.82, 0.55), strength=30)
red_on = mat("RedOn", (0.3, 0, 0), 0.3, emit=(1.0, 0.0, 0.0), strength=9)
amber_off = mat("AmberOff", (0.12, 0.06, 0.0), 0.3)
green_off = mat("GreenOff", (0.0, 0.07, 0.02), 0.3)
green_on = mat("GreenOn", (0, 0.3, 0.1), 0.3, emit=(0.0, 1.0, 0.3), strength=9)
red_off = mat("RedOff", (0.12, 0.0, 0.0), 0.3)
bark = mat("Bark", (0.12, 0.08, 0.05), 0.9)
leaves = mat("Leaves", (0.05, 0.16, 0.04), 0.7)
roof_m = mat("RoofConcrete", (0.25, 0.24, 0.22), 0.9)
tank_m = mat("WaterTank", (0.015, 0.015, 0.015), 0.35)
rail_m = mat("Railing", (0.08, 0.08, 0.09), 0.4, 0.6)
shutter_m = striped("Shutter", (0.30, 0.31, 0.32), (0.22, 0.23, 0.24), 0.12, "Z", 0.5)
slab_m = mat("BalconySlab", (0.55, 0.52, 0.47), 0.8)

WALLS = [(0.80, 0.72, 0.58), (0.78, 0.60, 0.48), (0.82, 0.78, 0.62), (0.62, 0.70, 0.72),
         (0.80, 0.80, 0.76), (0.72, 0.55, 0.45), (0.74, 0.68, 0.50)]
facades = [facade(f"Facade_{i}", c, rnd.uniform(0.35, 0.6)) for i, c in enumerate(WALLS)]
SIGN_COLS = [(1.0, 0.15, 0.1), (0.1, 0.5, 1.0), (1.0, 0.75, 0.1), (0.1, 0.85, 0.35), (0.9, 0.2, 0.7), (1, 1, 1)]
signs = [mat(f"Sign_{i}", c, 0.4, emit=c, strength=6) for i, c in enumerate(SIGN_COLS)]

# ---------------- ground, road, junction ----------------
box("Ground", 10, 0, -0.4, 800, 800, 0.3, mat("Earth", (0.07, 0.06, 0.05), 0.9))
box("Road", (X0 + X1) / 2, 0, -0.1, X1 - X0, 2 * RH, 0.1, asphalt)
box("CrossRoad", JX, 0, -0.1, JW, 400, 0.1, asphalt)

def lane_dashes(y, xa, xb, m=white_paint):
    x = xa
    while x < xb:
        if not (JX - JW / 2 - 6 < x < JX + JW / 2 + 3):
            box("LaneDash", x + 1.5, y, 0.0, 3.0, 0.15, 0.012, m)
        x += 9.0
for sgn in (-1, 1):
    for k in (1, 2):                               # 3 lanes per carriageway -> 2 dashed lines
        lane_dashes(sgn * (MED / 2 + k * CW / 3), X0, X1)
    box("EdgeLine", (X0 + X1) / 2, sgn * (RH - 0.3), 0.0, X1 - X0, 0.15, 0.012, white_paint)

# Median: raised, black-yellow kerbs, shrubs, broken at the junction
for xa, xb in ((X0, JX - JW / 2 - 4), (JX + JW / 2 + 4, X1)):
    L = xb - xa; cx = (xa + xb) / 2
    box("Median", cx, 0, 0, L, MED, KERB_H, median_soil)
    for sgn in (-1, 1):
        box("MedianKerb", cx, sgn * (MED / 2 - 0.1), 0, L, 0.2, KERB_H + 0.04, kerb_by)
    box("MedianShrubs", cx, 0, KERB_H, L - 2, MED - 0.6, 0.45, grass)

# Zebra crossings + stop lines on both carriageways before the junction
for side in (-1, 1):
    zx = JX - JW / 2 - 2.5 if side < 0 else JX + JW / 2 + 2.5
    y = -RH + 0.6
    while y < RH - 0.4:
        if abs(y) > MED / 2 + 0.2:
            box("Zebra", zx, y + 0.3, 0.0, 3.2, 0.5, 0.012, white_paint)
        y += 1.0
    box("StopLine", zx - side * 3.2, -side * (MED / 2 + CW / 2), 0.0, 0.4, CW, 0.012, white_paint)

# Footpaths with paver tiles and black-yellow kerbs, broken by the cross road
for sgn in (-1, 1):
    for xa, xb in ((X0, JX - JW / 2), (JX + JW / 2, X1)):
        L = xb - xa; cx = (xa + xb) / 2; yc = sgn * (RH + FP / 2)
        box("Footpath", cx, yc, 0, L, FP, KERB_H, paver)
        box("FootpathKerb", cx, sgn * (RH + 0.12), 0, L, 0.24, KERB_H + 0.03, kerb_by)
    # footpaths along the cross road
    for xs in (JX - JW / 2 - FP / 2, JX + JW / 2 + FP / 2):
        box("CrossFootpath", xs, sgn * 110, 0, FP, 200 - (RH + FP), KERB_H, paver)

# ---------------- streetlights on the median (double arm) ----------------
def streetlight(x):
    cyl("SL_Pole", x, 0, KERB_H, 0.12, 9.5, pole_m)
    for sgn in (-1, 1):
        arm = box("SL_Arm", x, sgn * 1.4, KERB_H + 9.2, 0.12, 2.8, 0.12, pole_m)
        box("SL_Head", x, sgn * 2.9, KERB_H + 9.05, 0.5, 1.1, 0.22, pole_m)
        box("SL_Lens", x, sgn * 2.9, KERB_H + 9.0, 0.4, 0.95, 0.05, lamp_glow)
        lt = bpy.data.lights.new("SL_Light", 'SPOT'); lt.energy = 4500; lt.color = (1.0, 0.82, 0.55)
        lt.spot_size = math.radians(120); lt.spot_blend = 0.6; lt.shadow_soft_size = 0.3
        lo = bpy.data.objects.new("SL_Light", lt); col.objects.link(lo)
        lo.location = (x, sgn * 2.9, KERB_H + 8.9); lo.rotation_euler = (0, 0, 0)
x = X0 + 8
while x < X1:
    if not (JX - JW / 2 - 6 < x < JX + JW / 2 + 6):
        streetlight(x)
    x += 28

# ---------------- traffic signals at the junction ----------------
def signal_head(x, y, z, facing, state):
    """facing: angle (radians) the lamps point toward. state: 'red' or 'green'."""
    head = box("SigHead", x, y, z, 0.42, 0.36, 1.15, black_m, rot=facing)
    d = Vector((math.cos(facing), math.sin(facing), 0))
    mats = [red_on if state == "red" else red_off, amber_off, green_on if state == "green" else green_off]
    for k, m in enumerate(mats):
        zc = z + 0.95 - k * 0.37
        p = Vector((x, y, zc)) + d * 0.2
        bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=0.13, depth=0.05, location=p,
                                            rotation=(math.pi / 2, 0, facing + math.pi / 2))
        o = bpy.context.active_object; o.name = "SigLamp"; o.data.materials.append(m)
        visor = Vector((x, y, zc + 0.12)) + d * 0.3
        box("SigVisor", visor.x, visor.y, visor.z - 0.02, 0.36 if abs(d.y) > 0.5 else 0.25,
            0.25 if abs(d.y) > 0.5 else 0.36, 0.04, black_m)
        if m in (red_on, green_on):
            lt = bpy.data.lights.new("SigGlow", 'POINT'); lt.energy = 25
            lt.color = (1, 0.1, 0.05) if m is red_on else (0.2, 1, 0.5); lt.shadow_soft_size = 0.1
            lo = bpy.data.objects.new("SigGlow", lt); col.objects.link(lo); lo.location = p + d * 0.25

def signal_pole(x, y, heads):
    cyl("SigPole", x, y, KERB_H, 0.1, 4.2, pole_m)
    box("SigPoleStripe", x, y, KERB_H, 0.24, 0.24, 1.2, kerb_by_y)
    for i, (facing, state) in enumerate(heads):
        d = Vector((math.cos(facing), math.sin(facing), 0))
        signal_head(x + d.x * 0.25, y + d.y * 0.25, KERB_H + 2.6, facing, state)

W, E, Sdir, Ndir = math.pi, 0.0, -math.pi / 2, math.pi / 2
xn, xf = JX - JW / 2 - 1.0, JX + JW / 2 + 1.0
yn, yf = -(RH + 1.0), RH + 1.0
signal_pole(xn, yn, [(W, "red"), (Sdir, "green")])      # near corner, faces our (eastbound) traffic: red
signal_pole(xn, yf, [(W, "red"), (Ndir, "green")])
signal_pole(xf, yn, [(E, "red"), (Sdir, "green")])
signal_pole(xf, yf, [(E, "red"), (Ndir, "green")])
# Overhead cantilever on the near side over the eastbound carriageway
cyl("SigMast", xn, yn - 0.5, KERB_H, 0.16, 7.0, pole_m)
box("SigArm", xn, (yn - 0.5 + (-MED / 2 - 2)) / 2, KERB_H + 6.6, 0.16, abs(yn - 0.5 - (-MED / 2 - 2)), 0.16, pole_m)
for yy in (-MED / 2 - 2.5, -MED / 2 - 7.0):
    signal_head(xn - 0.25, yy, KERB_H + 5.1, W, "red")
box("SigBoard", xn - 0.05, -MED / 2 - 4.75, KERB_H + 6.1, 0.08, 2.6, 0.5, mat("BlueBoard", (0.02, 0.12, 0.45), 0.5))

# ---------------- trees on the footpaths ----------------
def tree(x, y):
    cyl("Trunk", x, y, KERB_H, 0.18, 3.2, bark, 10)
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=3, radius=2.4, location=(x, y, KERB_H + 4.6))
    o = bpy.context.active_object; o.name = "Canopy"; o.scale = (1.15, 1.15, 0.8)
    d = o.modifiers.new("Lumpy", 'DISPLACE'); t = bpy.data.textures.new("lump", 'CLOUDS'); t.noise_scale = 0.9
    d.texture = t; d.strength = 0.9
    o.data.materials.append(leaves)
    bpy.ops.object.shade_smooth()
for sgn in (-1, 1):
    x = X0 + 15 + (7 if sgn > 0 else 0)
    while x < X1:
        if not (JX - JW / 2 - 8 < x < JX + JW / 2 + 8):
            tree(x, sgn * (RH + FP - 0.9))
        x += 24

# ---------------- buildings ----------------
def building(x, w, sgn, floors, fi, setback=1.5, depth=16):
    y_front = sgn * (RH + FP + setback)
    yc = y_front + sgn * depth / 2
    fm = facades[fi % len(facades)]
    h = floors * FLOOR
    # ground-floor shops: shutters + lit signboard band
    box("ShopFloor", x, yc, 0, w, depth, FLOOR * 1.15, mat(f"ShopWall{fi}", (0.25, 0.24, 0.23), 0.8))
    nshops = max(1, int(w // 5))
    for k in range(nshops):
        sx = x - w / 2 + (k + 0.5) * w / nshops
        box("Shutter", sx, y_front - sgn * 0.02, 0.15, w / nshops - 0.6, 0.06, 2.3, shutter_m)
        box("Signboard", sx, y_front - sgn * 0.12, 2.55, w / nshops - 0.4, 0.15, 0.75, rnd.choice(signs))
    box("Body", x, yc, FLOOR * 1.15, w, depth, h - FLOOR * 1.15, fm)
    # balconies on the road side, every floor above the shops
    if rnd.random() < 0.75:
        for f in range(1, floors):
            z = f * FLOOR + 0.25
            box("Balcony", x, y_front - sgn * 0.6, z, w * 0.86, 1.2, 0.15, slab_m)
            box("BalconyRail", x, y_front - sgn * 1.18, z + 0.15, w * 0.86, 0.05, 0.95, rail_m)
    # roof: parapet, stair room, black water tanks
    box("Parapet", x, yc, h, w + 0.2, depth + 0.2, 0.9, roof_m)
    box("RoofInfill", x, yc, h, w - 0.3, depth - 0.3, 0.92, roof_m)
    box("StairRoom", x + rnd.uniform(-w / 4, w / 4), yc + sgn * depth * 0.15, h + 0.9, 3.2, 3.5, 2.6, roof_m)
    for _ in range(rnd.randint(2, 4)):
        tx = x + rnd.uniform(-w / 2 + 1.5, w / 2 - 1.5); ty = yc + rnd.uniform(-depth / 3, depth / 3)
        cyl("WaterTank", tx, ty, h + 0.9, rnd.uniform(0.6, 0.85), rnd.uniform(1.4, 1.9), tank_m, 20)
    return h

for sgn in (-1, 1):
    x = X0 + 4
    fi = 0 if sgn < 0 else 3
    while x < X1 - 10:
        w = rnd.uniform(11, 19)
        cx = x + w / 2
        if not (JX - JW / 2 - FP - 2 < cx + w / 2 and cx - w / 2 < JX + JW / 2 + FP + 2):
            floors = rnd.choice([4, 5, 5, 6, 7, 8, 9, 11])
            building(cx, w, sgn, floors, fi, setback=rnd.uniform(0.5, 2.5), depth=rnd.uniform(14, 20))
            fi += 1
        x += w + rnd.uniform(0.6, 2.2)

# ---------------- parked scooters (optional, from the downloaded BlendSwap model) ----------------
if scooter_path:
    try:
        with bpy.data.libraries.load(scooter_path, link=False) as (src, dst):
            dst.objects = [n for n in src.objects]
        parts = [o for o in dst.objects if o and o.type == 'MESH' and not o.hide_render
                 and o.name != "ShadowCaster" and not o.name.startswith("Sphere")]
        proto = bpy.data.collections.new("ScooterProto")
        col.children.link(proto)
        for o in parts:
            proto.objects.link(o)
        bpy.context.view_layer.update()      # evaluate transforms before measuring
        # model is ~8 m long and faces -Y; scale to ~1.85 m and lay it along the kerb
        mn = Vector([min((o.matrix_world @ Vector(b))[i] for o in parts for b in o.bound_box) for i in range(3)])
        mx = Vector([max((o.matrix_world @ Vector(b))[i] for o in parts for b in o.bound_box) for i in range(3)])
        k = 1.85 / (mx.y - mn.y)
        print("STREET scooter raw size", tuple(round(v, 2) for v in (mx - mn)), "scale", round(k, 3),
              "parts", len(parts), "parented", sum(1 for o in parts if o.parent))
        proto.instance_offset = ((mn.x + mx.x) / 2, (mn.y + mx.y) / 2, mn.z)
        bpy.context.view_layer.layer_collection.children[proto.name].exclude = True   # source copy off-stage
        # nose-in rows against the kerb in front of the shops (Indian market style), ahead of the camera
        spots = [(x, -1) for x in (24, 25.3, 26.6, 29.5, 30.8, 36, 37.3, 38.6, 39.9, 46)] + \
                [(x, 1) for x in (28, 29.3, 34, 35.3, 36.6, 44, 45.3)]
        for i, (sx, sgn) in enumerate(spots):
            e = bpy.data.objects.new(f"Scooter_{i}", None)
            e.instance_type = 'COLLECTION'; e.instance_collection = proto
            e.scale = (k, k, k)
            e.location = (sx, sgn * (RH - 1.05), 0.0)
            # model faces -Y: rotate so the nose points at the kerb
            e.rotation_euler = (0, 0, math.radians((0 if sgn < 0 else 180) + rnd.uniform(-10, 10)))
            col.objects.link(e)
        print("STREET scooters placed", len(spots))
    except Exception as ex:
        print("STREET scooters skipped:", ex)

# ---------------- traffic ----------------
PAINTS = [mat(f"CarPaint{i}", c, r, m) for i, (c, r, m) in enumerate([
    ((0.78, 0.78, 0.76), 0.25, 0.0), ((0.45, 0.46, 0.48), 0.25, 0.8), ((0.45, 0.03, 0.03), 0.25, 0.1),
    ((0.03, 0.06, 0.18), 0.25, 0.3), ((0.18, 0.18, 0.19), 0.3, 0.5), ((0.70, 0.66, 0.58), 0.3, 0.2)])]
car_glass = mat("CarGlass", (0.02, 0.025, 0.03), 0.05, 0.6)
tyre = mat("Tyre", (0.015, 0.015, 0.015), 0.7)
tail_m = mat("TailLight", (0.3, 0, 0), 0.3, emit=(1.0, 0.02, 0.01), strength=12)
head_m = mat("HeadLight", (1, 1, 1), 0.2, emit=(1.0, 0.93, 0.8), strength=25)
auto_yellow = mat("AutoYellow", (0.85, 0.62, 0.03), 0.35)
auto_black = mat("AutoBlack", (0.02, 0.02, 0.02), 0.5)
auto_green = mat("AutoGreen", (0.05, 0.30, 0.08), 0.4)

def vehicle_root(name, x, y, heading):
    e = bpy.data.objects.new(name, None); col.objects.link(e)
    e.location = (x, y, 0); e.rotation_euler = (0, 0, heading)
    return e

def part(root, o):
    o.parent = root
    return o

def bevel(o, w=0.07):
    b = o.modifiers.new("Round", 'BEVEL'); b.width = w; b.segments = 3
    bpy.ops.object.shade_smooth()
    return o

def wheel(root, x, y, r, wdt):
    bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=r, depth=wdt, location=(x, y, r), rotation=(math.pi / 2, 0, 0))
    o = bpy.context.active_object; o.data.materials.append(tyre); bpy.ops.object.shade_smooth()
    return part(root, o)

def car(x, y, heading, paint, lights_on=True, beams=False):
    """Simple hatchback/sedan, front along local +X."""
    r = vehicle_root("Car", x, y, heading)
    part(r, bevel(box("CarBody", 0, 0, 0.30, 4.0, 1.72, 0.62, paint), 0.12))
    part(r, bevel(box("CarCabin", -0.25, 0, 0.92, 2.15, 1.56, 0.55, car_glass), 0.12))
    part(r, bevel(box("CarRoof", -0.35, 0, 1.43, 1.75, 1.48, 0.07, paint), 0.03))
    for wx in (1.3, -1.3):
        for wy in (0.78, -0.78):
            wheel(r, wx, wy, 0.31, 0.22)
    for sy in (0.6, -0.6):
        part(r, box("Tail", -2.0, sy, 0.78, 0.06, 0.34, 0.12, tail_m))
        part(r, box("Head", 2.0, sy, 0.72, 0.06, 0.32, 0.12, head_m if lights_on else car_glass))
    if beams:
        for sy in (0.6, -0.6):
            lt = bpy.data.lights.new("HeadBeam", 'SPOT'); lt.energy = 350; lt.spot_size = math.radians(45)
            lt.spot_blend = 0.5; lt.color = (1.0, 0.93, 0.8); lt.shadow_soft_size = 0.05
            lo = bpy.data.objects.new("HeadBeam", lt); col.objects.link(lo); lo.parent = r
            lo.location = (2.1, sy, 0.75); lo.rotation_euler = (0, math.radians(97), 0)   # aim forward, slightly down
    return r

def auto(x, y, heading, beams=False):
    """Auto-rickshaw (three-wheeler), front along local +X: yellow canopy, green-and-black body."""
    r = vehicle_root("Auto", x, y, heading)
    part(r, bevel(box("AutoFloor", -0.2, 0, 0.28, 2.3, 1.30, 0.5, auto_green), 0.1))
    part(r, bevel(box("AutoCowl", 0.95, 0, 0.28, 0.55, 0.95, 1.05, auto_green), 0.12))
    part(r, box("AutoScreen", 1.0, 0, 1.33, 0.12, 0.9, 0.45, car_glass))
    part(r, bevel(box("AutoCanopy", -0.15, 0, 1.75, 2.35, 1.36, 0.16, auto_yellow), 0.08))
    for px, py in ((1.0, 0.46), (1.0, -0.46), (-1.25, 0.62), (-1.25, -0.62)):
        part(r, box("AutoPillar", px, py, 0.75, 0.05, 0.05, 1.0, auto_black))
    part(r, box("AutoSeatBack", -1.15, 0, 0.75, 0.12, 1.2, 0.7, auto_black))
    wheel(r, 1.05, 0, 0.22, 0.14)
    for wy in (0.56, -0.56):
        wheel(r, -0.85, wy, 0.22, 0.14)
        part(r, box("AutoTail", -1.36, wy, 0.55, 0.05, 0.12, 0.1, tail_m))
    part(r, box("AutoHead", 1.24, 0, 1.0, 0.05, 0.18, 0.14, head_m))
    if beams:
        lt = bpy.data.lights.new("AutoBeam", 'SPOT'); lt.energy = 200; lt.spot_size = math.radians(50)
        lt.color = (1.0, 0.93, 0.8); lo = bpy.data.objects.new("AutoBeam", lt); col.objects.link(lo)
        lo.parent = r; lo.location = (1.3, 0, 1.0); lo.rotation_euler = (0, math.radians(97), 0)
    return r

def add_bus(path, x, y, heading):
    """Karosa bus from BlendSwap (#16380, CC-BY), with material repairs and the AMTS red repaint."""
    with bpy.data.libraries.load(path, link=False) as (src, dst):
        dst.objects = [n for n in src.objects]
    objs = [o for o in dst.objects if o]
    proto = bpy.data.collections.new("BusProto"); col.children.link(proto)
    for o in objs:
        proto.objects.link(o)
        if (o.type in ('LIGHT', 'CAMERA', 'CURVE') or o.name in ("Ground", "Path", "Plane.001")
                or o.name.startswith("Shape_") or o.name.startswith("PCube")):
            o.hide_render = True
    mats = {m for o in objs if o.type == 'MESH' for m in o.data.materials if m}
    def bsdf(m):
        return next((n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
    for m in mats:                                   # drop the flat Cycles-only outputs from the old-engine conversion
        if not m.node_tree: continue
        outs = [n for n in m.node_tree.nodes if n.type == 'OUTPUT_MATERIAL']
        if len(outs) > 1:
            for o2 in outs:
                if o2.target == 'CYCLES': m.node_tree.nodes.remove(o2)
            for o2 in m.node_tree.nodes:
                if o2.type == 'OUTPUT_MATERIAL': o2.target = 'ALL'; o2.is_active_output = True
    byname = {m.name.split(".")[0]: m for m in mats}
    tex_map = {"Wheels": "Wheels", "Sides": "Sides", "Roof_In": "Ceiling", "Rubba": "Rubba",
               "Rubba_Outside": "Rubba", "Misc": "Misc", "Floor": "Floor", "Steps": "stair.jpg",
               "Seat_Gray": "Seat_Gray", "Net": "net.png", "Poster": "Poster", "Metal": "metal.png"}
    for mn_, im in tex_map.items():
        m = byname.get(mn_); img = bpy.data.images.get(im)
        if m and img and bsdf(m):
            t = m.node_tree.nodes.new("ShaderNodeTexImage"); t.image = img
            m.node_tree.links.new(t.outputs["Color"], bsdf(m).inputs["Base Color"])
    def setp(n, **kw):
        m = byname.get(n)
        if not (m and bsdf(m)): return
        p = bsdf(m)
        for k, v in kw.items():
            p.inputs[k].default_value = v
    setp("Glass", **{"Base Color": (0.35, 0.42, 0.45, 1), "Transmission Weight": 1.0, "Roughness": 0.03, "IOR": 1.45})
    setp("Paint_White", **{"Base Color": (0.50, 0.020, 0.018, 1), "Roughness": 0.22, "Coat Weight": 0.6})   # AMTS red
    setp("Paint_Color", **{"Base Color": (0.28, 0.008, 0.008, 1), "Roughness": 0.22, "Coat Weight": 0.6})
    setp("Roof_Out", **{"Base Color": (0.85, 0.85, 0.85, 1)})                                               # white roof
    setp("Metal_Outside", **{"Roughness": 0.25, "Metallic": 0.9})
    e = bpy.data.objects.new("AMTS_Bus", None); col.objects.link(e)
    e.instance_type = 'COLLECTION'; e.instance_collection = proto
    proto.instance_offset = (0.0, -9.085, 0.0)       # bus spans y -16.15..-2.02 in its file, facing +Y
    e.location = (x, y, 0.0); e.rotation_euler = (0, 0, heading - math.pi / 2)
    bpy.context.view_layer.layer_collection.children[proto.name].exclude = True
    for sy in (0.95, -0.95):                         # tail lights on the bus rear
        tl = box("BusTail", 0, 0, 0, 0.05, 0.3, 0.25, tail_m)
        tl.parent = e; tl.location = (sy, -16.2 + 9.085, 1.0)
    print("STREET bus placed", len(objs), "objects")

EB, WB, NB, SB = 0.0, math.pi, math.pi / 2, -math.pi / 2
stop_x = JX - JW / 2 - 6.0          # front of the queue, just before the zebra
L1, L2, L3 = -(MED / 2 + CW / 6), -(MED / 2 + CW / 2), -(MED / 2 + 5 * CW / 6)   # eastbound lane centres
# Eastbound queue at the red light (we see their tail lights)
car(stop_x - 2.0, L1, EB, PAINTS[0])
if bus_path:
    try:
        add_bus(bus_path, stop_x - 4.2 - 1.5 - 7.1, L1, EB)
    except Exception as ex:
        print("STREET bus skipped:", ex)
auto(stop_x - 1.4, L2, EB)
car(stop_x - 7.0, L2, EB, PAINTS[2])
auto(stop_x - 11.8, L2, EB)
car(stop_x - 16.8, L2, EB, PAINTS[1])
car(stop_x - 2.0 - 25.5, L1, EB, PAINTS[3])
# Oncoming westbound traffic with headlights
car(30.0, -L1, WB, PAINTS[4], beams=True)
auto(41.0, -L3, WB, beams=True)
car(4.0, -L2, WB, PAINTS[5], beams=True)
car(-22.0, -L1, WB, PAINTS[0], beams=True)
# Cross traffic moving through the junction on green
car(JX + 2.6, 3.0, NB, PAINTS[3], beams=True)
auto(JX - 2.8, -6.5, SB, beams=True)

# ---------------- dusk sky ----------------
w = bpy.data.worlds.new("Dusk"); w.use_nodes = True; s.world = w
nt = w.node_tree; sky = nt.nodes.new("ShaderNodeTexSky")
for attr, val in (("sky_type", 'NISHITA'), ("sun_elevation", math.radians(1.0)),
                  ("sun_rotation", math.radians(275)), ("altitude", 60.0)):
    try:
        setattr(sky, attr, val)
    except Exception:
        pass
nt.links.new(sky.outputs["Color"], nt.nodes["Background"].inputs["Color"])
nt.nodes["Background"].inputs["Strength"].default_value = 0.12
sun = bpy.data.lights.new("Sun", 'SUN'); sun.energy = 0.15; sun.color = (1.0, 0.55, 0.35); sun.angle = math.radians(3)
so = bpy.data.objects.new("Sun", sun); col.objects.link(so); so.rotation_euler = (math.radians(88), 0, math.radians(275))

# ---------------- camera: on the footpath, looking down the road to the junction ----------------
cd = bpy.data.cameras.new("Cam"); cd.lens = 26; cd.clip_end = 3000
cam = bpy.data.objects.new("Cam", cd); col.objects.link(cam); s.camera = cam
cam.location = (14, -RH + 2.4, 1.7)          # left-lane edge, eye level, ~50 m before the junction
tgt = Vector((JX + 6, -0.5, 3.6))
cam.rotation_euler = (tgt - cam.location).to_track_quat('-Z', 'Y').to_euler()

s.render.engine = 'CYCLES'; s.cycles.samples = samples; s.cycles.use_denoising = True
s.cycles.light_sampling_threshold = 0.01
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

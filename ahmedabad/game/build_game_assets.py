"""Unreal-ready game assets for the Ahmedabad street, built in Blender and exported as FBX.

Every piece is one mesh named SM_*, pivot at ground level, real-world size (FBX unit scale -> Unreal cm),
textures generated as PNG and embedded, simple UCX_ collision boxes. A full street level is assembled
from the same pieces and exported too.

Usage:
  blender -b --factory-startup --python build_game_assets.py -- <out_dir> [scooter.blend] [bus.blend]
"""
import bpy, bmesh, math, os, random, sys
import numpy as np
from mathutils import Vector, Matrix

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = argv[0] if argv else os.path.join(os.path.dirname(__file__), "Unreal")
SCOOTER = argv[1] if len(argv) > 1 else ""
BUS = argv[2] if len(argv) > 2 else ""
TEX = os.path.join(OUT, "Textures")
for d in (OUT, TEX, *(os.path.join(OUT, x) for x in ("Buildings", "Road", "Props", "Vehicles", "Level"))):
    os.makedirs(d, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
s = bpy.context.scene
rnd = random.Random(21)
FLOOR = 3.1
CW, MED, FP, KERB_H = 10.5, 2.0, 4.0, 0.22
RH = CW + MED / 2              # 11.5 m road half-width
CROSS_W = 18.0                 # cross-road carriageway width

# ======================================================================== materials & textures
def save_image(name, arr):
    """arr: H x W x 4 float array (row 0 = bottom). Saves T_<name>.png and returns the image."""
    h, w = arr.shape[:2]
    img = bpy.data.images.new("T_" + name, w, h, alpha=True)
    img.pixels.foreach_set(arr.astype(np.float32).ravel())
    path = os.path.join(TEX, f"T_{name}.png")
    img.filepath_raw = path; img.file_format = 'PNG'; img.save()
    bpy.data.images.remove(img)
    return bpy.data.images.load(path)        # a file-backed image, so the FBX exporter embeds it

def flat(name, rgb, rough=0.5, metal=0.0, emit=None, strength=0.0, alpha=1.0):
    m = bpy.data.materials.new("M_" + name)
    m.use_nodes = True
    p = m.node_tree.nodes["Principled BSDF"]
    p.inputs["Base Color"].default_value = (*rgb, 1)
    p.inputs["Roughness"].default_value = rough
    p.inputs["Metallic"].default_value = metal
    if emit:
        p.inputs["Emission Color"].default_value = (*emit, 1)
        p.inputs["Emission Strength"].default_value = strength
    if alpha < 1:
        p.inputs["Alpha"].default_value = alpha
    m.diffuse_color = (*rgb, 1)
    return m

def textured(name, base_img, emit_img=None, rough=0.7, metal=0.0, strength=1.0):
    m = bpy.data.materials.new("M_" + name); m.use_nodes = True
    nt = m.node_tree; p = nt.nodes["Principled BSDF"]
    t = nt.nodes.new("ShaderNodeTexImage"); t.image = base_img
    nt.links.new(t.outputs["Color"], p.inputs["Base Color"])
    p.inputs["Roughness"].default_value = rough; p.inputs["Metallic"].default_value = metal
    if emit_img is not None:
        e = nt.nodes.new("ShaderNodeTexImage"); e.image = emit_img
        nt.links.new(e.outputs["Color"], p.inputs["Emission Color"])
        p.inputs["Emission Strength"].default_value = strength
    return m

def facade_textures(key, wall, lit_ratio, seed):
    """4 bays x 4 floors tile (9.6 m x 12.4 m): wall, framed windows, some rooms lit."""
    r = random.Random(seed)
    W, H = 512, 640; bw, fh = W // 4, H // 4
    base = np.empty((H, W, 4), np.float32); base[:] = (*wall, 1)
    emit = np.zeros((H, W, 4), np.float32); emit[..., 3] = 1
    ww, wh = int(bw * 0.5), int(fh * 0.5)
    for b in range(4):
        for f in range(4):
            x0 = b * bw + (bw - ww) // 2; y0 = f * fh + int(fh * 0.55) - wh // 2
            base[y0 - 3:y0 + wh + 3, x0 - 3:x0 + ww + 3, :3] = np.array(wall) * 0.55      # frame
            base[y0 - 6:y0 - 3, x0 - 6:x0 + ww + 6, :3] = np.array(wall) * 0.8           # sill
            if r.random() < lit_ratio:
                c = np.array((1.0, 0.70, 0.40)) if r.random() < 0.6 else np.array((0.95, 0.95, 0.85))
                base[y0:y0 + wh, x0:x0 + ww, :3] = c * 0.85
                emit[y0:y0 + wh, x0:x0 + ww, :3] = c
            else:
                grad = np.linspace(0.02, 0.06, wh)[:, None]
                base[y0:y0 + wh, x0:x0 + ww, 0] = grad; base[y0:y0 + wh, x0:x0 + ww, 1] = grad * 1.15
                base[y0:y0 + wh, x0:x0 + ww, 2] = grad * 1.35
    return save_image(f"Facade_{key}_BaseColor", base), save_image(f"Facade_{key}_Emissive", emit)

def stripes_texture(name, c1, c2, w=64, h=8, vertical=False):
    arr = np.empty((h, w, 4), np.float32); arr[..., 3] = 1
    if vertical:          # bands along v
        arr[: h // 2, :, :3] = c1; arr[h // 2:, :, :3] = c2
    else:                 # bands along u
        arr[:, : w // 2, :3] = c1; arr[:, w // 2:, :3] = c2
    return save_image(name, arr)

def checker_texture(name, c1, c2, n=128):
    arr = np.empty((n, n, 4), np.float32); arr[..., 3] = 1
    yy, xx = np.mgrid[0:n, 0:n]; mask = ((xx // (n // 2)) + (yy // (n // 2))) % 2 == 0
    arr[mask, :3] = c1; arr[~mask, :3] = c2
    # thin grout lines
    arr[(xx % (n // 2)) < 2, :3] *= 0.6; arr[(yy % (n // 2)) < 2, :3] *= 0.6
    return save_image(name, arr)

# ======================================================================== geometry helpers
def box(cx, cy, z0, w, d, h, m, rot=0.0, name="part"):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(cx, cy, z0 + h / 2), rotation=(0, 0, rot))
    o = bpy.context.active_object; o.name = name; o.scale = (w, d, h)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    o.data.materials.append(m); return o

def cyl(cx, cy, z0, r, h, m, verts=16, rot=(0, 0, 0), name="part"):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=h, location=(cx, cy, z0 + h / 2), rotation=rot)
    o = bpy.context.active_object; o.name = name; o.data.materials.append(m); return o

def bevel(o, w=0.08, seg=2):
    b = o.modifiers.new("Bevel", 'BEVEL'); b.width = w; b.segments = seg; b.limit_method = 'ANGLE'
    for p in o.data.polygons:
        p.use_smooth = True
    return o

def uv_world(o, tu, tv, z0=0.0):
    """World-scale box UVs: walls use the horizontal axis along the wall and z; tops use x/y."""
    me = o.data; mw = o.matrix_world
    bm = bmesh.new(); bm.from_mesh(me)
    uvl = bm.loops.layers.uv.verify()
    for f in bm.faces:
        n = (mw.to_3x3() @ f.normal).normalized()
        for l in f.loops:
            c = mw @ l.vert.co
            if abs(n.z) > 0.7:
                l[uvl].uv = (c.x / tu, c.y / tv)
            elif abs(n.x) > abs(n.y):
                l[uvl].uv = (c.y / tu, (c.z - z0) / tv)
            else:
                l[uvl].uv = (c.x / tu, (c.z - z0) / tv)
    bm.to_mesh(me); bm.free()
    return o

def select_only(objs):
    for o in bpy.context.view_layer.objects:
        o.select_set(False)
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]

def join(objs, name):
    """Apply modifiers and merge into one mesh object called name."""
    select_only(objs)
    with bpy.context.temp_override(active_object=objs[0], object=objs[0], selected_objects=objs,
                                   selected_editable_objects=objs):
        bpy.ops.object.convert(target='MESH')
        if len(objs) > 1:
            bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = name; o.data.name = name
    # pivot = world origin: bake the object's transform into the mesh (joined objects inherit the first part's origin)
    o.data.transform(o.matrix_world)
    o.matrix_world = Matrix.Identity(4)
    return o

ASSETS = {}   # name -> (object, [collision objects], folder)

def finish(name, objs, folder, collision=None):
    """collision: list of (cx, cy, z0, w, d, h) boxes in asset space; None = one box from bounds."""
    o = join(objs, name)
    for p in o.data.polygons:
        if len(p.vertices) > 4 or True:
            pass
    coll = bpy.data.collections.new(name); s.collection.children.link(coll)
    for c in o.users_collection:
        c.objects.unlink(o)
    coll.objects.link(o)
    ucx = []
    if collision is None:
        pts = [o.matrix_world @ v.co for v in o.data.vertices]
        mn = Vector([min(p[i] for p in pts) for i in range(3)]); mx = Vector([max(p[i] for p in pts) for i in range(3)])
        collision = [((mn.x + mx.x) / 2, (mn.y + mx.y) / 2, mn.z, mx.x - mn.x, mx.y - mn.y, mx.z - mn.z)]
    for i, (cx, cy, z0, w, d, h) in enumerate(collision):
        bpy.ops.mesh.primitive_cube_add(size=1, location=(cx, cy, z0 + h / 2))
        u = bpy.context.active_object; u.scale = (w, d, h)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        u.name = f"UCX_{name}_{i:02d}"; u.data.name = u.name
        u.display_type = 'WIRE'; u.hide_render = True
        for c in u.users_collection:
            c.objects.unlink(u)
        coll.objects.link(u); ucx.append(u)
    ASSETS[name] = (o, ucx, folder)
    print("GAME asset", name, "tris", sum(len(p.vertices) - 2 for p in o.data.polygons))
    return o

# ======================================================================== shared materials
M = {}
M["asphalt"] = flat("Asphalt", (0.03, 0.03, 0.033), 0.6)
M["white"] = flat("RoadPaint_White", (0.75, 0.75, 0.72), 0.5)
M["kerb"] = textured("Kerb_BlackYellow", stripes_texture("Kerb_BlackYellow", (0.02, 0.02, 0.02), (0.80, 0.60, 0.04)), rough=0.6)
M["paver"] = textured("Footpath_Pavers", checker_texture("Footpath_Pavers", (0.32, 0.20, 0.16), (0.24, 0.24, 0.24)), rough=0.8)
M["soil"] = flat("MedianSoil", (0.08, 0.06, 0.04), 0.9)
M["shrub"] = flat("Shrubs", (0.05, 0.12, 0.03), 0.8)
M["pole"] = flat("PoleGrey", (0.35, 0.36, 0.37), 0.35, 0.8)
M["black"] = flat("SignalBlack", (0.01, 0.01, 0.01), 0.4)
M["lamp"] = flat("StreetLamp_Glow", (1, 0.95, 0.85), 0.3, emit=(1.0, 0.82, 0.55), strength=20)
M["red_on"] = flat("Signal_Red_On", (0.5, 0, 0), 0.3, emit=(1, 0, 0), strength=15)
M["red_off"] = flat("Signal_Red_Off", (0.12, 0, 0), 0.3)
M["amber_off"] = flat("Signal_Amber_Off", (0.12, 0.06, 0), 0.3)
M["green_on"] = flat("Signal_Green_On", (0, 0.4, 0.12), 0.3, emit=(0, 1, 0.3), strength=15)
M["green_off"] = flat("Signal_Green_Off", (0, 0.07, 0.02), 0.3)
M["board"] = flat("SignalBoard_Blue", (0.02, 0.12, 0.45), 0.5)
M["bark"] = flat("TreeBark", (0.12, 0.08, 0.05), 0.9)
M["leaves"] = flat("TreeLeaves", (0.05, 0.16, 0.04), 0.7)
M["roof"] = flat("RoofConcrete", (0.25, 0.24, 0.22), 0.9)
M["tank"] = flat("WaterTank_Black", (0.015, 0.015, 0.015), 0.35)
M["rail"] = flat("BalconyRailing", (0.08, 0.08, 0.09), 0.4, 0.6)
M["slab"] = flat("BalconySlab", (0.55, 0.52, 0.47), 0.8)
M["shopwall"] = flat("ShopWall", (0.25, 0.24, 0.23), 0.8)
M["shutter"] = textured("ShopShutter", stripes_texture("ShopShutter", (0.30, 0.31, 0.32), (0.22, 0.23, 0.24), w=8, h=16, vertical=True), rough=0.5, metal=0.6)
SIGNS = [flat(f"Signboard_{n}", c, 0.4, emit=c, strength=5) for n, c in
         (("Red", (1, 0.15, 0.1)), ("Blue", (0.1, 0.5, 1)), ("Yellow", (1, 0.75, 0.1)),
          ("Green", (0.1, 0.85, 0.35)), ("Pink", (0.9, 0.2, 0.7)), ("White", (1, 1, 1)))]

# ======================================================================== buildings
STYLES = {"Cream": (0.80, 0.72, 0.58), "Peach": (0.78, 0.60, 0.48), "PaleYellow": (0.82, 0.78, 0.62),
          "BlueGrey": (0.62, 0.70, 0.72), "White": (0.80, 0.80, 0.76), "Terracotta": (0.72, 0.55, 0.45)}
FACADE = {}
for i, (k, c) in enumerate(STYLES.items()):
    b, e = facade_textures(k, c, 0.45, seed=100 + i)
    FACADE[k] = textured(f"Facade_{k}", b, e, rough=0.75, strength=1.5)

def building(name, w, d, floors, style, balconies):
    """Front faces -Y. Origin at ground, centred."""
    parts = []
    h = floors * FLOOR; z_body = FLOOR * 1.15
    yf = -d / 2
    parts.append(box(0, 0, 0, w, d, z_body, M["shopwall"]))
    n = max(1, int(w // 5))
    for k in range(n):
        sx = -w / 2 + (k + 0.5) * w / n
        sh = box(sx, yf - 0.03, 0.15, w / n - 0.6, 0.06, 2.3, M["shutter"]); uv_world(sh, 1.0, 0.24); parts.append(sh)
        parts.append(box(sx, yf - 0.12, 2.55, w / n - 0.4, 0.15, 0.75, rnd.choice(SIGNS)))
    body = box(0, 0, z_body, w, d, h - z_body, FACADE[style]); uv_world(body, 9.6, 12.4, z0=z_body); parts.append(body)
    if balconies:
        for f in range(1, floors):
            z = f * FLOOR + 0.25
            parts.append(box(0, yf - 0.6, z, w * 0.86, 1.2, 0.15, M["slab"]))
            parts.append(box(0, yf - 1.18, z + 0.15, w * 0.86, 0.05, 0.95, M["rail"]))
    parts.append(box(0, 0, h, w + 0.2, d + 0.2, 0.9, M["roof"]))
    parts.append(box(rnd.uniform(-w / 4, w / 4), d * 0.15, h + 0.9, 3.2, 3.5, 2.6, M["roof"]))
    for _ in range(rnd.randint(2, 4)):
        parts.append(cyl(rnd.uniform(-w / 2 + 1.5, w / 2 - 1.5), rnd.uniform(-d / 3, d / 3), h + 0.9,
                         rnd.uniform(0.6, 0.85), rnd.uniform(1.4, 1.9), M["tank"], 20))
    return finish(name, parts, "Buildings", collision=[(0, 0, 0, w, d, h + 0.9)])

BUILDINGS = [("SM_Building_A_Cream_5F", 14, 16, 5, "Cream", True),
             ("SM_Building_B_Peach_7F", 16, 18, 7, "Peach", True),
             ("SM_Building_C_PaleYellow_4F", 12, 14, 4, "PaleYellow", False),
             ("SM_Building_D_BlueGrey_9F", 18, 18, 9, "BlueGrey", True),
             ("SM_Building_E_White_6F", 13, 16, 6, "White", False),
             ("SM_Building_F_Terracotta_11F", 17, 20, 11, "Terracotta", True)]
for args in BUILDINGS:
    building(*args)

# ======================================================================== road kit (modules run along +X from x=0)
def kerb(x0, length, y, h):
    k = box(x0 + length / 2, y, 0, length, 0.24, h, M["kerb"]); uv_world(k, 1.0, 1.0); return k

def footpaths(x0, length, half):
    parts = []
    for sgn in (-1, 1):
        f = box(x0 + length / 2, sgn * (half + FP / 2), 0, length, FP, KERB_H, M["paver"]); uv_world(f, 0.8, 0.8)
        parts += [f, kerb(x0, length, sgn * (half + 0.12), KERB_H + 0.03)]
    return parts

def road_collision(length, half):
    return [(length / 2, 0, -0.1, length, 2 * half, 0.1),
            (length / 2, half + FP / 2, 0, length, FP, KERB_H), (length / 2, -(half + FP / 2), 0, length, FP, KERB_H)]

def road_straight(name, with_median=True, crossing=False):
    L = 10.0; parts = [box(L / 2, 0, -0.1, L, 2 * RH, 0.1, M["asphalt"])]
    if with_median:
        parts.append(box(L / 2, 0, 0, L, MED, KERB_H, M["soil"]))
        for sgn in (-1, 1):
            parts.append(kerb(0, L, sgn * (MED / 2 - 0.1), KERB_H + 0.04))
        parts.append(box(L / 2, 0, KERB_H, L, MED - 0.6, 0.45, M["shrub"]))
    for sgn in (-1, 1):
        parts.append(box(L / 2, sgn * (RH - 0.3), 0, L, 0.15, 0.012, M["white"]))          # edge line
        if not crossing:
            for k in (1, 2):
                parts.append(box(5.0, sgn * (MED / 2 + k * CW / 3), 0, 3.0, 0.15, 0.012, M["white"]))
    if crossing:
        y = -RH + 0.6
        while y < RH - 0.4:
            parts.append(box(4.6, y + 0.3, 0, 3.2, 0.5, 0.012, M["white"]))           # zebra
            y += 1.0
        parts.append(box(8.6, -(MED / 2 + CW / 2), 0, 0.4, CW, 0.012, M["white"]))   # stop line (eastbound)
        parts.append(box(0.6, (MED / 2 + CW / 2), 0, 0.4, CW, 0.012, M["white"]))    # stop line (westbound)
    parts += footpaths(0, L, RH)
    return finish(name, parts, "Road", collision=road_collision(L, RH))

road_straight("SM_Road_Main_Straight_10m")
road_straight("SM_Road_Main_Crossing_10m", with_median=False, crossing=True)

def cross_road(name):
    L = 10.0; half = CROSS_W / 2
    parts = [box(L / 2, 0, -0.1, L, CROSS_W, 0.1, M["asphalt"]), box(5.0, 0, 0, 3.0, 0.15, 0.012, M["white"])]
    for sgn in (-1, 1):
        parts.append(box(L / 2, sgn * (half - 0.3), 0, L, 0.15, 0.012, M["white"]))
    parts += footpaths(0, L, half)
    return finish(name, parts, "Road", collision=road_collision(L, half))
cross_road("SM_Road_Cross_Straight_10m")

def junction(name):
    size_x = CROSS_W + 2 * FP          # spans the cross road and its footpaths
    parts = [box(0, 0, -0.1, size_x, 2 * RH, 0.1, M["asphalt"])]
    return finish(name, parts, "Road", collision=[(0, 0, -0.1, size_x, 2 * RH, 0.1)])
junction("SM_Road_Junction")

# ======================================================================== props
def streetlight():
    parts = [cyl(0, 0, 0, 0.12, 9.5, M["pole"], name="pole")]
    for sgn in (-1, 1):
        parts.append(box(0, sgn * 1.4, 9.2, 0.12, 2.8, 0.12, M["pole"]))
        parts.append(box(0, sgn * 2.9, 9.05, 0.5, 1.1, 0.22, M["pole"]))
        parts.append(box(0, sgn * 2.9, 9.0, 0.4, 0.95, 0.05, M["lamp"]))
    return finish("SM_StreetLight_DoubleArm", parts, "Props", collision=[(0, 0, 0, 0.3, 0.3, 9.5)])
streetlight()

def signal_head(x, y, z, facing, state, parts):
    parts.append(box(x, y, z, 0.42, 0.36, 1.15, M["black"], rot=facing))
    d = Vector((math.cos(facing), math.sin(facing), 0))
    lamps = [M["red_on"] if state == "Red" else M["red_off"], M["amber_off"],
             M["green_on"] if state == "Green" else M["green_off"]]
    for k, m in enumerate(lamps):
        zc = z + 0.95 - k * 0.37; p = Vector((x, y, zc)) + d * 0.2
        bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=0.13, depth=0.05, location=p,
                                            rotation=(math.pi / 2, 0, facing + math.pi / 2))
        o = bpy.context.active_object; o.data.materials.append(m); parts.append(o)
        v = Vector((x, y, zc + 0.12)) + d * 0.3
        parts.append(box(v.x, v.y, v.z - 0.02, 0.36 if abs(d.y) > 0.5 else 0.25, 0.25 if abs(d.y) > 0.5 else 0.36, 0.04, M["black"]))

def signal_pole(state):
    """Lamps face -X (toward traffic approaching from -X). A second head faces -Y showing the opposite state."""
    parts = [cyl(0, 0, 0, 0.1, 4.2, M["pole"]), box(0, 0, 0, 0.24, 0.24, 1.2, M["kerb"])]
    other = "Green" if state == "Red" else "Red"
    signal_head(-0.25, 0, 2.6, math.pi, state, parts)
    signal_head(0, -0.25, 2.6, -math.pi / 2, other, parts)
    return finish(f"SM_TrafficSignal_{state}", parts, "Props", collision=[(0, 0, 0, 0.3, 0.3, 4.2)])
signal_pole("Red"); signal_pole("Green")

def signal_mast():
    """Overhead cantilever: pole at origin, arm reaching +Y 9 m over the carriageway, two heads facing -X (red)."""
    parts = [cyl(0, 0, 0, 0.16, 7.0, M["pole"]), box(0, 4.5, 6.6, 0.16, 9.0, 0.16, M["pole"])]
    for yy in (4.0, 8.5):
        signal_head(-0.25, yy, 5.1, math.pi, "Red", parts)
    parts.append(box(-0.05, 6.25, 6.1, 0.08, 2.6, 0.5, M["board"]))
    return finish("SM_TrafficSignal_Overhead_Red", parts, "Props", collision=[(0, 0, 0, 0.4, 0.4, 7.0)])
signal_mast()

def tree():
    parts = [cyl(0, 0, 0, 0.18, 3.2, M["bark"], 10)]
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=3, radius=2.4, location=(0, 0, 4.6))
    c = bpy.context.active_object; c.scale = (1.15, 1.15, 0.8)
    dm = c.modifiers.new("Lumpy", 'DISPLACE'); tx = bpy.data.textures.new("lump", 'CLOUDS'); tx.noise_scale = 0.9
    dm.texture = tx; dm.strength = 0.9
    c.data.materials.append(M["leaves"])
    for p in c.data.polygons:
        p.use_smooth = True
    parts.append(c)
    return finish("SM_Tree_Neem", parts, "Props", collision=[(0, 0, 0, 0.4, 0.4, 3.2)])
tree()

# ======================================================================== vehicles (front = +X, origin at ground centre)
PAINT = flat("CarPaint_White", (0.78, 0.78, 0.76), 0.25)
GLASS = flat("VehicleGlass", (0.02, 0.025, 0.03), 0.05, 0.6, alpha=0.45)
TYRE = flat("Tyre", (0.015, 0.015, 0.015), 0.7)
TAIL = flat("TailLight", (0.3, 0, 0), 0.3, emit=(1, 0.02, 0.01), strength=8)
HEAD = flat("HeadLight", (1, 1, 1), 0.2, emit=(1, 0.93, 0.8), strength=12)
AUTO_Y = flat("Auto_Yellow", (0.85, 0.62, 0.03), 0.35)
AUTO_G = flat("Auto_Green", (0.05, 0.30, 0.08), 0.4)
AUTO_K = flat("Auto_Black", (0.02, 0.02, 0.02), 0.5)

def wheel(x, y, r, wdt):
    bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=r, depth=wdt, location=(x, y, r), rotation=(math.pi / 2, 0, 0))
    o = bpy.context.active_object; o.data.materials.append(TYRE)
    for p in o.data.polygons:
        p.use_smooth = True
    return o

def car():
    p = [bevel(box(0, 0, 0.30, 4.0, 1.72, 0.62, PAINT), 0.12), bevel(box(-0.25, 0, 0.92, 2.15, 1.56, 0.55, GLASS), 0.12),
         bevel(box(-0.35, 0, 1.43, 1.75, 1.48, 0.07, PAINT), 0.03)]
    for wx in (1.3, -1.3):
        for wy in (0.78, -0.78):
            p.append(wheel(wx, wy, 0.31, 0.22))
    for sy in (0.6, -0.6):
        p.append(box(-2.0, sy, 0.78, 0.06, 0.34, 0.12, TAIL)); p.append(box(2.0, sy, 0.72, 0.06, 0.32, 0.12, HEAD))
    return finish("SM_Car_Hatchback", p, "Vehicles")
car()

def auto():
    p = [bevel(box(-0.2, 0, 0.28, 2.3, 1.30, 0.5, AUTO_G), 0.1), bevel(box(0.95, 0, 0.28, 0.55, 0.95, 1.05, AUTO_G), 0.12),
         box(1.0, 0, 1.33, 0.12, 0.9, 0.45, GLASS), bevel(box(-0.15, 0, 1.75, 2.35, 1.36, 0.16, AUTO_Y), 0.08),
         box(-1.15, 0, 0.75, 0.12, 1.2, 0.7, AUTO_K), box(1.24, 0, 1.0, 0.05, 0.18, 0.14, HEAD)]
    for px, py in ((1.0, 0.46), (1.0, -0.46), (-1.25, 0.62), (-1.25, -0.62)):
        p.append(box(px, py, 0.75, 0.05, 0.05, 1.0, AUTO_K))
    p.append(wheel(1.05, 0, 0.22, 0.14))
    for wy in (0.56, -0.56):
        p.append(wheel(-0.85, wy, 0.22, 0.14)); p.append(box(-1.36, wy, 0.55, 0.05, 0.12, 0.1, TAIL))
    return finish("SM_AutoRickshaw", p, "Vehicles")
auto()

def recentre(o, rot_z, scale=1.0):
    """Rotate/scale about the origin, then move so the base centre sits at the origin; bake it all in."""
    o.data.transform(Matrix.Rotation(rot_z, 4, 'Z') @ Matrix.Scale(scale, 4))
    pts = [v.co for v in o.data.vertices]
    mn = Vector([min(p[i] for p in pts) for i in range(3)]); mx = Vector([max(p[i] for p in pts) for i in range(3)])
    o.data.transform(Matrix.Translation((-(mn.x + mx.x) / 2, -(mn.y + mx.y) / 2, -mn.z)))
    o.location = (0, 0, 0); o.rotation_euler = (0, 0, 0); o.scale = (1, 1, 1)

def imported_vehicle(path, name, keep, rot_z, length=None, fix=None, max_tris=None):
    with bpy.data.libraries.load(path, link=False) as (src, dst):
        dst.objects = [n for n in src.objects]
        dst.images = [n for n in src.images]      # the bus's textures aren't referenced by any material, so load them explicitly
    objs = [o for o in dst.objects if o]
    for o in objs:
        s.collection.objects.link(o)
    bpy.context.view_layer.update()
    meshes = [o for o in objs if o.type == 'MESH' and keep(o)]
    if fix:
        fix(meshes)
    # bake world transforms + modifiers into standalone meshes, then join
    dg = bpy.context.evaluated_depsgraph_get()
    baked = []
    for o in meshes:
        me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
        me.transform(o.matrix_world)
        b = bpy.data.objects.new(o.name + "_b", me); s.collection.objects.link(b); baked.append(b)
    for o in objs:
        bpy.data.objects.remove(o, do_unlink=True)
    o = join(baked, name)
    tris = sum(len(p.vertices) - 2 for p in o.data.polygons)
    if max_tris and tris > max_tris:             # game budget: collapse-decimate, keeping UVs
        dm = o.modifiers.new("Budget", 'DECIMATE'); dm.ratio = max_tris / tris; dm.use_collapse_triangulate = True
        select_only([o])
        with bpy.context.temp_override(active_object=o, object=o, selected_objects=[o], selected_editable_objects=[o]):
            bpy.ops.object.modifier_apply(modifier=dm.name)
    k = 1.0
    if length:
        pts = [v.co for v in o.data.vertices]
        ext = max(max(p[i] for p in pts) - min(p[i] for p in pts) for i in (0, 1))
        k = length / ext
    recentre(o, rot_z, k)
    coll_objs = [o]
    return finish_existing(name, o)

def finish_existing(name, o):
    coll = bpy.data.collections.new(name); s.collection.children.link(coll)
    for c in list(o.users_collection):
        c.objects.unlink(o)
    coll.objects.link(o)
    pts = [v.co for v in o.data.vertices]
    mn = Vector([min(p[i] for p in pts) for i in range(3)]); mx = Vector([max(p[i] for p in pts) for i in range(3)])
    bpy.ops.mesh.primitive_cube_add(size=1, location=((mn + mx) / 2))
    u = bpy.context.active_object; u.scale = (mx - mn); bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    u.name = f"UCX_{name}_00"; u.data.name = u.name; u.display_type = 'WIRE'; u.hide_render = True
    for c in list(u.users_collection):
        c.objects.unlink(u)
    coll.objects.link(u)
    ASSETS[name] = (o, [u], "Vehicles")
    print("GAME asset", name, "tris", sum(len(p.vertices) - 2 for p in o.data.polygons), "size", tuple(round(v, 2) for v in (mx - mn)))
    return o

def bus_fix(meshes):
    mats = {m for o in meshes for m in o.data.materials if m}
    def bsdf(m):
        return next((n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None) if m.node_tree else None
    for m in mats:
        outs = [n for n in m.node_tree.nodes if n.type == 'OUTPUT_MATERIAL'] if m.node_tree else []
        if len(outs) > 1:
            for o2 in outs:
                if o2.target == 'CYCLES': m.node_tree.nodes.remove(o2)
            for o2 in m.node_tree.nodes:
                if o2.type == 'OUTPUT_MATERIAL': o2.target = 'ALL'; o2.is_active_output = True
    by = {m.name.split(".")[0]: m for m in mats}
    for mn_, im in {"Wheels": "Wheels", "Sides": "Sides", "Roof_In": "Ceiling", "Rubba": "Rubba", "Rubba_Outside": "Rubba",
                    "Misc": "Misc", "Floor": "Floor", "Steps": "stair.jpg", "Seat_Gray": "Seat_Gray", "Net": "net.png",
                    "Poster": "Poster", "Metal": "metal.png"}.items():
        m = by.get(mn_); img = bpy.data.images.get(im)
        if m and img and bsdf(m):
            if img.packed_file:                      # FBX needs files on disk to embed
                img.filepath_raw = os.path.join(TEX, f"T_Bus_{mn_}.png"); img.file_format = 'PNG'; img.save()
            t = m.node_tree.nodes.new("ShaderNodeTexImage"); t.image = img
            m.node_tree.links.new(t.outputs["Color"], bsdf(m).inputs["Base Color"])
    def setp(n, **kw):
        m = by.get(n)
        if m and bsdf(m):
            for k, v in kw.items():
                bsdf(m).inputs[k].default_value = v
    setp("Glass", **{"Base Color": (0.2, 0.25, 0.28, 1), "Roughness": 0.03, "Alpha": 0.4})
    setp("Paint_White", **{"Base Color": (0.50, 0.020, 0.018, 1), "Roughness": 0.25})
    setp("Paint_Color", **{"Base Color": (0.28, 0.008, 0.008, 1), "Roughness": 0.25})
    setp("Roof_Out", **{"Base Color": (0.85, 0.85, 0.85, 1)})
    for m in mats:
        m.name = "M_Bus_" + m.name.split(".")[0]

def scooter_fix(meshes):
    for o in meshes:
        for m in o.data.materials:
            if not m or not m.node_tree: continue
            for n in m.node_tree.nodes:
                if n.type == 'TEX_IMAGE' and n.image and n.image.packed_file:
                    fn = os.path.join(TEX, "T_Scooter_" + n.image.name.split(".png")[0] + ".png")
                    if not os.path.exists(fn):
                        n.image.filepath_raw = fn; n.image.file_format = 'PNG'; n.image.save()
            if not m.name.startswith("M_"):
                m.name = "M_" + m.name

if BUS:
    try:
        imported_vehicle(BUS, "SM_Bus_AMTS_Red",
                         keep=lambda o: not o.hide_render and o.name not in ("Ground", "Plane.001") and not o.name.startswith(("Shape_", "PCube")),
                         rot_z=-math.pi / 2, fix=bus_fix)
    except Exception as ex:
        print("GAME bus failed:", ex)
if SCOOTER:
    try:
        imported_vehicle(SCOOTER, "SM_Scooter",
                         keep=lambda o: not o.hide_render and o.name != "ShadowCaster" and not o.name.startswith("Sphere"),
                         rot_z=math.pi / 2, length=1.85, fix=scooter_fix, max_tris=16000)
    except Exception as ex:
        print("GAME scooter failed:", ex)

# ======================================================================== extra helpers
for d in ("StreetLife", "OldCity"):
    os.makedirs(os.path.join(OUT, d), exist_ok=True)

def text_mesh(txt, size, m, loc, rot=(math.pi / 2, 0, 0), extrude=0.01):
    bpy.ops.object.text_add(location=loc, rotation=rot)
    t = bpy.context.active_object
    t.data.body = txt; t.data.size = size; t.data.align_x = 'CENTER'; t.data.align_y = 'CENTER'; t.data.extrude = extrude
    t.data.materials.append(m)
    return t

def sphere(cx, cy, cz, r, sc, m, seg=12, ring=8):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=ring, radius=r, location=(cx, cy, cz))
    o = bpy.context.active_object; o.scale = sc
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    o.data.materials.append(m)
    for p in o.data.polygons:
        p.use_smooth = True
    return o

def cone(cx, cy, z0, r1, r2, h, m, verts=8, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r1, radius2=r2, depth=h, location=(cx, cy, z0 + h / 2), rotation=rot)
    o = bpy.context.active_object; o.data.materials.append(m); return o

def prism_roof(cx, cy, z0, w, d, h, m):
    """Gable roof: ridge along X, width w (X) x depth d (Y), height h."""
    me = bpy.data.meshes.new("roof"); bm = bmesh.new()
    v = [bm.verts.new(p) for p in ((-w / 2, -d / 2, 0), (w / 2, -d / 2, 0), (w / 2, d / 2, 0), (-w / 2, d / 2, 0),
                                    (-w / 2, 0, h), (w / 2, 0, h))]
    for f in ((0, 1, 5, 4), (2, 3, 4, 5), (3, 0, 4), (1, 2, 5), (3, 2, 1, 0)):
        bm.faces.new([v[i] for i in f])
    bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new("roof", me); s.collection.objects.link(o); o.location = (cx, cy, z0)
    me.materials.append(m)
    bpy.context.view_layer.objects.active = o
    return o

def poster_texture(name, seed):
    r = random.Random(seed); W, H = 256, 128
    arr = np.empty((H, W, 4), np.float32); arr[..., 3] = 1
    c1 = np.array([r.random(), r.random(), r.random()]) * 0.8 + 0.1; c2 = 1 - c1 * 0.7
    arr[..., :3] = c1
    arr[: H // 3, :, :3] = c2
    yy, xx = np.mgrid[0:H, 0:W]
    cx, cy, rad = r.randint(60, 200), r.randint(40, 90), r.randint(25, 45)
    arr[(xx - cx) ** 2 + (yy - cy) ** 2 < rad ** 2, :3] = (1.0, 0.85, 0.2)
    arr[:4, :, :3] = 0.05; arr[-4:, :, :3] = 0.05; arr[:, :4, :3] = 0.05; arr[:, -4:, :3] = 0.05
    return save_image(name, arr)

def carved_wood_texture(name):
    """Dark teak with a lattice and rosettes, for pol balconies (jharokha panels)."""
    W = H = 256
    arr = np.empty((H, W, 4), np.float32); arr[..., 3] = 1
    yy, xx = np.mgrid[0:H, 0:W]
    grain = 0.03 * np.sin(yy * 0.35 + 3 * np.sin(xx * 0.05))
    arr[..., 0] = 0.30 + grain; arr[..., 1] = 0.17 + grain * 0.7; arr[..., 2] = 0.08 + grain * 0.4
    cell = 64
    lx, ly = xx % cell, yy % cell
    lattice = (np.abs(lx - ly) < 3) | (np.abs(lx + ly - cell) < 3) | (lx < 4) | (ly < 4)
    arr[lattice, :3] *= 0.45
    d = (lx - cell / 2) ** 2 + (ly - cell / 2) ** 2
    ring = (d > 9 ** 2) & (d < 13 ** 2)
    arr[ring, :3] = arr[ring, :3] * 0.5
    arr[d < 5 ** 2, :3] = (0.50, 0.32, 0.12)
    return save_image(name, arr)

def stone_texture(name, seed=3):
    r = random.Random(seed); W = H = 256
    arr = np.empty((H, W, 4), np.float32); arr[..., 3] = 1; arr[..., :3] = 0.22
    y = 0
    while y < H:
        h = r.randint(28, 48); x = r.randint(-30, 0)
        while x < W:
            w = r.randint(40, 80); g = r.uniform(0.38, 0.52)
            arr[y + 2:min(H, y + h - 2), max(0, x + 2):min(W, x + w - 2), :3] = (g, g * 0.95, g * 0.85)
            x += w
        y += h
    return save_image(name, arr)

def canopy_texture(name, c1, c2):
    return stripes_texture(name, c1, c2, w=64, h=8)

def legs(parts, xs, ys, z_top, r, m):
    for x in xs:
        for y in ys:
            parts.append(cyl(x, y, 0, r, z_top, m, 8))

# ---- materials for the new pieces
M["wood"] = flat("Wood_Plain", (0.30, 0.18, 0.09), 0.7)
M["steel"] = flat("Steel", (0.55, 0.56, 0.58), 0.3, 1.0)
M["canopy"] = textured("Canopy_RedWhite", canopy_texture("Canopy_RedWhite", (0.75, 0.08, 0.06), (0.9, 0.88, 0.82)), rough=0.8)
M["glassbox"] = flat("CartGlass", (0.6, 0.7, 0.72), 0.05, 0.0, alpha=0.35)
M["veg_red"] = flat("Veg_Tomato", (0.6, 0.04, 0.02), 0.4)
M["veg_green"] = flat("Veg_Green", (0.10, 0.35, 0.05), 0.5)
M["veg_orange"] = flat("Veg_Orange", (0.85, 0.38, 0.02), 0.5)
M["cow"] = flat("Cow_White", (0.70, 0.67, 0.60), 0.8)
M["horn"] = flat("Horn", (0.25, 0.20, 0.15), 0.6)
M["dog"] = flat("Dog_Brown", (0.42, 0.26, 0.12), 0.8)
M["sign_text"] = flat("SignText_White", (0.95, 0.95, 0.95), 0.5, emit=(1, 1, 1), strength=2)
M["dark_text"] = flat("Text_Dark", (0.03, 0.03, 0.03), 0.5)
M["busstop_red"] = flat("BusStop_Red", (0.55, 0.05, 0.04), 0.4)
M["concrete"] = flat("Concrete_Pole", (0.55, 0.54, 0.51), 0.9)
M["insulator"] = flat("Insulator", (0.75, 0.72, 0.65), 0.3)
M["wire"] = flat("Wire_Black", (0.01, 0.01, 0.01), 0.5)
M["transformer"] = flat("Transformer_Grey", (0.32, 0.35, 0.33), 0.5, 0.5)
M["truck_orange"] = flat("Truck_Orange", (0.85, 0.35, 0.03), 0.35)
M["truck_yellow"] = flat("Truck_Yellow", (0.9, 0.7, 0.05), 0.35)
M["tarp"] = flat("Truck_Tarp", (0.10, 0.25, 0.45), 0.8)
M["tempo_white"] = flat("Tempo_White", (0.78, 0.78, 0.75), 0.3)
M["brt_body"] = flat("BRT_White", (0.85, 0.86, 0.86), 0.3)
M["brt_stripe"] = flat("BRT_Blue", (0.02, 0.22, 0.55), 0.3)
M["platform"] = flat("Station_Platform", (0.45, 0.44, 0.42), 0.8)
M["station_roof"] = flat("Station_Roof", (0.70, 0.72, 0.74), 0.4, 0.6)
M["hump"] = textured("SpeedBreaker_Stripes", stripes_texture("SpeedBreaker_Stripes", (0.02, 0.02, 0.02), (0.95, 0.95, 0.9)), rough=0.6)
M["barricade"] = textured("Barricade_YellowBlack", stripes_texture("Barricade_YellowBlack", (0.9, 0.7, 0.03), (0.02, 0.02, 0.02)), rough=0.5, metal=0.3)
M["manhole"] = flat("Manhole_Iron", (0.12, 0.12, 0.12), 0.6, 0.8)
M["carved"] = textured("CarvedWood_Teak", carved_wood_texture("CarvedWood_Teak"), rough=0.75)
M["stone"] = textured("Pol_StonePaving", stone_texture("Pol_StonePaving"), rough=0.85)
M["tiles"] = textured("Roof_ClayTiles", stripes_texture("Roof_ClayTiles", (0.45, 0.16, 0.08), (0.36, 0.12, 0.06), w=8, h=8, vertical=True), rough=0.8)
M["sandstone"] = flat("Sandstone", (0.66, 0.50, 0.33), 0.85)
M["temple_white"] = flat("Temple_White", (0.85, 0.83, 0.78), 0.7)
M["saffron"] = flat("Flag_Saffron", (0.95, 0.40, 0.03), 0.6)
M["chab_green"] = flat("Chabutro_Green", (0.10, 0.40, 0.25), 0.6)
POL_WALLS = [flat(f"PolWall_{n}", c, 0.85) for n, c in (("Indigo", (0.20, 0.28, 0.55)), ("Ochre", (0.72, 0.50, 0.16)),
                                                       ("Pink", (0.75, 0.45, 0.48)), ("Lime", (0.78, 0.82, 0.55)))]
POSTERS = [textured(f"Hoarding_Poster_{i}", poster_texture(f"Hoarding_Poster_{i}", 300 + i), rough=0.5) for i in range(3)]

# ======================================================================== street life
def chai_stall():
    p = [box(0, 0, 0, 2.2, 1.3, 1.0, M["wood"]), box(0, 0.6, 1.0, 2.2, 0.1, 1.2, M["wood"]),
         box(0, -0.2, 1.0, 2.0, 0.6, 0.04, M["steel"])]
    for x in (-1.05, 1.05):
        for y in (-0.6, 0.6):
            p.append(box(x, y, 1.0, 0.06, 0.06, 1.3, M["wood"]))
    c = box(0, -0.15, 2.3, 2.6, 1.9, 0.06, M["canopy"]); uv_world(c, 1.0, 1.0); p.append(c)
    p.append(cyl(-0.5, -0.2, 1.04, 0.13, 0.25, M["steel"], 12))                       # kettle
    p.append(cyl(-0.15, -0.2, 1.04, 0.18, 0.12, M["steel"], 12))                      # pan on stove
    for k in range(5):
        p.append(cyl(0.25 + k * 0.12, -0.3, 1.04, 0.03, 0.08, M["glassbox"], 8))     # cutting-chai glasses
    p.append(box(0, -0.66, 2.36, 1.6, 0.05, 0.4, M["busstop_red"]))
    p.append(text_mesh("CHAI", 0.28, M["sign_text"], (0, -0.7, 2.56)))
    for x in (-0.6, 0.6):
        p.append(cyl(x, -1.3, 0, 0.18, 0.45, M["wood"], 10))                           # stools
    return finish("SM_ChaiStall", p, "StreetLife")
chai_stall()

def pani_puri_cart():
    p = [box(0, 0, 0.75, 1.8, 0.9, 0.08, M["wood"]), box(0.2, 0, 0.83, 1.0, 0.75, 0.55, M["glassbox"]),
         box(0.2, 0, 1.38, 1.05, 0.8, 0.04, M["steel"]), cyl(-0.55, 0, 0.83, 0.25, 0.35, M["steel"], 16)]
    for y in (0.5, -0.5):
        bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=0.38, depth=0.06, location=(0.0, y, 0.38), rotation=(math.pi / 2, 0, 0))
        o = bpy.context.active_object; o.data.materials.append(M["black"]); p.append(o)
    p.append(box(-0.85, 0, 0.0, 0.06, 0.06, 0.8, M["wood"]))
    p.append(box(-1.0, 0, 0.8, 0.5, 0.06, 0.06, M["wood"]))                            # handle
    for i in range(14):
        p.append(sphere(0.2 + (i % 7 - 3) * 0.12, -0.15 + (i // 7) * 0.3, 0.92, 0.05, (1, 1, 1), M["veg_orange"], 8, 6))
    return finish("SM_PaniPuriCart", p, "StreetLife")
pani_puri_cart()

def veg_thela():
    p = [box(0, 0, 0.7, 2.2, 1.1, 0.08, M["wood"])]
    for y in (0.6, -0.6):
        bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=0.34, depth=0.06, location=(-0.4, y, 0.34), rotation=(math.pi / 2, 0, 0))
        o = bpy.context.active_object; o.data.materials.append(M["black"]); p.append(o)
    p.append(cyl(0.9, 0, 0, 0.04, 0.7, M["wood"], 8))
    for k, m in enumerate((M["veg_red"], M["veg_green"], M["veg_orange"])):
        x0 = -0.7 + k * 0.7
        for i in range(10):
            p.append(sphere(x0 + rnd.uniform(-0.25, 0.25), rnd.uniform(-0.4, 0.4), 0.82 + rnd.uniform(0, 0.12),
                            rnd.uniform(0.06, 0.1), (1, 1, 0.85), m, 8, 6))
    return finish("SM_VegetableThela", p, "StreetLife")
veg_thela()

def cow():
    p = [sphere(0, 0, 1.05, 0.5, (1.9, 0.82, 0.9), M["cow"], 14, 10),                   # body (front = +X)
         sphere(0.62, 0, 1.42, 0.22, (1.0, 1.1, 1.0), M["cow"]),                           # hump
         sphere(1.02, 0, 1.18, 0.2, (1.4, 1.0, 1.0), M["cow"]),                            # neck
         sphere(1.32, 0, 1.12, 0.17, (1.6, 0.95, 1.1), M["cow"])]                          # head
    for y in (0.1, -0.1):
        p.append(cone(1.28, y, 1.28, 0.04, 0.01, 0.25, M["horn"], 6, rot=(math.copysign(0.5, y), -0.3, 0)))
        p.append(sphere(1.2, y * 1.9, 1.2, 0.07, (1, 0.5, 0.3), M["cow"], 8, 6))       # ears
    for x in (0.55, -0.6):
        for y in (0.22, -0.22):
            p.append(cyl(x, y, 0, 0.065, 0.85, M["cow"], 8))
    p.append(cyl(-0.98, 0, 0.45, 0.025, 0.65, M["cow"], 6))                               # tail
    return finish("SM_Cow_Zebu", p, "StreetLife")
cow()

def dog():
    p = [sphere(0, 0, 0.45, 0.2, (1.7, 0.75, 0.8), M["dog"], 12, 8), sphere(0.42, 0, 0.6, 0.11, (1.4, 0.9, 0.9), M["dog"])]
    for y in (0.05, -0.05):
        p.append(cone(0.42, y, 0.68, 0.035, 0.005, 0.09, M["dog"], 6))
    for x in (0.22, -0.22):
        for y in (0.09, -0.09):
            p.append(cyl(x, y, 0, 0.03, 0.4, M["dog"], 6))
    p.append(cyl(-0.38, 0, 0.45, 0.02, 0.25, M["dog"], 6, rot=(0, 0.9, 0)))
    return finish("SM_Dog_Indie", p, "StreetLife")
dog()

def bus_stop():
    p = [box(0, 0, 0, 6.0, 2.0, 0.15, M["concrete"]), box(0, 0.8, 0.15, 6.0, 0.08, 2.2, M["glassbox"]),
         box(0, 0.2, 2.6, 6.6, 2.4, 0.12, M["busstop_red"]), box(0, 0.5, 0.15, 4.0, 0.5, 0.45, M["steel"])]
    for x in (-2.9, 2.9):
        for y in (0.8, -0.8):
            p.append(cyl(x, y, 0.15, 0.06, 2.45, M["steel"], 10))
    p.append(box(0, -1.0, 2.25, 4.0, 0.08, 0.35, M["busstop_red"]))
    p.append(text_mesh("BUS STOP", 0.22, M["sign_text"], (0, -1.05, 2.42)))
    return finish("SM_BusStopShelter", p, "StreetLife", collision=[(0, 0, 0, 6.0, 2.0, 2.72)])
bus_stop()

def hoarding(i):
    p = [cyl(0, 0, 0, 0.18, 7.0, M["steel"], 12), box(0, 0, 7.0, 8.0, 0.2, 4.0, M["steel"])]
    face = box(0, -0.12, 7.1, 7.8, 0.04, 3.8, POSTERS[i])
    me = face.data; bm = bmesh.new(); bm.from_mesh(me); uvl = bm.loops.layers.uv.verify()
    for f in bm.faces:
        for l in f.loops:
            c = l.vert.co; l[uvl].uv = ((c.x + 3.9) / 7.8, (c.z - 7.1) / 3.8)
    bm.to_mesh(me); bm.free(); p.append(face)
    p.append(box(0, -0.6, 6.9, 7.0, 1.0, 0.05, M["steel"]))                              # catwalk
    return finish(f"SM_Hoarding_Billboard_{i + 1}", p, "StreetLife", collision=[(0, 0, 0, 0.4, 0.4, 7.0), (0, 0, 7.0, 8.0, 0.3, 4.0)])
for i in range(3):
    hoarding(i)

def electric_pole():
    p = [cone(0, 0, 0, 0.16, 0.10, 9.0, M["concrete"], 4), box(0, 0, 8.2, 0.12, 2.2, 0.14, M["concrete"])]
    for y in (-0.9, 0, 0.9):
        p.append(cyl(0, y, 8.34, 0.05, 0.22, M["insulator"], 8))
    p.append(box(0.35, 0, 5.2, 0.55, 0.8, 1.0, M["transformer"]))
    for k in range(3):
        p.append(cyl(0.35, -0.25 + k * 0.25, 6.2, 0.04, 0.25, M["insulator"], 8))
    return finish("SM_ElectricPole_Transformer", p, "StreetLife", collision=[(0, 0, 0, 0.35, 0.35, 9.0)])
electric_pole()

# ======================================================================== more traffic
def car_variant(name, paint):
    p = [bevel(box(0, 0, 0.30, 4.0, 1.72, 0.62, paint), 0.12), bevel(box(-0.25, 0, 0.92, 2.15, 1.56, 0.55, GLASS), 0.12),
         bevel(box(-0.35, 0, 1.43, 1.75, 1.48, 0.07, paint), 0.03)]
    for wx in (1.3, -1.3):
        for wy in (0.78, -0.78):
            p.append(wheel(wx, wy, 0.31, 0.22))
    for sy in (0.6, -0.6):
        p.append(box(-2.0, sy, 0.78, 0.06, 0.34, 0.12, TAIL)); p.append(box(2.0, sy, 0.72, 0.06, 0.32, 0.12, HEAD))
    return finish(name, p, "Vehicles")
for n, c, rgh, mt in (("Red", (0.45, 0.03, 0.03), 0.25, 0.1), ("Silver", (0.45, 0.46, 0.48), 0.25, 0.8),
                      ("Blue", (0.03, 0.08, 0.25), 0.25, 0.3), ("Black", (0.02, 0.02, 0.025), 0.2, 0.4)):
    car_variant(f"SM_Car_Hatchback_{n}", flat(f"CarPaint_{n}", c, rgh, mt))

def auto_variant(name, body, top):
    p = [bevel(box(-0.2, 0, 0.28, 2.3, 1.30, 0.5, body), 0.1), bevel(box(0.95, 0, 0.28, 0.55, 0.95, 1.05, body), 0.12),
         box(1.0, 0, 1.33, 0.12, 0.9, 0.45, GLASS), bevel(box(-0.15, 0, 1.75, 2.35, 1.36, 0.16, top), 0.08),
         box(-1.15, 0, 0.75, 0.12, 1.2, 0.7, AUTO_K), box(1.24, 0, 1.0, 0.05, 0.18, 0.14, HEAD)]
    for px, py in ((1.0, 0.46), (1.0, -0.46), (-1.25, 0.62), (-1.25, -0.62)):
        p.append(box(px, py, 0.75, 0.05, 0.05, 1.0, AUTO_K))
    p.append(wheel(1.05, 0, 0.22, 0.14))
    for wy in (0.56, -0.56):
        p.append(wheel(-0.85, wy, 0.22, 0.14)); p.append(box(-1.36, wy, 0.55, 0.05, 0.12, 0.1, TAIL))
    return finish(name, p, "Vehicles")
auto_variant("SM_AutoRickshaw_BlackYellow", AUTO_K, AUTO_Y)

def motorcycle():
    p = []
    for x in (0.68, -0.62):
        bpy.ops.mesh.primitive_torus_add(major_radius=0.27, minor_radius=0.06, major_segments=20, minor_segments=8,
                                         location=(x, 0, 0.33), rotation=(math.pi / 2, 0, 0))
        o = bpy.context.active_object; o.data.materials.append(TYRE); p.append(o)
        p.append(cyl(x, 0, 0.33 - 0.03, 0.12, 0.06, M["steel"], 12, rot=(math.pi / 2, 0, 0)))
    p += [box(0, 0, 0.42, 1.0, 0.12, 0.12, M["black"], rot=0), sphere(0.2, 0, 0.82, 0.22, (1.3, 0.75, 0.6), PAINT),
          box(-0.35, 0, 0.8, 0.7, 0.28, 0.1, AUTO_K), box(-0.1, 0, 0.42, 0.45, 0.3, 0.32, M["steel"]),
          cyl(0.62, 0, 0.4, 0.03, 0.65, M["steel"], 8, rot=(0, -0.35, 0)), box(0.55, 0, 1.05, 0.06, 0.7, 0.04, M["black"]),
          sphere(0.72, 0, 0.95, 0.08, (1, 1, 1), HEAD, 10, 8), box(-0.85, 0, 0.75, 0.05, 0.14, 0.06, TAIL),
          cyl(-0.45, 0.2, 0.32, 0.04, 0.55, M["steel"], 8, rot=(0, math.pi / 2, 0))]
    return finish("SM_Motorcycle", p, "Vehicles")
motorcycle()

def tempo():
    p = [bevel(box(1.55, 0, 0.45, 1.3, 1.6, 1.4, M["tempo_white"]), 0.1), box(2.2, 0, 1.2, 0.05, 1.4, 0.55, GLASS),
         box(-0.4, 0, 0.55, 2.7, 1.7, 0.1, M["tempo_white"])]
    for y in (0.85, -0.85):
        p.append(box(-0.4, y, 0.65, 2.7, 0.06, 0.45, M["tempo_white"]))
    p.append(box(-1.75, 0, 0.65, 0.06, 1.7, 0.45, M["tempo_white"]))
    for x in (1.5, -0.9):
        for y in (0.72, -0.72):
            p.append(wheel(x, y, 0.3, 0.2))
    for sy in (0.65, -0.65):
        p.append(box(-1.8, sy, 0.6, 0.05, 0.18, 0.12, TAIL)); p.append(box(2.21, sy, 0.75, 0.05, 0.25, 0.12, HEAD))
    for i in range(6):
        p.append(box(-1.1 + (i % 3) * 0.6, -0.4 + (i // 3) * 0.8, 0.65, 0.5, 0.6, 0.4, M["wood"]))   # cargo crates
    return finish("SM_Tempo_ChhotaHathi", p, "Vehicles")
tempo()

def truck():
    p = [bevel(box(2.9, 0, 0.8, 1.7, 2.4, 2.0, M["truck_orange"]), 0.12), box(3.76, 0, 1.85, 0.05, 2.1, 0.8, GLASS),
         box(3.78, 0, 2.7, 0.08, 2.4, 0.35, M["truck_yellow"]), box(-1.0, 0, 0.9, 6.2, 2.4, 0.2, M["truck_yellow"])]
    for y in (1.18, -1.18):
        p.append(box(-1.0, y, 1.1, 6.2, 0.06, 1.0, M["truck_orange"]))
    p.append(box(-4.08, 0, 1.1, 0.08, 2.4, 1.0, M["truck_yellow"]))
    bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=1.25, depth=6.0, location=(-1.0, 0, 2.1), rotation=(0, math.pi / 2, 0))
    t = bpy.context.active_object; t.scale = (1, 1, 0.6); bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    t.data.materials.append(M["tarp"]); p.append(t)
    for x in (2.9, -1.6, -2.9):
        for y in (1.0, -1.0):
            p.append(wheel(x, y, 0.5, 0.32))
    for sy in (0.9, -0.9):
        p.append(box(-4.13, sy, 1.0, 0.05, 0.25, 0.15, TAIL)); p.append(box(3.77, sy, 1.1, 0.05, 0.3, 0.18, HEAD))
    p.append(text_mesh("HORN OK PLEASE", 0.28, M["dark_text"], (-4.14, 0, 1.55), rot=(math.pi / 2, 0, -math.pi / 2)))
    return finish("SM_Truck_Decorated", p, "Vehicles")
truck()

def brt_bus():
    L = 12.0
    p = [bevel(box(0, 0, 0.35, L, 2.55, 2.9, M["brt_body"]), 0.15), box(0, 0, 1.45, L - 0.4, 2.57, 1.1, GLASS),
         box(0, 0, 0.55, L - 0.2, 2.58, 0.35, M["brt_stripe"]), box(L / 2 + 0.01, 0, 1.2, 0.04, 2.3, 1.6, GLASS)]
    for x in (3.0, -2.0):                                     # doors on the right (median-station side)
        p.append(box(x, -1.29, 0.4, 1.3, 0.04, 2.2, GLASS))
    for x in (4.1, -3.6):
        for y in (1.15, -1.15):
            p.append(wheel(x, y, 0.5, 0.3))
    for sy in (0.95, -0.95):
        p.append(box(-L / 2 - 0.02, sy, 0.9, 0.05, 0.25, 0.35, TAIL)); p.append(box(L / 2 + 0.02, sy, 0.75, 0.05, 0.3, 0.2, HEAD))
    return finish("SM_Bus_BRT_Generic", p, "Vehicles")
brt_bus()

def brt_station():
    L, W = 30.0, 3.2
    p = [box(0, 0, 0, L, W, 0.9, M["platform"]), box(-L / 2 - 3, 0, 0, 6, W, 0.9, M["platform"]),
         box(0, 0, 3.6, L + 1, W + 0.8, 0.15, M["station_roof"])]
    for x in range(-14, 16, 4):
        for y in (W / 2 - 0.1, -W / 2 + 0.1):
            p.append(cyl(x, y, 0.9, 0.08, 2.7, M["steel"], 10))
    for x in range(-12, 14, 4):
        p.append(box(x, W / 2 - 0.05, 0.9, 3.2, 0.04, 2.2, M["glassbox"]))
    for x in (-8, 0, 8):
        p.append(box(x, -W / 2 + 0.05, 0.9, 1.6, 0.06, 2.3, M["steel"]))              # door frames on the bus side
    return finish("SM_BRT_MedianStation", p, "StreetLife", collision=[(0, 0, 0, L, W, 0.9), (0, 0, 3.6, L + 1, W + 0.8, 0.15)])
brt_station()

# ======================================================================== road extras
def speed_breaker():
    """12 cm hump, 1.8 m long (X), spanning one carriageway (Y = CW). Smooth cosine profile, flat base."""
    n = 16; half = 0.9; hgt = 0.12
    prof = [(-half + 2 * half * i / n, hgt * math.cos(math.pi * (i / n - 0.5)) ** 2) for i in range(n + 1)]
    me = bpy.data.meshes.new("hump"); bm = bmesh.new()
    rows = []
    for y in (-CW / 2, CW / 2):
        rows.append([bm.verts.new((x, y, z)) for x, z in prof])
    for i in range(n):                                     # top surface
        bm.faces.new((rows[0][i], rows[0][i + 1], rows[1][i + 1], rows[1][i]))
    bm.faces.new(rows[1][::-1]); bm.faces.new(rows[0])     # end caps
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new("hump", me); s.collection.objects.link(o); me.materials.append(M["hump"])
    for p in me.polygons:
        p.use_smooth = True
    bpy.context.view_layer.update(); uv_world(o, 0.6, 0.6)
    return finish("SM_SpeedBreaker_LaneWidth", [o], "Road")
speed_breaker()

def barricade():
    p = [box(0, 0, 0.9, 2.2, 0.06, 0.25, M["barricade"]), box(0, 0, 0.45, 2.2, 0.06, 0.2, M["barricade"])]
    for x in (-1.0, 1.0):
        p.append(box(x, 0, 0, 0.06, 0.06, 1.15, M["steel"])); p.append(box(x, 0, 0, 0.06, 0.6, 0.05, M["steel"]))
    for o in p[:2]:
        uv_world(o, 0.8, 0.8)
    return finish("SM_Barricade_Police", p, "Road")
barricade()

def manhole():
    p = [cyl(0, 0, 0, 0.35, 0.02, M["manhole"], 24), cyl(0, 0, 0, 0.42, 0.012, M["concrete"], 24)]
    for k in range(4):
        p.append(box(0, -0.2 + k * 0.13, 0.02, 0.5, 0.03, 0.006, M["black"]))
    return finish("SM_ManholeCover", p, "Road")
manhole()

# ======================================================================== old city (pol) kit
def pol_house(name, w, floors, wall, tiled_roof, seed):
    rr = random.Random(seed); d = 10.0; fh = 3.0; yf = -d / 2
    p = [box(0, 0, 0, w, d, floors * fh, wall), box(0, yf - 0.6, 0, w, 1.2, 0.5, M["sandstone"])]     # house + otla (plinth)
    p.append(box(0, yf - 1.3, 0, 1.2, 0.3, 0.25, M["sandstone"]))                                   # step
    p.append(box(-w * 0.18, yf - 0.03, 0.5, 1.1, 0.06, 2.1, M["carved"]))                           # carved door
    p.append(box(w * 0.22, yf - 0.03, 1.0, 0.9, 0.06, 1.1, M["wood"]))                              # window shutter
    for f in range(1, floors):
        z = f * fh
        # jharokha: projecting carved wooden balcony on brackets, with posts and a small eave
        p.append(box(0, yf - 0.55, z - 0.05, w * 0.82, 1.1, 0.12, M["wood"]))
        for bx in (-w * 0.35, 0, w * 0.35):
            br = box(bx, yf - 0.3, z - 0.55, 0.12, 0.6, 0.5, M["carved"]); p.append(br)
        panel = box(0, yf - 1.08, z + 0.07, w * 0.82, 0.06, 0.85, M["carved"]); uv_world(panel, 1.2, 1.2); p.append(panel)
        for bx in (-w * 0.39, -w * 0.13, w * 0.13, w * 0.39):
            p.append(cyl(bx, yf - 1.0, z + 0.07, 0.05, 2.2, M["wood"], 8))
        p.append(box(0, yf - 0.65, z + 2.27, w * 0.9, 1.4, 0.08, M["tiles"]))
        p.append(box(0, yf - 0.03, z + 0.4, w * 0.5, 0.05, 1.7, M["carved"]))                      # balcony door
    top = floors * fh
    if tiled_roof:
        r = prism_roof(0, 0, top, w + 0.4, d + 0.4, 1.8, M["tiles"]); uv_world(r, 0.5, 0.5); p.append(r)
    else:
        p.append(box(0, 0, top, w + 0.1, d + 0.1, 0.8, wall))
        p.append(cyl(rr.uniform(-w / 4, w / 4), 2, top, 0.6, 1.5, M["tank"], 16))
    return finish(name, p, "OldCity", collision=[(0, -0.6, 0, w, d + 1.2, top + (1.8 if tiled_roof else 0.8))])

POL_HOUSES = [("SM_PolHouse_A_Indigo_3F", 5.0, 3, POL_WALLS[0], True, 1),
              ("SM_PolHouse_B_Ochre_2F", 4.5, 2, POL_WALLS[1], True, 2),
              ("SM_PolHouse_C_Pink_3F", 5.5, 3, POL_WALLS[2], False, 3)]
for args in POL_HOUSES:
    pol_house(*args)

def pol_gate():
    w, d, h = 7.0, 3.0, 6.5
    body = box(0, 0, 0, w, d, h, M["sandstone"])
    bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=1.6, depth=d + 1, location=(0, 0, 2.6), rotation=(math.pi / 2, 0, 0))
    cutc = bpy.context.active_object
    cutb = box(0, 0, -0.1, 3.2, d + 1, 2.7, M["sandstone"])
    for c in (cutc, cutb):
        bo = body.modifiers.new("Arch", 'BOOLEAN'); bo.operation = 'DIFFERENCE'; bo.object = c; bo.solver = 'EXACT'
    select_only([body])
    with bpy.context.temp_override(active_object=body, object=body, selected_objects=[body], selected_editable_objects=[body]):
        for mname in [m.name for m in body.modifiers]:
            bpy.ops.object.modifier_apply(modifier=mname)
    bpy.data.objects.remove(cutc, do_unlink=True); bpy.data.objects.remove(cutb, do_unlink=True)
    p = [body, box(0, 0, h, w + 0.4, d + 0.4, 0.3, M["sandstone"]), box(0, -d / 2 - 0.03, 4.6, 3.0, 0.06, 1.2, M["carved"]),
         prism_roof(0, 0, h + 0.3, w + 0.6, d + 0.6, 1.4, M["tiles"])]
    for x in (-w / 2 + 0.4, w / 2 - 0.4):
        p.append(cone(x, -d / 2 - 0.2, h + 0.3, 0.25, 0.05, 1.0, M["sandstone"], 8))
    return finish("SM_PolGate_Darwaja", p, "OldCity",
                  collision=[(-w / 2 + 1.9, 0, 0, 3.8 - 2.0, d, h), (w / 2 - 1.9, 0, 0, 3.8 - 2.0, d, h), (0, 0, 4.2, w, d, h - 4.2 + 1.7)])
pol_gate()

def chabutro():
    p = [cyl(0, 0, 0, 0.9, 0.5, M["sandstone"], 8), cyl(0, 0, 0.5, 0.25, 3.5, M["chab_green"], 8),
         cyl(0, 0, 4.0, 1.1, 0.15, M["chab_green"], 8), cyl(0, 0, 4.15, 1.0, 0.25, M["temple_white"], 8)]
    for k in range(8):
        a = k * math.pi / 4
        p.append(cyl(0.85 * math.cos(a), 0.85 * math.sin(a), 4.4, 0.04, 1.0, M["chab_green"], 6))
    bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=8, radius=1.15, location=(0, 0, 5.4))
    dome = bpy.context.active_object; dome.scale = (1, 1, 0.55)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    bm = bmesh.new(); bm.from_mesh(dome.data)
    bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, 0), plane_no=(0, 0, 1), clear_inner=True)
    bm.to_mesh(dome.data); bm.free(); dome.data.materials.append(M["chab_green"]); p.append(dome)
    p.append(cone(0, 0, 6.0, 0.12, 0.01, 0.6, M["saffron"], 8))
    return finish("SM_Chabutro_BirdFeeder", p, "OldCity", collision=[(0, 0, 0, 1.8, 1.8, 0.5), (0, 0, 0.5, 0.5, 0.5, 3.5)])
chabutro()

def temple():
    p = [box(0, 0, 0, 4.0, 4.0, 0.7, M["sandstone"]), box(0, -2.3, 0, 1.6, 0.6, 0.35, M["sandstone"]),
         box(0, 0, 0.7, 2.6, 2.6, 2.4, M["temple_white"]), box(0, -1.32, 0.7, 1.0, 0.06, 1.8, M["carved"])]
    z = 3.1
    for k, (r, h) in enumerate(((1.6, 0.9), (1.25, 0.9), (0.9, 0.9))):
        p.append(cone(0, 0, z, r, r * 0.8, h, M["temple_white"], 8)); z += h
    p.append(cone(0, 0, z, 0.6, 0.05, 1.3, M["temple_white"], 8))
    p.append(sphere(0, 0, z + 1.35, 0.15, (1, 1, 1.3), M["truck_yellow"], 10, 8))                       # kalash
    p.append(cyl(0.3, 0, z + 1.0, 0.02, 1.6, M["wood"], 6))
    flag = prism_roof(0.62, 0, z + 2.2, 0.6, 0.02, 0.4, M["saffron"]); flag.rotation_euler = (math.pi / 2, 0, 0); p.append(flag)
    return finish("SM_Temple_Small", p, "OldCity", collision=[(0, 0, 0, 4, 4, 0.7), (0, 0, 0.7, 2.6, 2.6, z + 1.5 - 0.7)])
temple()

def pol_lane():
    L, W = 10.0, 4.5
    lane = box(L / 2, 0, -0.1, L, W, 0.1, M["stone"]); uv_world(lane, 1.6, 1.6)
    p = [lane]
    for sgn in (-1, 1):
        p.append(box(L / 2, sgn * (W / 2 + 0.15), -0.25, L, 0.3, 0.2, M["concrete"]))    # gutter
    return finish("SM_PolLane_StonePaving_10m", p, "OldCity", collision=[(L / 2, 0, -0.1, L, W + 0.6, 0.1)])
pol_lane()

# ======================================================================== export each asset
def export_fbx(objs, path, types=frozenset({'MESH'})):
    select_only(objs)
    bpy.ops.export_scene.fbx(filepath=path, use_selection=True, object_types=set(types),
                             apply_unit_scale=True, apply_scale_options='FBX_SCALE_UNITS',
                             use_mesh_modifiers=True, mesh_smooth_type='FACE', add_leaf_bones=False,
                             path_mode='COPY', embed_textures=True, axis_forward='-Z', axis_up='Y')

for name, (o, ucx, folder) in ASSETS.items():
    o["kit_folder"] = folder
    export_fbx([o] + ucx, os.path.join(OUT, folder, name + ".fbx"))
    print("GAME exported", name)

# ---- LODs: LOD1 ~50 %, LOD2 ~20 % of LOD0 triangles (skipped for pieces already under 200 triangles)
LOD_DIR = os.path.join(OUT, "LODs"); os.makedirs(LOD_DIR, exist_ok=True)
lod_report = []
for name, (o, ucx, folder) in list(ASSETS.items()):
    tris0 = sum(len(p.vertices) - 2 for p in o.data.polygons)
    if tris0 < 200:
        continue
    for lvl_i, ratio in ((1, 0.5), (2, 0.2)):
        lo = o.copy(); lo.data = o.data.copy(); lo.name = f"{name}_LOD{lvl_i}"; lo.data.name = lo.name
        s.collection.objects.link(lo)
        dm = lo.modifiers.new("LOD", 'DECIMATE'); dm.ratio = ratio
        select_only([lo])
        with bpy.context.temp_override(active_object=lo, object=lo, selected_objects=[lo], selected_editable_objects=[lo]):
            bpy.ops.object.modifier_apply(modifier=dm.name)
        tris = sum(len(p.vertices) - 2 for p in lo.data.polygons)
        export_fbx([lo], os.path.join(LOD_DIR, lo.name + ".fbx"))
        lod_report.append((lo.name, tris0, tris))
        bpy.data.objects.remove(lo, do_unlink=True)
for n, t0, t in lod_report:
    print("GAME LOD", n, t0, "->", t)

# ======================================================================== level assembled from the pieces
lvl = bpy.data.collections.new("Level"); s.collection.children.link(lvl)
def place(name, x, y, rot=0.0):
    src = ASSETS[name][0]
    o = src.copy(); o.name = name.replace("SM_", "") + "_L"
    o.location = (x, y, 0); o.rotation_euler = (0, 0, rot)
    lvl.objects.link(o); return o

JX = 0.0; JH = CROSS_W / 2 + FP          # junction half-length along X (13 m)
x = JX - JH - 10
place("SM_Road_Main_Crossing_10m", x, 0)
x -= 10
while x >= -150:
    place("SM_Road_Main_Straight_10m", x, 0); x -= 10
place("SM_Road_Junction", JX, 0)
x = JX + JH
place("SM_Road_Main_Crossing_10m", x + 10, 0, math.pi)      # mirrored so its stop line faces westbound traffic
x += 10
while x <= 140:
    place("SM_Road_Main_Straight_10m", x, 0); x += 10
for k in range(9):
    place("SM_Road_Cross_Straight_10m", JX, RH + 10 * k, math.pi / 2)
    place("SM_Road_Cross_Straight_10m", JX, -RH - 10 * k, -math.pi / 2)
for xx in list(range(-145, -int(JH) - 14, 28)) + list(range(int(JH) + 18, 150, 28)):
    place("SM_StreetLight_DoubleArm", xx, 0)
for sgn in (-1, 1):
    for xx in range(-140, 150, 24):
        if abs(xx - JX) > JH + 6:
            place("SM_Tree_Neem", xx + (8 if sgn > 0 else 0), sgn * (RH + FP - 0.9))
# signals at the four corners + overhead mast
place("SM_TrafficSignal_Red", JX - JH - 1, -(RH + 1))
place("SM_TrafficSignal_Red", JX - JH - 1, RH + 1)
place("SM_TrafficSignal_Red", JX + JH + 1, RH + 1, math.pi)
place("SM_TrafficSignal_Red", JX + JH + 1, -(RH + 1), math.pi)
place("SM_TrafficSignal_Overhead_Red", JX - JH - 1, -(RH + 1.5))
# buildings along both sides
bnames = [b[0] for b in BUILDINGS]; bw = {b[0]: (b[1], b[2]) for b in BUILDINGS}
for sgn in (-1, 1):
    x = -150.0; i = 0 if sgn < 0 else 3
    while x < 150:
        nm = bnames[i % len(bnames)]; w, d = bw[nm]
        cx = x + w / 2
        if not (JX - JH - 2 < cx + w / 2 and cx - w / 2 < JX + JH + 2):
            place(nm, cx, sgn * (RH + FP + 1.2 + d / 2), 0 if sgn > 0 else math.pi)
            i += 1
        x += w + 1.5
# traffic: queue at the red light (eastbound), oncoming, scooters
L1, L2 = -(MED / 2 + CW / 6), -(MED / 2 + CW / 2)
stop = JX - JH - 16
place("SM_Car_Hatchback", stop - 2, L1); place("SM_AutoRickshaw", stop - 1.4, L2)
place("SM_Car_Hatchback", stop - 7, L2); place("SM_AutoRickshaw", stop - 11.8, L2)
if "SM_Bus_AMTS_Red" in ASSETS:
    place("SM_Bus_AMTS_Red", stop - 4.2 - 1.5 - 7.1, L1)
place("SM_Car_Hatchback", -35, -L1, math.pi); place("SM_AutoRickshaw", -10, -(MED / 2 + 5 * CW / 6), math.pi)
if "SM_Scooter" in ASSETS:
    for k in range(8):
        place("SM_Scooter", stop - 30 + k * 1.3, -(RH - 1.05), math.pi / 2)
# ---- street life, more traffic and road extras in the main level
SB, NB = -math.pi / 2, math.pi / 2
fp_s, fp_n = -(RH + FP / 2), RH + FP / 2
place("SM_ChaiStall", -48, fp_s - 0.6, math.pi)                 # front (−Y) faces the road on the north side; flip for south
place("SM_PaniPuriCart", -40, fp_s + 0.4)
place("SM_VegetableThela", 42, fp_n - 0.3, math.pi)
place("SM_ChaiStall", 70, fp_n + 0.6)
place("SM_BusStopShelter", -70, fp_s, math.pi)
for x, y, r in ((-28, -(RH - 1.4), 0.3), (55, RH - 1.6, 2.6), (-95, 0.0, 1.57)):
    place("SM_Cow_Zebu", x, y, r)
for x, y, r in ((-52, fp_s + 1.2, 0.4), (36, fp_n, 2.2)):
    place("SM_Dog_Indie", x, y, r)
for i, x in enumerate((-110, 25, 95)):
    place(f"SM_Hoarding_Billboard_{i + 1}", x, (RH + FP + 0.3) * (1 if i % 2 else -1), 0 if i % 2 else math.pi)
poles = list(range(-140, 150, 30))
for x in poles:
    place("SM_ElectricPole_Transformer", x, RH + FP - 0.35)
# power lines: three sagging wires between neighbouring poles (part of the level only)
wire_objs = []
for a, b in zip(poles[:-1], poles[1:]):
    for yo in (-0.9, 0, 0.9):
        cu = bpy.data.curves.new("wire", 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = 0.012; cu.bevel_resolution = 1
        sp = cu.splines.new('POLY'); n = 12; sp.points.add(n - 1)
        for k in range(n):
            t = k / (n - 1); x = a + (b - a) * t
            sp.points[k].co = (x, RH + FP - 0.35 + yo, 8.45 - 0.7 * 4 * t * (1 - t), 1)
        wo = bpy.data.objects.new("PowerWire", cu); s.collection.objects.link(wo); cu.materials.append(M["wire"])
        wire_objs.append(wo)
wires = join(wire_objs, "SM_PowerLines_Level")
for c in list(wires.users_collection):
    c.objects.unlink(wires)
lvl.objects.link(wires)
# more traffic
place("SM_Car_Hatchback_Red", stop - 21, L2); place("SM_Car_Hatchback_Silver", -60, -L1, math.pi)
place("SM_Car_Hatchback_Blue", -80, L1); place("SM_Car_Hatchback_Black", 60, -L2, math.pi)
place("SM_AutoRickshaw_BlackYellow", -50, L2)
for x, y in ((stop - 3.5, -(RH - 2.2)), (stop - 6.0, -(RH - 2.0)), (-30, -L2 + 1.5)):
    place("SM_Motorcycle", x, y)
place("SM_Motorcycle", -70, -(RH - 1.6) * -1, math.pi)
place("SM_Tempo_ChhotaHathi", -120, L2); place("SM_Truck_Decorated", 80, -(MED / 2 + 5 * CW / 6), math.pi)
place("SM_Bus_BRT_Generic", JX - 1.2, 40, NB)
place("SM_BRT_MedianStation", -95, 0)
place("SM_SpeedBreaker_LaneWidth", -45, -(MED / 2 + CW / 2), 0)
for k, y in enumerate((-(RH - 0.8), -(RH - 3.2))):
    place("SM_Barricade_Police", JX - JH - 12 - k * 0.2, y, math.pi / 2)
for x, y in ((-35, -(MED / 2 + CW / 2)), (15, MED / 2 + CW / 2), (-75, -(MED / 2 + CW / 6))):
    place("SM_ManholeCover", x, y)

# ---- real lights under every streetlamp head (Unreal imports FBX lights with "Import Into Level")
light_objs = []
for o in [o for o in lvl.objects if o.name.startswith("StreetLight_DoubleArm")]:
    for sgn in (-1, 1):
        ld = bpy.data.lights.new("StreetLamp_Spot", 'SPOT'); ld.energy = 2500; ld.color = (1.0, 0.82, 0.55)
        ld.spot_size = math.radians(110); ld.spot_blend = 0.6
        lo = bpy.data.objects.new("StreetLamp_Spot", ld); lvl.objects.link(lo)
        lo.location = o.matrix_world @ Vector((0, sgn * 2.9, 8.9)); lo.rotation_euler = (0, 0, 0)
        light_objs.append(lo)
print("GAME streetlamp lights", len(light_objs))

level_objs = list(lvl.objects)
print("GAME level objects", len(level_objs), flush=True)
export_fbx(level_objs, os.path.join(OUT, "Level", "Ahmedabad_Street_Level.fbx"), types={'MESH', 'LIGHT'})
print("GAME level exported", flush=True)

# ---- separate pol-lane level (old city)
pol = bpy.data.collections.new("PolLevel"); s.collection.children.link(pol)
def place_pol(name, x, y, rot=0.0):
    o = ASSETS[name][0].copy(); o.name = name.replace("SM_", "") + "_P"
    o.location = (x, y, 0); o.rotation_euler = (0, 0, rot); pol.objects.link(o); return o
for k in range(7):
    place_pol("SM_PolLane_StonePaving_10m", k * 10, 0)
place_pol("SM_PolGate_Darwaja", 1.5, 0, math.pi / 2)
hn = [h[0] for h in POL_HOUSES]; hw = {h[0]: h[1] for h in POL_HOUSES}
for sgn in (-1, 1):
    x = 4.0; i = 0 if sgn < 0 else 1
    while x < 68:
        nm = hn[i % 3]; w = hw[nm]
        if not (30 < x + w / 2 < 42):                    # leave a small chowk (square) for the chabutro
            place_pol(nm, x + w / 2, sgn * (2.25 + 1.2 + 5.0), 0 if sgn > 0 else math.pi)
        i += 1; x += w + 0.05
place_pol("SM_Chabutro_BirdFeeder", 36, 0)
place_pol("SM_Temple_Small", 36, 7.5, 0)
place_pol("SM_Cow_Zebu", 24, -0.8, 0.4); place_pol("SM_Dog_Indie", 46, 1.0, 2.5)
if "SM_Scooter" in ASSETS:
    for k in range(3):
        place_pol("SM_Scooter", 52 + k * 1.2, -1.6, math.pi / 2)
place_pol("SM_VegetableThela", 15, 1.2, 0.2)
pol_objs = list(pol.objects)
export_fbx(pol_objs, os.path.join(OUT, "Level", "Ahmedabad_Pol_Lane_Level.fbx"))
print("GAME pol level objects", len(pol_objs), flush=True)

bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "Ahmedabad_GameAssets.blend"))
print("GAME saved blend", flush=True)
print("GAME DONE", len(ASSETS), "assets")

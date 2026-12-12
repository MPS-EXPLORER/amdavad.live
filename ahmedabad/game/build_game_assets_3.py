"""Third pass for the Ahmedabad Unreal kit: bilingual signboards, new building designs, shophouses, an Activa-style
scooter, bicycle, chhakda, three more NPCs, bazaar props + a bazaar level, and JSON layouts of every level for the
Unreal auto-import script. Opens the kit after passes 1 and 2.

Usage:
  blender -b <out_dir>/Ahmedabad_GameAssets.blend --python build_game_assets_3.py -- <out_dir>
(run make_signboards.ps1 first so Textures/T_Signboard_*.png exist)
"""
import bpy, bmesh, math, os, random, sys, json
import numpy as np
from mathutils import Vector, Matrix

argv = sys.argv[sys.argv.index("--") + 1:]
OUT = argv[0]; TEX = os.path.join(OUT, "Textures")
for d in ("Buildings", "Vehicles", "Characters", "StreetLife", "Level", "Level/Meshes", "Level/Layouts", "LODs"):
    os.makedirs(os.path.join(OUT, d), exist_ok=True)
s = bpy.context.scene
rnd = random.Random(303)
FLOOR = 3.1

# ======================================================================== helpers
def MAT(n):
    return bpy.data.materials["M_" + n]

def save_image(name, arr):
    h, w = arr.shape[:2]
    img = bpy.data.images.new("T_" + name, w, h, alpha=True)
    img.pixels.foreach_set(arr.astype(np.float32).ravel())
    path = os.path.join(TEX, f"T_{name}.png"); img.filepath_raw = path; img.file_format = 'PNG'; img.save()
    bpy.data.images.remove(img)
    return bpy.data.images.load(path)

def flat(name, rgb, rough=0.5, metal=0.0, emit=None, strength=0.0, alpha=1.0):
    if ("M_" + name) in bpy.data.materials:
        return bpy.data.materials["M_" + name]
    m = bpy.data.materials.new("M_" + name); m.use_nodes = True
    p = m.node_tree.nodes["Principled BSDF"]
    p.inputs["Base Color"].default_value = (*rgb, 1); p.inputs["Roughness"].default_value = rough
    p.inputs["Metallic"].default_value = metal
    if emit:
        p.inputs["Emission Color"].default_value = (*emit, 1); p.inputs["Emission Strength"].default_value = strength
    if alpha < 1:
        p.inputs["Alpha"].default_value = alpha
    m.diffuse_color = (*rgb, 1)
    return m

def textured(name, img, rough=0.7, metal=0.0, emit_img=None, strength=1.0):
    m = bpy.data.materials.new("M_" + name); m.use_nodes = True; nt = m.node_tree; p = nt.nodes["Principled BSDF"]
    t = nt.nodes.new("ShaderNodeTexImage"); t.image = img; nt.links.new(t.outputs["Color"], p.inputs["Base Color"])
    p.inputs["Roughness"].default_value = rough; p.inputs["Metallic"].default_value = metal
    if emit_img is not None:
        e = nt.nodes.new("ShaderNodeTexImage"); e.image = emit_img
        nt.links.new(e.outputs["Color"], p.inputs["Emission Color"]); p.inputs["Emission Strength"].default_value = strength
    return m

def box(cx, cy, z0, w, d, h, m, rot=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(cx, cy, z0 + h / 2), rotation=(0, 0, rot))
    o = bpy.context.active_object; o.scale = (w, d, h)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    o.data.materials.append(m); return o

def cyl(cx, cy, z0, r, h, m, verts=16, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=h, location=(cx, cy, z0 + h / 2), rotation=rot)
    o = bpy.context.active_object; o.data.materials.append(m); return o

def cyl_at(center, r, h, m, verts=12, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=h, location=center, rotation=rot)
    o = bpy.context.active_object; o.data.materials.append(m)
    for p in o.data.polygons:
        p.use_smooth = True
    return o

def tube(a, b, r, m, verts=8):
    a, b = Vector(a), Vector(b); d = b - a
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=d.length, location=(a + b) / 2)
    o = bpy.context.active_object; o.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
    o.data.materials.append(m); return o

def sphere(c, r, sc, m, seg=12, ring=8):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=ring, radius=r, location=c)
    o = bpy.context.active_object; o.scale = sc
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    o.data.materials.append(m)
    for p in o.data.polygons:
        p.use_smooth = True
    return o

def cone(cx, cy, z0, r1, r2, h, m, verts=8, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r1, radius2=r2, depth=h, location=(cx, cy, z0 + h / 2), rotation=rot)
    o = bpy.context.active_object; o.data.materials.append(m); return o

def torus(c, R, r, m, rot=(math.pi / 2, 0, 0)):
    bpy.ops.mesh.primitive_torus_add(major_radius=R, minor_radius=r, major_segments=20, minor_segments=8, location=c, rotation=rot)
    o = bpy.context.active_object; o.data.materials.append(m); return o

def bevel(o, w=0.08, seg=2):
    b = o.modifiers.new("Bevel", 'BEVEL'); b.width = w; b.segments = seg; b.limit_method = 'ANGLE'
    for p in o.data.polygons:
        p.use_smooth = True
    return o

def uv_world(o, tu, tv, z0=0.0):
    me = o.data; mw = o.matrix_world; bm = bmesh.new(); bm.from_mesh(me); uvl = bm.loops.layers.uv.verify()
    for f in bm.faces:
        n = (mw.to_3x3() @ f.normal).normalized()
        for l in f.loops:
            c = mw @ l.vert.co
            if abs(n.z) > 0.7: l[uvl].uv = (c.x / tu, c.y / tv)
            elif abs(n.x) > abs(n.y): l[uvl].uv = (c.y / tu, (c.z - z0) / tv)
            else: l[uvl].uv = (c.x / tu, (c.z - z0) / tv)
    bm.to_mesh(me); bm.free(); return o

def uv_fit_front(o):
    """Stretch the whole texture over the box's X-Z extent (for signboards facing ±Y)."""
    me = o.data; bm = bmesh.new(); bm.from_mesh(me); uvl = bm.loops.layers.uv.verify()
    xs = [v.co.x for v in bm.verts]; zs = [v.co.z for v in bm.verts]
    x0, x1, z0, z1 = min(xs), max(xs), min(zs), max(zs)
    for f in bm.faces:
        for l in f.loops:
            l[uvl].uv = ((l.vert.co.x - x0) / (x1 - x0), (l.vert.co.z - z0) / (z1 - z0))
    bm.to_mesh(me); bm.free(); return o

def select_only(objs):
    if bpy.context.object and bpy.context.object.mode != 'OBJECT':
        bpy.ops.object.mode_set(mode='OBJECT')
    for o in bpy.context.view_layer.objects:
        o.select_set(False)
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]

def join(objs, name):
    select_only(objs)
    with bpy.context.temp_override(active_object=objs[0], object=objs[0], selected_objects=objs, selected_editable_objects=objs):
        bpy.ops.object.convert(target='MESH')
        if len(objs) > 1:
            bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = name; o.data.name = name
    o.data.transform(o.matrix_world); o.matrix_world = Matrix.Identity(4)
    return o

def tris(o):
    return sum(len(p.vertices) - 2 for p in o.data.polygons)

def to_collection(name, objs):
    coll = bpy.data.collections.new(name); s.collection.children.link(coll)
    for o in objs:
        for c in list(o.users_collection):
            c.objects.unlink(o)
        coll.objects.link(o)

ASSETS = {}
def finish(name, objs, folder, collision=None):
    o = join(objs, name)
    pts = [v.co for v in o.data.vertices]
    mn = Vector([min(p[i] for p in pts) for i in range(3)]); mx = Vector([max(p[i] for p in pts) for i in range(3)])
    if collision is None:
        collision = [((mn.x + mx.x) / 2, (mn.y + mx.y) / 2, mn.z, mx.x - mn.x, mx.y - mn.y, max(0.02, mx.z - mn.z))]
    ucx = []
    for i, (cx, cy, z0, w, d, h) in enumerate(collision):
        bpy.ops.mesh.primitive_cube_add(size=1, location=(cx, cy, z0 + h / 2))
        u = bpy.context.active_object; u.scale = (w, d, h)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        u.name = f"UCX_{name}_{i:02d}"; u.data.name = u.name; u.display_type = 'WIRE'; u.hide_render = True
        ucx.append(u)
    to_collection(name, [o] + ucx)
    o["kit_folder"] = folder
    ASSETS[name] = (o, ucx, folder)
    print("KIT3 asset", name, "tris", tris(o), "size", tuple(round(v, 2) for v in (mx - mn)))
    return o

def export_fbx(objs, path, types=frozenset({'MESH'}), anim=False):
    select_only(objs)
    bpy.ops.export_scene.fbx(filepath=path, use_selection=True, object_types=set(types),
                             apply_unit_scale=True, apply_scale_options='FBX_SCALE_UNITS', use_mesh_modifiers=True,
                             mesh_smooth_type='FACE', add_leaf_bones=False, primary_bone_axis='Y', secondary_bone_axis='X',
                             armature_nodetype='NULL', bake_anim=anim, bake_anim_use_all_actions=anim,
                             bake_anim_use_nla_strips=False, bake_anim_force_startend_keying=True,
                             path_mode='COPY', embed_textures=True, axis_forward='-Z', axis_up='Y')

def export_lods(name, o):
    if tris(o) < 200:
        return
    for i, ratio in ((1, 0.5), (2, 0.2)):
        lo = o.copy(); lo.data = o.data.copy(); lo.name = f"{name}_LOD{i}"; s.collection.objects.link(lo)
        dm = lo.modifiers.new("LOD", 'DECIMATE'); dm.ratio = ratio
        select_only([lo])
        with bpy.context.temp_override(active_object=lo, object=lo, selected_objects=[lo], selected_editable_objects=[lo]):
            bpy.ops.object.modifier_apply(modifier=dm.name)
        export_fbx([lo], os.path.join(OUT, "LODs", lo.name + ".fbx"))
        bpy.data.objects.remove(lo, do_unlink=True)

# ======================================================================== signboards (bilingual textures from make_signboards.ps1)
SIGN_KEYS = ["ChaiNashta", "Kariyana", "Medical", "Kapad", "Mithai", "Farsan", "MobileRepair", "Hardware", "PanParlour", "Jewellers"]
SIGNS = {}
for k in SIGN_KEYS:
    img = bpy.data.images.load(os.path.join(TEX, f"T_Signboard_{k}.png"))
    SIGNS[k] = textured(f"Signboard_Text_{k}", img, rough=0.5, emit_img=img, strength=0.8)   # same art glows at night

def signboard(cx, cy, z0, w, h, key, facing_minus_y=True):
    o = box(cx, cy, z0, w, 0.12, h, SIGNS[key]); uv_fit_front(o)
    if not facing_minus_y:                       # mirror the UVs for boards seen from +Y
        for l in o.data.uv_layers.active.data:
            l.uv.x = 1 - l.uv.x
    return o

# ======================================================================== new building designs
def arched_facade(name, wall, shutter):
    W, H = 512, 640; bw, fh = W // 4, H // 4
    arr = np.empty((H, W, 4), np.float32); arr[:] = (*wall, 1)
    yy, xx = np.mgrid[0:H, 0:W]
    emit = np.zeros((H, W, 4), np.float32); emit[..., 3] = 1
    r = random.Random(9)
    for b in range(4):
        for f in range(4):
            cx = b * bw + bw / 2; x0, x1 = cx - 26, cx + 26; y0 = f * fh + 30; y1 = y0 + 80
            body = (xx >= x0) & (xx < x1) & (yy >= y0) & (yy < y1)
            arch = ((xx - cx) ** 2 + (yy - y1) ** 2 < 26 ** 2) & (yy >= y1)
            frame = (((xx >= x0 - 5) & (xx < x1 + 5) & (yy >= y0 - 5) & (yy < y1)) | ((xx - cx) ** 2 + (yy - y1) ** 2 < 31 ** 2) & (yy >= y1)) & ~(body | arch)
            arr[frame, :3] = np.array(wall) * 0.7
            win = body | arch
            if r.random() < 0.4:
                arr[win, :3] = (0.95, 0.75, 0.45); emit[win, :3] = (1.0, 0.72, 0.42)
            else:
                arr[win, :3] = shutter
                arr[win & ((xx - x0) % 10 < 2), :3] = np.array(shutter) * 0.6
            arr[(yy >= y0 - 10) & (yy < y0 - 5) & (xx >= x0 - 12) & (xx < x1 + 12), :3] = np.array(wall) * 0.6    # sill
    b_img = save_image(f"Facade_{name}_BaseColor", arr); e_img = save_image(f"Facade_{name}_Emissive", emit)
    return textured(f"Facade_{name}", b_img, rough=0.8, emit_img=e_img, strength=1.5)

def curtain_glass(name):
    W = H = 256; arr = np.empty((H, W, 4), np.float32); arr[..., 3] = 1
    yy, xx = np.mgrid[0:H, 0:W]
    arr[..., 0] = 0.10 + 0.08 * yy / H; arr[..., 1] = 0.22 + 0.10 * yy / H; arr[..., 2] = 0.32 + 0.12 * yy / H
    mull = (xx % 64 < 4) | (yy % 80 < 5)
    arr[mull, :3] = (0.55, 0.57, 0.6)
    return textured(f"CurtainGlass_{name}", save_image(f"CurtainGlass_{name}", arr), rough=0.08, metal=0.6)

FAC_G = arched_facade("OldArched", (0.86, 0.80, 0.66), (0.12, 0.35, 0.22))
GLASS_H = curtain_glass("Blue")
ROOF = MAT("RoofConcrete"); SLAB = MAT("BalconySlab"); RAIL = MAT("BalconyRailing"); TANK = MAT("WaterTank_Black")
SHUT = MAT("ShopShutter"); SHOPWALL = MAT("ShopWall"); STEEL = MAT("Steel"); WOOD = MAT("Wood_Plain")

def shop_front(parts, w, yf, keys):
    n = len(keys)
    for k, key in enumerate(keys):
        sx = -w / 2 + (k + 0.5) * w / n
        sh = box(sx, yf - 0.03, 0.15, w / n - 0.6, 0.06, 2.3, SHUT); uv_world(sh, 1.0, 0.24); parts.append(sh)
        hgt = min((w / n - 0.3) / 4.0, 0.8)                     # keep the art's 4:1 shape and stay inside the shop band
        parts.append(signboard(sx, yf - 0.12, 2.55, hgt * 4.0, hgt, key))

def building_g():
    w, d, floors = 15.0, 15.0, 3; h = floors * FLOOR; zb = FLOOR * 1.15; yf = -d / 2
    p = [box(0, 0, 0, w, d, zb, SHOPWALL)]
    shop_front(p, w, yf, ["Kapad", "Mithai", "Medical"])
    body = box(0, 0, zb, w, d, h - zb, FAC_G); uv_world(body, 9.6, 12.4, z0=zb); p.append(body)
    for f in range(1, floors):
        p.append(box(0, yf - 0.45, f * FLOOR + 2.35, w, 0.9, 0.1, ROOF))                       # chhajja (sunshade)
    p.append(box(0, 0, h, w + 0.3, d + 0.3, 0.3, ROOF)); p.append(box(0, yf - 0.05, h + 0.3, w + 0.3, 0.2, 0.9, FAC_G))
    for x in (-w / 2 + 0.3, w / 2 - 0.3):
        p.append(cone(x, yf, h + 1.2, 0.25, 0.04, 0.8, ROOF, 8))
    return finish("SM_Building_G_OldArched_3F", p, "Buildings", collision=[(0, 0, 0, w, d, h + 1.2)])
building_g()

def building_h():
    w, d, floors = 22.0, 18.0, 5; h = floors * FLOOR + 1.0; zb = FLOOR * 1.15; yf = -d / 2
    p = [box(0, 0, 0, w, d, zb, SHOPWALL)]
    shop_front(p, w, yf, ["MobileRepair", "Hardware", "Jewellers", "PanParlour"])
    p.append(box(0, 0, zb, w, d, h - zb, MAT("Facade_BlueGrey")))
    uv_world(p[-1], 9.6, 12.4, z0=zb)
    g = box(0, yf - 0.06, zb + 0.4, w - 1.0, 0.1, h - zb - 2.2, GLASS_H); uv_world(g, 4.0, 4.0); p.append(g)
    p.append(box(0, yf - 0.15, h - 1.6, w - 0.6, 0.2, 1.4, MAT("BRT_White")))                    # signage band
    p.append(signboard(0, yf - 0.28, h - 1.5, 9.0, 9.0 / 4.0 * 0.5, "Kariyana"))
    p.append(box(0, 0, h, w + 0.2, d + 0.2, 0.8, ROOF))
    for i in range(3):
        p.append(cyl(-w / 3 + i * w / 3, 2.0, h + 0.8, 0.7, 1.6, TANK, 16))
    return finish("SM_Building_H_Commercial_GlassFront_5F", p, "Buildings", collision=[(0, 0, 0, w, d, h + 0.8)])
building_h()

SHOP_WALLS = [flat("ShopHouse_Yellow", (0.85, 0.70, 0.30), 0.8), flat("ShopHouse_Turquoise", (0.25, 0.62, 0.62), 0.8),
              flat("ShopHouse_Rose", (0.80, 0.45, 0.45), 0.8), flat("ShopHouse_Cream", (0.86, 0.82, 0.70), 0.8)]
def shophouse(i, w, key, wall):
    d = 9.0; yf = -d / 2; h = 2 * FLOOR + 0.4
    p = [box(0, 0, 0, w, d, h, wall)]
    sh = box(0, yf - 0.03, 0.15, w - 0.8, 0.06, 2.4, SHUT); uv_world(sh, 1.0, 0.24); p.append(sh)
    p.append(signboard(0, yf - 0.12, 2.5, 3.2, 0.8, key))                 # 4:1 board, top at 3.3 m, below the balcony (3.4 m)
    p.append(box(0, yf - 0.03, FLOOR + 0.9, w * 0.45, 0.06, 1.4, MAT("CarvedWood_Teak")))           # upper window
    p.append(box(0, yf - 0.5, FLOOR + 0.3, w * 0.8, 1.0, 0.1, SLAB))
    p.append(box(0, yf - 0.98, FLOOR + 0.4, w * 0.8, 0.04, 0.85, RAIL))
    p.append(box(0, 0, h, w + 0.1, d + 0.1, 0.6, wall))
    return finish(f"SM_ShopHouse_{'ABCD'[i]}_{key}", p, "Buildings", collision=[(0, 0, 0, w, d, h + 0.6)])
SHOPHOUSES = []
for i, (w, key) in enumerate(((5.0, "ChaiNashta"), (6.0, "Kariyana"), (5.5, "Farsan"), (6.5, "PanParlour"))):
    SHOPHOUSES.append(shophouse(i, w, key, SHOP_WALLS[i]))

# ======================================================================== more vehicles
TYRE = MAT("Tyre"); HEAD = MAT("HeadLight"); TAIL = MAT("TailLight"); GLASS = MAT("VehicleGlass"); BLACK = MAT("SignalBlack")
def activa_style():
    """Modern step-through scooter (Activa-style silhouette, no branding). Front = +X."""
    body = flat("ScooterModern_Grey", (0.35, 0.37, 0.40), 0.25, 0.4)
    p = [bevel(box(-0.30, 0, 0.32, 0.75, 0.36, 0.38, body), 0.08),                               # rear body
         bevel(box(-0.30, 0, 0.70, 0.70, 0.30, 0.10, BLACK), 0.04),                              # seat
         bevel(box(0.18, 0, 0.18, 0.45, 0.32, 0.08, BLACK), 0.03),                               # floorboard
         bevel(box(0.47, 0, 0.25, 0.14, 0.40, 0.65, body), 0.05),                                # front apron
         tube((0.52, 0, 0.85), (0.58, 0, 1.0), 0.03, STEEL), bevel(box(0.58, 0, 0.98, 0.14, 0.62, 0.07, body), 0.03),
         sphere((0.64, 0, 0.98), 0.05, (0.7, 1.4, 0.8), HEAD, 10, 6), box(-0.69, 0, 0.55, 0.04, 0.18, 0.06, TAIL)]
    for x in (0.58, -0.50):
        p.append(torus((x, 0, 0.24), 0.18, 0.06, TYRE)); p.append(cyl_at((x, 0, 0.24), 0.12, 0.08, STEEL, 12, rot=(math.pi / 2, 0, 0)))
    p.append(bevel(box(0.58, 0, 0.42, 0.35, 0.12, 0.05, body), 0.02))                            # front mudguard
    return finish("SM_Scooter_Modern_ActivaStyle", p, "Vehicles")
activa_style()

def bicycle():
    fr = flat("Bicycle_Black", (0.03, 0.03, 0.03), 0.4, 0.5)
    p = [torus((0.52, 0, 0.34), 0.32, 0.018, TYRE), torus((-0.52, 0, 0.34), 0.32, 0.018, TYRE)]
    for a, b in (((-0.52, 0, 0.34), (-0.05, 0, 0.34)), ((-0.05, 0, 0.34), (-0.15, 0, 0.85)), ((-0.15, 0, 0.82), (0.40, 0, 0.85)),
                 ((-0.05, 0, 0.34), (0.42, 0, 0.82)), ((0.42, 0, 0.82), (0.52, 0, 0.34)), ((-0.52, 0, 0.34), (-0.15, 0, 0.82)),
                 ((0.42, 0, 0.82), (0.40, 0, 1.0))):
        p.append(tube(a, b, 0.014, fr))
    p += [tube((0.40, -0.25, 1.0), (0.40, 0.25, 1.0), 0.013, fr), bevel(box(-0.17, 0, 0.87, 0.22, 0.09, 0.04, BLACK), 0.02),
          cyl_at((-0.05, 0, 0.34), 0.08, 0.02, STEEL, 12, rot=(math.pi / 2, 0, 0)), box(0.47, 0, 0.9, 0.2, 0.3, 0.12, WOOD)]
    return finish("SM_Bicycle", p, "Vehicles")
bicycle()

def chhakda():
    """Gujarat's chhakda: motorcycle-style front, long open passenger/cargo bed. Front = +X."""
    paint = flat("Chhakda_Blue", (0.05, 0.25, 0.55), 0.4); trim = flat("Chhakda_Red", (0.70, 0.08, 0.05), 0.4)
    p = [torus((1.55, 0, 0.32), 0.26, 0.07, TYRE), tube((1.55, 0, 0.32), (1.35, 0, 1.0), 0.035, STEEL),
         tube((1.35, -0.35, 1.05), (1.35, 0.35, 1.05), 0.025, STEEL), sphere((1.45, 0, 0.95), 0.09, (0.8, 1, 1), HEAD, 10, 6),
         bevel(box(1.0, 0, 0.35, 0.6, 0.5, 0.45, paint), 0.06), bevel(box(0.95, 0, 0.8, 0.5, 0.35, 0.12, BLACK), 0.03),
         bevel(box(-0.6, 0, 0.55, 2.6, 1.5, 0.12, paint), 0.03)]
    for y in (0.72, -0.72):
        p.append(box(-0.6, y, 0.67, 2.6, 0.05, 0.4, trim))
        p.append(torus((-1.0, y + (0.1 if y > 0 else -0.1), 0.34), 0.26, 0.07, TYRE))
    p.append(box(-1.88, 0, 0.67, 0.05, 1.5, 0.4, trim))
    p.append(box(-0.6, 0, 1.75, 2.7, 1.6, 0.05, flat("Chhakda_Canopy", (0.85, 0.75, 0.2), 0.7)))
    for x in (-1.85, 0.6):
        for y in (0.74, -0.74):
            p.append(tube((x, y, 0.67), (x, y, 1.75), 0.025, STEEL))
    for y in (0.6, -0.6):
        p.append(box(-1.92, y, 0.55, 0.04, 0.12, 0.1, TAIL))
    return finish("SM_Chhakda", p, "Vehicles")
chhakda()

# ======================================================================== three more NPCs (same skeleton + shared Walk/Idle)
def skin_mat(i):
    return flat(f"Skin_{i}", ((0.48, 0.30, 0.20), (0.38, 0.23, 0.15), (0.56, 0.37, 0.25))[i], 0.6)
HAIR = flat("Hair_Black", (0.02, 0.02, 0.02), 0.5); SANDAL = flat("Sandal_Brown", (0.12, 0.07, 0.04), 0.7)

def make_armature(label, bones):
    arm = bpy.data.armatures.new("ARM_" + label); ao = bpy.data.objects.new("ARM_" + label, arm); s.collection.objects.link(ao)
    select_only([ao]); bpy.ops.object.mode_set(mode='EDIT'); eb = arm.edit_bones
    for n, h, t, p in bones:
        b = eb.new(n); b.head = h; b.tail = t
        if p: b.parent = eb[p]
    bpy.ops.object.mode_set(mode='OBJECT'); return ao

def human_bones(label, k):
    b = lambda v: tuple(x * k for x in v)
    bones = [("root", (0, 0, 0), b((0, 0, 0.15)), None), ("pelvis", b((0, 0, 0.90)), b((0, 0, 1.05)), "root"),
             ("spine", b((0, 0, 1.05)), b((0, 0, 1.45)), "pelvis"), ("head", b((0, 0, 1.45)), b((0, 0, 1.75)), "spine")]
    for side, y in (("l", 1), ("r", -1)):
        bones += [(f"upperarm_{side}", b((0, 0.215 * y, 1.42)), b((0, 0.235 * y, 1.14)), "spine"),
                  (f"lowerarm_{side}", b((0, 0.235 * y, 1.14)), b((0, 0.25 * y, 0.86)), f"upperarm_{side}"),
                  (f"thigh_{side}", b((0, 0.1 * y, 0.95)), b((0, 0.1 * y, 0.52)), "pelvis"),
                  (f"calf_{side}", b((0, 0.1 * y, 0.52)), b((0, 0.1 * y, 0.08)), f"thigh_{side}")]
    return make_armature(label, bones)

SKELETAL = {}
def person(name, k, top, bottom, skin_i, style):
    S = skin_mat(skin_i); parts = []
    def add(o, bone):
        o.data.transform(Matrix.Scale(k, 4)); o.location = o.location * k
        vg = o.vertex_groups.new(name=bone); vg.add(list(range(len(o.data.vertices))), 1.0, 'REPLACE')
        parts.append(o)
    add(sphere((0, 0, 1.60), 0.105, (0.9, 0.85, 1.05), S), "head")
    add(sphere((-0.015, 0, 1.645), 0.11, (0.92, 0.9, 0.72), HAIR if style != "elder" else flat("Hair_Grey", (0.6, 0.6, 0.6), 0.6)), "head")
    for y in (0.035, -0.035):
        add(sphere((0.093, y, 1.62), 0.012, (1, 1, 1), HAIR, 6, 4), "head")
    add(cyl(0, 0, 1.42, 0.045, 0.1, S, 10), "spine")
    add(box(0, 0, 0.99, 0.22, 0.36, 0.46, top), "spine")
    add(box(0, 0, 0.86, 0.2, 0.32, 0.18, bottom), "pelvis")
    for side, y in (("l", 1), ("r", -1)):
        add(cyl_at((0, 0.225 * y, 1.28), 0.047, 0.29, top, 10), f"upperarm_{side}")
        add(cyl_at((0, 0.245 * y, 1.01), 0.04, 0.27, top if style in ("office", "elder") else S, 10), f"lowerarm_{side}")
        add(sphere((0, 0.25 * y, 0.85), 0.045, (1, 0.8, 1.2), S, 8, 6), f"lowerarm_{side}")
        if style != "chaniya":
            add(cyl_at((0, 0.1 * y, 0.735), 0.075 if style == "elder" else 0.07, 0.44, bottom, 10), f"thigh_{side}")
            add(cyl_at((0, 0.1 * y, 0.30), 0.065 if style == "elder" else 0.055, 0.45, bottom, 10), f"calf_{side}")
        add(box(0.05, 0.1 * y, 0.0, 0.22, 0.09, 0.06, SANDAL if style != "office" else BLACK), f"calf_{side}")
    if style == "office":
        add(box(0.112, 0, 1.12, 0.01, 0.05, 0.3, flat("Tie_Maroon", (0.35, 0.03, 0.06), 0.5)), "spine")
        add(box(0.0, 0, 0.94, 0.23, 0.37, 0.04, BLACK), "pelvis")
    if style == "elder":
        add(cone(0, 0, 0.95, 0.24, 0.19, 0.25, top, 12), "spine")                        # kediyu flare
        cap = flat("Topi_White", (0.93, 0.93, 0.9), 0.6)
        add(box(0.0, 0, 1.68, 0.20, 0.12, 0.08, cap), "head")                            # boat-shaped topi
        add(cyl(0.2, -0.27, 0.0, 0.015, 1.0, WOOD, 6), "lowerarm_r")                     # walking stick
    if style == "chaniya":
        mirror = flat("Chaniya_Mirror", (0.85, 0.85, 0.80), 0.15, 0.9)
        add(cone(0, 0, 0.03, 0.42, 0.17, 0.93, bottom, 20), "pelvis")                   # flared chaniya
        for k_ in range(10):
            a = k_ * 2 * math.pi / 10
            add(sphere((0.33 * math.cos(a), 0.33 * math.sin(a), 0.35), 0.025, (1, 1, 1), mirror, 6, 4), "pelvis")
        dup = box(0.02, 0.0, 0.95, 0.02, 0.4, 0.55, flat("Dupatta_Pink", (0.9, 0.3, 0.55), 0.7)); dup.rotation_euler = (0, 0.15, 0)
        add(dup, "spine")
        add(sphere((-0.11, 0, 1.6), 0.06, (1, 1, 1), HAIR, 8, 6), "head")
    mesh = join(parts, name)
    ao = human_bones(name, k)
    mesh.parent = ao; m = mesh.modifiers.new("Armature", 'ARMATURE'); m.object = ao
    to_collection(name, [mesh, ao]); mesh["kit_folder"] = "Characters"
    ao.animation_data_create(); ao.animation_data.action = bpy.data.actions["Idle"]
    try:
        if bpy.data.actions["Idle"].slots:
            ao.animation_data.action_slot = bpy.data.actions["Idle"].slots[0]
    except Exception:
        pass
    SKELETAL[name] = (mesh, ao)
    print("KIT3 skeletal", name, "tris", tris(mesh))

person("SK_NPC_Man_Office", 1.0, flat("Cloth_ShirtBlue", (0.55, 0.70, 0.85), 0.7), flat("Cloth_Charcoal", (0.12, 0.12, 0.14), 0.7), 2, "office")
person("SK_NPC_Elder_Kediyu", 0.97, flat("Cloth_KediyuWhite", (0.92, 0.92, 0.88), 0.8), flat("Cloth_DhotiWhite", (0.90, 0.89, 0.84), 0.8), 1, "elder")
person("SK_NPC_Woman_ChaniyaCholi", 0.95, flat("Cloth_CholiGreen", (0.05, 0.45, 0.20), 0.7), flat("Cloth_ChaniyaRed", (0.70, 0.05, 0.10), 0.6), 0, "chaniya")

# ======================================================================== bazaar props
def string_lights(L=12.0):
    """Festive bulb string across a lane: sagging wire along Y (span L), bulbs every 0.6 m. Pivot at the left end."""
    cols = [(1, 0.2, 0.1), (1, 0.8, 0.1), (0.2, 1, 0.3), (0.2, 0.5, 1), (1, 0.3, 0.8)]
    bulbs = [flat(f"Bulb_{i}", c, 0.3, emit=c, strength=12) for i, c in enumerate(cols)]
    pts = [Vector((0, L * t, -1.2 * 4 * t * (1 - t))) for t in [i / 30 for i in range(31)]]
    p = [tube(pts[i], pts[i + 1], 0.006, MAT("Wire_Black"), 4) for i in range(30)]
    n = int(L / 0.6)
    for i in range(1, n):
        t = i / n; c = Vector((0, L * t, -1.2 * 4 * t * (1 - t) - 0.05))
        p.append(sphere(c, 0.035, (1, 1, 1.3), bulbs[i % len(bulbs)], 8, 6))
    return finish("SM_StringLights_12m", p, "StreetLife", collision=[])
string_lights()

def cloth_awning():
    cloth = MAT("Canopy_RedWhite")
    bpy.ops.mesh.primitive_plane_add(size=1, location=(0, -1.25, 2.55)); a = bpy.context.active_object
    a.scale = (3.0, 2.5, 1); bpy.ops.object.transform_apply(scale=True, location=False, rotation=False)
    a.rotation_euler = (math.radians(-14), 0, 0); bpy.ops.object.transform_apply(rotation=True, location=False, scale=False)
    a.data.materials.append(cloth); uv_world(a, 1.0, 1.0)
    so = a.modifiers.new("T", 'SOLIDIFY'); so.thickness = 0.01
    p = [a]
    for x in (-1.45, 1.45):
        p.append(cyl(x, -2.45, 0, 0.03, 2.25, WOOD, 6))
    return finish("SM_Awning_Cloth_3m", p, "StreetLife", collision=[(x, -2.45, 0, 0.1, 0.1, 2.25) for x in (-1.45, 1.45)])
cloth_awning()

def cloth_stall():
    p = [box(0, 0, 0, 2.4, 1.2, 0.9, WOOD), tube((-1.2, 0.5, 0.9), (-1.2, 0.5, 2.3), 0.03, STEEL), tube((1.2, 0.5, 0.9), (1.2, 0.5, 2.3), 0.03, STEEL),
         tube((-1.2, 0.5, 2.3), (1.2, 0.5, 2.3), 0.025, STEEL)]
    cols = [(0.85, 0.1, 0.3), (0.95, 0.6, 0.05), (0.1, 0.5, 0.8), (0.2, 0.7, 0.3), (0.6, 0.1, 0.7), (0.95, 0.85, 0.2)]
    for i, c in enumerate(cols):
        p.append(box(-1.0 + i * 0.4, 0.5, 1.2, 0.36, 0.02, 1.05, flat(f"Cloth_Bolt_{i}", c, 0.8)))
    for i in range(8):
        p.append(box(-0.9 + (i % 4) * 0.6, -0.2 + (i // 4) * 0.35, 0.9, 0.5, 0.3, 0.12, flat(f"Cloth_Bolt_{i % 6}", cols[i % 6], 0.8)))
    return finish("SM_ClothStall", p, "StreetLife")
cloth_stall()

def bazaar_lane():
    L, W = 10.0, 8.0
    lane = box(L / 2, 0, -0.1, L, W, 0.1, MAT("Pol_StonePaving")); uv_world(lane, 1.6, 1.6)
    p = [lane]
    for sgn in (-1, 1):
        p.append(box(L / 2, sgn * (W / 2 + 0.6), 0, L, 1.2, 0.15, MAT("Footpath_Pavers")))
    for o in p[1:]:
        uv_world(o, 0.8, 0.8)
    return finish("SM_BazaarLane_10m", p, "StreetLife", collision=[(L / 2, 0, -0.1, L, W + 2.4, 0.1)])
bazaar_lane()

# ======================================================================== export new assets
for name, (o, ucx, folder) in ASSETS.items():
    export_fbx([o] + ucx, os.path.join(OUT, folder, name + ".fbx"))
    export_lods(name, o)
for name, (mesh, ao) in SKELETAL.items():
    other = bpy.data.objects.get("Armature")
    if other and other is not ao:
        other.name = "Armature_tmp"
    keep = ao.name; ao.name = "Armature"
    export_fbx([mesh, ao], os.path.join(OUT, "Characters", name + ".fbx"), types={'ARMATURE', 'MESH'}, anim=True)
    ao.name = keep
print("KIT3 exported", len(ASSETS), "static,", len(SKELETAL), "skeletal")

# ======================================================================== bazaar level
baz = bpy.data.collections.new("BazaarLevel"); s.collection.children.link(baz)
def put(asset_obj, x, y, rot=0.0, z=0.0):
    o = asset_obj.copy(); o.location = (x, y, z); o.rotation_euler = (0, 0, rot); baz.objects.link(o); return o
def A(n):
    o = bpy.data.objects.get(n)
    if o is None:
        raise KeyError(n)
    return o
for k in range(9):
    put(A("SM_BazaarLane_10m"), k * 10 - 5, 0)
x = -4.0; side_i = 0
for sgn in (-1, 1):
    x = -4.0; i = 0 if sgn > 0 else 2
    while x < 84:
        sh = SHOPHOUSES[i % 4]; w = sh.dimensions.x
        put(sh, x + w / 2, sgn * (4.0 + 1.2 + 4.5), 0 if sgn > 0 else math.pi)
        if i % 2 == 0:
            put(A("SM_Awning_Cloth_3m"), x + w / 2, sgn * (4.0 + 1.2 + 0.05), 0 if sgn > 0 else math.pi)
        i += 1; x += w + 0.05
put(A("SM_Building_G_OldArched_3F"), -14, 3, -math.pi / 2)
put(A("SM_Building_H_Commercial_GlassFront_5F"), 99, 0, math.pi / 2)
for xx in range(4, 84, 10):
    put(A("SM_StringLights_12m"), xx, -6.0, 0, 6.2)
for name_, xx, yy, r in (("SM_ClothStall", 18, -3.0, 0), ("SM_PaniPuriCart", 33, 2.6, math.pi), ("SM_VegetableThela", 47, -2.8, 0.1),
                         ("SM_ChaiStall", 62, 2.8, math.pi), ("SM_Cow_Zebu", 26, 0.6, 2.0), ("SM_Dog_Indie", 55, -1.5, 0.6),
                         ("SM_Chhakda", 72, -1.8, math.pi), ("SM_Bicycle", 9, 3.0, 1.5), ("SM_Tarpaulin_CartCover", 47, -2.8, 0.1)):
    put(A(name_), xx, yy, r, 0.0)
for k in range(5):
    put(A("SM_Scooter_Modern_ActivaStyle"), 38 + k * 1.1, -3.4, math.pi / 2)
    put(A("SM_Motorcycle"), 66 + k * 1.1, 3.4, -math.pi / 2)
npc_spots = [("SK_NPC_Man_Kurta", 12, 1.0, 0.0, "Walk"), ("SK_NPC_Woman_Saree", 21, -1.2, math.pi, "Walk"), ("SK_NPC_Kid_School", 22.5, -1.6, math.pi, "Walk"),
             ("SK_NPC_ChaiWala", 63.5, 1.8, -math.pi / 2, "Idle"), ("SK_NPC_Woman_ChaniyaCholi", 30, -0.5, 0.0, "Walk"),
             ("SK_NPC_Elder_Kediyu", 41, 1.5, math.pi, "Walk"), ("SK_NPC_Man_Office", 52, -0.8, 0.0, "Walk"), ("SK_NPC_Woman_Kurti", 18.5, -2.0, math.pi / 2, "Idle")]
baz_objs = [o for o in baz.objects]
export_fbx(baz_objs, os.path.join(OUT, "Level", "Ahmedabad_Bazaar_Level.fbx"))
print("KIT3 bazaar level objects", len(baz_objs))

# ======================================================================== JSON layouts of every level (for the Unreal script)
unique_meshes = {}
def layout(coll_name, file_name, npcs=()):
    items = []
    for o in bpy.data.collections[coll_name].objects:
        mw = o.matrix_world; loc, rot, sca = mw.decompose()
        e = rot.to_euler('XYZ')
        if o.type == 'LIGHT':
            items.append({"type": "spot_light", "location": list(loc), "rotation": [e.x, e.y, e.z],
                          "energy_w": o.data.energy, "color": list(o.data.color),
                          "cone_deg": math.degrees(o.data.spot_size) if o.data.type == 'SPOT' else 120})
        elif o.type == 'MESH':
            asset = o.data.name
            if asset not in ASSET_FOLDERS:
                unique_meshes[asset] = o
            items.append({"type": "static_mesh", "asset": asset, "folder": ASSET_FOLDERS.get(asset, "Level/Meshes"),
                          "location": list(loc), "rotation": [e.x, e.y, e.z], "scale": list(sca)})
    for (nm, x, y, r, anim) in npcs:
        items.append({"type": "skeletal_npc", "asset": nm, "folder": "Characters", "location": [x, y, 0.0],
                      "rotation": [0.0, 0.0, r], "scale": [1, 1, 1], "animation": anim})
    with open(os.path.join(OUT, "Level", "Layouts", file_name), "w", encoding="utf-8") as f:
        json.dump({"level": coll_name, "units": "metres, Blender axes (Z up, right-handed)", "items": items}, f, indent=1)
    print("KIT3 layout", file_name, len(items), "items")

ASSET_FOLDERS = {}
for o in bpy.data.objects:
    if o.type == 'MESH' and "kit_folder" in o and o.name == o.data.name:
        ASSET_FOLDERS[o.data.name] = o["kit_folder"]
for coll_name, fname, npcs in (("Level", "Ahmedabad_Street.json", ()), ("PolLevel", "Ahmedabad_PolLane.json", ()),
                               ("MonsoonLevel", "Ahmedabad_Street_MonsoonNight.json", ()), ("UttarayanLevel", "Ahmedabad_Uttarayan.json", ()),
                               ("RiverfrontLevel", "Ahmedabad_Riverfront.json", ()), ("BazaarLevel", "Ahmedabad_Bazaar.json", npc_spots)):
    layout(coll_name, fname, npcs)
for asset, o in unique_meshes.items():               # level-only meshes (power lines, manja strings) as their own FBX
    c = o.copy(); c.matrix_world = Matrix.Identity(4); s.collection.objects.link(c)
    export_fbx([c], os.path.join(OUT, "Level", "Meshes", asset + ".fbx"))
    bpy.data.objects.remove(c, do_unlink=True)
    print("KIT3 level-only mesh", asset)

bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "Ahmedabad_GameAssets.blend"))
print("KIT3 DONE")

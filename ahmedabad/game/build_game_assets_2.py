"""Second pass for the Ahmedabad Unreal kit: drivable (skeletal) vehicles, Ahmedabad landmarks + Uttarayan kites,
animated NPCs, and monsoon/night pieces + levels. Opens the kit made by build_game_assets.py and adds to it.

Usage:
  blender -b <out_dir>/Ahmedabad_GameAssets.blend --python build_game_assets_2.py -- <out_dir> <bus.blend>
"""
import bpy, bmesh, math, os, random, sys
import numpy as np
from mathutils import Vector, Matrix, Quaternion

argv = sys.argv[sys.argv.index("--") + 1:]
OUT = argv[0]; BUS = argv[1] if len(argv) > 1 else ""
TEX = os.path.join(OUT, "Textures")
for d in ("Drivable", "Characters", "Landmarks", "Monsoon", "Level"):
    os.makedirs(os.path.join(OUT, d), exist_ok=True)
s = bpy.context.scene
rnd = random.Random(77)
CW, MED, FP, KERB_H = 10.5, 2.0, 4.0, 0.22
RH = CW + MED / 2

# ======================================================================== helpers (same conventions as pass 1)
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

def textured(name, img, rough=0.7, metal=0.0):
    m = bpy.data.materials.new("M_" + name); m.use_nodes = True; nt = m.node_tree; p = nt.nodes["Principled BSDF"]
    t = nt.nodes.new("ShaderNodeTexImage"); t.image = img; nt.links.new(t.outputs["Color"], p.inputs["Base Color"])
    p.inputs["Roughness"].default_value = rough; p.inputs["Metallic"].default_value = metal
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
    return coll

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
    print("KIT2 asset", name, "tris", tris(o), "size", tuple(round(v, 2) for v in (mx - mn)))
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

# ======================================================================== skeleton helpers
def make_armature(label, bones):
    """bones: list of (name, head, tail, parent). Returns armature object (renamed to 'Armature' at export)."""
    arm = bpy.data.armatures.new("ARM_" + label); ao = bpy.data.objects.new("ARM_" + label, arm)
    s.collection.objects.link(ao)
    select_only([ao]); bpy.ops.object.mode_set(mode='EDIT')
    eb = arm.edit_bones
    for n, h, t, p in bones:
        b = eb.new(n); b.head = h; b.tail = t
        if p:
            b.parent = eb[p]
    bpy.ops.object.mode_set(mode='OBJECT')
    return ao

def rigid(o, bone):
    vg = o.vertex_groups.new(name=bone); vg.add(list(range(len(o.data.vertices))), 1.0, 'REPLACE')
    return o

def skin(mesh, ao):
    mesh.parent = ao
    m = mesh.modifiers.new("Armature", 'ARMATURE'); m.object = ao

SKELETAL = {}   # name -> (mesh, armature, folder, anim)
def finish_skel(name, parts_with_bones, ao, folder, anim=False):
    for o, b in parts_with_bones:
        rigid(o, b)
    mesh = join([o for o, _ in parts_with_bones], name)
    skin(mesh, ao)
    to_collection(name, [mesh, ao])
    mesh["kit_folder"] = folder
    SKELETAL[name] = (mesh, ao, folder, anim)
    print("KIT2 skeletal", name, "tris", tris(mesh), "bones", [b.name for b in ao.data.bones])
    return mesh

def export_skel(name):
    mesh, ao, folder, anim = SKELETAL[name]
    other = bpy.data.objects.get("Armature")
    if other and other is not ao:
        other.name = "Armature_tmp"
    keep = ao.name; ao.name = "Armature"            # Unreal treats an armature object called 'Armature' as the scene root, not a bone
    export_fbx([mesh, ao], os.path.join(OUT, folder, name + ".fbx"), types={'ARMATURE', 'MESH'}, anim=anim)
    ao.name = keep
    print("KIT2 exported skeletal", name)

# ======================================================================== 1) drivable vehicles
PAINT = MAT("CarPaint_White"); GLASS = MAT("VehicleGlass"); TYRE = MAT("Tyre"); TAIL = MAT("TailLight"); HEAD = MAT("HeadLight")

def wheel_obj(c, r, w):
    return cyl_at(c, r, w, TYRE, 24, rot=(math.pi / 2, 0, 0))

def vehicle_bones(label, wheels):
    """wheels: dict bone -> centre. Root at origin; each wheel bone at its hub, pointing along the axle (+Y)."""
    bones = [("root", (0, 0, 0), (0, 0, 0.5), None)]
    for n, c in wheels.items():
        bones.append((n, tuple(c), (c[0], c[1] + 0.25, c[2]), "root"))
    return make_armature(label, bones)

def drivable_car():
    parts = [(bevel(box(0, 0, 0.30, 4.0, 1.72, 0.62, PAINT), 0.12), "root"), (bevel(box(-0.25, 0, 0.92, 2.15, 1.56, 0.55, GLASS), 0.12), "root"),
             (bevel(box(-0.35, 0, 1.43, 1.75, 1.48, 0.07, PAINT), 0.03), "root")]
    for sy in (0.6, -0.6):
        parts += [(box(-2.0, sy, 0.78, 0.06, 0.34, 0.12, TAIL), "root"), (box(2.0, sy, 0.72, 0.06, 0.32, 0.12, HEAD), "root")]
    wheels = {"wheel_fl": (1.3, 0.78, 0.31), "wheel_fr": (1.3, -0.78, 0.31), "wheel_rl": (-1.3, 0.78, 0.31), "wheel_rr": (-1.3, -0.78, 0.31)}
    for n, c in wheels.items():
        parts.append((wheel_obj(c, 0.31, 0.22), n))
    finish_skel("SK_Car_Hatchback_Drivable", parts, vehicle_bones("Car", wheels), "Drivable")
drivable_car()

def drivable_auto():
    G, Y, K = MAT("Auto_Green"), MAT("Auto_Yellow"), MAT("Auto_Black")
    parts = [(bevel(box(-0.2, 0, 0.28, 2.3, 1.30, 0.5, G), 0.1), "root"), (bevel(box(0.95, 0, 0.28, 0.55, 0.95, 1.05, G), 0.12), "root"),
             (box(1.0, 0, 1.33, 0.12, 0.9, 0.45, GLASS), "root"), (bevel(box(-0.15, 0, 1.75, 2.35, 1.36, 0.16, Y), 0.08), "root"),
             (box(-1.15, 0, 0.75, 0.12, 1.2, 0.7, K), "root"), (box(1.24, 0, 1.0, 0.05, 0.18, 0.14, HEAD), "root")]
    for px, py in ((1.0, 0.46), (1.0, -0.46), (-1.25, 0.62), (-1.25, -0.62)):
        parts.append((box(px, py, 0.75, 0.05, 0.05, 1.0, K), "root"))
    for wy in (0.56, -0.56):
        parts.append((box(-1.36, wy, 0.55, 0.05, 0.12, 0.1, TAIL), "root"))
    wheels = {"wheel_f": (1.05, 0, 0.22), "wheel_rl": (-0.85, 0.56, 0.22), "wheel_rr": (-0.85, -0.56, 0.22)}
    for n, c in wheels.items():
        parts.append((wheel_obj(c, 0.22, 0.14), n))
    finish_skel("SK_AutoRickshaw_Drivable", parts, vehicle_bones("Auto", wheels), "Drivable")
drivable_auto()

def drivable_motorcycle():
    K, ST = MAT("SignalBlack"), MAT("Steel")
    parts = [(box(0, 0, 0.42, 1.0, 0.12, 0.12, K), "root"), (sphere((0.2, 0, 0.82), 0.22, (1.3, 0.75, 0.6), PAINT), "root"),
             (box(-0.35, 0, 0.8, 0.7, 0.28, 0.1, MAT("Auto_Black")), "root"), (box(-0.1, 0, 0.42, 0.45, 0.3, 0.32, ST), "root"),
             (cyl(0.62, 0, 0.4, 0.03, 0.65, ST, 8, rot=(0, -0.35, 0)), "root"), (box(0.55, 0, 1.05, 0.06, 0.7, 0.04, K), "root"),
             (sphere((0.72, 0, 0.95), 0.08, (1, 1, 1), HEAD, 10, 8), "root"), (box(-0.85, 0, 0.75, 0.05, 0.14, 0.06, TAIL), "root")]
    wheels = {"wheel_f": (0.68, 0, 0.33), "wheel_r": (-0.62, 0, 0.33)}
    for n, c in wheels.items():
        bpy.ops.mesh.primitive_torus_add(major_radius=0.27, minor_radius=0.06, major_segments=20, minor_segments=8,
                                         location=c, rotation=(math.pi / 2, 0, 0))
        t = bpy.context.active_object; t.data.materials.append(TYRE); parts.append((t, n))
        parts.append((cyl_at(c, 0.12, 0.06, ST, 12, rot=(math.pi / 2, 0, 0)), n))
    finish_skel("SK_Motorcycle_Drivable", parts, vehicle_bones("Moto", wheels), "Drivable")
drivable_motorcycle()

def drivable_brt():
    L = 12.0; W_, B_ = MAT("BRT_White"), MAT("BRT_Blue")
    parts = [(bevel(box(0, 0, 0.35, L, 2.55, 2.9, W_), 0.15), "root"), (box(0, 0, 1.45, L - 0.4, 2.57, 1.1, GLASS), "root"),
             (box(0, 0, 0.55, L - 0.2, 2.58, 0.35, B_), "root"), (box(L / 2 + 0.01, 0, 1.2, 0.04, 2.3, 1.6, GLASS), "root")]
    for x in (3.0, -2.0):
        parts.append((box(x, -1.29, 0.4, 1.3, 0.04, 2.2, GLASS), "root"))
    for sy in (0.95, -0.95):
        parts += [(box(-L / 2 - 0.02, sy, 0.9, 0.05, 0.25, 0.35, TAIL), "root"), (box(L / 2 + 0.02, sy, 0.75, 0.05, 0.3, 0.2, HEAD), "root")]
    wheels = {"wheel_fl": (4.1, 1.15, 0.5), "wheel_fr": (4.1, -1.15, 0.5), "wheel_rl": (-3.6, 1.15, 0.5), "wheel_rr": (-3.6, -1.15, 0.5)}
    for n, c in wheels.items():
        parts.append((wheel_obj(c, 0.5, 0.3), n))
    finish_skel("SK_Bus_BRT_Drivable", parts, vehicle_bones("BRT", wheels), "Drivable")
drivable_brt()

def drivable_amts(path):
    """AMTS-red Karosa bus (BlendSwap #16380, CC-BY) with its Wheel_1..4 objects on their own bones."""
    with bpy.data.libraries.load(path, link=False) as (src, dst):
        dst.objects = [n for n in src.objects]; dst.images = [n for n in src.images]
    objs = [o for o in dst.objects if o]
    for o in objs:
        s.collection.objects.link(o)
    bpy.context.view_layer.update()
    keep = [o for o in objs if o.type == 'MESH' and not o.hide_render and o.name not in ("Ground", "Plane.001")
            and not o.name.startswith(("Shape_", "PCube"))]
    mats = {m for o in keep for m in o.data.materials if m}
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
            if img.packed_file:
                img.filepath_raw = os.path.join(TEX, f"T_Bus2_{mn_}.png"); img.file_format = 'PNG'; img.save()
            t = m.node_tree.nodes.new("ShaderNodeTexImage"); t.image = img
            m.node_tree.links.new(t.outputs["Color"], bsdf(m).inputs["Base Color"])
    for n, kw in (("Glass", {"Base Color": (0.2, 0.25, 0.28, 1), "Roughness": 0.03, "Alpha": 0.4}),
                  ("Paint_White", {"Base Color": (0.50, 0.020, 0.018, 1), "Roughness": 0.25}),
                  ("Paint_Color", {"Base Color": (0.28, 0.008, 0.008, 1), "Roughness": 0.25}),
                  ("Roof_Out", {"Base Color": (0.85, 0.85, 0.85, 1)})):
        m = by.get(n)
        if m and bsdf(m):
            for k, v in kw.items():
                bsdf(m).inputs[k].default_value = v
    for m in mats:
        m.name = "M_Bus2_" + m.name.split(".")[0]
    dg = bpy.context.evaluated_depsgraph_get()
    baked = []
    for o in keep:
        me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
        me.transform(o.matrix_world)
        b = bpy.data.objects.new(o.name + "_b", me); s.collection.objects.link(b); baked.append((b, o.name))
    for o in objs:
        bpy.data.objects.remove(o, do_unlink=True)
    R = Matrix.Rotation(-math.pi / 2, 4, 'Z')          # bus faces +Y in its file -> +X
    for b, _ in baked:
        b.data.transform(R)
    pts = [v.co for b, _ in baked for v in b.data.vertices]
    mn = Vector([min(p[i] for p in pts) for i in range(3)]); mx = Vector([max(p[i] for p in pts) for i in range(3)])
    T = Matrix.Translation((-(mn.x + mx.x) / 2, -(mn.y + mx.y) / 2, -mn.z))
    for b, _ in baked:
        b.data.transform(T)
    parts, wheels = [], {}
    for b, nm in baked:
        if nm.startswith("Wheel_"):
            ps = [v.co for v in b.data.vertices]
            c = Vector([(min(p[i] for p in ps) + max(p[i] for p in ps)) / 2 for i in range(3)])
            bone = ("wheel_f" if c.x > 0 else "wheel_r") + ("l" if c.y > 0 else "r")
            if bone in wheels:
                bone += "2"
            wheels[bone] = tuple(c); parts.append((b, bone))
        else:
            parts.append((b, "root"))
    print("KIT2 AMTS wheels", {k: tuple(round(x, 2) for x in v) for k, v in wheels.items()})
    finish_skel("SK_Bus_AMTS_Red_Drivable", parts, vehicle_bones("AMTS", wheels), "Drivable")
if BUS:
    try:
        drivable_amts(BUS)
    except Exception as ex:
        print("KIT2 AMTS drivable failed:", ex)

# ======================================================================== 2) Ahmedabad flavour: riverfront, vav, Uttarayan kites
SAND = MAT("Sandstone"); STEEL = MAT("Steel"); CONC = MAT("Concrete_Pole"); WOOD = MAT("Wood_Plain")
water = flat("Sabarmati_Water", (0.05, 0.12, 0.12), 0.04, 0.0)
promen = flat("Promenade_Concrete", (0.62, 0.58, 0.52), 0.8)
lawn = flat("Lawn", (0.12, 0.28, 0.06), 0.9)
lamp_glow = MAT("StreetLamp_Glow")

def riverfront_module():
    """20 m along +X. Water side = −Y. Lower walkway (z 0, 6 m), retaining wall, upper promenade (z 4, 10 m), ghat steps, railings."""
    L = 20.0
    p = [box(L / 2, -3.0, -0.6, L, 6.0, 0.6, promen),                                   # lower walkway
         box(L / 2, 0.3, -0.6, L, 0.6, 4.6, SAND),                                       # retaining wall
         box(L / 2, 5.6, -0.6, L, 10.0, 4.6, promen)]                                    # upper promenade (top at z 4)
    # ghat steps (x 6..14 m) as ONE closed solid: 12 steps of 0.333 m rise, 0.35 m tread, from the walkway up to the promenade
    prof = [(0.6, 0.0), (-12 * 0.35, 0.0)]
    for k in range(12):
        y = -(12 - k) * 0.35; z = (k + 1) * 4.0 / 12
        prof += [(y, z), (y + 0.35, z)]
    prof[-1] = (0.6, 4.0)
    me = bpy.data.meshes.new("ghat"); bm = bmesh.new()
    a = [bm.verts.new((6.0, y, z)) for y, z in prof]; b = [bm.verts.new((14.0, y, z)) for y, z in prof]
    bm.faces.new(a); bm.faces.new(b[::-1])
    n = len(prof)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((a[i], b[i], b[j], a[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(me); bm.free()
    ghat = bpy.data.objects.new("ghat", me); s.collection.objects.link(ghat); me.materials.append(SAND)
    p.append(ghat)
    for x in range(0, 20, 2):
        p.append(cyl(x + 1.0, -5.9, 0.0, 0.03, 1.0, STEEL, 8))                          # lower railing posts
        p.append(cyl(x + 1.0, 0.75, 4.0, 0.03, 1.0, STEEL, 8))                          # upper railing posts
    p.append(box(L / 2, -5.9, 0.95, L, 0.05, 0.05, STEEL)); p.append(box(L / 2, 0.75, 4.95, L, 0.05, 0.05, STEEL))
    p.append(box(L / 2, 8.5, 4.0, L, 3.0, 0.08, lawn))
    return finish("SM_Riverfront_Promenade_20m", p, "Landmarks",
                  collision=[(L / 2, -3.0, -0.6, L, 6.0, 0.6), (L / 2, 5.6, -0.6, L, 10.6, 4.6)])

riverfront_module()

def river_water():
    p = [box(10.0, -30.0, -1.0, 20.0, 48.0, 0.05, water)]
    return finish("SM_Sabarmati_Water_20m", p, "Landmarks", collision=[])

river_water()

def promenade_lamp():
    p = [cyl(0, 0, 0, 0.07, 4.2, STEEL, 10), box(0, 0, 4.2, 0.5, 0.5, 0.12, STEEL), box(0, 0, 4.1, 0.4, 0.4, 0.08, lamp_glow)]
    return finish("SM_PromenadeLamp", p, "Landmarks", collision=[(0, 0, 0, 0.2, 0.2, 4.2)])
promenade_lamp()

def bench():
    p = [box(0, 0, 0.42, 1.8, 0.45, 0.06, WOOD), box(0, 0.2, 0.48, 1.8, 0.05, 0.45, WOOD)]
    for x in (-0.75, 0.75):
        p.append(box(x, 0, 0, 0.08, 0.45, 0.42, STEEL))
    return finish("SM_Bench", p, "Landmarks")
bench()

def step_well():
    """Vav-inspired plaza: 24 x 24 m paved square with a 12 x 12 m pit stepping down 6 tiers to water,
    and four corner pavilions (chhatris)."""
    p = []
    for (cx, cy, w, d) in ((0, 9, 24, 6), (0, -9, 24, 6), (9, 0, 6, 12), (-9, 0, 6, 12)):
        p.append(box(cx, cy, -0.3, w, d, 0.3, SAND))
    for i in range(6):
        half_o = 6.0 - i * 0.9; half_i = half_o - 0.9; z = -(i + 1) * 0.9
        for (cx, cy, w, d) in ((0, (half_o + half_i) / 2, 2 * half_o, half_o - half_i), (0, -(half_o + half_i) / 2, 2 * half_o, half_o - half_i),
                               ((half_o + half_i) / 2, 0, half_o - half_i, 2 * half_i), (-(half_o + half_i) / 2, 0, half_o - half_i, 2 * half_i)):
            p.append(box(cx, cy, -6.2, w, d, 6.2 + z + 0.9, SAND))
    half = 6.0 - 6 * 0.9
    p.append(box(0, 0, -6.2, 2 * half, 2 * half, 0.6, water))
    for sx in (-1, 1):
        for sy in (-1, 1):
            cx, cy = sx * 9.5, sy * 9.5
            for px in (-1, 1):
                for py in (-1, 1):
                    p.append(cyl(cx + px * 1.1, cy + py * 1.1, 0, 0.14, 2.6, SAND, 8))
            p.append(box(cx, cy, 2.6, 2.8, 2.8, 0.25, SAND))
            bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=6, radius=1.3, location=(cx, cy, 2.85))
            dome = bpy.context.active_object; dome.scale = (1, 1, 0.8); bpy.ops.object.transform_apply(scale=True, location=False, rotation=False)
            bm = bmesh.new(); bm.from_mesh(dome.data)
            bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, 0), plane_no=(0, 0, 1), clear_inner=True)
            bm.to_mesh(dome.data); bm.free(); dome.data.materials.append(SAND); p.append(dome)
    for i in range(4):                                                     # carved railing along the pit edge
        a = i * math.pi / 2
        p.append(box(6.2 * math.cos(a), 6.2 * math.sin(a), 0, 12.4 if i % 2 else 0.25, 0.25 if i % 2 else 12.4, 0.8, SAND))
    return finish("SM_StepWell_Vav_Plaza", p, "Landmarks",
                  collision=[(0, 9, -0.3, 24, 6, 0.3), (0, -9, -0.3, 24, 6, 0.3), (9, 0, -0.3, 6, 12, 0.3), (-9, 0, -0.3, 6, 12, 0.3),
                             (0, 0, -6.2, 12, 12, 0.6)])
step_well()

def kite_texture(name, c1, c2):
    W = H = 128; arr = np.empty((H, W, 4), np.float32); arr[..., 3] = 1
    yy, xx = np.mgrid[0:H, 0:W]
    arr[..., :3] = c1; arr[yy > xx, :3] = c2
    arr[np.abs(yy - xx) < 2, :3] = 0.1; arr[np.abs(yy + xx - W) < 2, :3] = 0.1
    return save_image(name, arr)

KITE_COLS = [("RedYellow", (0.85, 0.08, 0.05), (0.95, 0.80, 0.10)), ("GreenWhite", (0.05, 0.55, 0.15), (0.95, 0.95, 0.92)),
             ("BluePink", (0.10, 0.30, 0.85), (0.95, 0.35, 0.60)), ("OrangePurple", (0.95, 0.45, 0.05), (0.45, 0.10, 0.60))]
def kite(nm, c1, c2):
    """Patang: diamond 0.55 m, bamboo spine and bow, small tail. Lies in the XZ plane facing −Y."""
    m = textured(f"Kite_{nm}", kite_texture(f"Kite_{nm}", c1, c2), rough=0.6)
    me = bpy.data.meshes.new("kite"); bm = bmesh.new()
    v = [bm.verts.new(c) for c in ((0, 0, 0.55), (0.28, 0, 0.30), (0, 0, 0.0), (-0.28, 0, 0.30))]
    f = bm.faces.new(v); uvl = bm.loops.layers.uv.verify()
    for l, uv in zip(f.loops, ((0, 1), (1, 1), (1, 0), (0, 0))):
        l[uvl].uv = uv
    t = [bm.verts.new(c) for c in ((0, 0, 0.02), (0.07, 0, -0.10), (-0.07, 0, -0.10))]
    bm.faces.new(t)
    bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new("kite", me); s.collection.objects.link(o); me.materials.append(m)
    spine = cyl(0, -0.01, 0.0, 0.004, 0.55, WOOD, 6)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.33, minor_radius=0.004, major_segments=24, minor_segments=4,
                                     location=(0, -0.01, 0.05), rotation=(math.pi / 2, 0, 0))
    bow = bpy.context.active_object; bow.data.materials.append(WOOD)
    bm = bmesh.new(); bm.from_mesh(bow.data)
    bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, 0.17), plane_no=(0, 1, 0), clear_inner=True)
    bm.to_mesh(bow.data); bm.free()
    return finish(f"SM_Kite_Patang_{nm}", [o, spine, bow], "Landmarks", collision=[])
for nm, c1, c2 in KITE_COLS:
    kite(nm, c1, c2)

def firki():
    p = [cyl(0, 0, 0.0, 0.03, 0.42, WOOD, 8), cyl(0, 0, 0.08, 0.11, 0.26, flat("Manja_String", (0.85, 0.15, 0.40), 0.5), 16),
         cyl(0, 0, 0.06, 0.13, 0.02, WOOD, 12), cyl(0, 0, 0.34, 0.13, 0.02, WOOD, 12)]
    return finish("SM_Firki_StringSpool", p, "Landmarks")
firki()

# ======================================================================== 3) NPCs (shared skeleton, Walk + Idle)
def skin_mat(i):
    return flat(f"Skin_{i}", ((0.48, 0.30, 0.20), (0.38, 0.23, 0.15), (0.56, 0.37, 0.25))[i], 0.6)
HAIR = flat("Hair_Black", (0.02, 0.02, 0.02), 0.5)
SANDAL = flat("Sandal_Brown", (0.12, 0.07, 0.04), 0.7)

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

def person(name, k, top, bottom, skin_i, style):
    """Low-poly person facing +X, 1.70 m x k. style: kurta, saree, kurti, uniform, school, chaiwala."""
    S = skin_mat(skin_i); parts = []
    def add(o, bone):
        o.data.transform(Matrix.Scale(k, 4)); o.location = o.location * k
        parts.append((o, bone))
    add(sphere((0, 0, 1.60), 0.105, (0.9, 0.85, 1.05), S), "head")
    add(sphere((-0.015, 0, 1.645), 0.11, (0.92, 0.9, 0.72), HAIR), "head")
    for y in (0.035, -0.035):
        add(sphere((0.093, y, 1.62), 0.012, (1, 1, 1), HAIR, 6, 4), "head")
    add(cyl(0, 0, 1.42, 0.045, 0.1, S, 10), "spine")
    add(box(0, 0, 0.99, 0.22, 0.36, 0.46, top), "spine")
    add(box(0, 0, 0.86, 0.2, 0.32, 0.18, bottom if style not in ("saree",) else top), "pelvis")
    full_sleeve = style in ("kurta", "uniform", "kurti")
    for side, y in (("l", 1), ("r", -1)):
        add(cyl_at((0, 0.225 * y, 1.28), 0.047, 0.29, top, 10), f"upperarm_{side}")
        add(cyl_at((0, 0.245 * y, 1.01), 0.04, 0.27, top if full_sleeve else S, 10), f"lowerarm_{side}")
        add(sphere((0, 0.25 * y, 0.85), 0.045, (1, 0.8, 1.2), flat("Glove_White", (0.9, 0.9, 0.88), 0.6) if style == "uniform" else S, 8, 6), f"lowerarm_{side}")
        if style != "saree":
            add(cyl_at((0, 0.1 * y, 0.735), 0.07, 0.44, bottom, 10), f"thigh_{side}")
            add(cyl_at((0, 0.1 * y, 0.30), 0.055, 0.45, S if style == "school" else bottom, 10), f"calf_{side}")
        add(box(0.05, 0.1 * y, 0.0, 0.22, 0.09, 0.06, SANDAL), f"calf_{side}")
    if style in ("kurta", "kurti"):
        add(cone(0, 0, 0.60 if style == "kurta" else 0.55, 0.21, 0.18, 0.40, top, 12), "pelvis")       # kurta / kurti hem
    if style == "saree":
        add(cone(0, 0, 0.03, 0.30, 0.17, 0.98, bottom, 16), "pelvis")                                 # saree pleats
        pallu = box(0.02, 0.08, 1.0, 0.02, 0.18, 0.5, bottom, rot=0.0); pallu.rotation_euler = (0.5, 0, 0); add(pallu, "spine")
        add(sphere((-0.11, 0, 1.6), 0.06, (1, 1, 1), HAIR, 8, 6), "head")                             # bun
    if style == "uniform":
        cap = flat("Cap_White", (0.92, 0.92, 0.9), 0.5)
        add(cyl(0, 0, 1.68, 0.11, 0.07, cap, 14), "head"); add(cyl(0.05, 0, 1.68, 0.12, 0.012, cap, 14), "head")
        add(box(0, 0, 0.95, 0.23, 0.37, 0.05, flat("Belt_Brown", (0.18, 0.10, 0.05), 0.5)), "pelvis")
    if style == "school":
        add(box(-0.17, 0, 1.0, 0.12, 0.28, 0.36, flat("Backpack_Red", (0.6, 0.06, 0.05), 0.6)), "spine")
    if style == "chaiwala":
        add(cyl_at((0.06, -0.25, 0.80), 0.07, 0.14, STEEL, 12), "lowerarm_r")
        add(cone(0.14, -0.25, 0.80, 0.02, 0.008, 0.08, STEEL, 6, rot=(0, -1.0, 0)), "lowerarm_r")
    ao = human_bones(name, k)
    finish_skel(name, parts, ao, "Characters", anim=True)

PEOPLE = [("SK_NPC_Man_Kurta", 1.0, flat("Cloth_Cream", (0.85, 0.82, 0.74), 0.8), flat("Cloth_White", (0.88, 0.88, 0.86), 0.8), 0, "kurta"),
          ("SK_NPC_Woman_Saree", 0.95, flat("Cloth_Maroon", (0.45, 0.05, 0.10), 0.7), flat("Cloth_Saree_Orange", (0.85, 0.40, 0.04), 0.6), 1, "saree"),
          ("SK_NPC_Woman_Kurti", 0.95, flat("Cloth_Teal", (0.05, 0.40, 0.40), 0.7), flat("Cloth_Black", (0.05, 0.05, 0.05), 0.7), 2, "kurti"),
          ("SK_NPC_Kid_School", 0.68, flat("Cloth_ShirtWhite", (0.9, 0.9, 0.9), 0.7), flat("Cloth_Navy", (0.03, 0.06, 0.20), 0.7), 2, "school"),
          ("SK_NPC_ChaiWala", 1.0, flat("Cloth_Vest_Grey", (0.35, 0.35, 0.36), 0.8), flat("Cloth_Brown", (0.30, 0.20, 0.12), 0.8), 1, "chaiwala"),
          ("SK_NPC_TrafficCop", 1.02, flat("Cloth_Khaki", (0.55, 0.45, 0.28), 0.7), flat("Cloth_Khaki2", (0.50, 0.41, 0.25), 0.7), 0, "uniform")]
for args in PEOPLE:
    person(*args)

def make_actions(ao):
    """Walk (30 frames, in place) and Idle (60 frames). Rotations given in armature space, converted to each bone."""
    ao.animation_data_create()
    rest = {b.name: b.matrix_local.to_quaternion() for b in ao.data.bones}
    def key(pb, f, axis, deg):
        q = rest[pb.name].inverted() @ Quaternion(axis, math.radians(deg)) @ rest[pb.name]
        pb.rotation_mode = 'QUATERNION'; pb.rotation_quaternion = q; pb.keyframe_insert("rotation_quaternion", frame=f)
    acts = {}
    for act_name, length in (("Walk", 30), ("Idle", 60)):
        act = bpy.data.actions.new(act_name); ao.animation_data.action = act
        pbs = ao.pose.bones
        for f in range(1, length + 2, 2):
            t = 2 * math.pi * (f - 1) / length
            if act_name == "Walk":
                key(pbs["thigh_l"], f, (0, 1, 0), -26 * math.sin(t)); key(pbs["thigh_r"], f, (0, 1, 0), 26 * math.sin(t))
                key(pbs["calf_l"], f, (0, 1, 0), 18 + 18 * math.sin(t + math.pi / 2))
                key(pbs["calf_r"], f, (0, 1, 0), 18 + 18 * math.sin(t - math.pi / 2))
                key(pbs["upperarm_l"], f, (0, 1, 0), 20 * math.sin(t)); key(pbs["upperarm_r"], f, (0, 1, 0), -20 * math.sin(t))
                key(pbs["lowerarm_l"], f, (0, 1, 0), -12); key(pbs["lowerarm_r"], f, (0, 1, 0), -12)
                key(pbs["spine"], f, (0, 0, 1), 5 * math.sin(t)); key(pbs["head"], f, (0, 0, 1), -4 * math.sin(t))
                pb = pbs["pelvis"]; pb.location = (0, 0.025 * abs(math.cos(t)), 0); pb.keyframe_insert("location", frame=f)
            else:
                key(pbs["spine"], f, (0, 1, 0), 1.5 * math.sin(t)); key(pbs["head"], f, (0, 0, 1), 12 * math.sin(t / 2 if False else t))
                key(pbs["upperarm_l"], f, (1, 0, 0), 3 + 2 * math.sin(t)); key(pbs["upperarm_r"], f, (1, 0, 0), -3 - 2 * math.sin(t))
                for nm in ("thigh_l", "thigh_r", "calf_l", "calf_r", "lowerarm_l", "lowerarm_r"):
                    key(pbs[nm], f, (0, 1, 0), 0)
                pb = pbs["pelvis"]; pb.location = (0, 0.006 * math.sin(t), 0); pb.keyframe_insert("location", frame=f)
        act.use_fake_user = True
        acts[act_name] = act
        for pb in ao.pose.bones:
            pb.rotation_quaternion = (1, 0, 0, 0); pb.location = (0, 0, 0)
    ao.animation_data.action = acts["Idle"]
    return acts

ADULT_ACTS = make_actions(SKELETAL["SK_NPC_Man_Kurta"][1])
for name, (mesh, ao, folder, anim) in SKELETAL.items():
    if anim and name != "SK_NPC_Man_Kurta":
        ao.animation_data_create()
        ao.animation_data.action = ADULT_ACTS["Idle"]
        try:
            if ADULT_ACTS["Idle"].slots:
                ao.animation_data.action_slot = ADULT_ACTS["Idle"].slots[0]
        except Exception:
            pass

# ======================================================================== 4) monsoon + night
asph_wet = flat("Asphalt_Wet", (0.018, 0.018, 0.02), 0.06)
puddle_m = flat("Puddle_Water", (0.02, 0.03, 0.035), 0.01)
tarp_m = flat("Tarpaulin_Blue", (0.05, 0.20, 0.55), 0.7)

def wet_road(src_name, new_name):
    src = bpy.data.objects[src_name]
    o = src.copy(); o.data = src.data.copy(); s.collection.objects.link(o)
    for i, m in enumerate(o.data.materials):
        if m and m.name == "M_Asphalt":
            o.data.materials[i] = asph_wet
    o.name = new_name; o.data.name = new_name
    ucx = []
    for u in [x for x in bpy.data.objects if x.name.startswith(f"UCX_{src_name}_")]:
        c = u.copy(); c.data = u.data.copy(); c.name = u.name.replace(src_name, new_name); s.collection.objects.link(c); ucx.append(c)
    to_collection(new_name, [o] + ucx); o["kit_folder"] = "Monsoon"
    ASSETS[new_name] = (o, ucx, "Monsoon"); print("KIT2 asset", new_name)
for nm in ("SM_Road_Main_Straight_10m", "SM_Road_Main_Crossing_10m", "SM_Road_Cross_Straight_10m", "SM_Road_Junction"):
    wet_road(nm, nm.replace("SM_Road", "SM_RoadWet"))

def puddle(i, r, seed):
    rr = random.Random(seed); n = 24
    me = bpy.data.meshes.new("puddle"); bm = bmesh.new()
    vs = []
    for k in range(n):
        a = 2 * math.pi * k / n; rad = r * (0.75 + 0.35 * rr.random())
        vs.append(bm.verts.new((rad * math.cos(a) * 1.4, rad * math.sin(a), 0.004)))
    bm.faces.new(vs); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new("puddle", me); s.collection.objects.link(o); me.materials.append(puddle_m)
    return finish(f"SM_Puddle_{'ABC'[i]}", [o], "Monsoon", collision=[])
for i, (r, sd) in enumerate(((0.6, 1), (1.2, 2), (2.0, 3))):
    puddle(i, r, sd)

def umbrella(nm, col):
    m = flat(f"Umbrella_{nm}", col, 0.5)
    # pivot = the grip (top of the hooked handle), so it can be attached to a hand socket
    p = [cone(0, 0, 0.80, 0.55, 0.02, 0.32, m, 8), cyl(0, 0, 0.0, 0.012, 1.15, STEEL, 6), cyl(0, 0, 1.12, 0.01, 0.08, STEEL, 6)]
    bpy.ops.mesh.primitive_torus_add(major_radius=0.06, minor_radius=0.012, major_segments=12, minor_segments=4, location=(0.06, 0, 0.0),
                                     rotation=(math.pi / 2, 0, 0))
    h = bpy.context.active_object; h.data.materials.append(WOOD)
    bm = bmesh.new(); bm.from_mesh(h.data)
    bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0.06, 0, 0.0), plane_no=(0, 0, 1), clear_outer=True)
    bm.to_mesh(h.data); bm.free(); p.append(h)
    return finish(f"SM_Umbrella_Open_{nm}", p, "Monsoon", collision=[])
umbrella("Black", (0.02, 0.02, 0.02)); umbrella("Floral", (0.75, 0.15, 0.35))

def tarp_sheet():
    """Sagging tarpaulin awning 4 x 3 m, tied at four corners (front corners at 2.4 m, back at 3.0 m)."""
    bpy.ops.mesh.primitive_grid_add(x_subdivisions=16, y_subdivisions=12, size=1, location=(0, 0, 0))
    o = bpy.context.active_object; o.scale = (4, 3, 1); bpy.ops.object.transform_apply(scale=True, location=False, rotation=False)
    for v in o.data.vertices:
        u = (v.co.x + 2) / 4; w = (v.co.y + 1.5) / 3
        v.co.z = 2.4 + 0.6 * w - 0.35 * 4 * u * (1 - u) * (0.4 + 0.6 * 4 * w * (1 - w))
    o.data.materials.append(tarp_m)
    so = o.modifiers.new("Thick", 'SOLIDIFY'); so.thickness = 0.01
    p = [o]
    for x in (-2, 2):
        p.append(cyl(x, -1.5, 0, 0.03, 2.4, WOOD, 6)); p.append(cyl(x, 1.5, 0, 0.03, 3.0, WOOD, 6))
    return finish("SM_Tarpaulin_Awning", p, "Monsoon", collision=[(x, y, 0, 0.1, 0.1, 2.4) for x in (-2, 2) for y in (-1.5, 1.5)])
tarp_sheet()

def tarp_cover():
    """Blue tarp thrown over a thela/cart (about 2.3 x 1.3 m), lumpy draped shape."""
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 0.55)); o = bpy.context.active_object
    o.scale = (2.4, 1.35, 1.1); bpy.ops.object.transform_apply(scale=True, location=False, rotation=False)
    sub = o.modifiers.new("Sub", 'SUBSURF'); sub.levels = 3
    dm = o.modifiers.new("Lumps", 'DISPLACE'); tx = bpy.data.textures.new("tarp_lumps", 'CLOUDS'); tx.noise_scale = 0.35; dm.texture = tx; dm.strength = 0.08
    o.data.materials.append(tarp_m)
    for p in o.data.polygons:
        p.use_smooth = True
    return finish("SM_Tarpaulin_CartCover", [o], "Monsoon")
tarp_cover()

# ======================================================================== export everything new
for name, (o, ucx, folder) in ASSETS.items():
    export_fbx([o] + ucx, os.path.join(OUT, folder, name + ".fbx"))
    export_lods(name, o)
print("KIT2 static exported", len(ASSETS))
for name in SKELETAL:
    export_skel(name)

# ======================================================================== levels
def copy_into(coll, src, x, y, rot=0.0, z=0.0):
    o = src.copy(); o.location = (x, y, z); o.rotation_euler = (0, 0, rot); coll.objects.link(o); return o

# --- Monsoon night street: the main level with wet roads, puddles, umbrellas, tarps (lamp lights included)
main = bpy.data.collections["Level"]
mon = bpy.data.collections.new("MonsoonLevel"); s.collection.children.link(mon)
wet_map = {"Road_Main_Straight_10m": "SM_RoadWet_Main_Straight_10m", "Road_Main_Crossing_10m": "SM_RoadWet_Main_Crossing_10m",
           "Road_Cross_Straight_10m": "SM_RoadWet_Cross_Straight_10m", "Road_Junction": "SM_RoadWet_Junction"}
for o in main.objects:
    base = o.name.split("_L")[0]
    src = ASSETS[wet_map[base]][0] if base in wet_map else None
    c = (src if src else o).copy(); c.matrix_world = o.matrix_world.copy(); mon.objects.link(c)
for i in range(26):
    nm = ("SM_Puddle_A", "SM_Puddle_B", "SM_Puddle_C")[i % 3]
    x = rnd.uniform(-140, 140); y = rnd.choice((-1, 1)) * rnd.uniform(1.5, RH - 0.6)
    copy_into(mon, ASSETS[nm][0], x, y, rnd.uniform(0, math.pi), 0.0)
for x, y in ((-46.5, -(RH + 1.0)), (-44.0, -(RH + 2.5)), (41, RH + 1.2), (-72, -(RH + 2.2))):
    copy_into(mon, ASSETS[rnd.choice(["SM_Umbrella_Open_Black", "SM_Umbrella_Open_Floral"])][0], x, y, rnd.uniform(0, 6), KERB_H + 0.85)
copy_into(mon, ASSETS["SM_Tarpaulin_Awning"][0], -48, -(RH + FP / 2) - 0.2, math.pi, KERB_H)
copy_into(mon, ASSETS["SM_Tarpaulin_CartCover"][0], 42, RH + FP / 2 - 0.3, 0.0, KERB_H)
export_fbx(list(mon.objects), os.path.join(OUT, "Level", "Ahmedabad_Street_Level_MonsoonNight.fbx"), types={'MESH', 'LIGHT'})
print("KIT2 monsoon level objects", len(mon.objects))

# --- Uttarayan: the main level (dry) with kites on rooftops, in the sky and stuck in wires/trees, plus strings
utt = bpy.data.collections.new("UttarayanLevel"); s.collection.children.link(utt)
for o in main.objects:
    if o.type == 'LIGHT':
        continue
    c = o.copy(); c.matrix_world = o.matrix_world.copy(); utt.objects.link(c)
kites = [ASSETS[f"SM_Kite_Patang_{n}"][0] for n, _, _ in KITE_COLS]
roof_tops = []
for o in main.objects:
    if o.name.startswith("Building_"):
        top = max((o.matrix_world @ v.co).z for v in o.data.vertices)
        roof_tops.append((o.matrix_world.translation.copy(), top))
string_objs = []
for (pos, top) in roof_tops[::2]:
    k = rnd.choice(kites)
    sky = Vector((pos.x + rnd.uniform(-25, 25), pos.y + rnd.uniform(-20, 20), top + rnd.uniform(25, 55)))
    kc = copy_into(utt, k, sky.x, sky.y, rnd.uniform(0, 6), sky.z); kc.scale = (2.2, 2.2, 2.2); kc.rotation_euler = (rnd.uniform(-0.3, 0.3), 0, rnd.uniform(0, 6))
    cu = bpy.data.curves.new("manja", 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = 0.006
    sp = cu.splines.new('POLY'); sp.points.add(11)
    a = Vector((pos.x, pos.y, top + 1.0))
    for i in range(12):
        t = i / 11; p_ = a.lerp(sky, t); p_.z -= 6 * 4 * t * (1 - t)
        sp.points[i].co = (*p_, 1)
    so = bpy.data.objects.new("Manja", cu); s.collection.objects.link(so); cu.materials.append(flat("Manja_String", (0.85, 0.15, 0.40), 0.5))
    string_objs.append(so)
    copy_into(utt, ASSETS["SM_Firki_StringSpool"][0], pos.x + 1.0, pos.y, 0.0, top + 0.9)
    for j in range(rnd.randint(1, 2)):                                           # kites lying on the terrace
        kl = copy_into(utt, rnd.choice(kites), pos.x + rnd.uniform(-3, 3), pos.y + rnd.uniform(-3, 3), 0, top + 0.95)
        kl.rotation_euler = (math.pi / 2, 0, rnd.uniform(0, 6))
for x in (-110, -50, 10, 70, 130):                                                # kites caught in the power lines
    kc = copy_into(utt, rnd.choice(kites), x, RH + FP - 0.35, 0.3, 7.6)
strings = join(string_objs, "SM_ManjaStrings_Level")
for c in list(strings.users_collection):
    c.objects.unlink(strings)
utt.objects.link(strings)
export_fbx(list(utt.objects), os.path.join(OUT, "Level", "Ahmedabad_Uttarayan_Level.fbx"))
print("KIT2 uttarayan level objects", len(utt.objects))

# --- Riverfront: 8 promenade modules (160 m) with water, lamps, benches, NPC placeholders, and the vav plaza inland
riv = bpy.data.collections.new("RiverfrontLevel"); s.collection.children.link(riv)
for k in range(8):
    copy_into(riv, ASSETS["SM_Riverfront_Promenade_20m"][0], k * 20 - 80, 0)
    copy_into(riv, ASSETS["SM_Sabarmati_Water_20m"][0], k * 20 - 80, 0)
    for x in (4, 14):
        copy_into(riv, ASSETS["SM_PromenadeLamp"][0], k * 20 - 80 + x, 2.0, 0, 4.0)
        copy_into(riv, ASSETS["SM_Bench"][0], k * 20 - 80 + x + 3, 7.0, math.pi, 4.0)
copy_into(riv, ASSETS["SM_StepWell_Vav_Plaza"][0], 0, 32, 0, 4.0)
for i, x in enumerate((-60, -20, 25, 55)):
    copy_into(riv, ASSETS[f"SM_Kite_Patang_{KITE_COLS[i][0]}"][0], x, -20, 0, 30).scale = (2.5, 2.5, 2.5)
export_fbx(list(riv.objects), os.path.join(OUT, "Level", "Ahmedabad_Riverfront_Level.fbx"))
print("KIT2 riverfront level objects", len(riv.objects))

bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "Ahmedabad_GameAssets.blend"))
print("KIT2 DONE static", len(ASSETS), "skeletal", len(SKELETAL))

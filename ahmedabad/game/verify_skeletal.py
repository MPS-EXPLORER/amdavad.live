"""Re-import skeletal FBX files (Drivable/, Characters/) and report bones, skinning and animations."""
import bpy, os, sys, glob
root = sys.argv[sys.argv.index("--") + 1]
for path in sorted(glob.glob(os.path.join(root, "Drivable", "*.fbx")) + glob.glob(os.path.join(root, "Characters", "*.fbx"))):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=path)
    arms = [o for o in bpy.context.scene.objects if o.type == 'ARMATURE']
    meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    arm = arms[0] if arms else None
    bones = [b.name for b in arm.data.bones] if arm else []
    m = meshes[0] if meshes else None
    groups = sorted({g.name for g in m.vertex_groups}) if m else []
    unweighted = 0
    if m:
        unweighted = sum(1 for v in m.data.vertices if not v.groups)
    acts = [(a.name, tuple(int(x) for x in a.frame_range)) for a in bpy.data.actions]
    dims = m.dimensions if m else None
    print(f"SKEL {os.path.basename(path):34s} arm={arm.name if arm else None} bones={len(bones)} "
          f"skinned_groups={len(groups)} unweighted_verts={unweighted} size=({dims.x:.2f},{dims.y:.2f},{dims.z:.2f}) actions={acts}")

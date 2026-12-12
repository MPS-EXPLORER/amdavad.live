"""Re-import every exported FBX into an empty scene and report what an engine would receive."""
import bpy, os, sys, glob
root = sys.argv[sys.argv.index("--") + 1]
for path in sorted(glob.glob(os.path.join(root, "**", "*.fbx"), recursive=True)):
    if "Level" in path:
        continue
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=path)
    objs = list(bpy.context.scene.objects)
    meshes = [o for o in objs if o.type == 'MESH' and not o.name.startswith("UCX_")]
    ucx = [o for o in objs if o.name.startswith("UCX_")]
    dims = meshes[0].dimensions if meshes else None
    mats, texs, missing = set(), [], []
    for o in meshes:
        for m in o.data.materials:
            if not m:
                continue
            mats.add(m.name)
            for n in (m.node_tree.nodes if m.node_tree else []):
                if n.type == 'TEX_IMAGE' and n.image:
                    ok = n.image.has_data or n.image.packed_file is not None or os.path.exists(bpy.path.abspath(n.image.filepath))
                    try:
                        n.image.pixels[0]; ok = True
                    except Exception:
                        pass
                    (texs if ok else missing).append(n.image.name)
    o = meshes[0]
    pts = [o.matrix_world @ v.co for v in o.data.vertices]
    mn = [min(p[i] for p in pts) for i in range(3)]; mx = [max(p[i] for p in pts) for i in range(3)]
    print(f"VERIFY {os.path.basename(path):34s} meshes={len(meshes)} ucx={len(ucx)} "
          f"size_m=({dims.x:.2f},{dims.y:.2f},{dims.z:.2f}) mats={len(mats)} tex_ok={len(set(texs))} tex_missing={sorted(set(missing))}")
    print(f"PIVOT  {os.path.basename(path):34s} x[{mn[0]:.2f},{mx[0]:.2f}] y[{mn[1]:.2f},{mx[1]:.2f}] z[{mn[2]:.2f},{mx[2]:.2f}]")

"""Footprints of the SG Highway landmark models (assets/city/sg) as 4 m cells in game coordinates, for the streamed city to keep off.
blender -b --factory-startup --python tools/city3_sg_cells.py -- <game dir> <game dir>/map/city3/sg_cells.json"""
import bpy, sys, json, math
import numpy as np
a = sys.argv[sys.argv.index('--')+1:]
GAME, OUT = a[0], a[1]
sg = json.load(open(GAME+'/map/sg.json', encoding='utf-8'))
L = sg['lm']; ox, oz = float(L['origin'][0]), float(L['origin'][1]); sx, sz = float(L['sx'])/1000, -float(L['sz'])/1000
cells = {}
for k in ['shilp', 'novotel', 'mondeal', 'crowne', 'shapath', 'westgate', 'privilon', 'temple', 'malls', 'lattice', 'rising']:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=GAME+'/assets/city/sg/'+k+'.glb')
    dg = bpy.context.evaluated_depsgraph_get(); S = set()
    for ob in bpy.context.scene.objects:
        if ob.type != 'MESH': continue
        me = ob.evaluated_get(dg).to_mesh(); M = np.array(ob.matrix_world)
        co = np.empty(len(me.vertices)*3); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
        co = co@M[:3, :3].T+M[:3, 3]
        if not len(co): continue
        h = co[:, 2].max()-co[:, 2].min()
        if h < 3 or co[:, 2].min() > 6: continue            # ground pieces and things up in the air
        me.calc_loop_triangles(); tri = np.empty(len(me.loop_triangles)*3, np.int64); me.loop_triangles.foreach_get('vertices', tri); tri = tri.reshape(-1, 3)
        gx = ox+co[:, 0]*sx; gz = oz+(-co[:, 1])*sz        # glTF z = -Blender y
        A, B, C = [np.column_stack([gx[tri[:, i]], gz[tri[:, i]]]) for i in range(3)]
        for u in np.linspace(0, 1, 6):
            for v in np.linspace(0, 1-u, max(1, int(6*(1-u)))):
                q = A+(B-A)*u+(C-A)*v
                for i, j in zip(np.floor(q[:, 0]/4).astype(int), np.floor(q[:, 1]/4).astype(int)): S.add((int(i), int(j)))
        ob.evaluated_get(dg).to_mesh_clear()
    print(k, len(S), flush=True)
    for c in S: cells[c] = 1
out = sorted(cells)
json.dump({'c': 4, 'cells': [i*100000+j for i, j in out]}, open(OUT, 'w'))
print('cells', len(out))

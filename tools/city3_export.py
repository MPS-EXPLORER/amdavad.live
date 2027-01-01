"""The whole city from the Blender project (ahmedabad_city) as streamed map blocks for the game: map/city3/.

Run with Blender's Python (it has numpy):  python.exe tools/city3_export.py [path to ahmedabad_city]

The Blender city and the game share one frame (ahmedabad_city/tools/geo.py): game x = city x - GX, game z = GY - city y.
Out: map/city3/<pi>_<pj>.bin, one per 2 km block (5 x 5 of the game's 400 m tiles), and map/city3/index.json
(which also carries map/city3/sg_cells.json, the SG Highway landmarks' footprints from tools/city3_sg_cells.py).
Then run  node tools/city3_edges.js  (houses on a neighbouring block's street) and raise index.json's ?v= in index.html.

A block, little-endian, every section padded to 4 bytes:
  Int32 header [magic 0x33435931, version, tiles, buildings, vertices, trees, roads, road points]
  Int32 per tile [ti, tj, b0, nb, v0, t0, nt, r0, nr, p0]   (ti, tj = floor(x / 400), floor(z / 400); *0 = first item in the block's lists)
  Uint8 vertices per building, Uint16 height (dm), Uint8 style, Uint16 seed
  Int16 x, z of every building corner (dm from its tile's centre)
  Int16 x, z of every tree (dm from its tile's centre), Uint8 kind (0 neem, 1 banyan, 2 ashoka, 3 palm, 4 small), Uint8 size * 64
  Uint8 road class (0 main .. 3 lane), Uint8 width * 4, Uint16 points per road, Int16 x, z of the points (dm from the tile's centre)
Roads: only the Blender roads the game does not already have (its city, area and region roads, rasterised at 4 m), no bridges or tunnels.
"""
import sys, os, json, math, pickle, struct, time
import numpy as np

SRC = sys.argv[1] if len(sys.argv) > 1 else r'C:\Users\Kishan\Desktop\ahmedabad_city'
GAME = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(GAME, 'map', 'city3')
KX = 111320*math.cos(math.radians(23.0245)); GX = (72.6908-72.58)*KX; GY = -(23.03-23.0245)*110574.0
T, P = 400, 2000          # the game's tile, one block = 5 x 5 tiles
T0 = time.time()
def log(*a): print('[%5.1fs]' % (time.time()-T0), *a, flush=True)


def gxz(v):
    return np.column_stack([v[:, 0].astype(np.float64)-GX, GY-v[:, 1].astype(np.float64)])


# ---------- the game's own roads, rasterised (4 m) to leave out the Blender roads it already has
def game_roads():
    segs = []                          # (ax, az, bx, bz, half width)
    J = lambda f: json.load(open(os.path.join(GAME, 'map', f), encoding='utf-8'))
    RW = [14, 10, 5.5, 3.5]
    for f in ['city.json', 'narol.json', 'sabarmati.json', 'bapunagar.json', 'sg.json', 'nikol.json', 'naroda.json', 'vastral.json', 'vatva.json']:
        j = J(f); W = j.get('w')
        for i, r in enumerate(j['r']):
            w = (W[i]/10 if W and W[i] else RW[r[0]])/2
            x, z = r[1]/10, r[2]/10
            for k in range(3, len(r)-1, 2):
                nx, nz = x+r[k]/10, z+r[k+1]/10; segs.append((x, z, nx, nz, w)); x, z = nx, nz
    rg = J('region.json')
    for key in ('roads', 'fly'):
        for r in rg.get(key, []):
            w = r[0]/2
            for k in range(2, len(r)-3, 2): segs.append((r[k], r[k+1], r[k+2], r[k+3], w))
    return np.array(segs, np.float64)


def raster(segs, X0, Z0, nx, nz, res=4.0):
    M = np.zeros((nz, nx), bool)
    a, b, w = segs[:, :2], segs[:, 2:4], segs[:, 4]
    L = np.hypot(*(b-a).T); n = np.maximum(1, np.ceil(L/2)).astype(np.int64)
    for wk in np.unique(np.round(w)):          # per width: samples along and across
        m = np.round(w) == wk
        if not m.any(): continue
        A, B, N, LL = a[m], b[m], n[m], L[m]
        idx = np.repeat(np.arange(len(A)), N+1); t = (np.arange(len(idx))-np.repeat(np.cumsum(N+1)-(N+1), N+1))/np.repeat(N, N+1)
        Pt = A[idx]+(B[idx]-A[idx])*t[:, None]
        d = (B-A)/np.maximum(LL, 1e-6)[:, None]; nrm = np.column_stack([-d[:, 1], d[:, 0]])[idx]
        for o in np.arange(-wk, wk+.01, 2.0):
            q = Pt+nrm*o; i = ((q[:, 0]-X0)/res).astype(np.int64); j = ((q[:, 1]-Z0)/res).astype(np.int64)
            k = (i >= 0) & (i < nx) & (j >= 0) & (j < nz); M[j[k], i[k]] = True
    return M


def main():
    os.makedirs(OUT, exist_ok=True)
    B = pickle.load(open(os.path.join(SRC, 'map', 'buildings.pkl'), 'rb')); log('buildings', len(B['h']))
    V, off = B['v'], B['off']; n = np.diff(off)
    G = gxz(V)
    cx = np.add.reduceat(G[:, 0], off[:-1])/n; cz = np.add.reduceat(G[:, 1], off[:-1])/n
    keep = (n >= 3) & (n <= 255)
    ti, tj = np.floor(cx/T).astype(np.int64), np.floor(cz/T).astype(np.int64)
    H = np.clip(np.round(B['h'].astype(np.float64)*10), 10, 65535).astype(np.uint16)
    ST = B['st'].astype(np.uint8); SD = B['seed'].astype(np.uint16)

    TR = np.load(os.path.join(SRC, 'map', 'trees.npy')); log('trees', len(TR))
    TG = gxz(TR[:, :2]); tti, ttj = np.floor(TG[:, 0]/T).astype(np.int64), np.floor(TG[:, 1]/T).astype(np.int64)
    TK = TR[:, 2].astype(np.uint8); TS = np.clip(np.round(TR[:, 3]*64), 1, 255).astype(np.uint8)

    L = pickle.load(open(os.path.join(SRC, 'map', 'layers.pkl'), 'rb'))
    segs = game_roads(); log('game road pieces', len(segs))
    X0, Z0, X1, Z1 = -29000.0, -17000.0, 15000.0, 16500.0; res = 4.0
    nx, nz = int((X1-X0)/res), int((Z1-Z0)/res)
    M = raster(segs, X0, Z0, nx, nz, res); log('raster', M.sum())
    CLS = {'motorway': 0, 'trunk': 0, 'primary': 0, 'motorway_link': 1, 'trunk_link': 1, 'primary_link': 1, 'secondary': 1, 'secondary_link': 1, 'tertiary': 1, 'tertiary_link': 2,
           'residential': 2, 'unclassified': 2, 'living_street': 2, 'road': 2, 'construction': 2, 'service': 3, 'pedestrian': 3}
    roads = []                                  # (ti, tj, class, width, pts[k, 2])
    kept = dropped = 0
    for r in L['roads']:
        if r.get('br') or r.get('tun') or r.get('lay', 0) != 0 or r.get('area'): continue
        c = CLS.get(r.get('k'))
        if c is None: continue
        p = gxz(np.asarray(r['p'], np.float64)); w = float(r.get('w') or [14, 10, 5.5, 3.5][c])
        # pieces of about 120 m, each kept unless the game's roads already cover most of it
        seg = np.hypot(*(p[1:]-p[:-1]).T); cum = np.concatenate([[0], np.cumsum(seg)]); tot = cum[-1]
        if tot < 4: continue
        npc = max(1, int(round(tot/120))); cuts = np.linspace(0, tot, npc+1)
        for a, b in zip(cuts[:-1], cuts[1:]):
            inner = (cum > a) & (cum < b)
            q = np.vstack([np.interp([a], cum, p[:, 0]).tolist()+np.interp([a], cum, p[:, 1]).tolist(), p[inner],
                           np.interp([b], cum, p[:, 0]).tolist()+np.interp([b], cum, p[:, 1]).tolist()])
            s = np.linspace(a, b, max(2, int((b-a)/4)+1)); sx, sz = np.interp(s, cum, p[:, 0]), np.interp(s, cum, p[:, 1])
            i = ((sx-X0)/res).astype(np.int64); j = ((sz-Z0)/res).astype(np.int64); ok = (i >= 0) & (i < nx) & (j >= 0) & (j < nz)
            cov = M[j[ok], i[ok]].mean() if ok.any() else 0
            if cov > .5: dropped += 1; continue
            m = q[len(q)//2]; roads.append((int(math.floor(m[0]/T)), int(math.floor(m[1]/T)), c, w, q)); kept += 1
    log('road pieces kept', kept, 'left to the game', dropped)

    # ---------- blocks
    tiles = {}
    order = np.lexsort((tj, ti)); order = order[keep[order]]
    tb = np.stack([ti[order], tj[order]], 1)
    cut = np.nonzero(np.any(np.diff(tb, axis=0) != 0, axis=1))[0]+1
    for g in np.split(order, cut):
        tiles.setdefault((int(ti[g[0]]), int(tj[g[0]])), {})['b'] = g
    to = np.lexsort((ttj, tti)); tb2 = np.stack([tti[to], ttj[to]], 1); cut = np.nonzero(np.any(np.diff(tb2, axis=0) != 0, axis=1))[0]+1
    for g in np.split(to, cut):
        tiles.setdefault((int(tti[g[0]]), int(ttj[g[0]])), {})['t'] = g
    for k, r in enumerate(roads): tiles.setdefault((r[0], r[1]), {}).setdefault('r', []).append(k)
    blocks = {}
    for (a, b), v in tiles.items(): blocks.setdefault((a//5, b//5), []).append(((a, b), v))
    index = []; total = 0
    pad = lambda bs: bs+b'\0'*((-len(bs)) % 4)
    for (pi, pj), lst in sorted(blocks.items()):
        lst.sort()
        tab = []; bN, bH, bS, bR, bV, tX, tK, tS, rC, rW, rN, rP = [], [], [], [], [], [], [], [], [], [], [], []
        nb = nv = nt = nr = npnt = 0
        for (a, b), v in lst:
            ox, oz = (a+.5)*T, (b+.5)*T
            g = v.get('b', np.zeros(0, np.int64)); tg = v.get('t', np.zeros(0, np.int64)); rg = v.get('r', [])
            tab.append([a, b, nb, len(g), nv, nt, len(tg), nr, len(rg), npnt])
            if len(g):
                bN.append(n[g].astype(np.uint8)); bH.append(H[g]); bS.append(ST[g]); bR.append(SD[g])
                idx = np.concatenate([np.arange(off[k], off[k+1]) for k in g])
                q = np.round((G[idx]-(ox, oz))*10)
                bV.append(np.clip(q, -32767, 32767).astype(np.int16)); nv += len(idx)
            if len(tg):
                q = np.round((TG[tg]-(ox, oz))*10); tX.append(np.clip(q, -32767, 32767).astype(np.int16)); tK.append(TK[tg]); tS.append(TS[tg])
            for k in rg:
                _, _, c, w, q = roads[k]; rC.append(c); rW.append(min(255, int(round(w*4)))); rN.append(len(q))
                rP.append(np.clip(np.round((q-(ox, oz))*10), -32767, 32767).astype(np.int16)); npnt += len(q)
            nb += len(g); nt += len(tg); nr += len(rg)
        cat = lambda L, dt: (np.concatenate(L) if L else np.zeros(0, dt)).astype(dt)
        body = struct.pack('<8i', 0x33435931, 1, len(tab), nb, nv, nt, nr, npnt)+np.array(tab, np.int32).tobytes()
        body += pad(cat(bN, np.uint8).tobytes())+pad(cat(bH, np.uint16).tobytes())+pad(cat(bS, np.uint8).tobytes())+pad(cat(bR, np.uint16).tobytes())
        body += pad(cat(bV, np.int16).tobytes())
        body += pad(cat(tX, np.int16).tobytes())+pad(cat(tK, np.uint8).tobytes())+pad(cat(tS, np.uint8).tobytes())
        body += pad(np.array(rC, np.uint8).tobytes())+pad(np.array(rW, np.uint8).tobytes())+pad(np.array(rN, np.uint16).tobytes())+pad(cat(rP, np.int16).tobytes())
        open(os.path.join(OUT, '%d_%d.bin' % (pi, pj)), 'wb').write(body)
        index.append([pi, pj, nb, nt, nr, len(body)]); total += len(body)
    # 100 m cells with three or more buildings: the region's fields and the map's grey blocks follow them
    cxk, czk = cx[keep], cz[keep]
    gx0, gz0, gn, gm = -28000, -16200, 430, 310
    ci = np.clip(((cxk-gx0)//100).astype(np.int64), 0, gn-1); cj = np.clip(((czk-gz0)//100).astype(np.int64), 0, gm-1)
    cnt = np.bincount(cj*gn+ci, minlength=gn*gm); built = (cnt >= 3).astype(np.uint8)
    bits = np.packbits(built); import base64
    ext = [float(G[:, 0].min()), float(G[:, 1].min()), float(G[:, 0].max()), float(G[:, 1].max())]
    json.dump({'source': 'ahmedabad_city (Blender): OpenStreetMap contributors (ODbL), Google Open Buildings (CC BY 4.0), Microsoft Global ML Building Footprints (ODbL); invented houses, trees',
               'v': 1, 'T': T, 'P': P, 'ext': [round(e, 1) for e in ext], 'counts': [int(keep.sum()), int(len(TR)), kept],
               'built': {'x0': gx0, 'z0': gz0, 'n': gn, 'm': gm, 'c': 100, 'bits': base64.b64encode(bits.tobytes()).decode()},
               'blocks': index, 'sg': json.load(open(os.path.join(OUT, 'sg_cells.json'))) if os.path.exists(os.path.join(OUT, 'sg_cells.json')) else None},
              open(os.path.join(OUT, 'index.json'), 'w'), separators=(',', ':'))
    log('blocks', len(index), 'MB', round(total/1e6, 1), 'biggest KB', max(i[5] for i in index)//1000)


if __name__ == '__main__':
    main()

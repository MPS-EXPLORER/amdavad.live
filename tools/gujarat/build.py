"""Raw open map data -> one city's pack in the game's own formats.   python build.py <city> <cache dir>
Writes map/cities/<id>/region.json, city.json, btypes.json, city3/index.json, city3/<i>_<j>.bin and (for places.py) <cache>/<id>/work.pkl"""
import sys, os, json, math, struct, base64, pickle, time, collections
import numpy as np, pyarrow.parquet as pq, shapely
from shapely.geometry import box as SBox, LineString, Polygon
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from config import CITIES
cid, CACHE = sys.argv[1], sys.argv[2]; C = CITIES[cid]
GAME = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))); OUT = os.path.join(GAME, 'map', 'cities', cid); os.makedirs(OUT+'/city3', exist_ok=True)
T0 = time.time(); log = lambda *a: print('[%5.1fs]' % (time.time()-T0), *a, flush=True)
LAT0, LON0 = C['village']; KX = 111320*math.cos(math.radians(LAT0)); KZ = 110574.0; T, P = 400, 2000
rng = np.random.default_rng(sum(map(ord, cid)))
def proj(a): return np.column_stack([(a[:, 0]-LON0)*KX, -(a[:, 1]-LAT0)*KZ])
def geo(b): return shapely.transform(shapely.from_wkb(b), proj)
def load(t):
    f = os.path.join(CACHE, cid, t+'.parquet')
    return pq.read_table(f).to_pydict() if os.path.exists(f) else None
nm = lambda n: (n or {}).get('primary')
def gu(n):
    for k, v in ((n or {}).get('common') or []):
        if k == 'gu': return v
    return ''
cx, cz = proj(np.array([[C['c'][1], C['c'][0]]]))[0]; H = C['half']*1000
BOX = (cx-H, cz-H, cx+H, cz+H); VB = 895.0
XB = math.ceil(max(abs(BOX[0]), abs(BOX[2]), 3400)/100)*100+600; ZB = math.ceil(max(abs(BOX[1]), abs(BOX[3]), 3400)/100)*100+600   # half the world, x and z
WORLD = SBox(-XB, -ZB, XB, ZB); VILL = SBox(-VB, -VB, VB, VB)
ox, oz = proj(np.array([[C['old'][1], C['old'][0]]]))[0]; OR = C['old'][2]
log(cid, 'centre', round(cx), round(cz), 'world', XB, ZB)

# ---------- roads
S = load('segment'); G = geo(S['geometry'])
CL = {'motorway': ('mot', 26), 'trunk': ('tru', 22), 'primary': ('pri', 14), 'secondary': ('sec', 11), 'tertiary': ('ter', 9)}
SUB = {'residential': (2, 5.5), 'unclassified': (2, 6.5), 'living_street': (2, 5), 'unknown': (2, 4.5), 'service': (3, 3.5), 'pedestrian': (3, 3.5)}
recs = []
core = shapely.Point(cx, cz).buffer(H*.62)
for g, c, st, n, sub, lr in zip(G, S['class'], S['subtype'], S['names'], S['subclass'], S['level_rules']):
    if st != 'road' or g is None or g.is_empty or g.geom_type != 'LineString' or any((x or {}).get('value', 0) < 0 for x in (lr or [])): continue
    big = c in CL
    if not big and c not in SUB: continue
    if big and c == 'tertiary' and not g.intersects(core): c, big = 'residential', False; wide = 7
    else: wide = 0
    if c == 'service' and sub in ('parking_aisle', 'driveway'): continue
    g = g.intersection(WORLD)
    for q in getattr(g, 'geoms', [g]):
        if q.geom_type != 'LineString' or q.length < 3: continue
        a = np.round(shapely.get_coordinates(q), 1); keep = np.r_[True, np.any(np.diff(a, axis=0) != 0, axis=1)]; a = a[keep]
        if len(a) > 1: recs.append([big, c+('_link' if sub == 'link' else ''), nm(n) or '', a, wide])
# clip out the village box, where the village has roads of its own
R2 = []
for big, c, n, a, wd in recs:
    ls = LineString(a)
    if ls.intersects(VILL):
        for q in getattr(ls.difference(VILL), 'geoms', [ls.difference(VILL)]):
            if q.geom_type == 'LineString' and q.length > 3: R2.append([big, c, n, np.round(np.array(q.coords), 1), wd])
    else: R2.append([big, c, n, a, wd])
recs = R2; log('road pieces', len(recs))
def chain(L):
    """join pieces that simply run on into each other (same class and name, nothing else meeting there)"""
    use = collections.Counter(); ends = collections.defaultdict(list)
    for i, r in enumerate(L):
        for p in map(tuple, r[3]): use[p] += 1
        for e in (0, -1): ends[tuple(r[3][e])].append((i, e))
    done = [False]*len(L); out = []
    def follow(pts, i):
        while True:
            e = tuple(pts[-1]); c = [q for q in ends[e] if not done[q[0]]]
            if use[e] != 2 or len(c) != 1: return pts
            j, en = c[0]; r = L[j]
            if r[1] != L[i][1] or r[2] != L[i][2] or len(pts) > 260: return pts
            done[j] = True; b = r[3] if en == 0 else r[3][::-1]; pts = np.vstack([pts, b[1:]])
    for i, r in enumerate(L):
        if done[i]: continue
        done[i] = True; q = follow(r[3], i); q = follow(q[::-1], i); out.append([r[0], r[1], r[2], q, r[4]])
    return out, use
big, _ = chain([r for r in recs if r[0]]); small, _ = chain([r for r in recs if not r[0]])
use = collections.Counter(p for r in big+small for p in set(map(tuple, r[3])))
def simp(a, tol):
    k = [0]+[i for i in range(1, len(a)-1) if use[tuple(a[i])] > 1]+[len(a)-1]; o = [a[0]]
    for s, e in zip(k[:-1], k[1:]):
        q = np.array(LineString(a[s:e+1]).simplify(tol).coords) if e-s > 1 else a[s:e+1]; o.extend(q[1:])
    return np.array(o)
for r in big: r[3] = simp(r[3], .8)
for r in small: r[3] = simp(r[3], .7)
length = lambda a: float(np.hypot(*np.diff(a, axis=0).T).sum())
# main roads that only meet through small streets: the shortest real street between the pieces joins the main network (GPS, traffic and chases use it)
if C.get('auto'):
    import heapq
    def nodes_of(L, seg):
        for r in L:
            t = [tuple(p) for p in np.round(r[3], 1)]
            for p, q in zip(t[:-1], t[1:]): seg(p, q)
    for _ in range(14):
        par = {}
        def find(x):
            while par.setdefault(x, x) != x: par[x] = par[par[x]]; x = par[x]
            return x
        nodes_of(big, lambda p, q: par.__setitem__(find(p), find(q)))
        ln = collections.Counter()
        for r in big: ln[find(tuple(np.round(r[3][0], 1)))] += length(r[3])
        top = ln.most_common()
        if len(top) < 2 or top[1][1] < 500: break
        main_c = top[0][0]; want = {c for c, v in top[1:] if v >= 500}; adj = collections.defaultdict(list)
        nodes_of(small, lambda p, q: (adj[p].append((q, math.dist(p, q))), adj[q].append((p, math.dist(p, q)))))
        nodes_of(big, lambda p, q: (adj[p].append((q, math.dist(p, q)*.01)), adj[q].append((p, math.dist(p, q)*.01))) if find(p) not in want else None)
        dist = {p: 0. for p in par if find(p) == main_c}; prev = {}; q_ = [(0., p) for p in dist]; heapq.heapify(q_); hit = None
        while q_:
            d, u = heapq.heappop(q_)
            if d > dist.get(u, 1e18) or d > 3500: continue
            if u in par and find(u) in want: hit = u; break
            for v, w in adj[u]:
                if d+w < dist.get(v, 1e18): dist[v] = d+w; prev[v] = u; heapq.heappush(q_, (d+w, v))
        if hit is None: break
        path = [hit]
        while path[-1] in prev: path.append(prev[path[-1]])
        big.append([True, 'tertiary', '', np.array(path), 0]); log('joined a separate piece of main road,', round(dist[hit]), 'm of street')
big = [r for r in big if length(r[3]) > 6]; small = [r for r in small if length(r[3]) > 8]
region_roads, names = [], []
for _, c, n, a, _w in big:
    link = c.endswith('_link'); k, w = CL[c.replace('_link', '')]; w = 8 if link else w
    region_roads.append([w, k]+[float(v) for v in np.round(a, 1).ravel()]); names.append(n)
# ---------- the village's roads out to the real ones
sv = json.load(open(os.path.join(GAME, 'map', 'singarva.json'))); nodes = np.vstack([r[3] for r in big]); links = 0
far = np.maximum(np.abs(nodes[:, 0]), np.abs(nodes[:, 1])) > VB+30
ex = [(r[0], r[1], np.array(p, float)) for r in sv['roads'] if r[1] in ('tru', 'ter') for p in (r[2:4], r[-2:]) if max(abs(p[0]), abs(p[1])) > 780]
seen = []
for w, k, p in sorted(ex, key=lambda e: -e[0]):
    s = 0 if abs(p[0]) >= abs(p[1]) else 1; sg = np.sign(p[s]); side = (s, sg)
    if side in seen or links >= 4: continue
    m = far & (nodes[:, s]*sg > VB+20); d = np.hypot(*(nodes-p).T); d[~m] = 1e9; j = int(np.argmin(d))
    if d[j] > (7500 if C.get('auto') else 4500): continue
    q = nodes[j]; out = p.copy(); out[s] = sg*(VB+40); seen.append(side)
    pts = [p, out, (out*2+q)/3+np.array([-(q-out)[1], (q-out)[0]])*.04, q]
    region_roads.append([w if k == 'tru' else 9, k]+[float(round(v, 1)) for v in np.array(pts).ravel()]); names.append('Gam Road'); links += 1
log('region roads', len(region_roads), 'km', round(sum(length(np.array(r[2:]).reshape(-1, 2)) for r in region_roads)/1000), 'village links', links)
city_r, city_w, extra = [], [], []
budget = 1100e3; small.sort(key=lambda r: math.hypot(*(r[3].mean(0)-(cx, cz))))
for _, c, n, a, wd in small:
    k, w = SUB[c.replace('_link', '')]; w = wd or w; L = length(a); inside = BOX[0] < a[0][0] < BOX[2] and BOX[1] < a[0][1] < BOX[3]
    if inside and budget > 0:
        budget -= L; d = np.round(a*10).astype(int); e = np.diff(d, axis=0)
        if np.abs(e).max() > 32000: continue
        city_r.append([k]+d[0].tolist()+e.ravel().tolist()); city_w.append(int(round(w*10)))
    elif inside or wd: extra.append((k, w, a))
log('city streets', len(city_r), 'km', round(1100-budget/1000), 'more in the tiles', len(extra))

# ---------- water
W = load('water'); water = []; FOREST = []   # FOREST: sanctuaries somebody mapped as ponds (Girnar)
import re
if W:
    for g, c, st, n in zip(geo(W['geometry']), W['class'], W['subtype'], W['names']):
        if g is None or g.geom_type not in ('Polygon', 'MultiPolygon') or c in ('swimming_pool', 'fountain', 'drain', 'ditch', 'fish_pass', 'wastewater'): continue
        if re.search(r'\bWLS\b|sanctuary|national park|forest', nm(n) or '', re.I) or (c == 'pond' and g.area > 6e6): FOREST.append(shapely.make_valid(g).intersection(WORLD)); continue
        g = shapely.make_valid(g).intersection(WORLD)
        for q in getattr(g, 'geoms', [g]):
            if q.geom_type != 'Polygon' or q.area < 700: continue
            q = q.difference(VILL)
            for z in getattr(q, 'geoms', [q]):
                if z.geom_type != 'Polygon' or z.area < 700: continue
                z = Polygon(z.exterior).simplify(1.6 if z.area < 2e5 else 4) if not z.interiors or z.area > 5e6 else Polygon(z.exterior, [h for h in z.interiors if Polygon(h).area > 400]).simplify(2)
                if z.is_empty or z.geom_type != 'Polygon': continue
                it = [Polygon(h) for h in z.interiors]
                if it:   # an island: cut the lake through it so each piece is a plain ring
                    c0 = it[0].centroid; parts = [z.intersection(SBox(-1e5, -1e5, c0.x, 1e5)), z.intersection(SBox(c0.x, -1e5, 1e5, 1e5))]
                    parts = [y for x in parts for y in getattr(x, 'geoms', [x]) if y.geom_type == 'Polygon']
                else: parts = [z]
                for y in parts: water.append((nm(n) or '', Polygon(y.exterior), c or st))
WU = shapely.union_all([w[1] for w in water]) if water else Polygon(); WT = shapely.STRtree([w[1] for w in water]) if water else None
log('water', len(water), [w[0] for w in water if w[0]][:8])

# ---------- buildings
B = load('building'); BG = geo(B['geometry'])
BG = np.array([max(g.geoms, key=lambda q: q.area) if g.geom_type == 'MultiPolygon' else g for g in BG]); ar = shapely.area(BG); cen = shapely.get_coordinates(shapely.centroid(BG))
ok = (ar > 14) & (cen[:, 0] > BOX[0]) & (cen[:, 0] < BOX[2]) & (cen[:, 1] > BOX[1]) & (cen[:, 1] < BOX[3]) & ~((np.abs(cen[:, 0]) < VB) & (np.abs(cen[:, 1]) < VB))
if WT is not None:
    wet = np.zeros(len(BG), bool); wet[WT.query(shapely.points(cen), 'intersects')[0]] = True; ok &= ~wet
ix = np.nonzero(ok)[0]; BG, ar, cen = BG[ix], ar[ix], cen[ix]
fl = np.array([float(B['num_floors'][i] or 0) or (float(B['height'][i])/3.2 if B['height'][i] else 0) for i in ix]); cls = [B['class'][i] or '' for i in ix]; bn = [nm(B['names'][i]) for i in ix]
from scipy.spatial import cKDTree
kn = fl > 0; tree = cKDTree(cen); dens = np.array([len(x) for x in tree.query_ball_point(cen, 60, workers=-1)])
near = np.zeros(len(cen)); nw = np.zeros(len(cen))
if kn.sum() > 50:
    kt = cKDTree(cen[kn]); d, j = kt.query(cen, k=6, distance_upper_bound=220); f = np.r_[fl[kn], 0][j]; w = np.where(np.isfinite(d), 1/(20+np.where(np.isfinite(d), d, 0)), 0); nw = w.sum(1); near = np.where(nw > 0, (f*w).sum(1)/np.maximum(nw, 1e-9), 0)
main = shapely.STRtree([LineString(r[3]) for r in big]); _, dm = main.query_nearest(shapely.points(cen), return_distance=True, all_matches=False); dm = dm if len(dm) == len(cen) else np.full(len(cen), 50.)
u = rng.random(len(cen)); dold = np.hypot(cen[:, 0]-ox, cen[:, 1]-oz); dcen = np.hypot(cen[:, 0]-cx, cen[:, 1]-cz)/H
base = np.where(ar < 45, 1+(u > .45), np.where(ar < 140, 2+(u > .6), np.where(ar < 320, 2+(u*2.6).astype(int), np.where(ar < 900, 3+(u*3.9).astype(int), 1+(u*2.4).astype(int)))))
base = np.where((ar >= 260) & (ar < 1300) & (dm < 60) & (u > .72), base+2+(u*7 % 3).astype(int), base); base = np.where(dcen > .8, np.minimum(base, 3), base); base = np.where(dold < OR, np.clip(base, 2, 4), base)
mix = np.where((nw > 0) & (ar > 120), np.round(.5*base+.5*np.minimum(near, 14)), base); floors = np.where(kn, np.clip(fl, 1, 45), mix)
ht = floors*3.2+.6
st = np.zeros(len(cen), np.uint8); st[floors >= 4] = 1; st[(dold < OR) & (floors <= 4) & (u < .62)] = 4; st[(ar > 1100) & (floors <= 2)] = 3; st[(dm < 24) & (ar > 40) & (ar < 700) & (floors <= 5) & (u < .7)] = 7; st[(dm < 45) & (ar > 350) & (floors >= 5) & (u < .3)] = 2
for k, c in enumerate(cls):
    s = {'retail': 7, 'commercial': 2 if floors[k] > 4 else 7, 'office': 2, 'industrial': 3, 'warehouse': 3, 'school': 5, 'college': 5, 'university': 5, 'hospital': 5, 'public': 5, 'temple': 6, 'mosque': 6, 'church': 6, 'apartments': 1}.get(c)
    if s is not None: st[k] = s
log('buildings', len(BG), 'known floors', int(kn.sum()), 'mean floors', round(float(floors.mean()), 2))
# ---------- houses along built-up lanes where no survey has an outline (as tools/city3_export.py's source did for Ahmedabad)
RD = [(r[3], CL[r[1].replace('_link', '')][1]) for r in big if not r[1].endswith('_link') and not r[1].startswith(('motorway', 'trunk'))]+[(r[3], r[4] or SUB[r[1].replace('_link', '')][1]) for r in small if not r[1].startswith('service')]
Q, U, HW, WD, DP = [], [], [], [], []
for a, w in RD:
    seg = np.diff(a, axis=0); L = np.hypot(*seg.T); tot = L.sum()
    if tot < 24: continue
    cum = np.r_[0, np.cumsum(L)]; step = 9.6
    for sd in (1, -1):
        s0 = np.arange(9+rng.random()*4, tot-7, step)
        if not len(s0): continue
        k = np.clip(np.searchsorted(cum, s0, 'right')-1, 0, len(L)-1); u = seg[k]/np.maximum(L[k], 1e-6)[:, None]; q = a[k]+seg[k]*((s0-cum[k])/np.maximum(L[k], 1e-6))[:, None]; dp = rng.uniform(8, 12.5, len(s0)); nr = np.column_stack([-u[:, 1], u[:, 0]])*sd
        Q.append(q+nr*(w/2+1.6+dp/2)[:, None]); U.append(u); WD.append(rng.uniform(7.4, 9.3, len(s0))); DP.append(dp)
Q, U, WD, DP = np.vstack(Q), np.vstack(U), np.concatenate(WD), np.concatenate(DP)
near60 = np.array([len(x) for x in tree.query_ball_point(Q, 110, workers=-1)]); dO = np.hypot(Q[:, 0]-ox, Q[:, 1]-oz); u2 = rng.random(len(Q))
m = (Q[:, 0] > BOX[0]+20) & (Q[:, 0] < BOX[2]-20) & (Q[:, 1] > BOX[1]+20) & (Q[:, 1] < BOX[3]-20) & ~((np.abs(Q[:, 0]) < VB+20) & (np.abs(Q[:, 1]) < VB+20)) & (((near60 >= 14) & (u2 < .8)) | ((near60 >= 7) & (u2 < .5)) | ((dO < OR*1.25) & (u2 < .93)))
Q, U, WD, DP = Q[m], U[m], WD[m], DP[m]; hu, hv = U*(WD/2)[:, None], np.column_stack([-U[:, 1], U[:, 0]])*(DP/2)[:, None]
LOT = shapely.polygons(np.stack([Q-hu-hv, Q+hu-hv, Q+hu+hv, Q-hu+hv], 1)); bad = np.zeros(len(LOT), bool)
bad[shapely.STRtree(BG).query(LOT, 'dwithin', distance=.6)[0]] = True
bad[shapely.STRtree([LineString(r).buffer(w/2+.9, 2) for r, w in [(r[3], CL[r[1].replace('_link', '')][1]) for r in big]+[(r[3], r[4] or SUB[r[1].replace('_link', '')][1]) for r in small]]).query(LOT, 'intersects')[0]] = True
if WT is not None: bad[WT.query(LOT, 'dwithin', distance=8)[0]] = True
LU0 = load('land_use'); GP = [g for g, c in zip(geo(LU0['geometry']), LU0['class']) if g is not None and g.geom_type in ('Polygon', 'MultiPolygon') and c in ('park', 'garden', 'recreation_ground', 'cemetery', 'pitch', 'playground', 'stadium', 'golf_course', 'zoo', 'grass', 'farmland', 'orchard', 'school', 'college', 'university', 'hospital', 'military', 'railway', 'industrial', 'quarry', 'aerodrome', 'airport')] if LU0 else []
if GP: bad[shapely.STRtree(GP).query(LOT, 'intersects')[0]] = True
LOT, Q = LOT[~bad], Q[~bad]; lt = shapely.STRtree(LOT); a, b = lt.query(LOT, 'intersects'); drop = np.zeros(len(LOT), bool)
for i, j in zip(a, b):
    if i < j and not drop[i]: drop[j] = True
LOT, Q = LOT[~drop], Q[~drop]; n1 = len(LOT)
if n1:
    dO = np.hypot(Q[:, 0]-ox, Q[:, 1]-oz); u3 = rng.random(n1); f1 = np.where(dO < OR, 2+(u3*2.4).astype(int), 1+(u3*2.7).astype(int)); _, d1 = main.query_nearest(shapely.points(Q), return_distance=True, all_matches=False); d1 = d1 if len(d1) == n1 else np.full(n1, 60.)
    s1 = np.where((d1 < 22) & (u3 < .75), 7, np.where((dO < OR) & (u3 < .6), 4, 0)).astype(np.uint8)
    BG = np.concatenate([BG, LOT]); cen = np.vstack([cen, Q]); ar = np.concatenate([ar, shapely.area(LOT)]); floors = np.concatenate([floors, f1]); ht = np.concatenate([ht, f1*3.2+.6]); st = np.concatenate([st, s1]); tree = cKDTree(cen)
log('surveyed outlines', len(BG)-n1, 'houses filled in along lanes', n1)

# ---------- trees
LU = load('land_use'); parks = []
if LU:
    for g, c, n in zip(geo(LU['geometry']), LU['class'], LU['names']):
        if g is not None and g.geom_type in ('Polygon', 'MultiPolygon') and c in ('park', 'garden', 'recreation_ground', 'nature_reserve', 'zoo', 'golf_course', 'village_green', 'forest', 'grass', 'cemetery', 'playground', 'orchard', 'protected', 'national_park'): parks.append((g, nm(n) or '', c))
for g in FOREST: parks.append((g, 'Forest', 'forest'))
TR = []
for c, w, a in [(0, CL[r[1].replace('_link', '')][1], r[3]) for r in big]+[(1, (r[4] or SUB[r[1].replace('_link', '')][1]), r[3]) for r in small]:
    seg = np.diff(a, axis=0); L = np.hypot(*seg.T); tot = L.sum(); step = 24 if c == 0 else 34
    if tot < 20: continue
    s = np.arange(rng.random()*step, tot, step); s = s[rng.random(len(s)) < (.62 if c == 0 else .5)]
    if not len(s): continue
    cum = np.r_[0, np.cumsum(L)]; i = np.clip(np.searchsorted(cum, s, 'right')-1, 0, len(L)-1); t = (s-cum[i])/np.maximum(L[i], 1e-6); q = a[i]+seg[i]*t[:, None]; nrm = np.column_stack([-seg[i][:, 1], seg[i][:, 0]])/np.maximum(L[i], 1e-6)[:, None]
    TR.append(q+nrm*((w/2+2+rng.random(len(s))*2.5)*rng.choice([-1, 1], len(s)))[:, None])
for g, _, c in parks:
    g = g.intersection(SBox(*BOX)); n = int(min(14000 if c == 'forest' else 1800, g.area/260))
    if g.is_empty: continue
    x0, z0, x1, z1 = g.bounds
    if n < 1 or x0 > BOX[2] or x1 < BOX[0] or z0 > BOX[3] or z1 < BOX[1]: continue
    q = np.column_stack([rng.uniform(x0, x1, n*2), rng.uniform(z0, z1, n*2)]); TR.append(q[shapely.contains_xy(g, q)])
q = np.column_stack([rng.uniform(BOX[0], BOX[2], 26000), rng.uniform(BOX[1], BOX[3], 26000)]); d, _ = tree.query(q); TR.append(q[d > 22])
TR = np.vstack(TR); BT = shapely.STRtree(BG); bad = np.zeros(len(TR), bool); bad[BT.query(shapely.points(TR), 'dwithin', distance=1.2)[0]] = True
if WT is not None: bad[WT.query(shapely.points(TR), 'intersects')[0]] = True
allr = shapely.STRtree([LineString(r[3]).buffer((CL[r[1].replace('_link', '')][1] if r[0] else (r[4] or SUB[r[1].replace('_link', '')][1]))/2+.8, 2) for r in big+small]); bad[allr.query(shapely.points(TR), 'intersects')[0]] = True
inb = (TR[:, 0] > BOX[0]) & (TR[:, 0] < BOX[2]) & (TR[:, 1] > BOX[1]) & (TR[:, 1] < BOX[3]) & ~((np.abs(TR[:, 0]) < VB) & (np.abs(TR[:, 1]) < VB)); TR = TR[~bad & inb]
coast = cid in ('surat', 'dwarka', 'somnath', 'bhavnagar', 'junagadh'); TK = rng.choice([0, 1, 2, 3, 4], len(TR), p=[.42, .08, .14, .24, .12] if coast else [.55, .1, .16, .07, .12]).astype(np.uint8); TS = np.clip(rng.normal(66, 11, len(TR)), 40, 100).astype(np.uint8)
log('trees', len(TR), 'parks', len(parks))

# ---------- places by type: badges on the full map, and the boards
PL = load('place'); PG = shapely.get_coordinates(geo(PL['geometry'])); pn = [nm(n) for n in PL['names']]; pc = [c or '' for c in PL['basic_category']]; conf = np.array(PL['confidence'], float)
TY = {'hospital': 'H', 'general_hospital': 'H', 'health_care': 'h', 'clinic': 'h', 'medical_clinic': 'h', 'hindu_place_of_worship': 'W', 'muslim_place_of_worship': 'W', 'christian_place_of_worship': 'W', 'jain_place_of_worship': 'W', 'sikh_place_of_worship': 'W', 'place_of_worship': 'W', 'gas_station': 'F', 'fuel_station': 'F', 'market': 'M', 'shopping_mall': 'M', 'shopping': 'M', 'fashion_and_apparel_store': 'M', 'jewelry_store': 'M'}
cap = {'H': 140, 'h': 60, 'W': 170, 'F': 90, 'M': 320}; cnt = collections.Counter(); cb, ct, cn = [], [], {}; taken = []
for i in np.argsort(-conf):
    t = TY.get(pc[i]); x, z = PG[i]
    if not t or not pn[i] or conf[i] < .62 or cnt[t] >= cap[t] or len(pn[i]) > 44 or not (BOX[0]+60 < x < BOX[2]-60 and BOX[1]+60 < z < BOX[3]-60): continue
    if any(a == t and abs(x-b) < 90 and abs(z-c) < 90 for a, b, c in taken): continue
    if not all(32 <= ord(q) < 0x2000 for q in pn[i]): continue
    taken.append((t, x, z)); cnt[t] += 1; cn[len(cb)] = pn[i].strip() if t != 'M' else None
    if cn[len(cb)] is None: del cn[len(cb)]
    cb.append([90, 0, int(round(x*10))-40, int(round(z*10))-40, 80, 0, 0, 80, -80, 0]); ct.append(t)
log('typed places', dict(cnt))
D = load('division'); places = []
if D:
    for g, n, s in zip(geo(D['geometry']), D['names'], D['subtype']):
        q = g.centroid
        if nm(n) and abs(q.x) < XB-300 and abs(q.y) < ZB-300 and s in ('locality', 'neighborhood', 'macrohood', 'microhood', 'borough'): places.append({'n': nm(n), 'g': gu(n), 'x': round(q.x), 'z': round(q.y), 't': 'suburb'})

# ---------- the country round the city: fields and trees
F, RT = [], []
blk = cKDTree(np.vstack([cen, nodes])) if len(cen) else None; rb = shapely.STRtree([LineString(r[3]) for r in big+small])
gx, gz = np.meshgrid(np.arange(-XB+150, XB-150, 150), np.arange(-ZB+150, ZB-150, 150)); q = np.column_stack([gx.ravel(), gz.ravel()])+rng.uniform(-8, 8, (gx.size, 2)); q = q[~((np.abs(q[:, 0]) < 960) & (np.abs(q[:, 1]) < 960))]
d, _ = blk.query(q); m = d > 95; m[rb.query(shapely.points(q), 'dwithin', distance=78)[0]] = False
if WT is not None: m[WT.query(shapely.points(q), 'dwithin', distance=90)[0]] = False
q = q[m]; q = q[rng.permutation(len(q))[:9000]]
for x, z in q: F.append([round(float(x), 1), round(float(z), 1), round(float(rng.uniform(70, 108)), 1), round(float(rng.uniform(70, 108)), 1), round(float(rng.integers(0, 2)*math.pi/2+rng.normal(0, .06)), 3), int(rng.integers(0, 6))])
q = np.column_stack([rng.uniform(-XB+200, XB-200, 30000), rng.uniform(-ZB+200, ZB-200, 30000)]); inb = (q[:, 0] > BOX[0]-60) & (q[:, 0] < BOX[2]+60) & (q[:, 1] > BOX[1]-60) & (q[:, 1] < BOX[3]+60); vil = (np.abs(q[:, 0]) < 920) & (np.abs(q[:, 1]) < 920); q = q[~inb & ~vil]; m = np.ones(len(q), bool); m[rb.query(shapely.points(q), 'dwithin', distance=16)[0]] = False
if WT is not None: m[WT.query(shapely.points(q), 'dwithin', distance=6)[0]] = False
for x, z in q[m][:9000]: RT.append([round(float(x), 1), round(float(z), 1), round(float(rng.uniform(.9, 1.5)), 2), int(rng.integers(0, 3))])

J = lambda f, o: json.dump(o, open(os.path.join(OUT, f), 'w', encoding='utf-8'), separators=(',', ':'), ensure_ascii=False)
SRC = 'Overture Maps %s: OpenStreetMap contributors (ODbL), Microsoft and Google building outlines; heights partly estimated, gaps along lanes filled with invented houses' % '2026-12'
J('region.json', {'source': SRC, 'bounds': [XB, ZB], 'inner': 895, 'roads': region_roads, 'names': names, 'fly': [], 'flyNames': [], 'places': places, 'water': [{'n': w[0], 'p': [float(v) for v in np.round(np.array(w[1].exterior.coords)[:-1], 1).ravel()]} for w in water], 'buildings': [], 'trees': RT, 'fields': F})
J('city.json', {'source': SRC, 'bbox': [round(v, 1) for v in BOX], 'b': cb, 'r': city_r, 'w': city_w, 'm': [], 'st': [], 'skip': []})
J('btypes.json', {'source': SRC, 'codes': {}, 't': ''.join(ct), 'n': cn})

# ---------- plots kept clear for the game's own things (written by places.py; empty on the first run)
pf = os.path.join(CACHE, cid, 'plots.json'); plots = json.load(open(pf)) if os.path.exists(pf) else []
keep = np.ones(len(BG), bool); tk = np.ones(len(TR), bool)
if plots:
    PP = [Polygon(p) for p in plots]; pt = shapely.STRtree(PP); keep[pt.query(BG, 'intersects')[0]] = False; tk[pt.query(shapely.points(TR), 'intersects')[0]] = False; log('cleared for plots', int((~keep).sum()), 'buildings')
pickle.dump(dict(BG=BG, cen=cen, ar=ar, floors=floors, big=[(r[1], r[2], r[3]) for r in big], small=[(r[1], r[2], r[3], r[4]) for r in small], water=water, parks=parks, pn=pn, pc=pc, PG=PG, conf=conf, BOX=BOX, c=(cx, cz), H=H, XB=XB, ZB=ZB), open(os.path.join(CACHE, cid, 'work.pkl'), 'wb'))
BG, cen, ht, st = BG[keep], cen[keep], ht[keep], st[keep]; TR, TK, TS = TR[tk], TK[tk], TS[tk]

# ---------- the tiles (the format of tools/city3_export.py)
tiles = {}; ring = []
for k, g in enumerate(BG):
    a = np.array((g.simplify(.45) if g.simplify(.45).geom_type == 'Polygon' and len(g.simplify(.45).exterior.coords) > 3 else g).exterior.coords)[:-1]
    if len(a) < 3 or len(a) > 255: ring.append(None); continue
    ring.append(a); tiles.setdefault((math.floor(cen[k][0]/T), math.floor(cen[k][1]/T)), {}).setdefault('b', []).append(k)
for k, (x, z) in enumerate(TR): tiles.setdefault((math.floor(x/T), math.floor(z/T)), {}).setdefault('t', []).append(k)
for k, (c, w, a) in enumerate(extra):
    m = a[len(a)//2]; tiles.setdefault((math.floor(m[0]/T), math.floor(m[1]/T)), {}).setdefault('r', []).append(k)
blocks = {}; index = []; tot = 0; pad = lambda b: b+b'\0'*((-len(b)) % 4)
for (a, b), v in tiles.items(): blocks.setdefault((a//5, b//5), []).append(((a, b), v))
for f in os.listdir(OUT+'/city3'): os.remove(OUT+'/city3/'+f)
for (pi, pj), lst in sorted(blocks.items()):
    lst.sort(key=lambda e: e[0]); tab = []; bN, bH, bS, bR, bV, tX, tK, tS, rC, rW, rN, rP = [[] for _ in range(12)]; nb = nv = nt = nr = np_ = 0
    for (a, b), v in lst:
        o = np.array([(a+.5)*T, (b+.5)*T]); L = v.get('b', []); t = v.get('t', []); r = v.get('r', []); tab.append([a, b, nb, len(L), nv, nt, len(t), nr, len(r), np_])
        for k in L:
            q = np.clip(np.round((ring[k]-o)*10), -32767, 32767).astype(np.int16); bN.append(len(q)); bH.append(int(min(65535, max(10, round(ht[k]*10))))); bS.append(int(st[k])); bR.append(int((cen[k][0]*73.1+cen[k][1]*191.7) % 65535)); bV.append(q); nv += len(q)
        if t: tX.append(np.clip(np.round((TR[t]-o)*10), -32767, 32767).astype(np.int16)); tK += TK[t].tolist(); tS += TS[t].tolist()
        for k in r:
            c, w, q = extra[k]; rC.append(c); rW.append(min(255, round(w*4))); rN.append(len(q)); rP.append(np.clip(np.round((q-o)*10), -32767, 32767).astype(np.int16)); np_ += len(q)
        nb += len(L); nt += len(t); nr += len(r)
    A = lambda L, d: pad(np.array(L, d).tobytes()); V = lambda L: pad(np.concatenate(L).tobytes()) if L else b''
    body = struct.pack('<8i', 0x33435931, 1, len(tab), nb, nv, nt, nr, np_)+np.array(tab, np.int32).tobytes()+A(bN, np.uint8)+A(bH, np.uint16)+A(bS, np.uint8)+A(bR, np.uint16)+V(bV)+V(tX)+A(tK, np.uint8)+A(tS, np.uint8)+A(rC, np.uint8)+A(rW, np.uint8)+A(rN, np.uint16)+V(rP)
    open(OUT+'/city3/%d_%d.bin' % (pi, pj), 'wb').write(body); index.append([pi, pj, nb, nt, nr, len(body)]); tot += len(body)
gx0, gz0 = math.floor(BOX[0]/100)*100-200, math.floor(BOX[1]/100)*100-200; n = int((BOX[2]-gx0)//100)+4; m = int((BOX[3]-gz0)//100)+4
ci = ((cen[:, 0]-gx0)//100).astype(int); cj = ((cen[:, 1]-gz0)//100).astype(int); cntg = np.bincount(cj*n+ci, minlength=n*m); bits = np.packbits((cntg >= 3).astype(np.uint8))
J('city3/index.json', {'source': SRC, 'v': 1, 'T': T, 'P': P, 'ext': [round(v, 1) for v in BOX], 'counts': [len(BG), len(TR), len(extra)], 'built': {'x0': gx0, 'z0': gz0, 'n': n, 'm': m, 'c': 100, 'bits': base64.b64encode(bits.tobytes()).decode()}, 'blocks': index, 'sg': None})
log('blocks', len(index), 'MB', round(tot/1e6, 1), 'json MB', round(sum(os.path.getsize(os.path.join(OUT, f)) for f in ('region.json', 'city.json', 'btypes.json'))/1e6, 1))

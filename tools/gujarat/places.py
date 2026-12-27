"""Puts the story, the thanas and the portals on real spots of a built city.   python places.py <city> <cache dir>
Reads <cache>/<id>/work.pkl (build.py) and writes <cache>/<id>/plots.json (kept clear by the next build.py), spots.json (for the check
picture) and packs/<id>.json (joined into map/cities.js by pack.py)."""
import sys, os, re, json, math, pickle, numpy as np, shapely, shapely.ops
from shapely.geometry import Polygon, LineString, Point, box
from scipy.spatial import cKDTree
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from config import CITIES; from areas import AHM, SPOTS, CITY; from sites import SITES
cid, CACHE = sys.argv[1:3]; C = CITIES[cid]; W = pickle.load(open(f'{CACHE}/{cid}/work.pkl', 'rb')); AUTO = C.get('auto')
if AUTO:
    from sites_more import MORE; import auto; S = dict(MORE[cid]); v_ = auto.village(cid, CACHE); S.update(village=(v_, v_), river=('Town Lake', '', 'lakeside'), citybus=('City Bus', 'સિટી બસ', '#00695c'))
else: S = SITES[cid]
LA, LO = C['village']; KX = 111320*math.cos(math.radians(LA)); g2 = lambda la, lo: np.array([(lo-LO)*KX, -(la-LA)*110574.0])
BOX = W['BOX']; cx, cz = W['c']; H = W['H']; inb = lambda p, m=120: BOX[0]+m < p[0] < BOX[2]-m and BOX[1]+m < p[1] < BOX[3]-m
RW = {'motorway': 26, 'trunk': 22, 'primary': 14, 'secondary': 11, 'tertiary': 9}
big = [(LineString(a), RW.get(c.replace('_link', ''), 8) if not c.endswith('_link') else 8, n, c) for c, n, a in W['big']]
small = [(LineString(a), 6, n, c) for c, n, a, w in W['small']]
BT = shapely.STRtree(W['BG']); RT = shapely.STRtree([b[0] for b in big]); ST = shapely.STRtree([s[0] for s in small]); water = [w[1] for w in W['water']]; WT = shapely.STRtree(water) if water else None
# only the connected main roads count: the GPS and every chase use them
par = {}
def find(a):
    while par.setdefault(a, a) != a: par[a] = par[par[a]]; a = par[a]
    return a
for l, *_ in big:
    p = [tuple(q) for q in np.round(np.array(l.coords), 1)]
    for a, b in zip(p[:-1], p[1:]): par[find(a)] = find(b)
import collections
cn_ = collections.Counter()
for l, *_ in big: cn_[find(tuple(np.round(l.coords[0], 1)))] += len(l.coords)   # by junctions, as the game counts it
main = cn_.most_common(1)[0][0]
OKR = np.array([find(tuple(np.round(l.coords[0], 1))) == main for l, *_ in big])
# ---------- names -> places
names = [(m, p) for m, p, c in zip(W['pn'], W['PG'], W['conf']) if m and c > .3]+[(n, np.array(l.interpolate(.5, normalized=True).coords[0])) for L in (big, small) for l, _, n, _ in L if n]+[(n, np.array(g.centroid.coords[0])) for g, n, _ in W['parks'] if n]+[(n, np.array(g.centroid.coords[0])) for n, g, _ in W['water'] if n]
def locate(f):
    if f is None: return None
    if isinstance(f, tuple): return g2(*f)
    r = re.compile(f, re.I); q = np.array([p for m, p in names if r.search(m) and inb(p)])
    if not len(q): return None
    k = [len(x) for x in cKDTree(q).query_ball_point(q, 600)]; i = int(np.argmax(k)); return q[np.hypot(*(q-q[i]).T) < 600].mean(0)
def like(p): v = np.array([cx, cz])+(np.array(p, float)-(-11000, 0))*H/9500; return np.clip(v, [BOX[0]+500, BOX[1]+500], [BOX[2]-500, BOX[3]-500])   # no such name on the map: the same corner of the city as in Ahmedabad
area, guess = {}, []
if AUTO:   # names from the town's own map, each where the map has it
    A_, left = auto.areas(cid, CACHE, W, C['name'], like, bool(S['rail'])); CITY[cid] = {k: (v[0], v[1], None) for k, v in A_.items()}; S['river'] = (A_['kankaria'][0], A_['kankaria'][1], 'lakeside'); print(cid, 'village', S['village'][0], '| names:', ', '.join(v[0] for v in A_.values())); print('  no name left for', left)
    for k, v in A_.items():
        if AHM[k][2]: area[k] = v[2] if v[2] is not None else like(AHM[k][2])
    for l in S['lms']:
        q = locate(l.pop('rx')); l['at'] = tuple(l['at']) if q is None or np.hypot(*(q-g2(*l['at']))) > 2500 else (float(LA-q[1]/110574.0), float(LO+q[0]/KX))
    m_ = area['manek']; sg = area['cgroad']; ll = lambda p: (float(LA-p[1]/110574.0), float(LO+p[0]/KX))
    S['lms'] = S['lms']+[dict(k='market', name=CITY[cid]['manek'][0]+' Food Market', guj=(CITY[cid]['manek'][1] or '')+' ખાણીપીણી', sub='Old town · snacks and lights', at=ll(m_), r=27), dict(k='sign', name='I ❤ '+C['name'], word=re.sub('[^A-Z]', '', C['name'].upper()), guj='આઈ લવ '+C['guj'], sub=CITY[cid]['cgroad'][0], at=ll(sg), r=9)]
for k, (nm_, gj, f) in ({} if AUTO else CITY[cid]).items():
    a = locate(S.get('fix', {}).get(k, f))
    if a is None and AHM[k][2]: a = like(AHM[k][2]); guess.append(nm_)
    if a is not None: area[k] = np.array(a)
if guess: print(cid, 'not on the map by name, placed by direction:', guess)
taken = []                                         # polygons already given away
def edge(p, n=1, rad=1500, flt=None):
    """points along main roads near p: (road, position, unit direction, half width)"""
    out = []
    for i in RT.query(Point(p).buffer(rad)):
        if not OKR[i]: continue
        l, w, _, c = big[i]
        if c == 'motorway' or c.endswith('_link') or (flt and not flt(big[i])): continue
        for s in np.arange(12, l.length-12, 14):
            a, b = np.array(l.interpolate(s-6).coords[0]), np.array(l.interpolate(s+6).coords[0]); d = b-a; L = np.hypot(*d)
            q = (a+b)/2
            if L > 10 and np.hypot(*(q-p)) < rad and inb(q): out.append((q, d/L, w/2))
    return out
def rect(q, u, v, half, d0, d1): return Polygon([q+u*half+v*d0, q+u*half+v*d1, q-u*half+v*d1, q-u*half+v*d0])
def cost(poly, p, q, rad, ownhw=0):
    c = np.hypot(*(np.array(q)-p))/rad*600
    if any(poly.intersects(t) for t in taken): return 1e9
    if WT is not None and len(WT.query(poly, 'intersects')): return 1e9
    if len(RT.query(poly.buffer(3), 'intersects')): return 1e9
    c += 14*sum(small[i][0].intersection(poly).length for i in ST.query(poly, 'intersects'))
    c += sum(W['BG'][i].intersection(poly).area for i in BT.query(poly, 'intersects')); return c
def plot(name, p, half, depth, rad=1400, ns=False, flt=None):
    """a clear plot on a main road: its front edge 2 m off the kerb. ns: the road must lie to its west and run north-south (the Crime Branch cannot turn)"""
    best = None
    for q, u, hw in edge(p, rad=rad, flt=flt):
        for v in (np.array([-u[1], u[0]]), np.array([u[1], -u[0]])):
            if ns:
                if v[0] < .97: continue
                v = np.array([1., 0.]); u = np.array([0., 1.])
            poly = rect(q, u, v, half, hw+(4 if ns else 2), hw+2+depth); c = cost(poly, p, q, rad)
            if best is None or c < best[0]: best = (c, q, u, v, hw, poly)
    if best is None or best[0] >= 1e9:
        if rad > 6000: raise SystemExit(f'{cid}: no room for {name}')
        return plot(name, p, half, depth, rad*1.8, ns, flt)
    taken.append(best[5]); print(f'  {name}: {np.hypot(*(best[1]-p)):.0f} m from the mark, cost {best[0]:.0f}'); return best
R1 = lambda *a: [round(float(v), 2) for v in a]
pack = {'id': cid, 'name': C['name'], 'guj': C['guj'], 'geo0': [LA, LO], 'at': {}, 'thanas': {}, 'hub': {}}
# ---------- the portals first: they stand where the real ones stand
for key, half, depth in (('rail', 36, 52), ('bus', 34, 50)):
    if not S[key]: continue   # a town without a railway
    s = S[key]; p = g2(*s['at']); c, q, u, v, hw, _ = plot(key, p, half, depth, 420); o = q+v*(hw+2+depth/2)
    pack[key] = {'name': s['name'], 'guj': s['guj'], 'x': R1(o[0])[0], 'z': R1(o[1])[0], 'ry': round(math.atan2(-v[0], -v[1]), 4), 'real': [round(float(t), 1) for t in p]}
# ---------- the Crime Branch: x 248..304 and z 668..732 of the story's own frame, its gate to the west
def ns_road(b): return True
c, q, u, v, hw, _ = plot('Crime Branch', area['jamalpur'], 35, 60, 1500, ns=True); pack['hub']['hq'] = R1(q[0]+hw+5-248, q[1]-700); hq = q
c, q, u, v, hw, _ = plot('kitli and Legal Mamla', hq, 44, 26, 900, ns=True); pack['hub']['kit'] = R1(q[0]+hw+5-175, q[1]-787)
# the maidan: x 183..298, z 1012..1060, a short walk from a main road
best = None
for q, u, hw in edge(hq, rad=2200):
    for v in (np.array([-u[1], u[0]]), np.array([u[1], -u[0]])):
        for gap in (4, 22):
            m = q+v*(hw+gap)+np.array([np.sign(v[0]) if abs(v[0]) > .3 else 0, 0])*58+np.array([0, np.sign(v[1]) if abs(v[1]) > .3 else 0])*24; p = box(m[0]-58, m[1]-24, m[0]+58, m[1]+24); c = cost(p, hq, q, 2200)
            if best is None or c < best[0]: best = (c, m, p)
taken.append(best[2]); pack['hub']['yard'] = R1(best[1][0]-240.5, best[1][1]-1036); print('  maidan cost', round(best[0]))
def road_end(p, lo, hi):
    c = [(q, abs(np.hypot(*(q-p))-(lo+hi)/2)) for q, u, hw in edge(p, rad=hi)]; return min(c, key=lambda e: e[1])[0]
pack['hub']['north'] = R1(*road_end(hq+[0, -900], 0, 900)); pack['hub']['south'] = R1(*road_end(hq+[0, 900], 0, 900))
# ---------- thanas, garage, corner office, post office
for k in ('vatva', 'nikol', 'naroda', 'vastral'):
    c, q, u, v, hw, _ = plot('thana '+k, area[k], 25, 62, 1600); o = q+v*(hw+2+31); pack['thanas'][k] = R1(o[0], o[1])+[round(math.atan2(-v[0], -v[1]), 4)]
c, q, u, v, hw, _ = plot('garage', area['paldi'], 52, 40, 1500); o = q+v*(hw+2+20); pack['garage'] = R1(*o)+[round(math.atan2(-v[0], -v[1]), 4)]
c, q, u, v, hw, _ = plot('post office', area['laldarwaja'], 29, 36, 1800); o = q+v*(hw+2+16); pack['post'] = R1(*o)+[round(math.atan2(-v[0], -v[1]), 4)]
c, q, u, v, hw, _ = plot('corner office', area['cgroad'], 20, 34, 1800); o = q+v*(hw+2+16); pack['corner'] = R1(*o)+[round(math.atan2(-v[0], -v[1]), 4)]
# ---------- landmarks
pack['lms'] = []
for l in S['lms']:
    p = np.array(locate(l['at']) if not isinstance(l['at'], tuple) else g2(*l['at'])); r = l.get('r', 30); o = p
    if not l.get('free'):   # nudge it off the roads and any plot already taken
        cand = []
        for d in np.arange(0, 420, 12):
            for a in np.arange(0, 6.28, max(.25, 6.28/max(1, d/3))):
                t = p+d*np.array([math.cos(a), math.sin(a)]); c = Point(t).buffer(r)
                if any(c.intersects(k) for k in taken) or len(RT.query(c, 'intersects')) or (WT is not None and len(WT.query(c, 'intersects')) and not l.get('wet')): continue
                cand.append((d*3+12*sum(small[i][0].intersection(c).length for i in ST.query(c, 'intersects')), tuple(t)))
            if cand and d > min(cand)[0]/3+30: break
        if cand: o = np.array(min(cand)[1])
        taken.append(Point(o).buffer(r, 6))
    elif l['k'] == 'statue': taken.append(Point(o).buffer(r, 6))   # its own mapped outline goes, the model stands there
    e = {k: v for k, v in l.items() if k not in ('at', 'free', 'wet')}; e.update(x=R1(o[0])[0], z=R1(o[1])[0]); rd = RT.nearest(Point(o)); n = np.array(shapely.ops.nearest_points(big[rd][0], Point(o))[0].coords[0]) if hasattr(shapely, 'ops') else o
    e.setdefault('ry', round(math.atan2(n[0]-o[0], n[1]-o[1]), 3) if np.hypot(*(n-o)) > 1 else 0); pack['lms'].append(e)
# ---------- every other story spot: beside a main road of its area, off the carriageway, out of the buildings
used = []
def roadside(p, rad=700):
    best = None
    for q, u, hw in edge(p, rad=rad):
        for s in (1, -1):
            for off in (3.5, 6):
                t = q+np.array([-u[1], u[0]])*s*(hw+off); d = np.hypot(*(t-p))
                if best and d+15 > best[0]: continue
                if any(k.contains(Point(t)) for k in taken) or any(np.hypot(*(t-o)) < 9 for o in used): continue
                pt = Point(t).buffer(2.5)
                if len(RT.query(Point(t).buffer(hw), 'intersects')) > 1 or (WT is not None and len(WT.query(pt, 'intersects'))): continue
                b = 25*len(BT.query(pt, 'intersects')); d += b
                if best is None or d < best[0]: best = (d, t)
    return best[1] if best else roadside(p, rad*1.7) if rad < 9000 else p
for k, L in SPOTS.items():
    m = np.array(AHM[k][2], float)
    for s in L:
        want = area[k]+np.clip((np.array(s)-m)*min(1, H/9000), -900, 900); t = roadside(want); used.append(t); pack['at'][f'{s[0]},{s[1]}'] = R1(*t)
hw_ = roadside(np.array([cx, cz])*.22, 1500); pack['at']['-2527,-8'] = R1(*hw_)      # the highway spot between the village and the city
# ---------- the city bus: six stops round the middle of the city
pack['bus_line'] = {'name': S['citybus'][0], 'guj': S['citybus'][1], 'col': S['citybus'][2], 'stops': [[CITY[cid][k][0], R1(*roadside(area[k]))] for k in S.get('stops', ['kalupur', 'gheekanta', 'manek', 'laldarwaja', 'jamalpur', 'kankaria'])]}
# ---------- names
w = []
for k, (en, gj, _) in CITY[cid].items():
    w += [[a, en] for a in AHM[k][0]]+[[a, gj or en] for a in AHM[k][1]]
N, G = C['name'], C['guj']; V, VG = S['village']
w += [['Sabarmati Riverfront', S['river'][0]], ['સાબરમતી રિવરફ્રન્ટ', S['river'][1]], ['Gaekwad Haveli', 'Police Headquarters'], ['Ahmedabad', N], ['AHMEDABAD', N.upper()], ['Amdavadi', S.get('people', N+'i')], ['Amdavad', N], ['AMDAVAD', N.upper()], ['અમદાવાદ', G], ['Singarva', V], ['સિંગરવા', VG], ['Siddhnath Mahadev', 'Mahadev Mandir'], ['AMTS', S['citybus'][0]], ['riverfront', S['river'][2]], ['Riverfront', S['river'][2].title()], ['Zalod–Ahmedabad Highway', N+' Highway'], ['ઝાલોદ–અમદાવાદ હાઇવે', G+' હાઇવે'], ['East Ahmedabad', 'East '+N], ['Khabri No. 1', 'Khabri No. 1']]
src = {a for a, b in w}; seen = {}; 
for a, b in w: seen.setdefault(a, b)
bad = [(a, b, s) for a, b in seen.items() for s in src if s in b and seen[s] != s and s != a and a != b]
if bad: print('  a name that would be changed twice:', bad)
pack['words'] = sorted([[a, b] for a, b in seen.items() if a != b], key=lambda e: -len(e[0]))
pack['tag'] = S['tag']; pack['welcome'] = S.get('welcome', '')
os.makedirs(HERE+'/packs', exist_ok=True); json.dump(pack, open(f'{HERE}/packs/{cid}.json', 'w'), ensure_ascii=False, indent=0)
json.dump([[list(map(float, p)) for p in t.exterior.coords] for t in taken], open(f'{CACHE}/{cid}/plots.json', 'w'))
sp = {CITY[cid][k][0]: v.tolist() for k, v in area.items()}; sp.update({'HQ': [pack['hub']['hq'][0]+276, pack['hub']['hq'][1]+700], **({'RAIL': [pack['rail']['x'], pack['rail']['z']]} if 'rail' in pack else {}), 'BUS': [pack['bus']['x'], pack['bus']['z']]}); sp.update({l['name']: [l['x'], l['z']] for l in pack['lms']}); json.dump(sp, open(f'{CACHE}/{cid}/spots.json', 'w'), ensure_ascii=False)

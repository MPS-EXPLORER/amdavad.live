"""Clear roadside plots for Ahmedabad's own two portals (Kalupur station, Geeta Mandir bus stand).   python ahmedabad.py <cache dir>
Uses the roads and buildings the game already has; nothing of Ahmedabad's map is changed."""
import sys, os, json, math, struct, glob, numpy as np, shapely
from shapely.geometry import LineString, Point, Polygon, box
HERE = os.path.dirname(os.path.abspath(__file__)); G = os.path.join(HERE, '..', '..', 'map'); LA, LO = 23.0245, 72.6908; KX = 111320*math.cos(math.radians(LA)); g2 = lambda la, lo: np.array([(lo-LO)*KX, -(la-LA)*110574.0])
r = json.load(open(G+'/region.json')); c = json.load(open(G+'/city.json')); L = []
for q in r['roads']: L.append((LineString(np.array(q[2:]).reshape(-1, 2)), q[0], 1))
FLY = [LineString(np.array(q[2:]).reshape(-1, 2)) for q in r['fly']]   # overhead: never the road a forecourt opens on, never through it
for q, w in zip(c['r'], c['w']):
    a = np.cumsum(np.array(q[1:]).reshape(-1, 2), 0)/10; L.append((LineString(a), w/10 if w else [14, 10, 5.5, 3.5][q[0]], 1 if q[0] < 2 else 0))
def near(p, rad): return [e for e in L if e[0].distance(Point(p)) < rad]
def houses(p, rad):
    out = []; lanes = []   # the tiles' own lanes too
    for f in glob.glob(G+'/city3/*.bin'):
        a, b = map(int, os.path.basename(f)[:-4].split('_'))
        if abs((a+.5)*2000-p[0]) > 1000+rad or abs((b+.5)*2000-p[1]) > 1000+rad: continue
        d = open(f, 'rb').read(); h = struct.unpack('<8i', d[:32]); nt, nb, nv, ntr, nr, npt = h[2:8]; o = 32; tab = np.frombuffer(d, np.int32, nt*10, o).reshape(-1, 10); o += nt*40; p4 = lambda n: (n+3)&~3
        n = np.frombuffer(d, np.uint8, nb, o); o += p4(nb)+p4(nb*2)+p4(nb)+p4(nb*2); v = np.frombuffer(d, np.int16, nv*2, o).reshape(-1, 2)/10; k = 0; off = np.r_[0, np.cumsum(n.astype(int))]
        o += p4(nv*4)+p4(ntr*4)+p4(ntr)+p4(ntr); o += p4(nr); rw = np.frombuffer(d, np.uint8, nr, o)/4; o += p4(nr); rn = np.frombuffer(d, np.uint16, nr, o); o += p4(nr*2); rp = np.frombuffer(d, np.int16, npt*2, o).reshape(-1, 2)/10
        for t in tab:
            cc = np.array([(t[0]+.5)*400, (t[1]+.5)*400])
            if abs(cc[0]-p[0]) > rad+300 or abs(cc[1]-p[1]) > rad+300: continue
            q = t[9]
            for i in range(t[7], t[7]+t[8]): lanes.append((LineString(rp[q:q+rn[i]]+cc), float(rw[i]), 0)); q += rn[i]
            for i in range(t[2], t[2]+t[3]):
                if n[i] > 2: out.append(Polygon(v[off[i]:off[i+1]]+cc))
    return out, lanes
m = json.load(open(G+'/city.json'))['m']; ME = [LineString(np.cumsum(np.array(q[1:]).reshape(-1, 2), 0)/10) for q in m]; out = {}; taken = []
for key, name, guj, at, half, depth in (('rail', 'Ahmedabad Junction · Kalupur', 'અમદાવાદ જંકશન · કાલુપુર', (23.0268, 72.6010), 36, 52), ('bus', 'Geeta Mandir Bus Station', 'ગીતા મંદિર બસ સ્ટેશન', (23.0122, 72.5925), 34, 50)):
    p = g2(*at); R = near(p, 1000); H, LN = houses(p, 900); R += LN; HT = shapely.STRtree(H); best = None
    for l, w, bg in R:
        if not bg or w < 9: continue
        for s in np.arange(10, l.length-10, 10):
            a, b = np.array(l.interpolate(s-5).coords[0]), np.array(l.interpolate(s+5).coords[0]); u = (b-a)/max(1e-6, np.hypot(*(b-a))); q = (a+b)/2
            if np.hypot(*(q-p)) > 850 or abs(q[0]+11920) < 1200: continue
            for v in (np.array([-u[1], u[0]]), np.array([u[1], -u[0]])):
                P = Polygon([q+u*half+v*(w/2+2), q+u*half+v*(w/2+2+depth), q-u*half+v*(w/2+2+depth), q-u*half+v*(w/2+2)])
                if any(P.intersects(t) for t in taken) or any(e.distance(P) < 14 for e in ME+FLY): continue
                k = np.hypot(*(q-p))*1.2+sum(40*e[0].intersection(P).length+(900 if e[0].distance(P) < e[1]/2 and e[2] else 0) for e in R if e[0].distance(P) < e[1]/2+1)+sum(H[i].intersection(P).area for i in HT.query(P, 'intersects'))*.5
                if best is None or k < best[0]: best = (k, q, u, v, w/2, P)
    if best is None: raise SystemExit('no plot for '+name)
    k, q, u, v, hw, P = best; taken.append(P); o = q+v*(hw+2+depth/2); print(name, 'cost', round(k), 'from the real spot', round(float(np.hypot(*(o-p)))), 'm')
    out[key] = dict(name=name, guj=guj, x=round(float(o[0]), 2), z=round(float(o[1]), 2), ry=round(math.atan2(-v[0], -v[1]), 4))
json.dump(out, open(HERE+'/packs/ahmedabad.json', 'w'), ensure_ascii=False)

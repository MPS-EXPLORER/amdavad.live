"""Join the city packs, the fares and the state's outline into map/cities.js.   python pack.py"""
import json, os, sys, math, hashlib
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE); from config import CITIES
F = json.load(open(HERE+'/fares.json')); PK = HERE+'/packs/'; A = json.load(open(PK+'ahmedabad.json'))
A.update(id='ahmedabad', name='Ahmedabad', guj='અમદાવાદ', tag='Heritage City', ll=[23.0268, 72.6010]); L = {'ahmedabad': A}
READY = [x for x in os.environ.get('CITIES', '').split(',') if x] or list(CITIES)   # CITIES=surat,rajkot packs only those
for k in READY:
    if os.path.exists(PK+k+'.json') and os.path.exists(os.path.join(HERE, '..', '..', 'map', 'cities', k, 'region.json')): L[k] = json.load(open(PK+k+'.json')); L[k]['ll'] = list(CITIES[k]['c'])
    if k in L and not any(w[0] == 'AMTS bus' for w in L[k]['words']): n = L[k]['bus_line']['name']; L[k]['words'].insert(0, ['AMTS bus', n if n.endswith('Bus') else n+' bus'])   # never "City Bus bus"
def by(T, k):   # between two rows of a fare table, to the nearest 5 rupees
    T = sorted([float(x), float(y)] for x, y in T)
    if k <= T[0][0]: return max(30, int(5*round(T[0][1]*max(.45, k/T[0][0])/5)))
    for (a, x), (b, y) in zip(T, T[1:]):
        if a <= k <= b: return int(5*round((x+(y-x)*(k-a)/(b-a))/5))
    return int(5*round(T[-1][1]*k/T[-1][0]/5))
for k in L:   # a story spot moved in index.html after the packs were made: same part of the city
    if 'at' in L[k] and '-9655,-6335' not in L[k]['at']: L[k]['at']['-9655,-6335'] = L[k]['at']['-9300,-6000']
km = lambda a, b: 111*math.hypot((a[0]-b[0]), (a[1]-b[1])*math.cos(math.radians(22.5)))
import shapely, heapq
_o = json.load(open(PK+'outline.json')); LAND = shapely.union_all([shapely.make_valid(shapely.Polygon(r)) for r in _o]).buffer(.03)
def over_land(a, b):   # is the straight line between two places dry (the gulfs of Kutch and Khambhat are not)
    l = shapely.LineString([(a[1], a[0]), (b[1], b[0])]); return l.intersection(LAND).length > .93*l.length
R_ = {}   # roads between cities: the researched ones, and short straight hops over land; anything else goes city by city
for a in L:
    for b in L:
        if a == b: continue
        p = (F['pairs'].get(a+'-'+b) or F['pairs'].get(b+'-'+a) or {}).get('bus') or {}; d = p.get('km') or (km(L[a]['ll'], L[b]['ll'])*1.25 if over_land(L[a]['ll'], L[b]['ll']) and km(L[a]['ll'], L[b]['ll']) < 130 else None)
        if d: R_.setdefault(a, {})[b] = d
def road(a, b):
    q = [(0, a)]; done = set()
    while q:
        d, u = heapq.heappop(q)
        if u == b: return d
        if u in done: continue
        done.add(u)
        for v, k in R_.get(u, {}).items(): heapq.heappush(q, (d+k, v))
    return km(L[a]['ll'], L[b]['ll'])*1.3
rate = F['rates'].get('gsrtc_express_per_km') or .96; ids = list(L); fares = {}
for i, a in enumerate(ids):
    for b in ids[i+1:]:
        p = F['pairs'].get(a+'-'+b) or F['pairs'].get(b+'-'+a) or {}; bus, tr = p.get('bus') or {}, p.get('train') or {}
        d = bus.get('km') or round(road(a, b)); e = {'b': [round(bus.get('rs') or d*rate), d, bus.get('h') or round(d/45, 1), 0 if bus.get('kind') == 'published' else 1]}
        if tr and (tr.get('rs2s') or tr.get('rsSL')): e['t'] = [tr.get('rs2s'), tr.get('rsSL'), tr.get('km') or d, tr.get('h') or round(d/55, 1), 0 if (tr.get('kind') == 'published') else 1]
        elif 'rail' not in L[a] or 'rail' not in L[b]: e['n'] = 2   # one of the two has no passenger railway
        elif 'train' in p and p.get('trainNote'): e['n'] = 1   # looked for, none found (no note: nobody looked)
        else:   # nobody looked this train up: the usual fare for that distance, marked as such (the last 2)
            k = round(d*1.02); e['t'] = [by(F['rates']['rail_2s_table'], k), by(F['rates']['rail_sl_table'], k) if k > 140 else None, k, round(k/52, 1), 2]
        fares[a+'-'+b] = e
out = PK+'outline.json'; O = json.load(open(out)) if os.path.exists(out) else []
s = json.dumps({'order': ids, 'list': L, 'fares': fares, 'outline': O}, ensure_ascii=False, separators=(',', ':'))
open(os.path.join(HERE, '..', '..', 'map', 'cities.js'), 'w', encoding='utf-8').write('''/* The cities of the game. Made by tools/gujarat/pack.py from tools/gujarat/{config,areas,sites}.py and fares.json: change those, not this file.
   Map data (c) OpenStreetMap contributors (ODbL), via Overture Maps; building outlines also Microsoft and Google. */
window.GUJ='''+s+''';
(function(){var G=window.GUJ,q=null;try{q=new URLSearchParams(location.search).get('city')}catch(e){}
  if(q&&G.list[q]){try{localStorage.setItem('guj_city',q)}catch(e){}}else{q=null;try{q=localStorage.getItem('guj_city')}catch(e){}}
  G.id=G.list[q]?q:'ahmedabad';G.cur=G.id==='ahmedabad'?null:G.list[G.id]})();
'''); print('cities:', ', '.join(ids), '|', len(fares), 'pairs |', round(len(s)/1024), 'KB')

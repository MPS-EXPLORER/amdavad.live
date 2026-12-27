"""Join the city packs, the fares and the state's outline into map/cities.js.   python pack.py"""
import json, os, sys, math, hashlib
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE); from config import CITIES
F = json.load(open(HERE+'/fares.json')); PK = HERE+'/packs/'; A = json.load(open(PK+'ahmedabad.json'))
A.update(id='ahmedabad', name='Ahmedabad', guj='અમદાવાદ', tag='Heritage City', ll=[23.0268, 72.6010]); L = {'ahmedabad': A}
READY = [x for x in os.environ.get('CITIES', '').split(',') if x] or list(CITIES)   # CITIES=surat,rajkot packs only those
for k in READY:
    if os.path.exists(PK+k+'.json') and os.path.exists(os.path.join(HERE, '..', '..', 'map', 'cities', k, 'region.json')): L[k] = json.load(open(PK+k+'.json')); L[k]['ll'] = list(CITIES[k]['c'])
    if k in L and not any(w[0] == 'AMTS bus' for w in L[k]['words']): n = L[k]['bus_line']['name']; L[k]['words'].insert(0, ['AMTS bus', n if n.endswith('Bus') else n+' bus'])   # never "City Bus bus"
km = lambda a, b: 111*math.hypot((a[0]-b[0]), (a[1]-b[1])*math.cos(math.radians(22.5)))
rate = F['rates'].get('gsrtc_express_per_km') or .96; ids = list(L); fares = {}
for i, a in enumerate(ids):
    for b in ids[i+1:]:
        p = F['pairs'].get(a+'-'+b) or F['pairs'].get(b+'-'+a) or {}; bus, tr = p.get('bus') or {}, p.get('train') or {}
        d = bus.get('km') or round(km(L[a]['ll'], L[b]['ll'])*1.25); e = {'b': [round(bus.get('rs') or d*rate), d, bus.get('h') or round(d/45, 1), 0 if bus.get('kind') == 'published' else 1]}
        if tr and (tr.get('rs2s') or tr.get('rsSL')): e['t'] = [tr.get('rs2s'), tr.get('rsSL'), tr.get('km') or d, tr.get('h') or round(d/55, 1), 0 if (tr.get('kind') == 'published') else 1]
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

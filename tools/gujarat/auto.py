"""Area names for a town, taken from its own map.   auto.areas(id, cache, W, g2, like) -> {key: (English, Gujarati or '', (x, z))}
Every name is one the map really has near that spot; nothing is made up. Where the map has no Gujarati name the English one is shown."""
import re, os, json, math, numpy as np, pyarrow.parquet as pq, shapely
from areas import AHM
GOOD = re.compile(r'\b(chowk|chawk|circle|char ?rasta|cross ?roads?|gate|darwaja|darvaja|bazaa?r|nagar|road|marg|para|pura|wad|wadi|vad|gam|cho[wk]+di|naka|plot|g\.?i\.?d\.?c|talav|talao|lake|garden|colony|highway|society|sheri|fali[ay]a|pol|tower|baug|bag|township|park|market|street|area|hill|river|fort|ground)\b', re.I)
BAD = re.compile(r'hotel|school|clinic|hospital|bank|atm|store|shop|restaurant|office|pvt|ltd|service|temple|mandir|masjid|church|class|academy|electronic|motors?|agency|mobile|medical|college|centre|center|studio|apartment|flat|complex|tours?|travel|petrol|pump|dairy|house|kendra|bridge|station|depot|post|police|showroom|fashion|food|cafe|bakery|enterprise|industr|tiles?|ceramic|corporation|company|jewell|expressway|corridor|bypass road bypass|unnamed|service road|private|cricket|\bold nh|\bnh ?-?\d|\bsh ?-?\d|dr\.|\d{3,}|collect|party|resort|farm|gym|salon|exchange|branch|delivery|courier|theatre|cinema|multiplex|hall|bus |stop|reliance|smart|big ?bazaa?r|d.?mart|vishal|loan|gold|plywood|furniture|parlou?r|restaur|carrier|indutr|high street|club|vegetable|nutrition|palika|notified|paradise|cine|wholesale|sweets?|cloth|saree|fancy|super ?market|trend|galaxy|glow|cactus|sahkari|patrol|gas|cng|bharat|indian|party|play|kids|garden (caf|res)|senior|brand|property|bu[si]+ness|hostel|\bwls\b|modern|sorok|campus|education', re.I)
LAST = re.compile(r'\b(chowk|chawk|circle|rasta|gate|darwaja|darvaja|bazaa?r|nagar|road|marg|para|pura|wad|wadi|gam|cho[wk]+di|naka|plot|g\.?i\.?d\.?c|talav|talao|lake|garden|colony|society|sheri|fali[ay]a|baug|bag|township|park|market|area|ground)\.?$', re.I)
GEN = {'laldarwaja': ('Main Bazar', 'મુખ્ય બજાર'), 'manek': ('Old Bazar Chowk', 'જૂની બજાર ચોક'), 'kankaria': ('Town Garden', 'નગર બગીચો'), 'jamalpur': ('Court Road', 'કોર્ટ રોડ'), 'raipur': ('Old Gate', 'જૂનો દરવાજો'), 'gheekanta': ('Soni Bazar', 'સોની બજાર'), 'shahpur': ('Old Town', 'જૂનું ગામ'), 'kalupur': ('Station Area', 'સ્ટેશન વિસ્તાર'), 'navrangpura': ('College Road', 'કોલેજ રોડ'), 'cgroad': ('Main Road', 'મેઇન રોડ'), 'maninagar': ('Society Area', 'સોસાયટી વિસ્તાર'), 'narol': ('Highway Circle', 'હાઇવે સર્કલ'), 'chandkheda': ('North Highway', 'ઉત્તર હાઇવે'), 'sabarmati': ('Canal Road', 'કેનાલ રોડ'), 'vatva': ('GIDC Estate', 'જીઆઈડીસી'), 'vastral': ('Market Yard', 'માર્કેટ યાર્ડ'), 'nikol': ('Highway Naka', 'હાઇવે નાકા'), 'naroda': ('Bypass Circle', 'બાયપાસ સર્કલ'), 'ramol': ('Toll Naka', 'ટોલ નાકા'), 'isanpur': ('Hospital Road', 'હોસ્પિટલ રોડ'), 'reliefroad': ('Mobile Bazar', 'મોબાઇલ બજાર'), 'paldi': ('Bus Stand Road', 'બસ સ્ટેન્ડ રોડ'), 'vastrapur': ('New Society Road', 'નવી સોસાયટી રોડ'), 'bodakdev': ('Bungalow Area', 'બંગલા વિસ્તાર')}   # everyday labels, used only where the map has no more names
AH = re.compile('|'.join(re.escape(n) for v in AHM.values() for n in v[0])+'|Ahmedabad|Amdavad|Riverfront|Singarva', re.I)
WANT = {'kankaria': r'talav|talao|lake|garden|baug|park|river', 'laldarwaja': r'bazaa?r|chowk|market', 'manek': r'chowk|bazaa?r|tower|market', 'raipur': r'gate|darwaja|darvaja|naka|cho[wk]+di', 'vatva': r'g\.?i\.?d\.?c|highway|road|nagar', 'narol': r'highway|circle|road', 'naroda': r'g\.?i\.?d\.?c|highway|road', 'kalupur': r'road|area|chowk', 'cgroad': r'road|marg', 'reliefroad': r'road|marg|street', 'bodakdev': r'nagar|society|road|park', 'vastrapur': r'nagar|society|colony|park'}
def clean(n):
    n = re.sub(r'\s+', ' ', re.sub(r'\(.*?\)|,.*$|[|·].*$| - .*$', '', n)).strip(' .-'); return n[:1].upper()+n[1:]
DIST = {'dang', 'dangs', 'aravalli', 'tapi', 'mahisagar', 'narmada', 'kutch', 'kheda', 'panchmahal', 'gujarat', 'saurashtra'}
def own(n, town):   # the town's own name in another spelling, or its district's: not an area of it
    import difflib; a, b = re.sub('[^a-z]', '', n.lower()), re.sub('[^a-z]', '', town.lower()); return a in DIST or difflib.SequenceMatcher(None, a, b).ratio() > .84
def areas(cid, CACHE, W, name, like, rail=True):
    from config import CITIES
    C = CITIES[cid]; LA, LO = C['village']; KX = 111320*math.cos(math.radians(LA)); P = lambda q: np.array([(q.x-LO)*KX, -(q.y-LA)*110574.0]); c = []; B = W['BOX']
    def add(n, g, p, w):
        n = clean(n or '')
        if not (4 <= len(n) <= 24) or not re.fullmatch(r"[A-Za-z0-9 .'’&-]+", n) or BAD.search(n) or AH.search(n) or own(n, name) or re.sub('[^a-z]', '', n.lower()).replace('mm', 'm') in [re.sub('[^a-z]', '', name.lower()).replace('mm', 'm')+x for x in ('', 'road')] or not (B[0]+150 < p[0] < B[2]-150 and B[1]+150 < p[1] < B[3]-150): return
        if w < 3 and not GOOD.search(n): return
        if w <= 1.5 and (not LAST.search(n) or len(n.split()) > 3 or re.search(r'\b[A-Z]{4,}\b', n)): return
        c.append((n, g, p, w))
    for t in ('division', 'land_use', 'infrastructure', 'place'):
        f = f'{CACHE}/{cid}/{t}.parquet'
        if not os.path.exists(f): continue
        d = pq.read_table(f).to_pydict(); cf = d.get('confidence') or [1]*len(d['id'])
        for n, g, k in zip(d['names'], shapely.from_wkb(d['geometry']), cf):
            if n and n.get('primary') and k > .5: add(n['primary'], next((v for a, v in (n.get('common') or []) if a == 'gu'), ''), P(g.centroid), {'division': 4, 'land_use': 2, 'infrastructure': 1.5, 'place': 1}[t])
    from shapely.geometry import LineString
    for _, n, a in W['big']:
        if n: add(n, '', np.array(LineString(a).interpolate(.5, normalized=True).coords[0]), 2.5)
    for n, p, _ in W['water']:
        if n: add(n, '', np.array(p.centroid.coords[0]), 2.5)
    out = {}; used = set(); keys = ['laldarwaja', 'manek', 'kankaria', 'jamalpur', 'raipur', 'gheekanta', 'vatva', 'naroda', 'nikol', 'vastral', 'reliefroad', 'kalupur', 'paldi', 'shahpur', 'cgroad', 'navrangpura', 'maninagar', 'sabarmati', 'narol', 'chandkheda', 'isanpur', 'ramol', 'vastrapur', 'bodakdev']
    core = lambda n: re.sub(r'[^a-z]', '', re.sub(r'\b(road|chowk|circle|gate|nagar|society)\b', '', n.lower()))[:9]
    for k in keys:
        t = like(AHM[k][2]); best = None
        for n, g, p, w in c:
            if core(n) in used or not core(n): continue
            d = np.hypot(*(p-t))-w*170-(1500 if k in WANT and re.search(WANT[k], n, re.I) else 0)
            if best is None or d < best[0]: best = (d, n, g, p)
        if best is None or np.hypot(*(best[3]-t)) > 4200: continue
        used.add(core(best[1])); out[k] = (best[1].replace('GIDC', 'G.I.D.C.').title() if best[1].islower() or (best[1].isupper() and '.' not in best[1] and len(best[1]) > 6) else best[1], best[2] or best[1], best[3])
    n0 = [k for k in keys if k not in out]
    GE = dict(GEN)
    if not rail: GE['kalupur'] = ('Bus Stand Area', 'બસ સ્ટેન્ડ વિસ્તાર')   # no railway, so no station area
    if cid in ('ahwa', 'saputara'): GE['vatva'] = ('Forest Depot Road', 'વન ડેપો રોડ')   # no industrial estate up there
    for k in n0: out[k] = (GE[k][0], GE[k][1], None)
    for k, s in (('sidi', 'laldarwaja'), ('motera', 'sabarmati')): out[k] = (re.sub(r' (Chowk|Circle|Road)$', '', out[s][0])+' Corner', out[s][1], None)
    out['atal'] = ('the overbridge', '', None); out['sardar'] = ('the highway bridge', '', None)
    return out, n0
def village(cid, CACHE):
    from config import CITIES
    CNAMES = {c['name'] for c in CITIES.values()}
    la, lo = CITIES[cid]['village']; r = []
    for t, pen in (('division', 0), ('place', 2.5)):
        d = pq.read_table(f'{CACHE}/{cid}/{t}.parquet').to_pydict()
        for n, g in zip(d['names'], shapely.from_wkb(d['geometry'])):
            m = (n or {}).get('primary') or ''; g = g.centroid; q = math.hypot((g.x-lo)*103, (g.y-la)*110.6)+pen
            if t == 'place':
                x = re.match(r'^([A-Z][a-z]{3,11}) (?:Gam|Village|Primary|Prathmik|Gram)', m)
                if not x or x.group(1) in ('Shree', 'Shri', 'Government', 'Govt'): continue
                m = x.group(1)
            if re.fullmatch(r'[A-Z][a-z]{3,12}( [A-Z][a-z]{2,10})?', m) and not re.search(r'Nagar|Society|Park|Villa|Green', m) and q < 9 and m not in CNAMES and not own(m, CITIES[cid]['name']): r.append((q, m))
    return min(r)[1] if r else 'Navagam'

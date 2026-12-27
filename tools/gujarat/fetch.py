"""Download one city's open map data (Overture Maps) into a cache folder.   python fetch.py <city|all> <cache dir> <index dir>
The index dir holds the bounding boxes of the source files' row groups (made by index.py)."""
import sys, os, json, time, math
import pyarrow as pa, pyarrow.fs as fs, pyarrow.parquet as pq, pyarrow.compute as pc
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from config import CITIES
u = os.environ.get('HTTPS_PROXY') or os.environ.get('https_proxy')
kw = dict(proxy_options=u) if u else {}
if os.path.exists('/root/.ccr/ca-bundle.crt'): kw['tls_ca_file_path'] = '/root/.ccr/ca-bundle.crt'
s3 = fs.S3FileSystem(anonymous=True, region='us-west-2', **kw)
WANT = {'building': ['id', 'geometry', 'bbox', 'height', 'num_floors', 'class', 'subtype', 'names'],
        'segment': ['id', 'geometry', 'bbox', 'class', 'subtype', 'names', 'road_flags', 'level_rules', 'subclass'],
        'place': ['id', 'geometry', 'bbox', 'names', 'basic_category', 'taxonomy', 'confidence'],
        'water': ['id', 'geometry', 'bbox', 'class', 'subtype', 'names'],
        'land_use': ['id', 'geometry', 'bbox', 'class', 'subtype', 'names'],
        'infrastructure': ['id', 'geometry', 'bbox', 'class', 'subtype', 'names'],
        'division': ['id', 'geometry', 'bbox', 'names', 'subtype', 'class', 'population']}
def box(c, t):
    la, lo = c['c']; k = math.cos(math.radians(la))
    b = (lo-c['half']/(111.32*k), la-c['half']/110.574, lo+c['half']/(111.32*k), la+c['half']/110.574)
    if t == 'building': return b
    v = c['village']; m = 3.5
    return (min(b[0], v[1]-m/(111.32*k))-.01, min(b[1], v[0]-m/110.574)-.01, max(b[2], v[1]+m/(111.32*k))+.01, max(b[3], v[0]+m/110.574)+.01)
def get(cid, t, cache, idx):
    out = os.path.join(cache, cid, t+'.parquet')
    if os.path.exists(out): return cid, t, 'cached'
    B = box(CITIES[cid], t); rows = json.load(open(os.path.join(idx, t+'.idx.json'))); byf = {}
    for p, g, b, n in rows:
        if b is None or (b[2] >= B[0] and b[0] <= B[2] and b[3] >= B[1] and b[1] <= B[3]): byf.setdefault(p, []).append(g)
    def one(a):
        p, gs = a
        for k in range(4):
            try:
                f = pq.ParquetFile(p, filesystem=s3); cols = [c for c in WANT[t] if c in f.schema_arrow.names]
                tb = f.read_row_groups(gs, columns=cols); break
            except Exception as e:
                if k == 3: raise
                time.sleep(2*(k+1))
        bb = tb['bbox'].combine_chunks()
        if isinstance(bb, pa.ChunkedArray): bb = pa.concat_arrays(bb.chunks)
        F = lambda k: pc.struct_field(bb, k)
        m = pc.and_(pc.and_(pc.greater_equal(F('xmax'), B[0]), pc.less_equal(F('xmin'), B[2])), pc.and_(pc.greater_equal(F('ymax'), B[1]), pc.less_equal(F('ymin'), B[3])))
        return tb.filter(m)
    with ThreadPoolExecutor(6) as ex: T = [x for x in ex.map(one, byf.items()) if x.num_rows]
    if not T: return cid, t, 0
    r = pa.concat_tables(T, promote_options='permissive'); os.makedirs(os.path.dirname(out), exist_ok=True); pq.write_table(r, out+'.tmp'); os.replace(out+'.tmp', out)
    return cid, t, r.num_rows
if __name__ == '__main__':
    ids = list(CITIES) if sys.argv[1] == 'all' else sys.argv[1].split(',')
    for cid in ids:
        t0 = time.time()
        with ThreadPoolExecutor(3) as ex: R = list(ex.map(lambda t: get(cid, t, sys.argv[2], sys.argv[3]), WANT))
        print(cid, {r[1]: r[2] for r in R}, round(time.time()-t0), 's', flush=True)

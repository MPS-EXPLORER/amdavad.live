# index row-group bounding boxes of the Overture files that touch Gujarat (68-74.6E, 20-24.8N)
import pyarrow.fs as fs, pyarrow.parquet as pq, os, json, sys, time
from concurrent.futures import ThreadPoolExecutor
u=os.environ.get('HTTPS_PROXY') or os.environ.get('https_proxy')
s3=fs.S3FileSystem(anonymous=True,region='us-west-2',proxy_options=u,tls_ca_file_path='/root/.ccr/ca-bundle.crt')
R='overturemaps-us-west-2/release/2026-12-16.0/'
G=(68.0,20.0,74.6,24.8);out=sys.argv[1]
def one(p):
    for k in range(3):
        try:
            m=pq.ParquetFile(p,filesystem=s3).metadata;break
        except Exception as e:
            err=str(e);time.sleep(1)
    else: return [('ERR',p,err[:120])]
    n=[m.schema.column(i).path for i in range(m.num_columns)];ix={c:n.index('bbox.'+c) for c in('xmin','xmax','ymin','ymax')};r=[]
    for g in range(m.num_row_groups):
        rg=m.row_group(g);st={c:rg.column(ix[c]).statistics for c in ix}
        if any(v is None or not v.has_min_max for v in st.values()): r.append((p,g,None,rg.num_rows));continue
        b=(st['xmin'].min,st['ymin'].min,st['xmax'].max,st['ymax'].max)
        if b[2]<G[0] or b[0]>G[2] or b[3]<G[1] or b[1]>G[3]: continue
        r.append((p,g,b,rg.num_rows))
    return r
for t in ('transportation/type=segment','places/type=place','base/type=water','base/type=land_use','base/type=infrastructure','divisions/type=division','buildings/type=building'):
    t0=time.time();fl=[f.path for f in s3.get_file_info(fs.FileSelector(R+'theme='+t+'/')) if f.path.endswith('.parquet')]
    with ThreadPoolExecutor(24) as ex: rows=[x for r in ex.map(one,fl) for x in r]
    json.dump(rows,open(os.path.join(out,t.split('=')[-1]+'.idx.json'),'w'))
    print(t,len(fl),'files',len(rows),'row groups',sum(r[3] for r in rows if r[0]!='ERR'),'rows; errors',sum(r[0]=='ERR' for r in rows),round(time.time()-t0),'s',flush=True)

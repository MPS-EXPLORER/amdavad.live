"""A picture of a built pack, to check it by eye.   python preview.py <city> <cache dir> <out.png>"""
import sys, pickle, json, os, numpy as np, matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt; from matplotlib.collections import PolyCollection, LineCollection
cid, cache, out = sys.argv[1:4]; w = pickle.load(open(f'{cache}/{cid}/work.pkl', 'rb')); fig, ax = plt.subplots(figsize=(12, 12))
for n, p, c in w['water']: ax.fill(*np.array(p.exterior.coords).T, color='#7fb6d9', zorder=1)
ax.add_collection(LineCollection([r[2] for r in w['small']], colors='#cfc8bb', linewidths=.3, zorder=2)); f = w['floors']
ax.add_collection(PolyCollection([np.array(g.exterior.coords) for g in w['BG']], array=np.minimum(f, 12), cmap='YlOrRd', zorder=3, linewidths=0))
ax.add_collection(LineCollection([r[2] for r in w['big']], colors=[{'motorway': '#7b2cbf', 'trunk': '#c1121f', 'primary': '#1d3557'}.get(r[0].replace('_link', ''), '#457b9d') for r in w['big']], linewidths=1, zorder=4))
g = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'map', 'gujarat-check.json')
ax.plot(0, 0, 'k*', ms=14, zorder=6)
pj = f'{cache}/{cid}/spots.json'
if os.path.exists(pj):
    for k, (x, z) in json.load(open(pj)).items(): ax.plot(x, z, 'g.', ms=6, zorder=7); ax.annotate(k, (x, z), fontsize=6, zorder=8)
B = w['BOX']; ax.set_xlim(min(B[0], -1500), max(B[2], 1500)); ax.set_ylim(max(B[3], 1500), min(B[1], -1500)); ax.set_aspect('equal'); fig.tight_layout(); fig.savefig(out, dpi=75)

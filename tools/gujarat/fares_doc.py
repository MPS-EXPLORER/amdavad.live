"""docs/FARES.md from fares.json.   python fares_doc.py"""
import json, os
H = os.path.dirname(os.path.abspath(__file__)); F = json.load(open(H+'/fares.json')); N = dict(ahmedabad='Ahmedabad', surat='Surat', vadodara='Vadodara', rajkot='Rajkot', gandhinagar='Gandhinagar', bhavnagar='Bhavnagar', jamnagar='Jamnagar', junagadh='Junagadh', dwarka='Dwarka', somnath='Somnath', bhuj='Bhuj', anand='Anand')
m = lambda v, k: '–' if v is None else '₹%s%s' % (v, '' if k == 'published' else ' *')
o = ['# Fares at the ticket windows', '', 'As of %s. One adult, one way. Used by `tools/gujarat/pack.py`; edit `tools/gujarat/fares.json` to change one.' % F.get('asOf', 'December 2026'), '',
     '**How sure are these?** The fare sites could not be opened from the machine that built this, so "published" figures were read from web-search summaries of the linked pages, not from the pages themselves. A star (*) marks a fare worked out from a distance rate. Check IRCTC or GSRTC before a real trip.', '',
     'Bus rate for the starred fares: ₹%s a km ([source](%s)).' % (F['rates'].get('gsrtc_express_per_km'), F['rates'].get('gsrtc_src', '')), '', '| From – to | GSRTC bus | km | hours | Train 2S | Train Sleeper | km | hours | Source |', '|---|---|---|---|---|---|---|---|---|']
for k, p in F['pairs'].items():
    a, b = k.split('-'); u, t = p.get('bus') or {}, p.get('train') or {}; s = ' '.join('[%s](%s)' % (n, x['src']) for n, x in (('bus', u), ('train', t)) if str(x.get('src', '')).startswith('http'))
    o.append('| %s – %s | %s | %s | %s | %s | %s | %s | %s | %s |' % (N[a], N[b], m(u.get('rs'), u.get('kind')), u.get('km') or '–', u.get('h') or '–', m(t.get('rs2s'), t.get('kind2s') or t.get('kind')), m(t.get('rsSL'), t.get('kindSL') or t.get('kind')), t.get('km') or '–', t.get('h') or '–', s))
o += ['', 'Pairs without a train here have no good direct one; the ticket window says so and points to the bus.']; open(os.path.join(H, '..', '..', 'docs', 'FARES.md'), 'w', encoding='utf-8').write('\n'.join(o)+'\n'); print(len(F['pairs']), 'pairs')

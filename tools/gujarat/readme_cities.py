"""Puts the list of cities into README.md.   python readme_cities.py"""
import re, json, os
H = os.path.dirname(os.path.abspath(__file__)); R = os.path.join(H, '..', '..', 'README.md'); s = open(R, encoding='utf-8').read(); g = json.loads(re.search(r'window\.GUJ=(.*);\n', open(os.path.join(H, '..', '..', 'map', 'cities.js'), encoding='utf-8').read()).group(1))
n = ', '.join(g['list'][k]['name'] for k in g['order']); s = re.sub(r'The same game in more cities: .*?\. Ahmedabad is unchanged', lambda m: 'The same game in more cities: '+n+'. Ahmedabad is unchanged', s, count=1); open(R, 'w', encoding='utf-8').write(s); print(len(g['order']), 'cities')

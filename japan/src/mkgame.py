#!/usr/bin/env python3
"""Splice the engine around a tile's embedded DATA line to make one playable page."""
import sys, os, json, io

BUILD = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'build')
PARTS = ['10_core.js', '20_world.js', '30_shaders.js', '40_scene.js',
         '50_player.js', '60_life.js', '70_game.js', '80_render.js']

def data_line(tile_path):
    with io.open(tile_path, encoding='utf-8') as f:
        for line in f:
            if line.startswith('const DATA ='):
                return line.rstrip('\n')
    raise SystemExit('no DATA line in ' + tile_path)

def main(tile, out, title=None, subtitle=None):
    dl = data_line(tile)
    body = dl[len('const DATA ='):].strip()
    if body.endswith(';'):
        body = body[:-1]
    d = json.loads(body)                      # validate before shipping it
    nb = len(d['b']); nr = len(d['roads']['lines'])
    head = io.open(os.path.join(BUILD, '00_head.html'), encoding='utf-8').read()
    tail = io.open(os.path.join(BUILD, '99_tail.html'), encoding='utf-8').read()
    js = '\n'.join(io.open(os.path.join(BUILD, p), encoding='utf-8').read() for p in PARTS)
    if title:
        head = head.replace('Tokyo &middot; One Day', title)
    if subtitle:
        head = head.replace('Bunkyo, Chiyoda and Shinjuku', subtitle)
    head = head.replace('56,115', '{:,}'.format(nb)).replace('7,721', '{:,}'.format(nr))
    with io.open(out, 'w', encoding='utf-8', newline='\n') as f:
        f.write(head)
        f.write(dl + '\n')
        f.write(js)
        f.write(tail)
    print('%s  %.2f MB  (%d buildings, %d streets)' % (out, os.path.getsize(out) / 1e6, nb, nr))

if __name__ == '__main__':
    main(*sys.argv[1:])

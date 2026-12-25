# Adds the Night Shift cut to the level (PLAN section 5). Re-runnable: it drops what it added and adds it again.
import json, io, math
P = 'src/data/levels.json'
d = json.load(io.open(P, encoding='utf8'))
L = d['levels'][0]
H = L['wallHeight']
PI = 3.14159
keep = [s for s in L['solids'] if not s['id'].startswith('ns-') and s['id'] not in ('yard-north', 'yard-north-west', 'yard-north-east')]
S = []
def W(id, x0, z0, x1, z1, h=H): S.append({'id': 'ns-' + id, 'x0': x0, 'z0': z0, 'x1': x1, 'z1': z1, 'h': h})
keep += [{'id': 'yard-north-west', 'x0': -7.6, 'z0': 52, 'x1': -1.2, 'z1': 52.6, 'h': H}, {'id': 'yard-north-east', 'x0': 1.2, 'z0': 52, 'x1': 7.6, 'z1': 52.6, 'h': H}]
# Landing 11
W('landing-west', -5.6, 52.6, -5, 62.6); W('landing-east', 5, 52.6, 5.6, 62.6)
W('landing-north-w', -5.6, 62, -1.2, 62.6); W('landing-north-e', 1.2, 62, 5.6, 62.6)
W('landing-locker', -5, 55.6, -4.4, 57.4, 1.95); W('landing-cot', -4.6, 59.2, -2.6, 60.05, 0.45)
# Stack Row
W('row-west-a', -3.1, 62.6, -2.5, 73); W('row-west-b', -3.1, 75, -2.5, 86)
W('row-east-a', 2.5, 62.6, 3.1, 68); W('row-east-b', 2.5, 69.6, 3.1, 80); W('row-east-c', 2.5, 82.4, 3.1, 86)
W('row-bin', -2.5, 66, -1.7, 67.2, 1.1); W('row-cart', 1.3, 77, 2.5, 78, 1.1)
# Flat 11-04
W('flat-south', -9.6, 69.4, -3.1, 70); W('flat-north', -9.6, 78, -3.1, 78.6); W('flat-west', -9.6, 69.4, -9, 78.6)
W('flat-table', -7.4, 72.2, -6, 73.2, 0.8)
# Dry store (hidden)
W('store-south', 3.1, 64.4, 8.6, 65); W('store-north', 3.1, 71, 8.6, 71.6); W('store-east', 8, 64.4, 8.6, 71.6)
W('store-shelf', 7.4, 65, 8, 68, 1.95)
# Cross passage
W('cross-south', 3.1, 79.4, 9, 80); W('cross-north', 3.1, 82.4, 9, 83)
# Service Passage
W('pass-west-a', 9, 76, 9.6, 80); W('pass-west-b', 9, 82.4, 9.6, 94); W('pass-west-c', 9, 96, 9.6, 114); W('pass-west-d', 9, 116.4, 9.6, 122)
W('pass-east', 13, 76, 13.6, 122)
W('pass-crate-a', 12, 88, 13, 89.2, 1.1); W('pass-crate-b', 9.6, 109, 10.5, 110.2, 1.1)
# Service Bay
W('bay-north-w', 9, 75.4, 10.1, 76); W('bay-north-e', 12.5, 75.4, 17.2, 76); W('bay-west', 9, 65.4, 9.6, 75.4)
W('bay-south', 9, 65.4, 17.2, 66); W('bay-east', 16.6, 66, 17.2, 75.4)
W('bay-locker', 16, 69.4, 16.6, 71.2, 1.95); W('bay-cot', 13.8, 66, 15.8, 66.85, 0.45)
# Barricade Hall
W('hall-south-w', -8.6, 86, -1.2, 86.6); W('hall-south-e', 1.2, 86, 9, 86.6); W('hall-west', -8.6, 86.6, -8, 104)
W('hall-north-w', -8.6, 104, -1.2, 104.6); W('hall-north-e', 1.2, 104, 9, 104.6)
W('hall-barricade-a', -5, 92, -2, 92.6, 1.1); W('hall-barricade-b', 2, 95, 5, 95.6, 1.1); W('hall-barricade-c', -1.5, 99.5, 1.5, 100.1, 1.1)
W('hall-pillar-w', -5, 97, -4, 98); W('hall-pillar-e', 5, 90, 6, 91)
# The Gallery
W('gal-west', -8.6, 104.6, -8, 120.6); W('gal-north', -8.6, 120, 9, 120.6)
for i, (x, z) in enumerate([(-4, 109), (3, 109), (-4, 114), (3, 114)]): W('gal-pillar-%d' % i, x, z, x + 1, z + 1)
# Muster Hall (boss)
W('boss-south-w', 1.4, 122, 10.1, 122.6); W('boss-south-e', 12.5, 122, 21.2, 122.6)
W('boss-west', 1.4, 122.6, 2, 142.6); W('boss-east', 20.6, 122.6, 21.2, 142.6); W('boss-north', 2, 142, 20.6, 142.6)
for i, (x, z) in enumerate([(6, 128), (15.6, 128), (6, 135), (15.6, 135)]): W('boss-pillar-%d' % i, x, z, x + 1, z + 1)
L['solids'] = keep + S
L['bounds'] = {'x0': -9.6, 'z0': -0.6, 'x1': 21.2, 'z1': 142.6}
L['musters'] = [m for m in L['musters'] if not m['id'].startswith('ns-')] + [
  {'id': 'ns-landing', 'name': 'Landing 11', 'x': -3.4, 'z': 57.6, 'yaw': -1.5708},
  {'id': 'ns-bay', 'name': 'Service Bay', 'x': 15.2, 'z': 70.3, 'yaw': 1.5708},
]
def T(id, kind, name, x, z, yaw=PI, pack=None):
    t = {'id': id, 'kind': kind, 'name': name, 'x': x, 'z': z, 'yaw': yaw}
    if pack: t['pack'] = pack
    return t
L['targets'] = [t for t in L['targets'] if t['id'] in ('dummy-1', 'warden-1')] + [
  T('scav-1', 'scavenger', 'Scavenger', -1.0, 68.5, PI, 'row'), T('scav-2', 'scavenger', 'Scavenger', 1.2, 74, PI, 'row'), T('scav-3', 'scavenger', 'Scavenger', -0.4, 83.6, PI),
  T('hound-1', 'hound', 'Block hound', -6.8, 75.5, 1.5708),
  T('pole-1', 'catchpole', 'Catch-pole Warden', 3.5, 90.5, PI),
  T('line-1', 'lineWarden', 'Line Warden', -2, 97, PI),
  T('marks-1', 'marksman', 'Marksman', 0.5, 118.4, PI),
  T('scav-5', 'scavenger', 'Scavenger', -5.5, 112, PI), T('hound-2', 'hound', 'Block hound', 6, 111.5, PI),
  T('breacher-1', 'breacher', 'Breacher', 11.3, 104, 0), T('scav-4', 'scavenger', 'Scavenger', 11.3, 85, 0),
  T('voss', 'voss', 'Sergeant-at-Arms Voss', 11.3, 138.5, PI, 'wall'),
] + [T('bearer-%d' % (i + 1), 'bearer', 'Shield-bearer', x, 133.5, PI, 'wall') for i, x in enumerate([10.1, 12.5])]
L['doors'] = [
  {'id': 'panel-store', 'name': 'False panel', 'kind': 'panel', 'x0': 2.5, 'z0': 68, 'x1': 3.1, 'z1': 69.6, 'h': H, 'handle': {'x': 2.0, 'z': 68.8}},
  {'id': 'shutter-row', 'name': 'Service shutter', 'kind': 'shortcut', 'x0': 9, 'z0': 80, 'x1': 9.6, 'z1': 82.4, 'h': H, 'handle': {'x': 10.5, 'z': 81.2}},
  {'id': 'door-hall', 'name': 'Hall door', 'kind': 'shortcut', 'x0': 9, 'z0': 94, 'x1': 9.6, 'z1': 96, 'h': H, 'handle': {'x': 10.5, 'z': 95}},
  {'id': 'gate-voss', 'name': 'Muster Hall gate', 'kind': 'gate', 'x0': 10.1, 'z0': 122, 'x1': 12.5, 'z1': 122.6, 'h': H, 'handle': {'x': 11.3, 'z': 121}},
]
L['arena'] = {'gate': 'gate-voss', 'boss': 'voss', 'x0': 2, 'z0': 122.6, 'x1': 20.6, 'z1': 142}
L['pickups'] = [
  {'id': 'rivet-flat', 'x': -8.2, 'z': 77.2, 'item': 'rivet', 'n': 1},
  {'id': 'plate-store', 'x': 6.4, 'z': 69.6, 'item': 'plate', 'plate': 'breachCuirass'},
  {'id': 'canister-store', 'x': 4.2, 'z': 66, 'item': 'canister', 'n': 1},
  {'id': 'bar-store', 'x': 6.6, 'z': 66.2, 'item': 'barStock', 'n': 1},
  {'id': 'rivet-hall', 'x': -7.2, 'z': 103, 'item': 'rivet', 'n': 1},
  {'id': 'bar-gallery', 'x': -7.2, 'z': 119.2, 'item': 'barStock', 'n': 1},
  {'id': 'rivet-pass', 'x': 12.4, 'z': 78, 'item': 'rivet', 'n': 2},
]
L['areas'] = [
  {'name': 'Sub-basement B-03', 'x0': -8, 'z0': -1, 'x1': 8, 'z1': 52.3},
  {'name': 'Landing 11', 'x0': -5.6, 'z0': 52.3, 'x1': 5.6, 'z1': 62.3},
  {'name': 'Flat 11-04', 'x0': -9.6, 'z0': 69.4, 'x1': -2.8, 'z1': 78.6},
  {'name': 'Dry store', 'x0': 2.8, 'z0': 64.4, 'x1': 8.6, 'z1': 71.6},
  {'name': 'Service Bay', 'x0': 9, 'z0': 65.4, 'x1': 17.2, 'z1': 75.7},
  {'name': 'Service Passage', 'x0': 2.8, 'z0': 75.7, 'x1': 13.6, 'z1': 122.3, 'x0b': 9.3},
  {'name': 'Stack Row', 'x0': -2.8, 'z0': 62.3, 'x1': 2.8, 'z1': 86.3},
  {'name': 'Barricade Hall', 'x0': -8.6, 'z0': 86.3, 'x1': 9.3, 'z1': 104.3},
  {'name': 'The Gallery', 'x0': -8.6, 'z0': 104.3, 'x1': 9.3, 'z1': 120.6},
  {'name': 'Muster Hall', 'x0': 1.4, 'z0': 122.3, 'x1': 21.2, 'z1': 142.6},
]
for a in L['areas']: a.pop('x0b', None)
# order matters: the first area that holds the point names it; Stack Row and the halls sit before the passage's wide box
order = ['Sub-basement B-03', 'Landing 11', 'Flat 11-04', 'Dry store', 'Service Bay', 'Stack Row', 'Barricade Hall', 'The Gallery', 'Muster Hall', 'Service Passage']
L['areas'].sort(key=lambda a: order.index(a['name']))
L['signs'] = [dict(text=t, x=x, y=y, z=z, ry=ry, w=w, h=h, **({'color': c} if c else {})) for (t, x, y, z, ry, w, h, c) in [
  ('LIFT TO 11', -3.6, 2.3, 51.988, PI, 2.2, 0.42, None), ('NIGHT SHIFT', 3.6, 2.3, 51.988, PI, 2.4, 0.42, '#f2a23a'),
  ('LANDING 11', -4.988, 2.3, 54.2, 1.5708, 2.2, 0.4, None),
  ('STACK ROW', -3.2, 2.35, 61.988, PI, 2.2, 0.42, None), ('11-01 TO 11-12', 3.3, 2.1, 61.988, PI, 2.4, 0.3, None),
  ('11-04', -2.488, 2.2, 71.6, 1.5708, 1.2, 0.36, None), ('CURFEW 2100', 2.488, 2.2, 75, -1.5708, 2.2, 0.3, '#f2a23a'),
  ('HALL', -1.85, 2.35, 85.988, PI, 1.1, 0.36, None),
  ('KEEP BEHIND THE LINE', -4.6, 2.2, 103.988, PI, 3.4, 0.3, '#f2a23a'), ('GALLERY', 4.6, 2.35, 103.988, PI, 1.8, 0.42, None),
  ('SERVICE', 8.988, 2.35, 112.4, -1.5708, 1.8, 0.4, None),
  ('MUSTER HALL', 12.988, 2.35, 118.6, -1.5708, 2.6, 0.42, '#f2a23a'), ('SERVICE BAY', 12.988, 2.35, 79, -1.5708, 2.4, 0.4, None),
  ('SERGEANT-AT-ARMS', 11.3, 2.6, 141.988, PI, 4.4, 0.5, '#f2a23a'),
]]
base_lamps = [l for l in L['lamps'] if l['z'] < 52]
L['lamps'] = base_lamps + [{'x': x, 'z': z} for x, z in [
  (0, 57), (-3.6, 57.6), (0, 66), (0, 72.5), (0, 79), (0, 84.5), (-6, 74), (5.5, 68), (6, 81.2),
  (-3.5, 91), (4, 93), (-3.5, 100), (4, 101), (-4, 108), (4, 108), (0, 113), (-4, 117.5), (4, 117.5),
  (11.3, 119), (11.3, 112), (11.3, 104), (11.3, 95), (11.3, 86), (11.3, 79), (13, 70.5), (15.2, 70.3),
  (11.3, 126), (5, 131.5), (17.6, 131.5), (11.3, 132), (11.3, 139), (5, 139), (17.6, 139)]]
L['route'] = [{'x': x, 'z': z} for x, z in [(0, 49), (0, 57), (0, 64), (0, 84), (0, 88), (0, 102), (0, 106), (7, 115.2), (11.3, 115.2), (11.3, 81.2), (11.3, 77), (14.6, 70.3), (11.3, 77), (11.3, 120), (11.3, 126)]]
d['levels'][0] = L
io.open(P, 'w', encoding='utf8', newline='\n').write(json.dumps(d, indent=1) + '\n')

# ---- a map to look at, and a walkability check
cell = 0.4
def blocked(x, z, r=0.4, doors=()):
    for s in L['solids'] + [dd for dd in L['doors'] if dd['id'] not in doors]:
        if s['h'] < 0.9: continue
        if s['x0'] - r < x < s['x1'] + r and s['z0'] - r < z < s['z1'] + r: return True
    b = L['bounds']
    return not (b['x0'] + r <= x <= b['x1'] - r and b['z0'] + r <= z <= b['z1'] - r)
def reach(doors):
    start = (round(L['start']['x'] / cell), round(L['start']['z'] / cell)); seen = {start}; q = [start]
    while q:
        cx, cz = q.pop()
        for dx, dz in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            n = (cx + dx, cz + dz)
            if n in seen or blocked(n[0] * cell, n[1] * cell, 0.4, doors): continue
            seen.add(n); q.append(n)
    return seen
def at(seen, p): return (round(p['x'] / cell), round(p['z'] / cell)) in seen
closed = reach(()); gate = reach(('gate-voss',)); allopen = reach(tuple(dd['id'] for dd in L['doors']))
for name, pts in (('muster', L['musters']), ('target', L['targets']), ('pickup', L['pickups'])):
    for p in pts: print('%-7s %-16s closed=%s gateOpen=%s all=%s' % (name, p['id'], at(closed, p), at(gate, p), at(allopen, p)))
b = L['bounds']
rows = []
for zi in range(int(b['z1'] / 1.0), int(b['z0'] / 1.0) - 1, -1):
    row = ''
    for xi in range(int(b['x0']), int(b['x1']) + 1):
        x, z = xi + 0.5, zi + 0.5
        ch = '#' if blocked(x, z, 0) else '.'
        for dd in L['doors']:
            if dd['x0'] <= x <= dd['x1'] and dd['z0'] <= z <= dd['z1']: ch = 'D'
        for m in L['musters']:
            if abs(m['x'] - x) < .5 and abs(m['z'] - z) < .5: ch = 'M'
        for t in L['targets']:
            if abs(t['x'] - x) < .5 and abs(t['z'] - z) < .5: ch = t['kind'][0]
        row += ch
    rows.append('%3d %s' % (zi, row))
io.open('tools/out/level-map.txt', 'w').write('\n'.join(rows))

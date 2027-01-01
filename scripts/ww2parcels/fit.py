"""Do several ensembles fit together? Same text as `set` in preview.html: python fit.py "name@x,z,yaw;name@x,z,yaw"
Prints the objects of one ensemble that touch an object, a road or a crater of another one. Exit code 1 if any."""
import collections, json, math, sys
from gen_belleau import OUT, hit, obb, quads

L = {e['name']: e for e in json.load(open(OUT, encoding='utf8'))}
parts = []
for part in sys.argv[1].split(';'):
    name, at = part.split('@'); X, Z, yaw = (list(map(float, at.split(','))) + [0])[:3]
    a = math.radians(yaw); c, s = math.cos(a), math.sin(a)
    W = lambda x, z: (X + x * c + z * s, Z - x * s + z * c)
    e = L[name]; boxes = []
    for i in e['items']:
        x, z = W(i['x'], i['z']); boxes.append((i['p'].split('/')[-1], x, z, obb(i['p'], x, z, i['yaw'] + yaw, -.15)))
    roads = [q for r in e.get('roads', []) for q in quads([W(*p) for p in r['points']], r['width'] / 2)]
    parts.append((part, boxes, roads, [(*W(k['x'], k['z']), k['r']) for k in e.get('craters', [])]))
bad = 0
for n, (name, boxes, _, _) in enumerate(parts):
    for m, (other, obs, roads, craters) in enumerate(parts):
        if n == m: continue
        found = collections.Counter(); where = {}
        for k, x, z, q in boxes:
            what = None
            if any(hit(q, r) for r in roads): what = 'on the road'
            elif any(math.hypot(x - cx, z - cz) < r for cx, cz, r in craters): what = 'in a crater'
            elif n < m:
                t = next((o[0] for o in obs if abs(o[1] - x) < 20 and abs(o[2] - z) < 20 and hit(q, o[3])), None)
                if t: what = 'touches ' + t
            if what: found[k, what] += 1; where[k, what] = (round(x), round(z))
        for (k, what), c in found.most_common(): bad += c; print('%s x%d %s, e.g. at %s   [%s / %s]' % (k, c, what, where[k, what], name, other))
print(bad, 'conflicts'); sys.exit(bool(bad))

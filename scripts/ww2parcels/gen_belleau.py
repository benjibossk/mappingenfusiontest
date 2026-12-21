"""Assembled WW2 Normandy parcels (villages, roads, trenches, bocage, defences) laid out with the rules measured
on the Belleau Wood map: houses 16.5 m from the road axis, walled lots open to the street, barns behind, treelines
6-9 m from the road, closed trench loops. Vanilla prefabs only. Writes public/parcels/ww2-normandy-ensembles.json.

usage: python scripts/ww2parcels/gen_belleau.py
Streets are splines in the engine: a parcel carries them in `roads` [{surface, width, points}], which the site ignores
for now; the objects are laid out around them.
"""
import json, math, os, subprocess, sys
import gen_json
from gen_json import B, P

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, '..', '..'))
OUT = os.path.join(ROOT, 'public', 'parcels', 'ww2-normandy-ensembles.json')

CAT, DIM = {}, {}
for r in json.load(open(os.path.join(ROOT, 'library', 'prefabs-catalogue.json'), encoding='utf8'))['prefabs']:
    if r.get('g'):
        full = '{%s}Prefabs/%s' % (r['g'], r['p'])
        CAT.setdefault(r['p'].split('/')[-1][:-3], full)
        if r.get('d'): DIM[r['g']] = r['d']

NEW = {
    'culvert': 'Culvert_01_small', 'tent_med': 'TentFIA_01_medical', 'tent_big': 'TentBig_02_green', 'med_box': 'EquipmentBoxWooden_Medical_01_US',
    'med_table': 'TableMedical_01', 'med_screen': 'MedicalScreen_01', 'bed': 'Bed_01',
    'asparagus': 'WoodenRural_01_Pole', 'lime': 't_tilia_cordata_3s',
    'swall': 'StoneRetainingWall_01_8m', 'swall_end': 'StoneRetainingWall_01_End', 'cwall': 'ConcreteRetainingWall_01_8m',
    'tape': 'BarbedTape_01_Long', 'tape_low': 'BarbedTape_01_Long_noStake', 'pyramid': 'Dragonsteeth_01_old_V1',
    'bunker1c': 'Bunker_01_1fp_Camo', 'snowpole': 'WoodenSnowPole_01', 'crates': 'CrateWooden_01_plain', 'crate': 'WoodenPalletBox_01',
    'villa': 'Villa_E_2I01', 'chapel': 'ChurchSmall_E_01', 'mill': 'WaterMill_01_old', 'fountain': 'Fountain_01',
    'stoneA': 'StoneWall_02_4m_v1', 'stoneB': 'StoneWall_02_4m_v2', 'stoneC': 'StoneWall_02_4m_v3',
    'brick8': 'BrickWall_01_8m', 'brick4': 'BrickWall_01_4m',
    'r_wall': 'HouseRuin_01_Wall', 'r_entry': 'HouseRuin_01_Entry', 'r_win': 'HouseRuin_01_Windows',
    'r_corner': 'HouseRuin_01_Corner', 'r_chim': 'HouseRuin_01_Chimney', 'r_big': 'HouseRuin_01_BrickPile_Big',
    'r2_front': 'HouseRuin_02_Entrance', 'r2_end': 'HouseRuin_02_End', 'r2_mid': 'HouseRuin_02_Middle', 'r2_debris': 'HouseRuin_02_Debris',
    'r_small': 'HouseRuin_01_BrickPile_Small', 'r_wood': 'HouseRuin_01_WoodPile',
    'calvary': 'CalvaryLarge_01', 'calvary_s': 'CalvarySmall_01', 'cross': 'CrossSmall_E_01',
    'graveA': 'GraveStone_E_01_A', 'graveB': 'GraveStone_E_01_B', 'graveC': 'GraveStone_E_02_A',
    'pump': 'WellPump_01_green', 'barrow': 'Wheelbarrow_01', 'veg': 'VegetableBed_01_big',
    'potato': 'PotatoCrop_01_Longline', 'bricks': 'Junk_01_single_bricks', 'pole': 'Powerline_LV_04_pole',
    'bridge': 'ConcreteBridge_01_Narrow_PillarSmall', 'hayS': 'HaystackSmall_01',
    'bankA': 'DirtCover_01_long_v1', 'bankB': 'DirtCover_01_long_v2', 'bankC': 'DirtCover_01_long_v3', 'bankS': 'DirtCover_01_short',
    'reed': 'b_phragmites_australis_1', 'willow': 'b_salix_cinerea_1', 'willow2': 'b_salix_cinerea_1w',
    'alder': 't_alnus_glutinosa_2s', 'juniper': 'b_juniperus_communis_1s', 'rose': 'b_rosa_canina_1s', 'bramble': 'p_rubus_gracilis_0',
    'bunker3': 'Bunker_01_3fp', 'bunker3c': 'Bunker_01_3fp_Camo', 'net_s': 'CamoNet_Small_US', 'net_ammo': 'CamoNet_AmmoCache_US',
    'net_tent': 'CamoNet_Tent_US', 'pup': 'TentSmallUS_01', 'ammo': 'EquipmentBoxWooden_Ammunition_01_US',
    'barrel': 'BarrelFuel_01_closed_old', 'wire3': 'BarbedTape_01_Triple_noStake',
}
missing = [v for v in NEW.values() if v not in CAT]
if missing: sys.exit('not in the catalogue: ' + ', '.join(missing))
P.update({k: CAT[v] for k, v in NEW.items()})
TR = 'Prefabs/Structures/Military/Fortifications/Trenches/TrenchOld_01/TrenchOld_01_'
P.update(tr_wood='{918E6FC14B162369}' + TR + '6m_wood.et', tr_bare='{56DC80CF8932FC9A}' + TR + '6m_bare.et',
         tr_end='{349214338129EA51}' + TR + '6m_wood_end.et', tr_roof='{B369D66D87013A7A}' + TR + 'roof_4m.et')
KEY = {v: k for k, v in P.items()}
TREES = {'apple', 'poplar', 'hornbeam', 'hazel', 'elder', 'reed', 'willow', 'willow2', 'alder', 'juniper', 'rose', 'bramble'}
FALLBACK = {'tr_wood': (6, 3), 'tr_bare': (6, 3), 'tr_end': (6, 3), 'tr_roof': (4, 3)}


def dims(path):
    """footprint w, d, cx, cz of a prefab"""
    k = KEY.get(path)
    if k in TREES: return (1.0, 1.0, 0.0, 0.0)
    d = DIM.get(path[1:17])
    if d: return (d[0], d[1], d[3], d[4])
    if k in FALLBACK or 'TrenchOld' in path: return (*FALLBACK.get(k, (6, 3)), 0.0, 0.0)
    return (2.0, 2.0, 0.0, 0.0)


def obb(path, x, z, yaw, grow=0.0):
    w, d, cx, cz = dims(path)
    a = math.radians(yaw); c, s = math.cos(a), math.sin(a)
    return [(x + lx * c + lz * s, z - lx * s + lz * c) for lx, lz in (
        (cx - w / 2 - grow, cz - d / 2 - grow), (cx + w / 2 + grow, cz - d / 2 - grow),
        (cx + w / 2 + grow, cz + d / 2 + grow), (cx - w / 2 - grow, cz + d / 2 + grow))]


def hit(a, b):
    """convex polygons overlap (separating axis)"""
    for q in (a, b):
        for i in range(len(q)):
            nx, nz = q[(i + 1) % len(q)][1] - q[i][1], q[i][0] - q[(i + 1) % len(q)][0]
            pa, pb = [x * nx + z * nz for x, z in a], [x * nx + z * nz for x, z in b]
            if max(pa) <= min(pb) + 1e-6 or max(pb) <= min(pa) + 1e-6: return False
    return True


def quads(pts, half):
    """a polyline as rectangles of the given half width"""
    for (x0, z0), (x1, z1) in zip(pts, pts[1:]):
        L = math.hypot(x1 - x0, z1 - z0); nx, nz = -(z1 - z0) / L * half, (x1 - x0) / L * half
        yield [(x0 + nx, z0 + nz), (x1 + nx, z1 + nz), (x1 - nx, z1 - nz), (x0 - nx, z0 - nz)]


class E(B):
    """an ensemble: nothing lands on a road, solid objects never overlap, lots never overlap"""
    def __init__(self, name, cat, seed):
        super().__init__(name, cat, seed)
        self.roads, self.lanes, self.solid, self.lots, self.skipped = [], [], [], [], 0
        self.ruins, self.craters, self.cuts = [0, 1, 2], [], []

    def road(self, surface, width, *pts):
        self.roads.append({'surface': surface, 'width': width, 'points': [list(p) for p in pts]})
        self.lanes += list(quads(pts, width / 2 + 0.3))

    def cut(self, kind, width, depth, *pts):
        """ground to dig (ditch, stream, pond): kept free of objects, dug by the map generator later"""
        self.cuts.append({'kind': kind, 'width': width, 'depth': depth, 'points': [list(p) for p in pts]})
        self.lanes += list(quads(pts, width / 2))

    def add(self, key, x, z, yaw=0.0, solid=True, y=0.0, over_road=False, clear=0.0):
        yaw = round(yaw) % 360
        q = obb(P[key], x, z, yaw, -0.15)
        if not over_road and any(hit(q, r) for r in self.lanes) or solid and any(hit(obb(P[key], x, z, yaw, clear) if clear else q, s) for s in self.solid):
            self.skipped += 1; return False
        if solid: self.solid.append(q)
        self.put(key, x, z, yaw)
        if y: self.items[-1]['y'] = y
        return True

    def line(self, keys, x0, z0, x1, z1, gaps=(), solid=True, over_road=False, y=0.0):
        """pieces end to end from (x0,z0) to (x1,z1); keys share one length; gaps in metres along the line"""
        L = math.hypot(x1 - x0, z1 - z0)
        if L < 2: return
        ux, uz = (x1 - x0) / L, (z1 - z0) / L
        w, _, cx, _ = dims(P[keys[0]])
        step = {'wall8': 8, 'brick8': 8, 'wall4': 4, 'brick4': 4, 'stoneA': 4, 'fence8': 8, 'fence4': 4}.get(keys[0], w * .95)
        n = max(1, round(L / step)); step = L / n
        yaw = round(math.degrees(math.atan2(-uz, ux)))
        for i in range(n):
            t = (i + .5) * step
            if any(a < t + step / 2 - .3 and t - step / 2 + .3 < b for a, b in gaps): continue
            key = self.r.choice(keys)
            cx = dims(P[key])[2]
            self.add(key, x0 + ux * (t - cx), z0 + uz * (t - cx), yaw, solid=False, over_road=over_road, y=y)

    def greens(self, x0, z0, x1, z1, keys, step, jitter=.6, y=0.0, gaps=()):
        L = math.hypot(x1 - x0, z1 - z0); n = max(1, round(L / step))
        for i in range(n + 1):
            t = i / n
            if any(a < t * L < b for a, b in gaps): continue
            self.add(self.r.choice(keys), x0 + (x1 - x0) * t + self.r.uniform(-jitter, jitter),
                     z0 + (z1 - z0) * t + self.r.uniform(-jitter, jitter), self.r.uniform(0, 359), y=y)

    def bocage(self, x0, z0, x1, z1, gaps=()):
        """Norman hedgerow: earth bank, thick bushes on it, a tree every 14 m or so"""
        self.line(['bankA', 'bankB', 'bankC'], x0, z0, x1, z1, gaps, solid=False)
        n = len(self.solid)
        self.greens(x0, z0, x1, z1, ['hazel', 'hazel', 'elder', 'rose', 'bramble'], 2.6, .7, .8, gaps)
        self.greens(x0, z0, x1, z1, ['hornbeam', 'poplar', 'hornbeam'], 14, 1.2, .8, gaps)
        return n

    # ---- a walled lot on a street
    def lot(self, ox, oz, dx, dz, side, u0, u1, depth, kind, setback=16.5, wall=('stoneA', 'stoneB', 'stoneC'), front=5.5):
        """street through (ox,oz) along (dx,dz); the lot is on `side` (+1 left / -1 right) between u0 and u1"""
        L = math.hypot(dx, dz); dx, dz = dx / L, dz / L
        vx, vz = -dz * side, dx * side
        W = lambda u, v: (ox + dx * u + vx * v, oz + dz * u + vz * v)
        while True:
            rect = [W(u0 + .4, front), W(u1 - .4, front), W(u1 - .4, front + depth), W(u0 + .4, front + depth)]
            if not any(hit(rect, r) for r in self.lots + self.lanes): break
            depth -= 4
            if depth < 22: return False
        self.lots.append(rect)
        r = self.r
        face = math.degrees(math.atan2(-vx, -vz))  # local +Z towards the street
        um, back = (u0 + u1) / 2, front + depth
        put = lambda key, u, v, turn=0, **k: self.add(key, *W(u, v), face + turn, **k)
        yard = lambda key, u, v, turn=0: put(key, u, v, turn, clear=1.0)
        mid = um + r.uniform(-1.5, 1.5)
        lean = r.choice([-3, -2, 0, 2, 3])
        if kind == 'ruin':
            v = setback; loose = lambda key, u, w: put(key, u, w, r.uniform(0, 359), solid=False)
            shape = r.choice(self.ruins); self.ruins = [k for k in (0, 1, 2) if k != shape]  # never twice the same in a row
            if shape == 0:  # four walls, one or two missing
                put('r_entry', mid - side * 1.9, v - 5.2); put('r_win', mid, v + 5.2)
                for sg in r.sample([-1, 1], r.choice([1, 2])): put('r_wall', mid + sg * 6.3, v, 90)
                put('r_chim', mid + r.choice([-3, 3]), v + 3)
            elif shape == 1:  # two corners and the chimney left standing
                put('r_corner', mid - 4, v - 3); put('r_corner', mid + 4, v + 3, 180); put('r_chim', mid + 4, v - 3)
            else:  # tall brick front and a gable
                put('r2_front', mid, v - 5); put('r2_end', mid + r.choice([-1, 1]) * 6.6, v + .8, 90); put('r2_mid', mid, v + 6.5)
                loose('r2_debris', mid, v + 1)
            for _ in range(2): loose('r_big', mid + r.uniform(-4, 4), v + r.uniform(-3, 3))
            for _ in range(r.randint(3, 5)): loose(r.choice(['r_small', 'r_small', 'bricks', 'r_wood']), mid + r.uniform(-9, 9), v + r.uniform(-9, 11))
        elif kind != 'empty':
            put(kind, mid, max(setback, front + dims(P[kind])[1] / 2 + dims(P[kind])[3] + .8), lean)
        # walls on the sides and at the back, open to the street
        self.line(list(wall), *W(u0, front + 1), *W(u0, back), solid=False)
        self.line(list(wall), *W(u0, back), *W(u1, back), solid=False)
        self.line(list(wall), *W(u1, back), *W(u1, front + 1), solid=False)
        # yard: shed or barn at the back, clutter against the walls, garden rows, a few fruit trees
        vb = back - 6.5
        if depth >= 34:
            yard(r.choice(['shed', 'shed', 'barn2']) if u1 - u0 < 34 else r.choice(['barn_old', 'barn2']), u0 + (u1 - u0) * r.choice([.27, .73]), vb - 1.5, r.choice([0, 180]))
        for key, share in (('juniper', .3), ('hazel', .5), ('hazel', .3), ('hornbeam', .25), ('wheel', .14), ('elder', .3), ('bricks', .08),
                           ('woodpile', .35), ('barrow', .12), ('well', .08), ('pump', .1), ('cart', .12), ('trough', .1), ('rose', .3), ('juniper', .2)):
            if r.random() < share:
                w = dims(P[key]); e = max(w[0], w[1]) / 2 + 1.1
                yard(key, r.choice([u0 + e, u1 - e]), r.uniform(setback + 8, back - e), r.choice([0, 90, 180]))
        if depth >= 28 and r.random() < .6:
            u = u0 + (u1 - u0) * r.uniform(.35, .6)
            for i in range(r.randint(2, 4)): yard(r.choice(['veg', 'potato']) if i else 'veg', u, vb - 9 + i * -2.6, 0)
        for _ in range(3 if depth < 40 else 6): yard('apple', r.uniform(u0 + 3, u1 - 3), r.uniform(setback + 9, back - 3), r.uniform(0, 359))
        return True

    def street(self, ox, oz, dx, dz, side, u0, u1, kinds, depth=(34, 44), width=(24, 29), **k):
        u, i = u0, 0
        while u + width[0] <= u1 + .1:
            w = min(self.r.uniform(*width), u1 - u)
            if u1 - u - w < width[0]: w = min(u1 - u, width[1] + 6)
            self.lot(ox, oz, dx, dz, side, u, u + w, self.r.uniform(*depth), kinds[i % len(kinds)], **k)
            u += w; i += 1

    def poles(self, ox, oz, dx, dz, u0, u1, v, step=38):
        L = math.hypot(dx, dz); dx, dz = dx / L, dz / L; u = u0
        while u <= u1:
            self.add('pole', ox + dx * u - dz * v, oz + dz * u + dx * v, math.degrees(math.atan2(-dz, dx)) + 90); u += step

    def graves(self, x0, z0, x1, z1):
        x = x0
        while x <= x1:
            z = z0
            while z <= z1:
                if self.r.random() > .15: self.add(self.r.choice(['graveA', 'graveB', 'graveC', 'cross']), x, z, 90 + self.r.uniform(-4, 4))
                z += 2.4
            x += 3.2

    def net(self, items, ox=0.0, oz=0.0, turn=0.0):
        a = math.radians(turn); c, s = math.cos(a), math.sin(a)
        for i in items:
            x, z = ox + i['x'] * c + i['z'] * s, oz - i['x'] * s + i['z'] * c
            self.items.append({'p': i['p'], 'x': round(x, 2), 'z': round(z, 2), 'y': 0, 'yaw': round(i['yaw'] + turn, 1) % 360, 'pitch': 0, 'roll': 0})

    def done(self, tags):
        # a bank or a sandbag wall never sits across a trench
        cut = [obb(i['p'], i['x'], i['z'], i['yaw'], -0.15) for i in self.items if 'TrenchOld' in i['p']]
        self.items = [i for n, i in enumerate(self.items) if not n or not ('DirtCover' in i['p'] or 'Sandbag_01_wall' in i['p'])
                      or not any(hit(obb(i['p'], i['x'], i['z'], i['yaw'], -0.15), t) for t in cut)]
        for i in self.items:
            w, d, cx, cz = dims(i['p'])
            i['w'], i['d'] = round(w, 1), round(d, 1)
        o = super().done(['1944', 'normandy', 'belleau-style'] + tags)
        pts = [p for i in self.items for p in obb(i['p'], i['x'], i['z'], i['yaw'])] + [tuple(p) for r in self.roads for p in r['points']]
        o['bounds'] = [math.floor(min(p[0] for p in pts)) - 1, math.floor(min(p[1] for p in pts)) - 1,
                       math.ceil(max(p[0] for p in pts)) + 1, math.ceil(max(p[1] for p in pts)) + 1]
        if self.craters: o['craters'] = self.craters
        if self.roads: o['roads'] = self.roads
        if self.cuts: o['cuts'] = self.cuts
        return o


H1 = ['vill1', 'town1', 'vill1', 'town2', 'vill2', 'town3']
H2 = ['town2', 'vill1', 'town3', 'vill2', 'town1', 'vill1']


# ---------------------------------------------------------------- villages
def village_square():
    """market town centre: church on a walled green, cobbled main road, houses round the square"""
    b = E('WW2 Village - church square', 'village', 11)
    b.road('cobble', 7, (-130, 0), (130, 0)); b.road('cobble', 5, (-36, 0), (-36, 78), (40, 78), (40, 0)); b.road('dirt', 4, (2, 0), (2, -110))
    b.lots.append([(-33, 4), (37, 4), (37, 75), (-33, 75)])
    b.add('church', 2, 40, 180); b.graves(20, 30, 31, 60)
    b.line(['stoneA', 'stoneB', 'stoneC'], -31, 72, 35, 72); b.line(['stoneA', 'stoneB'], -31, 30, -31, 72); b.line(['stoneA', 'stoneB'], 35, 26, 35, 72)
    b.add('fountain', -18, 17); b.add('calvary', 22, 14, 180); b.add('pump', -26, 10, 180)
    for x in (-26, -16, 14, 28): b.add('hornbeam', x, 26, 0)
    for x in (-24, -14, 18): b.add('hornbeam', x, 66, 0)
    b.street(0, 0, 1, 0, -1, 6, 130, H1); b.street(0, 0, -1, 0, 1, 2, 130, H2)
    b.street(0, 0, 1, 0, 1, 44, 130, H2); b.street(0, 0, -1, 0, -1, 40, 130, H1)
    b.street(0, 78, 1, 0, 1, -36, 40, H1); b.street(2, 0, 0, -1, 1, 52, 110, H2); b.street(2, 0, 0, -1, -1, 52, 110, H1)
    b.poles(0, 0, 1, 0, -120, 120, -4.6)
    return b.done(['village', 'church'])


def village_cross(v, seed, ruin=False):
    """crossroads village: cobbled main road, dirt side streets, pond green in one corner"""
    b = E('WW2 Village - crossroads %d%s' % (v, ' (shelled)' if ruin else ''), 'village', seed)
    k = [0, 9, -14][v % 3]
    b.road('cobble', 6, (-125, -k), (0, 0), (125, k)); b.road('dirt', 4, (k, 110), (0, 0), (-k * .7, -110))
    kinds = lambda H: [h if not ruin or b.r.random() > .55 else 'ruin' for h in H * 2]
    green = v % 2 == 0
    b.add('calvary', *((9, 9) if green else (-9, 8)), 225 if green else 135)
    if green:
        b.lots.append([(7, 7 + k * .2), (40, 7 + k * .4), (40, 34), (7, 34)])
        for x, z in ((18, 29), (36, 14), (34, 30), (12, 22)): b.add('willow2', x, z)
        for i in range(9): b.add('reed', 25 + 6 * math.cos(i * .7), 20 + 5 * math.sin(i * .7))
        b.add('trough', 16, 12, 0)
    b.street(0, 0, 125, k, 1, 41 if green else 7, 125, kinds(H1)); b.street(0, 0, 125, k, -1, 7, 125, kinds(H2))
    b.street(0, 0, -125, -k, -1, 7, 125, kinds(H2)); b.street(0, 0, -125, -k, 1, 7, 125, kinds(H1))
    b.street(0, 0, k, 110, 1, 46, 110, kinds(['farmhouse_wood', 'vill2']), width=(28, 36)); b.street(0, 0, k, 110, -1, 46, 110, kinds(H1))
    b.street(0, 0, -k * .7, -110, 1, 46, 110, kinds(H2)); b.street(0, 0, -k * .7, -110, -1, 46, 110, kinds(['farmhouse', 'vill1']), width=(28, 36))
    b.poles(0, 0, 125, k, 12, 120, 4.2); b.poles(0, 0, -125, -k, 12, 120, -4.2)
    if ruin:  # shell holes: no vanilla prefab, kept as terrain marks
        while len(b.craters) < 26:
            x, z, r = b.r.uniform(-115, 115), b.r.uniform(-100, 100), b.r.uniform(1.5, 3.5)
            q = [(x - r, z - r), (x + r, z - r), (x + r, z + r), (x - r, z + r)]
            if not any(hit(q, o) for o in b.solid): b.craters.append({'x': round(x, 1), 'z': round(z, 1), 'r': round(r, 1)})
    return b.done(['village', 'crossroads'] + (['ruins'] if ruin else []))


def village_row(v, seed, ruin=False):
    """street village: one bending road, lots on both sides, fields behind"""
    b = E('WW2 Village - street row %d%s' % (v, ' (shelled)' if ruin else ''), 'village', seed)
    k = 16 if v == 1 else -22
    b.road('cobble' if v == 1 else 'dirt', 5.5, (-110, 0), (0, k), (110, 0))
    for (ox, oz, dx, dz) in ((-110, 0, 110, k), (0, k, 110, -k)):
        b.street(ox, oz, dx, dz, 1, 1, 109, ['ruin', 'town1', 'ruin', 'vill2'] if ruin else H1 if v == 1 else ['farmhouse_green', 'vill1', 'town1', 'vill2'], width=(25, 31))
        b.street(ox, oz, dx, dz, -1, 1, 109, H2 if not ruin else ['ruin', 'vill1', 'ruin', 'empty'], width=(25, 31))
    if v == 2: b.add('calvary_s', 0, k + 4.5, 180)
    b.poles(-110, 0, 110, k, 10, 105, 3.9)
    return b.done(['village', 'street'])


def hamlet(v, seed, ruin=False):
    """three or four farm lots at a bend, orchard, no church"""
    b = E('WW2 Hamlet %d%s' % (v, ' (shelled)' if ruin else ''), 'village', seed)
    s = 1 if v == 1 else -1
    b.road('dirt', 4, (-85, 0), (0, 0), (60, 45 * s))
    b.lot(0, 0, -1, 0, -s, 6, 44, 52, 'ruin' if ruin else 'farmhouse'); b.lot(0, 0, -1, 0, -s, 46, 80, 40, 'vill2')
    b.lot(0, 0, -1, 0, s, 24, 62, 50, 'farmhouse_wood', wall=('fence4',)); b.lot(0, 0, 60, 45 * s, -s, 26, 60, 44, 'ruin' if ruin else 'vill1')
    b.add('well', 4, 6 * s); b.add('calvary_s', -6, -5 * s, 0 if s > 0 else 180)
    b.poles(-85, 0, 1, 0, 6, 80, 3.4 * s)
    return b.done(['village', 'hamlet'])


def manor():
    """walled manor farm in the spirit of La Fiere: closed court, gate on the road, orchard behind"""
    b = E('WW2 Manor farm (La Fiere type)', 'village', 41)
    b.road('dirt', 5, (-60, -38), (60, -38)); b.road('dirt', 3.5, (0, -38), (0, -6))
    b.add('villa', 0, 22, 180); b.add('barn_old', -27, 6, 90); b.add('barn_old', 27, 2, 270); b.add('barn2', -27, -18, 90); b.add('farmhouse', 22, 25, 180)
    b.line(['wall8'], -36, -30, 36, -30, gaps=[(31, 41)]); b.line(['wall8'], 36, -30, 36, 38); b.line(['wall8'], 36, 38, -36, 38); b.line(['wall8'], -36, 38, -36, -30)
    b.add('well', 9, -2); b.add('cart', -14, -8, 40); b.add('woodpile', 12, 13, 90); b.add('trough', -15, 12, 90); b.add('haypile', 14, -16)
    for z in (46, 55, 64, 73):
        for x in range(-32, 36, 9):
            if b.r.random() > .12: b.add('apple', x + b.r.uniform(-1, 1), z + b.r.uniform(-1, 1), b.r.uniform(0, 359))
    b.bocage(-40, 82, 40, 82); b.bocage(-40, 42, -40, 80); b.bocage(40, 42, 40, 80)
    return b.done(['village', 'farm', 'manor'])


# ---------------------------------------------------------------- roads
def lane(kind, seed):
    names = {'hedged': 'hedged lane', 'sunken': 'sunken lane', 'poplar': 'main road with poplars', 'field': 'field track'}
    b = E('WW2 Road - ' + names[kind], 'road', seed)
    w = {'hedged': 4, 'sunken': 3, 'poplar': 6.5, 'field': 3}[kind]
    b.road('cobble' if kind == 'poplar' else 'dirt', w, (-60, 0), (60, 0))
    for s in (1, -1):
        if kind == 'hedged': b.bocage(-60, 5.4 * s, 60, 5.4 * s, gaps=[(72, 78)] if s > 0 else [(30, 36)])
        elif kind == 'sunken':  # banks tight on the lane, trees closing over it
            b.bocage(-60, 3.9 * s, 60, 3.9 * s); b.line(['bankC', 'bankB'], -57, 7.2 * s, 57, 7.2 * s, solid=False)
            b.greens(-56, 7.4 * s, 56, 7.4 * s, ['hornbeam', 'hazel'], 9, 1)
        elif kind == 'poplar': b.greens(-56, 7.5 * s, 56, 7.5 * s, ['poplar'], 11, .4)
        else: b.line(['fence4'], -60, 4.2 * s, 60, 4.2 * s, gaps=[(40, 46)]); b.greens(-55, 5.8 * s, 55, 5.8 * s, ['rose', 'bramble', 'hazel'], 13, 1)
    if kind == 'poplar': b.poles(0, 0, 1, 0, -55, 58, 10.5)
    return b.done(['road', kind])


def junction(kind, seed):
    b = E('WW2 Road - ' + {'cross': 'bocage crossroads with calvary', 'tee': 'T junction', 'block': 'German roadblock'}[kind], 'road', seed)
    e = 6.2
    b.road('cobble' if kind == 'block' else 'dirt', 5, (-55, 0), (55, 0))
    if kind != 'block': b.road('dirt', 4, (0, 0), (0, 55))
    if kind == 'cross': b.road('dirt', 4, (0, 0), (0, -55))
    if kind == 'block':
        b.greens(-52, 8, 52, 8, ['hazel', 'elder', 'hornbeam'], 6); b.greens(-52, -8, 52, -8, ['hazel', 'elder', 'hornbeam'], 6)
        for x, z in ((8, 1.6), (8, -1.6), (13, 0), (13, 3.2), (13, -3.2)): b.add('hedgehog', x, z, b.r.uniform(0, 90), over_road=True)
        b.add('knife_rest', 19, 1.4, 90, over_road=True); b.add('knife_rest', 19, -2.4, 90, over_road=True)
        for s in (1, -1):
            for i, x in enumerate((-14, -10.6)): b.add('sb_long_hi', x + 1, 4.6 * s, 0)
            b.add('sb_short', -7.6, 5.6 * s, 90)
        return b.done(['road', 'roadblock', 'german'])
    b.bocage(e, e, e, 55); b.bocage(-e, e, -e, 55); b.bocage(e + 3, e, 55, e); b.bocage(-e - 3, e, -55, e)
    if kind == 'cross': b.bocage(e, -e, e, -55); b.bocage(-e, -e, -e, -55); b.bocage(e + 3, -e, 55, -e); b.bocage(-e - 3, -e, -55, -e); b.add('calvary', 4.2, 4.2, 225)
    else: b.bocage(-55, -e, 55, -e); b.add('calvary_s', 0, -3.6, 0)
    return b.done(['road', 'junction'])


def causeway(v, seed):
    """raised road across the flooded marsh; v2 crosses a stream on a bridge"""
    b = E('WW2 Road - marsh causeway' + (' with bridge' if v == 2 else ''), 'road', seed)
    b.road('dirt', 5, (-90, 0), (90, 0))
    for s in (1, -1):
        gap = [(75, 105)] if v == 2 else []
        b.greens(-86, 5 * s, 86, 5 * s, ['willow', 'willow2', 'alder', 'willow'], 8, .8, gaps=gap)
        for d in (9, 12, 16): b.greens(-86, d * s, 86, d * s, ['reed'], 5 + d * .3, 1.6)
        b.greens(-80, 22 * s, 80, 22 * s, ['willow2', 'reed', 'reed'], 13, 3)
    if v == 2:
        for i in (-13, 0): b.add('bridge', i, 0, 0, solid=False, over_road=True)
    return b.done(['road', 'marsh', 'causeway'])


# ---------------------------------------------------------------- bocage, orchard, cemetery
def field(v, seed):
    b = E('WW2 Bocage field %d' % v, 'field', seed)
    w, d = [(45, 35), (60, 40)][v - 1]
    g = [(w - 3, w + 3)]
    b.bocage(-w, d, w, d); b.bocage(-w, -d, w, -d, g); b.bocage(-w, -d + 4, -w, d - 4); b.bocage(w, -d + 4, w, d - 4, [(8, 14)] if v == 2 else [])
    if v == 1:
        for _ in range(7): b.add('hayS', b.r.uniform(-34, 34), b.r.uniform(-24, 24), b.r.uniform(0, 359))
    else: b.add('trough', -w + 5, 0, 90); b.add('shed', w - 9, d - 10, 270)
    return b.done(['bocage', 'field'])


def cemetery():
    b = E('WW2 Village cemetery', 'field', 72)
    b.add('calvary', 0, 0); b.graves(-18, -16, -3, 14); b.graves(4, -16, 19, 14)
    for a in ((-23, -20, 23, -20, [(20, 26)]), (23, -20, 23, 20, []), (23, 20, -23, 20, []), (-23, 20, -23, -20, [])): b.line(['stoneA', 'stoneB', 'stoneC'], *a[:4], gaps=a[4])
    for x in (-21, 21): b.add('juniper', x, -17); b.add('juniper', x, 17)
    return b.done(['cemetery'])


# ---------------------------------------------------------------- trenches and defences
JOBS = [dict(seed='b1', halfWidth=55, halfDepth=24, branches=2), dict(seed='b2', halfWidth=75, halfDepth=32, branches=3),
        dict(seed='b3', halfWidth=40, halfDepth=20, branches=1),
        dict(seed='wn', halfWidth=70, halfDepth=30, branches=2, keep=[[0, 0, 9], [-34, 0, 8], [34, 0, 8]]),
        dict(seed='bt', halfWidth=95, halfDepth=42, branches=2, keep=[[-60, 6, 11], [-20, 10, 11], [20, 10, 11], [60, 6, 11], [0, -18, 10]]),
        dict(seed='cr', halfWidth=80, halfDepth=44, branches=3, keep=[[-52, 8, 11], [0, 8, 11], [52, 8, 11], [-28, -16, 8], [28, -16, 8], [0, -26, 10]])]


def trench(name, net, tags, fill=None):
    b = E(name, 'trench', 91)
    b.net(net)
    if fill: fill(b)
    return b.done(['trench', 'german'] + tags)


def fill_wn(b):
    b.add('bunker_camo', 0, 0); b.add('sb_round_hi', -34, 0); b.add('sb_round_hi', 34, 0)
    b.add('ammo', -34, -5); b.add('ammo', 34, -5)


def fill_battery(b):
    for x, z in ((-60, 6), (-20, 10), (20, 10), (60, 6)): b.add('bunker3c', x, z)
    b.add('bunker', 0, -18, 180)
    for x in (-40, 0, 40): b.add('ammo', x, 2, 0)


def zigzag(v, seed):
    """fire trench of 6 m pieces chained end to end, alternating bends, wire in front"""
    b = E('WW2 Trench - zigzag fire trench %d' % v, 'trench', seed)
    n, x, z = (12, 0.0, 0.0) if v == 1 else (20, 0.0, 0.0)
    a = 14
    for i in range(n):
        if i and i % (2 if v == 1 else 3) == 0: a = -a
        ux, uz = math.cos(math.radians(a)), math.sin(math.radians(a))
        k = 'tr_end' if i in (0, n - 1) else ('tr_bare' if b.r.random() < .3 else 'tr_wood')
        b.put(k, x + 3 * ux, z + 3 * uz, -a + (180 if i == 0 else 0)); b.items[-1]['yaw'] = (-a + (180 if i == 0 else 0)) % 360
        if i % 5 == 3: b.put('tr_roof', x + 3 * ux, z + 3 * uz, -a)
        x += 6 * ux; z += 6 * uz
    b.line(['wire3'], 0, 24, x, 24, gaps=[(x * .45, x * .45 + 5)]) if dims(P['wire3'])[0] > dims(P['wire3'])[1] else [
        b.put('wire3', t, 24, 90) for t in range(3, int(x), 7) if not x * .45 < t < x * .45 + 7]
    return b.done(['trench', 'german'])


def radial(seed):
    """Belleau Wood strongpoint: sandbag ring, six communication trenches radiating out"""
    b = E('WW2 Trench - radial strongpoint', 'trench', seed)
    b.add('sb_round_hi', 0, 0)
    for k in range(6):  # two sandbags between two trench mouths
        for t in (20, 40): b.put('sb_long_hi', 10 * math.sin(math.radians(60 * k + t)), 10 * math.cos(math.radians(60 * k + t)), 60 * k + t)
        a = 60 * k; r = 10.2; x, z = r * math.sin(math.radians(a)), r * math.cos(math.radians(a))
        for i in range(b.r.randint(4, 6)):
            ux, uz = math.sin(math.radians(a)), math.cos(math.radians(a))
            b.put('tr_wood' if i % 3 else 'tr_bare', x + 3 * ux, z + 3 * uz, math.degrees(math.atan2(-uz, ux)))
            x += 6 * ux; z += 6 * uz; a += b.r.choice([-14, 0, 14])
    return b.done(['trench', 'german', 'strongpoint'])


def foxholes(v, seed):
    """inland line: rifle pits 13 m apart behind a hedgerow"""
    b = E('WW2 Foxholes behind hedgerow %d' % v, 'trench', seed)
    n = 5 if v == 1 else 8; w = n * 6.5
    b.bocage(-w, 0, w, 0, gaps=[(w - 3, w + 3)] if v == 2 else [])
    for i in range(n):
        x, z = -w + 6.5 + i * 13 + b.r.uniform(-1.5, 1.5), -6.5 + b.r.uniform(-.8, .8)
        b.add('sb_round', x, z, 0); b.add('bankS', x, z - 4.4, 0)
    if v == 2: b.add('ammo', 3, -13); b.add('net_s', -14, -20)
    return b.done(['foxholes', 'bocage'])


def us_bivouac():
    b = E('WW2 US bivouac in an orchard', 'camp', 95)
    for i in range(12): b.add('pup', -22 + (i % 6) * 8.5, -14 + (i // 6) * 11, b.r.uniform(-6, 6))
    b.add('net_tent', -14, 18); b.add('net_ammo', 14, 18)
    for i in range(5): b.add('barrel', 26 + (i % 2) * .9, 4 + (i // 2), 0)
    for x in range(-27, 34, 10):
        for z in (-21, -8.5, 6): b.add('apple', x + 1, z, b.r.uniform(0, 359))
    return b.done(['us', 'camp'])


# ---------------------------------------------------------------- coast, marsh, chapel, orchard, support
SEAWALL_Y = -4.9   # 6.5 m retaining wall, about 1.6 m showing on the beach side: to be checked in Workbench


def seawall_line(b, key, spans):
    for x0, x1 in spans:
        n = round((x1 - x0) / 8)
        for i in range(n): b.add(key, x0 + 4 + i * 8, 0, 0, y=SEAWALL_Y)


def tape(b, x0, z0, x1, z1, gaps=(), key='tape'):
    """barbed tape is long along its local Z"""
    L = math.hypot(x1 - x0, z1 - z0); n = max(1, round(L / 3.4))
    yaw = math.degrees(math.atan2(-(z1 - z0), x1 - x0)) + 90
    for i in range(n):
        t = (i + .5) / n
        if any(a < t * L < c for a, c in gaps): continue
        b.add(key, x0 + (x1 - x0) * t, z0 + (z1 - z0) * t, yaw)


def dune(b, x0, x1, z, rows=3, gaps=()):
    for r in range(rows):
        zz = z - r * 5.5
        b.greens(x0, zz, x1, zz, ['reed', 'bramble', 'reed', 'juniper'], 3.2, 1.3, gaps=gaps)
    b.line(['bankA', 'bankB', 'bankC'], x0, z + 2.5, x1, z + 2.5, gaps=gaps)


def pit(b, x, z):
    """round sandbag position; the enemy side is +Z"""
    b.add('sb_round_hi', x, z, 0); b.add('ammo', x, z - 3, 90)


def seawall(v, seed):
    b = E('WW2 Seawall and dune %d (%s)' % (v, 'cart ramp' if v == 1 else 'fortified'), 'coast', seed)
    if v == 1:
        b.road('dirt', 4, (0, -34), (0, 14))
        seawall_line(b, 'swall', [(-52, -4), (4, 52)])
        g = [(46, 58)]
        dune(b, -52, 52, -6, gaps=g); tape(b, -52, -2.8, 52, -2.8, g)
        b.add('knife_rest', -1.4, -4, 90, over_road=True)
        for x in (-34, 30): b.r.random(); b.add('barrow', x, -26, b.r.uniform(0, 359))
    else:
        seawall_line(b, 'cwall', [(-48, 48)])
        pit(b, -20, -9); pit(b, 22, -9); b.add('bunker1c', 0, -10, 0)
        dune(b, -48, 48, -18, 2); tape(b, -48, -2.8, 48, -2.8); tape(b, -48, 7, 48, 7, key='tape_low')
        for i in range(17): b.add('hedgehog', -48 + i * 6 + b.r.uniform(-1, 1), 16 + (i % 2) * 6, b.r.uniform(0, 359))
    return b.done(['seawall', 'dune'])


def beach_exit(v, seed):
    b = E('WW2 Defended beach exit %d' % v, 'coast', seed)
    b.road('dirt', 5, (0, -75), (4 if v == 2 else 0, -35), (0, 0), (0, 26))
    seawall_line(b, 'cwall' if v == 2 else 'swall', [(-52, -4), (4, 52)])
    b.add('bunker_camo', -15, -11, 0); b.add('bunker3c' if v == 1 else 'bunker1c', 16, -11, 0)
    g = [(45, 59)]
    tape(b, -52, -2.8, 52, -2.8, g); tape(b, -52, 8, 52, 8, g)
    if v == 1:
        b.add('knife_rest', -1.5, 4, 90, over_road=True); b.add('knife_rest', 1.5, -5, 90, over_road=True)
        pit(b, -30, -13); pit(b, 32, -13); pit(b, 9, -40)
        for r in range(2):
            for i in range(14): b.add('pyramid', -45 + i * 7 + r * 3.5, 13 + r * 4, b.r.uniform(-8, 8))
    else:
        # two staggered half-blocks: a vehicle has to weave through
        for i in range(2):
            b.add('tooth', -2.2 + i * 1.6, 3, 0, over_road=True); b.add('tooth', 1.3 + i * 1.6, -8, 0, over_road=True)
        for r in range(3):
            for i in range(16): b.add('pyramid', -47 + i * 6 + r * 2, 12 + r * 3.5, b.r.uniform(-8, 8))
        for s in (-1, 1):
            for i in range(4): b.put('tr_wood', s * (29 + i * 6), -14, 0)
            b.put('tr_end', s * 23, -14, 0 if s > 0 else 180); b.put('tr_end', s * 53, -14, 180 if s > 0 else 0)
        pit(b, -10, -44)
    for s in (-1, 1):
        b.greens(s * 9, -22, s * 50, -22, ['reed', 'bramble', 'juniper'], 3.5, 1.4); b.greens(s * 9, -30, s * 50, -30, ['reed', 'bramble', 'reed'], 4, 1.6)
        tape(b, s * 6, -26, s * 6, -70, key='tape_low')
    b.craters = [{'x': -26, 'z': 20, 'r': 3}, {'x': 14, 'z': 30, 'r': 4}, {'x': 36, 'z': -36, 'r': 3}]
    return b.done(['beach', 'exit', 'strongpoint'])


def chapel():
    b = E('WW2 Isolated chapel (Cauquigny type)', 'village', 81)
    b.road('dirt', 5, (-50, -24), (50, -24)); b.road('dirt', 3, (0, -24), (0, -14))
    b.add('chapel', 0, 2, 180)
    for (a, c, d, e, g) in ((-20, -17, 20, -17, [(17, 23)]), (20, -17, 20, 23, ()), (20, 23, -20, 23, ()), (-20, 23, -20, -17, ())):
        b.line(['stoneA', 'stoneB', 'stoneC'], a, c, d, e, gaps=g)
    b.graves(-18, -14, -10, 20); b.graves(10, -14, 18, 20)
    b.add('calvary_s', -8, -28.5, 0); b.add('poplar', -23, -14, 0); b.add('poplar', 23, -14, 0); b.add('hornbeam', -24, 20, 0)
    for x in (-15, -5, 6, 16): b.add('sb_round', x, 27.5, 0)
    b.bocage(-50, 34, 50, 34); b.bocage(-50, -31, 50, -31, gaps=[(38, 46)])
    b.craters = [{'x': 28, 'z': 4, 'r': 2.5}, {'x': -30, 'z': 10, 'r': 3}]
    return b.done(['chapel', 'churchyard', 'merderet'])


def marsh(v, seed):
    b = E('WW2 Marsh meadow (Merderet) %d' % v, 'field', seed)
    b.add('willow', 0, 0, 0)
    for x in ((-60, 0, 60) if v == 1 else (-55, 55)):          # drainage ditches: reeds on both edges
        for o in (-1.8, 1.8): b.greens(x + o, -55, x + o, 55, ['reed'], 2.2, .5, gaps=[(52, 58)] if v == 2 else ())
    b.greens(-60, 55, 60, 55, ['willow', 'alder', 'willow2'], 9, 2); b.greens(-60, 58, 60, 58, ['reed'], 2.6, .8)
    for _ in range(26 if v == 1 else 12):
        x, z = b.r.uniform(-54, 54), b.r.uniform(-48, 48)
        b.greens(x - 2, z, x + 2, z + 1, ['reed'], 1.3, .8)
    if v == 1:
        b.greens(-60, -55, 60, -55, ['alder', 'willow2'], 14, 3)
    else:
        b.line(['fence4'], -52, -55, 52, -55, gaps=[(48, 54)])
        for x, z in ((-30, -20), (-18, -5), (12, -28), (28, 10), (-8, 24), (34, -14)): b.add('haystack', x, z, b.r.uniform(0, 359))
        b.add('trough', 6, -48, 0); b.add('cart', -10, -40, 30)
    return b.done(['marsh', 'meadow', 'merderet'])


def orchard(v, seed):
    b = E('WW2 Enclosed orchard %d (%s)' % (v, ('hedged', 'walled, shed', 'dug in')[v - 1]), 'field', seed)
    W, D = ((36, 30), (28, 24), (40, 28))[v - 1]
    g = [(W - 3, W + 3)]
    if v == 3:
        for i in range(6): b.add('sb_round', -30 + i * 12, D - 6, 0)
        b.add('net_ammo', 26, -14)
    if v == 2:
        b.add('shed', -20, 17, 180); b.add('haystack', 20, 17); b.add('haypile', 14, 19); b.add('cart', -8, 19, 20)
    st = (9, 8, 10)[v - 1]
    for z in range(-D + 7, D - (12 if v > 1 else 6), st):
        for x in range(-W + 7, W - 5, st):
            if b.r.random() > .08: b.add('apple', x + b.r.uniform(-.7, .7), z + b.r.uniform(-.7, .7), b.r.uniform(0, 359))
    ring = ((-W, -D, W, -D, g), (W, -D, W, D, ()), (W, D, -W, D, ()), (-W, D, -W, -D, ()))
    for a, c, d, e, gg in ring:
        if v == 2: b.line(['stoneA', 'stoneB', 'stoneC'], a, c, d, e, gaps=gg)
        else: b.bocage(a, c, d, e, gaps=gg)
    return b.done(['orchard', 'bocage'])


def flak(v, seed):
    """empty gun pits (the gun is added by the mission), dugouts behind"""
    b = E('WW2 AA position, %d pits' % (3 if v == 1 else 4), 'trench', seed)
    pits = ((0, 16), (-17, -8), (17, -8)) if v == 1 else ((-18, 14), (18, 14), (-18, -16), (18, -16))
    for cx, cz in pits:
        for i in range(10):                                     # ring of sandbags, way in at the back
            if i == 0: continue
            a = math.radians(i * 36); b.put('sb_long', cx - math.sin(a) * 4.2, cz - math.cos(a) * 4.2, math.degrees(a))
        b.add('ammo', cx + 7.5, cz - 3, 90)
    b.add('bunker3', 0, -24, 180) if v == 1 else b.add('net_tent', 0, -2)
    b.add('net_ammo', -27 if v == 1 else 0, -22 if v == 1 else 22)
    tape(b, -34, 28, 34, 28); tape(b, -34, -34, -34, 28); tape(b, 34, 28, 34, -34); tape(b, -34, -34, 34, -34, [(29, 39)])
    return b.done(['flak', 'position'])


def wire_belt(v, seed):
    b = E('WW2 Wire belt %s' % ('' if v == 1 else 'with marked minefield'), 'trench', seed); b.name = b.name.strip()
    g = [(27, 32)]
    for r in range(3 if v == 1 else 2): tape(b, -32, r * 4, 32, r * 4, g if v == 1 else (), key='tape' if r % 2 == 0 else 'tape_low')
    if v == 1:
        for i in range(8): b.add('knife_rest', -28 + i * 8, 13 + (i % 2) * 3, 90 + b.r.uniform(-12, 12))
    else:
        for x0, z0, x1, z1 in ((-32, 9, 32, 9), (32, 9, 32, 35), (32, 35, -32, 35), (-32, 35, -32, 9)):
            n = round(math.hypot(x1 - x0, z1 - z0) / 6.4)
            for i in range(n): b.add('snowpole', x0 + (x1 - x0) * i / n, z0 + (z1 - z0) * i / n, 0)
    return b.done(['wire', 'obstacle'] + ([] if v == 1 else ['minefield']))


def beach_depot():
    b = E('WW2 Beach supply dump', 'camp', 97)
    b.road('dirt', 5, (-45, 0), (45, 0))
    for s in (-1, 1):
        for c in range(4):
            for i in range(4):
                for j in range(3):
                    b.add('crates' if (c + s) % 2 else 'crate', -36 + c * 20 + i * 1.7, s * (7 + j * 2.1), b.r.uniform(-4, 4))
    for i in range(12): b.add('barrel', -20 + (i % 4) * .9, 18 + (i // 4) * .9, 0)
    b.add('net_ammo', 6, 21); b.add('net_tent', -8, -23); b.add('pup', 12, -20); b.add('pup', 18, -20)
    return b.done(['us', 'beach', 'depot'])


# ---------------------------------------------------------------- bridges, ditch, big battery, gliders, aid post, chateau, water
def small_bridge(v, seed):
    """v1: farm road over a stream on a concrete deck; v2: hedged lane over a brook, a culvert head each side"""
    b = E('WW2 Road - ' + ('small bridge over a stream' if v == 1 else 'culvert on a hedged lane'), 'road', seed)
    if v == 1:
        b.road('dirt', 5, (-50, 0), (50, 0)); b.cut('stream', 7, 1.8, (-4, -40), (0, -14), (0, 14), (5, 40))
        b.add('bridge', -6.5, 0, 0, solid=False, over_road=True)
        for s in (1, -1):
            for a, c in ((-46, -12), (12, 46)): b.bocage(a, 6 * s, c, 6 * s)
        side = ((-9.5, -38, -6, -12), (3.5, -38, 6.5, -12), (-6.5, 12, -2, 38), (6.5, 12, 11, 38))
    else:
        b.road('dirt', 4, (-45, 0), (45, 0)); b.cut('stream', 2.2, 1, (-3, -32), (0, -4), (0, 4), (4, 32))
        for s in (1, -1):
            b.add('culvert', 0, 3 * s, 0 if s > 0 else 180, solid=False, over_road=True)
            b.bocage(-45, 5.4 * s, 45, 5.4 * s, gaps=[(39, 51)])
        side = ((-6, -30, -3, -9), (1, -30, 3.5, -9), (-3.5, 9, 0, 30), (3.5, 9, 7, 30))
    for q in side:
        b.greens(*q, ['willow', 'alder', 'willow2'], 8, .5); b.greens(*q, ['reed'], 2.6, .5)
    return b.done(['road', 'bridge', 'stream'])


def tank_ditch():
    """anti-tank ditch behind the dunes (Dunes de Varreville): zigzag cut, spoil bank inland, wire towards the sea"""
    b = E('WW2 Coastal anti-tank ditch', 'coast', 121)
    pts = [(-90, 0), (-60, 6), (-30, -4), (0, 6), (30, -4), (60, 6), (90, 0)]
    b.cut('ditch', 6, 2.5, *pts)
    for (x0, z0), (x1, z1) in zip(pts, pts[1:]):
        b.line(['bankA', 'bankB', 'bankC'], x0, z0 - 5.5, x1, z1 - 5.5, solid=False)
        b.line(['tape'], x0, z0 + 8, x1, z1 + 8, solid=False)
    for x in (-60, 0, 60): b.add('sb_round_hi', x, -11, 0); b.add('ammo', x + 5, -13, 0)
    for x in range(-84, 90, 12): b.add('hedgehog', x + b.r.uniform(-2, 2), 19 + b.r.uniform(-2, 2), b.r.uniform(0, 359))
    return b.done(['ditch', 'coast', 'german'])


def fill_crisbecq(b):
    """two casemates, a third one unfinished, open gun pits and the command bunker behind"""
    # one perimeter fence instead of the generated wire, nothing left outside it
    b.items = [i for n, i in enumerate(b.items) if not n or not ('arbed' in i['p'] or 'Wire' in i['p'] or abs(i['x']) > 86)]
    for x in (-52, 0): b.add('bunker3c', x, 8)
    for x, z in ((52, 8), (-28, -16), (28, -16)): b.add('sb_round_hi', x, z); b.add('ammo', x + 5, z - 4)
    b.add('crates', 47, 1); b.add('woodpile', 57, 1, 90)
    b.add('bunker', 0, -26, 180)
    for x0, z0, x1, z1 in ((-92, 58, 92, 58), (-92, 64, 92, 64), (-92, -58, -92, 58), (92, -58, 92, 58)):
        b.line(['tape'], x0, z0, x1, z1, solid=False)
    b.line(['tape'], -92, -58, 92, -58, [(19, 39), (77, 97), (132, 152)], solid=False)   # the three trenches out
    for _ in range(16): b.craters.append({'x': round(b.r.uniform(-85, 85), 1), 'z': round(b.r.uniform(-50, 52), 1), 'r': round(b.r.uniform(2.5, 6), 1)})


def glider_field(v, seed):
    """landing field in the bocage; posts 3.4 m high (Rommel's asparagus), v2 has a strip cleared for the gliders"""
    b = E('WW2 Glider field - ' + ('Rommel asparagus' if v == 1 else 'asparagus, cleared strip'), 'field', seed)
    w, d = (100, 60) if v == 1 else (130, 55)
    b.bocage(-w, d, w, d, [(40, 46)]); b.bocage(-w, -d, w, -d, [(w - 3, w + 3)]); b.bocage(-w, -d + 4, -w, d - 4); b.bocage(w, -d + 4, w, d - 4)
    step = 20
    for i, x in enumerate(range(-w + 14, w - 10, step)):
        for z in range(-d + 14, d - 10, step):
            if v == 2 and abs(z + (i % 2) * 10) < 19: continue
            b.add('asparagus', x + b.r.uniform(-1.5, 1.5), z + (i % 2) * 10 + b.r.uniform(-1.5, 1.5), b.r.uniform(0, 359))
    if v == 2:
        for x, z in ((-70, 3), (-15, -5), (45, 4)): b.add('crates', x, z, b.r.uniform(0, 359)); b.add('crate', x + 3, z + 2, b.r.uniform(0, 359))
    return b.done(['bocage', 'field', 'glider'])


def aid_post():
    """US aid post in a farmyard: medical tents on the track, cots in the open, stores behind"""
    b = E('WW2 US aid post', 'camp', 124)
    b.road('dirt', 4, (-35, -14), (35, -14))
    b.add('tent_med', -13, -3, 180); b.add('tent_med', 0, -3, 180); b.add('tent_big', 12, -3, 180)
    for i in range(6): b.add('bed', -15 + i * 2.2, 8, 0)
    for i in range(3): b.add('med_screen', -14 + i * 4.4, 10.5, 0)
    b.add('med_table', 1, 8, 0)
    for i in range(5): b.add('med_box', 9 + (i % 3) * 1.3, 7 + (i // 3) * 1.1, 0)
    b.add('crates', 14.5, 8); b.add('barrel', 19, 6); b.add('barrel', 19, 7.2)
    b.add('barn2', 29, 3, 270)
    b.line(['stoneA', 'stoneB', 'stoneC'], -24, 17, 18, 17); b.line(['stoneA', 'stoneB'], -24, -9, -24, 17)
    for x in (-19, -8, 3, 14): b.add('apple', x, 21.5, b.r.uniform(0, 359))
    return b.done(['us', 'camp', 'medical'])


def chateau():
    """country house in a walled park: lime avenue, round lawn with a fountain, outbuildings, kitchen garden"""
    b = E('WW2 Chateau with park', 'village', 125)
    b.road('gravel', 4.5, (0, -95), (0, -10)); b.road('gravel', 4, (-26, 18), (-26, -10), (26, -10), (26, 18)); b.road('dirt', 5, (-80, -95), (80, -95))
    b.add('villa', 0, 30, 180); b.add('barn_old', -40, 10, 90); b.add('barn_old', 40, 10, 270); b.add('farmhouse', -42, 36, 90)
    b.add('fountain', 0, 6)
    for s in (1, -1): b.greens(8.5 * s, -84, 8.5 * s, -20, ['poplar'], 10.5, .2)
    for x, z in ((-45, -40), (45, -42), (-48, 72), (46, 70), (0, 78)): b.add('lime', x, z, b.r.uniform(0, 359))
    for x in (-18, -12, 12, 18): b.add('juniper', x, 48)
    for i in range(8): b.add('veg', 38 + (i % 2) * 7, 32 + (i // 2) * 5, 0)
    for x0, z0, x1, z1, g in ((-70, -89, 70, -89, [(66, 74)]), (70, -89, 70, 95, []), (70, 95, -70, 95, []), (-70, 95, -70, -89, [])): b.line(['wall8'], x0, z0, x1, z1, g)
    for a in ((-64, -80, -64, 85), (64, -80, 64, 85), (-55, 88, 55, 88)): b.greens(*a, ['hornbeam', 'hazel', 'hornbeam', 'elder'], 8, 1.2)
    return b.done(['village', 'chateau', 'park'])


def water_place(v, seed):
    """v1: village wash-house, open shed on a stone basin; v2: farm pond with a drinking ramp"""
    b = E('WW2 ' + ('Wash-house (lavoir)' if v == 1 else 'Farm pond'), 'village', seed)
    if v == 1:
        b.road('dirt', 4, (-22, -11), (22, -11)); b.cut('pond', 4, .7, (-5, 0), (5, 0)); b.cut('stream', 1.4, .6, (5, 0), (22, 3))
        b.add('shed', 0, 6, 180)
        b.line(['stoneA', 'stoneB'], -10, 11, 10, 11); b.line(['stoneA', 'stoneC'], -10, -5, -10, 11)
        b.add('pump', -7.5, -3); b.add('trough', -7.5, 2, 0); b.add('barrow', 8, -5, 30)
        for x, z in ((14, 8), (19, -3)): b.add('willow', x, z)
    else:
        b.road('dirt', 3.5, (-30, -20), (30, -20)); b.cut('pond', 15, 1.4, (-6, 0), (6, 0))
        for i in range(26):
            a = math.radians(-60 + i * 300 / 25 + 0)
            b.add('reed', 15.5 * math.sin(a) + b.r.uniform(-.6, .6), 9.6 * math.cos(a) + b.r.uniform(-.6, .6), b.r.uniform(0, 359))
        for x, z, k in ((-20, 6, 'willow'), (19, 7, 'willow'), (-9, 15, 'alder'), (8, 16, 'willow2')): b.add(k, x, z)
        b.add('trough', 9, -13, 90); b.add('cart', -10, -14, 25)
        b.line(['fence4'], -28, 21, 28, 21); b.line(['fence4'], -28, -15, -28, 21); b.line(['fence4'], 28, -15, 28, 21)
    return b.done(['village', 'water'])


def main():
    nets = json.loads(subprocess.run(['node', os.path.join(HERE, 'trench_nets.mjs')], input=json.dumps(JOBS), capture_output=True, text=True, check=True).stdout)
    if any(not n for n in nets): sys.exit('empty trench net')
    out = [village_square(), village_cross(1, 21), village_cross(2, 22), village_cross(3, 23, ruin=True), village_row(1, 31), village_row(2, 32),
           hamlet(1, 35), hamlet(2, 36), manor(),
           lane('hedged', 51), lane('sunken', 52), lane('poplar', 53), lane('field', 54), junction('cross', 55), junction('tee', 56), junction('block', 57),
           causeway(1, 58), causeway(2, 59),
           trench('WW2 Trench - small loop', nets[2], ['loop']), trench('WW2 Trench - loop, 2 communication trenches', nets[0], ['loop']),
           trench('WW2 Trench - large loop, 3 communication trenches', nets[1], ['loop']), zigzag(1, 61), zigzag(2, 62), radial(63), foxholes(1, 64), foxholes(2, 65),
           trench('WW2 Coastal strongpoint (Widerstandsnest)', nets[3], ['strongpoint', 'coast'], fill_wn),
           trench('WW2 Coastal battery, 4 casemates (Azeville type)', nets[4], ['battery', 'coast'], fill_battery),
           field(1, 71), field(2, 73), cemetery(), us_bivouac(),
           chapel(), seawall(1, 101), seawall(2, 102), beach_exit(1, 103), beach_exit(2, 104), marsh(1, 105), marsh(2, 106),
           orchard(1, 107), orchard(2, 108), orchard(3, 109), village_row(3, 110, ruin=True), hamlet(3, 111, ruin=True),
           flak(1, 112), flak(2, 113), wire_belt(1, 114), wire_belt(2, 115), beach_depot(),
           small_bridge(1, 119), small_bridge(2, 120), tank_ditch(),
           trench('WW2 Coastal battery, open pits and casemates (Crisbecq type)', nets[5], ['battery', 'coast'], fill_crisbecq),
           glider_field(1, 122), glider_field(2, 123), aid_post(), chateau(), water_place(1, 126), water_place(2, 127)]
    json.dump(out, open(OUT, 'w', encoding='utf8', newline='\n'), separators=(',', ':'))
    idx = os.path.join(os.path.dirname(OUT), 'index.json')
    names = json.load(open(idx, encoding='utf8'))
    if os.path.basename(OUT) not in names:
        json.dump(names + [os.path.basename(OUT)], open(idx, 'w', encoding='utf8', newline='\n'))
    for o in out: print('%-52s %4d objects  %d x %d m' % (o['name'], len(o['items']), o['bounds'][2] - o['bounds'][0], o['bounds'][3] - o['bounds'][1]))


if __name__ == '__main__': main()

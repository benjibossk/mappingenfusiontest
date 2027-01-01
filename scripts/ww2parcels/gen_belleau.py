"""Assembled WW2 Normandy parcels (villages, roads, trenches, bocage, defences) laid out with the rules measured
on the Belleau Wood map: houses 16.5 m from the road axis, walled lots open to the street, barns behind, treelines
6-9 m from the road, closed trench loops. Vanilla prefabs only. Writes public/parcels/ww2-normandy-ensembles.json.

usage: python scripts/ww2parcels/gen_belleau.py
Streets are splines in the engine: a parcel carries them in `roads` [{surface, width, points}], which the site ignores
for now; the objects are laid out around them.
"""
import json, math, os, random, re, subprocess, sys
import fh_houses, gen_json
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
    'culvert': 'Culvert_01_small', 'tent_med': 'TentUSSRMedical_01', 'tent_big': 'TentUSSR_01', 'med_box': 'EquipmentBoxWooden_Medical_01_US',
    'med_table': 'TableMedical_01', 'med_screen': 'MedicalScreen_01', 'bed': 'Bed_01',
    'asparagus': 'WoodLog_01_A', 'asparagus2': 'WoodLog_01_D', 'lean_to': 'Shed_02_line', 'well': 'Well_01', 'laundry': 'BasketLaundry_01', 'bucket': 'Bucket_01', 'clothesline': 'ClotheslineFrame_01', 'lime': 't_tilia_cordata_3s',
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
    'reed': 'b_phragmites_australis_1', 'marram': 'B_Calamagrostis_epigejos_1', 'marram2': 'B_Calamagrostis_epigejos_2', 'willow': 'b_salix_cinerea_1', 'willow2': 'b_salix_cinerea_1w',
    'alder': 't_alnus_glutinosa_2s', 'juniper': 'b_juniperus_communis_1s', 'rose': 'b_rosa_canina_1s', 'bramble': 'p_rubus_gracilis_0',
    'shelter': 'ShelterMilitary_E_01', 'shelter_l': 'ShelterMilitary_E_01_long',
    'bunker3': 'Bunker_01_3fp', 'bunker3c': 'Bunker_01_3fp_Camo', 'net_s': 'CamoNet_Small_US', 'net_ammo': 'CamoNet_AmmoCache_US',
    'net_tent': 'CamoNet_Tent_US', 'pup': 'TentSmallUS_01', 'ammo': 'EquipmentBoxWooden_Ammunition_01_US',
    'barn3': 'Barn_E_03_closed', 'barn3o': 'Barn_E_03_open', 'gate_brick': 'BrickGate_01', 'henhouse': 'Henhouse_01', 'latrine': 'Latrine_01', 'milkcan': 'MilkCan_01', 'plow': 'PlowWreck_01', 'handcart': 'Cart_01',
    'picket': 'WoodenFence_03_2m', 'veg_s': 'VegetableBed_01_small', 'cabbage': 'CabbageCrop_01', 'shed_s': 'Shed_02_small', 'doghouse': 'DogHouse_01', 'bench': 'BenchWooden_01', 'ladder': 'LadderWooden_01',
    'barrel': 'BarrelFuel_01_closed_old', 'wire3': 'BarbedTape_01_Triple_noStake',
}
# plastered houses seen in Workbench: the closest vanilla ones to Norman render (the yellow and timber farmhouses are not)
for key, guid, path, src in (
        ('h_white', '6A4927BB36DFC030', 'House_Village_E_1I08/House_Village_E_1I08t_white', 'House_Village_E_1I08t'),
        ('h_grey', 'A5852E783291D18A', 'House_Village_E_1I06/House_Village_E_1I06_white', 'House_Village_E_1I06'),
        ('h_gable', '92AC652FED0FC35A', 'House_Village_E_1I02/House_Village_E_1I02_white', 'House_Village_E_1I02')):
    CAT[path.split('/')[-1]] = '{%s}Prefabs/Structures/Houses/Village/%s.et' % (guid, path)
    DIM[guid] = DIM[CAT[src][1:17]]
    NEW[key] = path.split('/')[-1]
NEW.update(h_long='House_Village_E_1I05t', h_slate='House_Mountain_E_1I01', h_ell='House_Village_E_1L02t', h_deep='House_Village_E_1I03')
missing = [v for v in NEW.values() if v not in CAT]
if missing: sys.exit('not in the catalogue: ' + ', '.join(missing))
P.update({k: CAT[v] for k, v in NEW.items()})
TR = 'Prefabs/Structures/Military/Fortifications/Trenches/TrenchOld_01/TrenchOld_01_'
P.update(tr_wood='{918E6FC14B162369}' + TR + '6m_wood.et', tr_bare='{56DC80CF8932FC9A}' + TR + '6m_bare.et',
         tr_end='{349214338129EA51}' + TR + '6m_wood_end.et', tr_roof='{B369D66D87013A7A}' + TR + 'roof_4m.et',
         tr_earth='{046689B4F2BC7B24}' + TR + 'roof_4m_forest.et',
         sb_face='{BE16EE8FAA315FE2}Prefabs/Props/Military/Sandbags/Sandbag_01_long_high_burlap.et')
KEY = {v: k for k, v in P.items()}
TREES = {'apple', 'poplar', 'hornbeam', 'hazel', 'elder', 'reed', 'marram', 'marram2', 'willow', 'willow2', 'alder', 'juniper', 'rose', 'bramble'}
FALLBACK = {'tr_wood': (6, 3), 'tr_bare': (6, 3), 'tr_end': (6, 3), 'tr_roof': (4, 3), 'tr_earth': (4, 3)}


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

    def add(self, key, x, z, yaw=0.0, solid=True, y=0.0, over_road=False, clear=0.0, pitch=0.0):
        yaw = round(yaw) % 360
        q = obb(P[key], x, z, yaw, -0.15)
        if not over_road and any(hit(q, r) for r in self.lanes) or solid and any(hit(obb(P[key], x, z, yaw, clear) if clear else q, s) for s in self.solid):
            self.skipped += 1; return False
        if solid: self.solid.append(q)
        self.put(key, x, z, yaw)
        if y: self.items[-1]['y'] = y
        if pitch: self.items[-1]['pitch'] = pitch
        return True

    def line(self, keys, x0, z0, x1, z1, gaps=(), solid=True, over_road=False, y=0.0):
        """pieces end to end from (x0,z0) to (x1,z1); keys share one length; gaps in metres along the line"""
        L = math.hypot(x1 - x0, z1 - z0)
        if L < 2: return
        ux, uz = (x1 - x0) / L, (z1 - z0) / L
        w, _, cx, _ = dims(P[keys[0]])
        step = {'wall8': 7.2, 'brick8': 8, 'wall4': 4, 'brick4': 4, 'stoneA': 4, 'fence8': 8, 'fence4': 4, 'picket': 2}.get(keys[0], w * (.68 if keys[0].startswith('bank') else .95))   # earth banks and the rough 8 m wall taper at both ends
        # masonry never opens up: one more piece rather than a gap, the surplus shared as overlap between the joints
        tight = keys[0].startswith(('wall', 'brick', 'stone', 'fence', 'picket'))
        n = max(1, math.ceil(L / step - .04) if tight else round(L / step))
        rnd, old = self.r, max(1, round(L / (8 if keys[0] == 'wall8' else step)))
        if n != old:   # draw what the plain count would have drawn, so that the rest of the parcel keeps its layout
            for i in range(old):
                if not any(a < (i + 1) * L / old - .3 and i * L / old + .3 < b for a, b in gaps): self.r.choice(keys)
            rnd = random.Random(f'{x0:.1f} {z0:.1f} {x1:.1f} {z1:.1f}')
        step = L / n
        yaw = round(math.degrees(math.atan2(-uz, ux)))
        for i in range(n):
            t = (i + .5) * step
            if any(a < t + step / 2 - .3 and t - step / 2 + .3 < b for a, b in gaps): continue
            key = rnd.choice(keys)
            cx = dims(P[key])[2]
            self.add(key, x0 + ux * (t - cx), z0 + uz * (t - cx), yaw, solid=False, over_road=over_road, y=y)

    def greens(self, x0, z0, x1, z1, keys, step, jitter=.6, y=0.0, gaps=()):
        L = math.hypot(x1 - x0, z1 - z0); n = max(1, round(L / step))
        for i in range(n + 1):
            t = i / n
            if any(a < t * L < b for a, b in gaps): continue
            self.add(self.r.choice(keys), x0 + (x1 - x0) * t + self.r.uniform(-jitter, jitter),
                     z0 + (z1 - z0) * t + self.r.uniform(-jitter, jitter), self.r.uniform(0, 359), y=y)

    def thicken(self, x0, z0, x1, z1, gaps=()):
        """tall shrubs between those of a hedge, which alone leave daylight in the game; own random draws, the parcel keeps its layout"""
        keep, self.r = self.r, random.Random(f'{x0:.1f} {z0:.1f} {x1:.1f} {z1:.1f} hedge')
        L = math.hypot(x1 - x0, z1 - z0); h = 1.3 / L if L > 4 else 0
        self.greens(x0 + (x1 - x0) * h, z0 + (z1 - z0) * h, x1 - (x1 - x0) * h, z1 - (z1 - z0) * h, ['hazel', 'hazel', 'elder'], 2.6, .4, .8,
                    [(a - h * L, c - h * L) for a, c in gaps])
        self.r = keep

    def bocage(self, x0, z0, x1, z1, gaps=()):
        """Norman hedgerow: earth bank, thick bushes on it, a tree every 14 m or so"""
        self.line(['bankA', 'bankB', 'bankC'], x0, z0, x1, z1, gaps, solid=False)
        n = len(self.solid)
        self.greens(x0, z0, x1, z1, ['hazel', 'hazel', 'elder', 'rose', 'bramble'], 2.6, .7, .8, gaps)
        self.greens(x0, z0, x1, z1, ['hornbeam', 'poplar', 'hornbeam'], 14, 1.2, .8, gaps)
        self.thicken(x0, z0, x1, z1, gaps)
        return n

    # ---- a walled lot on a street
    def lot(self, ox, oz, dx, dz, side, u0, u1, depth, kind, setback=16.5, wall=('stoneA', 'stoneB', 'stoneC'), front=5.5, shared=False):
        """street through (ox,oz) along (dx,dz); the lot is on `side` (+1 left / -1 right) between u0 and u1; shared = the wall at u0 is the neighbour's"""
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
        if not shared: self.line(list(wall), *W(u0, front + 1), *W(u0, back), solid=False)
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
        self.items = [i for n, i in enumerate(self.items) if not n or i.pop('keep', 0) or not ('DirtCover' in i['p'] or 'Sandbag_01_wall' in i['p'])
                      or not any(hit(obb(i['p'], i['x'], i['z'], i['yaw'], -0.15), t) for t in cut)]
        if any('TrenchOld_01_6m_' in i['p'] for i in self.items):  # the pieces are hollow: a mound against every open rim
            keep = self.lanes + [obb(i['p'], i['x'], i['z'], i['yaw'], -0.15) for i in self.items if re.search('Houses/|Ruins/|Churches/|Barn/|Bunkers/', i['p'])]
            job = json.dumps({'bank': [{k: i[k] for k in ('p', 'x', 'z', 'yaw')} for i in self.items if 'TrenchOld' in i['p'] or 'DirtCover' in i['p']]})
            for m in json.loads(subprocess.run(['node', os.path.join(HERE, 'trench_nets.mjs')], input=job, capture_output=True, text=True, check=True).stdout):
                if not any(hit(obb(m['p'], m['x'], m['z'], m['yaw'], -0.6), q) for q in keep):
                    self.items.append({'p': m['p'], 'x': m['x'], 'z': m['z'], 'y': 0, 'yaw': m['yaw'], 'pitch': 0, 'roll': 0})
        for i in self.items:
            w, d, cx, cz = dims(i['p'])
            if i.get('pitch') == 90: d = w   # a log stood upright
            i['w'], i['d'] = round(w, 1), round(d, 1)
            if re.search('Houses/|Ruins/|Churches/|Barn/|Henhouse|Bunkers/|WaterMill', i['p']) and max(abs(cx), abs(cz)) >= .25: i['c'] = [round(cx, 1), round(cz, 1)]   # centre of the footprint
        o = super().done(['1944', 'normandy', 'belleau-style'] + tags)
        pts = [p for i in self.items for p in obb(i['p'], i['x'], i['z'], i['yaw'])] + [tuple(p) for r in self.roads for p in r['points']]
        o['bounds'] = [math.floor(min(p[0] for p in pts)) - 1, math.floor(min(p[1] for p in pts)) - 1,
                       math.ceil(max(p[0] for p in pts)) + 1, math.ceil(max(p[1] for p in pts)) + 1]
        if self.craters: o['craters'] = self.craters
        if self.roads: o['roads'] = self.roads
        if self.cuts: o['cuts'] = self.cuts
        return o


H1 = ['h_white', 'town1', 'vill1', 'town2', 'h_gable', 'town3']
H2 = ['town2', 'h_grey', 'town3', 'h_gable', 'town1', 'vill1']


# ---------------------------------------------------------------- villages
def village_square():
    """market town centre: church on a walled green, cobbled main road, houses round the square"""
    b = E('WW2 Village - church square', 'village', 11)
    b.road('cobble', 7, (-130, 0), (130, 0)); b.road('cobble', 5, (-36, 0), (-36, 24), (-36, 48), (-36, 60), (-36, 70), (-33.7, 75.7), (-28, 78), (-18, 78), (2, 78), (22, 78), (32, 78), (37.7, 75.7), (40, 70), (40, 60), (40, 48), (40, 24), (40, 0)); b.road('dirt', 4, (2, 0), (2, -110))
    b.lots.append([(-33, 4), (37, 4), (37, 75), (-33, 75)])
    b.add('church', 2, 40, 180); b.graves(20, 30, 31, 60)
    old = E('', 'village', 0); old.r = b.r                                    # square-cornered wall: only its draws are used, the houses stay where they were
    old.line(['stoneA', 'stoneB', 'stoneC'], -31, 72, 35, 72); old.line(['stoneA', 'stoneB'], -31, 30, -31, 72); old.line(['stoneA', 'stoneB'], 35, 26, 35, 72)
    keep, b.r = b.r, random.Random(5)                                         # the lane turns with an 8 m radius: the wall cuts its two corners
    for x0, z0, x1, z1 in ((-31, 30, -31, 63), (-31, 63, -22, 72), (-22, 72, 26, 72), (26, 72, 35, 63), (35, 63, 35, 26)): b.line(['stoneA', 'stoneB'], x0, z0, x1, z1)
    b.r = keep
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
    b.road('cobble', 6, (-125, -k), (0, 0), (125, k)); b.road('dirt', 4, (0, 0), (k, 110)); b.road('dirt', 4, (0, 0), (-k * .7, -110))  # two lanes that end on the street: one through lane was drawn over the cobbles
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
    b.street(0, 0, k, 110, 1, 46, 110, kinds(['h_long', 'h_gable']), width=(28, 36)); b.street(0, 0, k, 110, -1, 46, 110, kinds(H1))
    b.street(0, 0, -k * .7, -110, 1, 46, 110, kinds(H2)); b.street(0, 0, -k * .7, -110, -1, 46, 110, kinds(['h_slate', 'h_grey']), width=(28, 36))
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
    b.road('cobble' if v == 1 else 'dirt', 5.5, (-110, 0), (-70, k * 4 / 11), (-30, k * 8 / 11), (0, k), (30, k * 8 / 11), (70, k * 4 / 11), (110, 0))
    for (ox, oz, dx, dz) in ((-110, 0, 110, k), (0, k, 110, -k)):
        b.street(ox, oz, dx, dz, 1, 1, 109, ['ruin', 'town1', 'ruin', 'vill2'] if ruin else H1 if v == 1 else ['h_white', 'vill1', 'town1', 'h_gable'], width=(25, 31))
        b.street(ox, oz, dx, dz, -1, 1, 109, H2 if not ruin else ['ruin', 'vill1', 'ruin', 'empty'], width=(25, 31))
    if v == 2: b.add('calvary_s', 0, k + 4.5, 180)
    b.poles(-110, 0, 110, k, 10, 105, 3.9)
    return b.done(['village', 'street'])


def hamlet(v, seed, ruin=False):
    """three or four farm lots at a bend, orchard, no church"""
    b = E('WW2 Hamlet %d%s' % (v, ' (shelled)' if ruin else ''), 'village', seed)
    s = 1 if v == 1 else -1
    b.road('dirt', 4, (-85, 0), (0, 0), (60, 45 * s))
    b.lot(0, 0, -1, 0, -s, 6, 44, 52, 'ruin' if ruin else 'h_long'); b.lot(0, 0, -1, 0, -s, 44, 80, 40, 'vill2', shared=True)
    b.lot(0, 0, -1, 0, s, 24, 62, 50, 'h_white', wall=('fence4',)); b.lot(0, 0, 60, 45 * s, -s, 26, 60, 44, 'ruin' if ruin else 'vill1')
    b.add('well', 4, 6 * s); b.add('calvary_s', -6, -5 * s, 0 if s > 0 else 180)
    b.poles(-85, 0, 1, 0, 6, 80, 3.4 * s)
    return b.done(['village', 'hamlet'])


def manor():
    """walled manor farm in the spirit of La Fiere: closed court, gate on the road, orchard behind"""
    b = E('WW2 Manor farm (La Fiere type)', 'village', 41)
    b.road('dirt', 5, (-60, -38), (60, -38)); b.road('dirt', 3.5, (0, -38), (0, -6))
    b.add('villa', 0, 22, 180); b.add('barn_old', -27, 6, 90); b.add('barn_old', 27, 2, 270); b.add('barn2', -27, -18, 90); b.add('h_grey', 21, 26, 180)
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
        dict(seed='cr', halfWidth=80, halfDepth=44, branches=3, keep=[[-52, 8, 11], [0, 8, 11], [52, 8, 11], [-28, -16, 8], [28, -16, 8], [0, -26, 10]]),
        dict(seed='n6', halfWidth=30, halfDepth=16, branches=1), dict(seed='n7', halfWidth=65, halfDepth=18, branches=4),
        dict(seed='n8', halfWidth=48, halfDepth=36, branches=2, keep=[[0, 0, 12]])]


def solid_put(b, key, x, z, yaw):
    """placed on purpose against its neighbours, but nothing else may land on it"""
    b.put(key, x, z, yaw); b.solid.append(obb(P[key], x, z, round(yaw) % 360, -0.15))


def gun_pit(b, cx, cz):
    """open pit: sandbag ring inside an earth bank, way in at the back (-Z); the gun is added by the mission"""
    for i in range(1, 10):
        a = math.radians(i * 36); solid_put(b, 'sb_long', cx - math.sin(a) * 4.2, cz - math.cos(a) * 4.2, math.degrees(a))
    for i in range(1, 10):
        a = math.radians(i * 36); solid_put(b, ("bankA", "bankB", "bankC")[i % 3], cx - math.sin(a) * 5.8, cz - math.cos(a) * 5.8, math.degrees(a))
    b.add('ammo', cx + 2.6, cz - 8.5, 90); b.add('crates', cx - 3, cz - 9)


def casemate(b, x, z):
    """concrete block with earth heaped on its flanks, the firing side (+Z) and the door left open"""
    solid_put(b, 'bunker3c', x, z, 0)
    for s in (-1, 1):
        solid_put(b, 'bankA', x + s * 3.8, z + .6, 90); solid_put(b, 'bankB', x + s * 5.5, z + .2, 90)
    b.add('ammo', x + 3, z - 7); b.add('crates', x - 3, z - 7.5, 20)


def earth_shelter(b, x, z, yaw=0, key='shelter'):
    """log dugout: 12 m of timbered trench under two earth roofs, way in on +Z before turning; done() adds the mounds.
    key 'shelter_l' = two dugouts side by side"""
    if key == 'shelter_l':
        c, n = math.cos(math.radians(yaw)), math.sin(math.radians(yaw))
        for s in (-4.5, 4.5): earth_shelter(b, x + s * c, z - s * n, yaw)
        return
    rx, rz = -math.sin(math.radians(yaw)), -math.cos(math.radians(yaw))   # towards the closed end
    a = -math.degrees(math.atan2(rz, rx))
    for k, t in (('tr_end', 3), ('tr_wood', -3), ('tr_earth', 3), ('tr_earth', -.9)):
        b.put(k, x + t * rx, z + t * rz, a); b.items[-1]['yaw'] = a % 360
        b.solid.append(obb(P[k], x + t * rx, z + t * rz, a, .8))   # room for the mounds
    for t in (-6.1, 6.1):   # the earth sides are hollow: a mound and a low sandbag wall in each of the four open ends
        for s in (-2.3, 2.3):
            b.put('bankS', x + t * rx - s * rz, z + t * rz + s * rx, yaw); b.items[-1]['keep'] = True
            b.put('sb_face', x + t * .985 * rx - s * rz, z + t * .985 * rz + s * rx, yaw); b.items[-1]['keep'] = True   # sandbag facing closes the top of the hole


def camp(b, x0, z0, x1, z1, stores, bushes):
    """stores and scrub scattered on the free ground"""
    for keys, n in ((('barrel', 'crates', 'crate', 'woodpile', 'ammo'), stores), (('bramble', 'juniper', 'elder', 'bramble'), bushes)):
        for _ in range(n): b.add(b.r.choice(keys), b.r.uniform(x0, x1), b.r.uniform(z0, z1), b.r.uniform(0, 359), clear=.5)


def trench(name, net, tags, fill=None):
    b = E(name, 'trench', 91)
    b.net(net)
    if fill: fill(b)
    return b.done(['trench', 'german'] + tags)


def fill_wn(b):
    b.add('bunker_camo', 0, 0); gun_pit(b, -34, 0); gun_pit(b, 34, 0)
    b.add('net_ammo', -14, -4); b.add('net_tent', 15, -4)
    camp(b, -56, -18, 56, 16, 14, 50)


def fill_battery(b):
    for x, z in ((-60, 6), (-20, 10), (20, 10), (60, 6)): casemate(b, x, z)
    b.add('bunker', 0, -18, 180)
    earth_shelter(b, -40, -12); earth_shelter(b, 40, -12); b.add('net_tent', 20, -14); b.add('net_ammo', -20, -14)
    camp(b, -82, -26, 82, 24, 26, 90)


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
        n = b.r.randint(4, 6)
        for i in range(n):
            ux, uz = math.sin(math.radians(a)), math.cos(math.radians(a)); last = i == n - 1
            b.put('tr_end' if last else 'tr_wood' if i % 3 else 'tr_bare', x + 3 * ux, z + 3 * uz, math.degrees(math.atan2(-uz, ux)) + (180 if last else 0))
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
SEAWALL_Y = -2.4   # seen in Workbench: the wall top is 4.0 m above its origin, so 1.6 m shows on flat ground
CULVERT_Y = -1.8   # top 2.1 m above the origin: the head stands 0.3 m above the road, the pipe sits in the stream cut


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
        b.greens(x0, zz, x1, zz, ['marram', 'marram2', 'marram', 'bramble', 'marram', 'juniper'], 2.2, 1.3, gaps=gaps)
    # the banks stop 5 m short of both ends: they overhang, and the next parcel has its own trench or wire there
    b.line(['bankA', 'bankB', 'bankC'], x0 + 5, z + 2.5, x1 - 5, z + 2.5, gaps=[(a - 5, c - 5) for a, c in gaps])


DUNES = {'cart track': (52, 18), 'fortified': (52, 23), 'small, back track': (20, 16), 'small': (19, 16)}      # half width, half depth


def dunes(kind, seed):
    """dune field between the seawall (+Z) and the marsh: marram in broken ridges parallel to the shore, bare hollows, scrub on the land side"""
    b = E('WW2 Dunes - %s' % kind, 'coast', seed)
    r, (hw, hd) = b.r, DUNES[kind]
    if kind == 'cart track': b.road('dirt', 3, (0, 22), (-2, 8), (-12, -8), (-30, -16), (-53, -17))
    if kind == 'small, back track': b.road('dirt', 3, (22, -17), (-27, -17))
    spots = {'cart track': [(24, 4, 3), (-34, 8, 2.5)], 'fortified': [(-14, 12, 3), (38, -6, 3.5), (20, 15, 2)]}.get(kind, [])
    b.craters = [{'x': x, 'z': z, 'r': q} for x, z, q in spots]
    clear = lambda x, z: all(math.hypot(x - cx, z - cz) > q * 1.3 + .8 for cx, cz, q in spots)
    if kind == 'fortified':
        pit(b, -34, 6); pit(b, 8, 2); b.add('barrow', 9, -9, 20)
        tape(b, -50, 20, 50, 20, [(46, 54)]); tape(b, -50, -20, 50, -20, [(46, 54)], key='tape_low')
    z = hd - 3
    while z > -hd + 2:
        land = z < -hd * .3                                      # scrub only grows behind the first ridges
        phase, x = r.uniform(0, 6.3), -hw + 1
        while x < hw - 1:
            if math.sin(x / 7.5 + phase) + .5 * math.sin(x / 3.1 + 2 * phase) > -.35:      # the rest is a blow-out: bare sand
                xx, zz = x + r.uniform(-.5, .5), z + 1.5 * math.sin(x / 9 + phase) + r.uniform(-.8, .8)
                if clear(xx, zz): b.add(r.choice(['marram', 'marram2', 'marram', 'marram2', 'juniper', 'bramble'] if land else ['marram', 'marram2']), xx, zz, r.uniform(0, 359), solid=False)
            x += 1.9
        z -= 5
    return b.done(['dune', 'coast'])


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
        b.greens(s * 9, -22, s * 50, -22, ['marram', 'bramble', 'marram2', 'juniper'], 2.6, 1.4); b.greens(s * 9, -30, s * 50, -30, ['marram', 'marram2', 'bramble', 'marram'], 2.8, 1.6)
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
    for cx, cz in pits: gun_pit(b, cx, cz)
    if v == 1: earth_shelter(b, 0, -25, 180); b.add('net_ammo', -27, -24); b.add('sb_round', -26, 20, 0); b.add('sb_round', 26, 20, 0)
    else: b.add('net_tent', 0, -2); earth_shelter(b, 0, 21, 180); b.add('sb_round', -30, 0, 0); b.add('sb_round', 30, 0, 0); b.add('sb_round', 0, -24, 0)
    camp(b, -31, -31, 31, 25, 10, 8)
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
            b.add('culvert', 0, 3 * s, 0 if s > 0 else 180, solid=False, over_road=True, y=CULVERT_Y)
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
    casemate(b, -52, 8); casemate(b, 0, 8)
    for x, z in ((52, 8), (-28, -14), (28, -14)): gun_pit(b, x, z)
    b.add('bunker', 0, -26, 180)
    earth_shelter(b, -26, 14, key='shelter_l'); earth_shelter(b, 27, 14)
    b.add('tent_big', -54, -15); b.add('net_ammo', 0, -8); b.add('net_tent', 52, -14)
    camp(b, -74, -32, 74, 32, 34, 120)
    for x0, z0, x1, z1 in ((-92, 58, 92, 58), (-92, 64, 92, 64), (-92, -58, -92, 58), (92, -58, 92, 58)):
        b.line(['tape'], x0, z0, x1, z1, solid=False)
    b.line(['tape'], -92, -58, 92, -58, [(19, 39), (77, 97), (132, 152)], solid=False)   # the three trenches out
    for _ in range(16): b.craters.append({'x': round(b.r.uniform(-85, 85), 1), 'z': round(b.r.uniform(-50, 52), 1), 'r': round(b.r.uniform(2.5, 6), 1)})


def glider_field(v, seed):
    """landing field in the bocage; tree trunks about 4.5 m high (Rommel's asparagus), v2 has a strip cleared for the gliders"""
    b = E('WW2 Glider field - ' + ('Rommel asparagus' if v == 1 else 'asparagus, cleared strip'), 'field', seed)
    w, d = (100, 60) if v == 1 else (130, 55)
    b.bocage(-w, d, w, d, [(40, 46)]); b.bocage(-w, -d, w, -d, [(w - 3, w + 3)]); b.bocage(-w, -d + 4, -w, d - 4); b.bocage(w, -d + 4, w, d - 4)
    step = 20
    for i, x in enumerate(range(-w + 14, w - 10, step)):
        for z in range(-d + 14, d - 10, step):
            if v == 2 and abs(z + (i % 2) * 10) < 19: continue
            b.add(b.r.choice(['asparagus', 'asparagus2']), x + b.r.uniform(-1.5, 1.5), z + (i % 2) * 10 + b.r.uniform(-1.5, 1.5), b.r.uniform(0, 359), solid=False, y=1.5, pitch=90)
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
    b.add('villa', 0, 30, 180); b.add('barn_old', -40, 10, 90); b.add('barn_old', 40, 10, 270); b.add('h_white', -42, 36, 90)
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
        b.add('lean_to', 0, 3.7, 180)
        b.line(['stoneA', 'stoneB'], -10, 11, 10, 11); b.line(['stoneA', 'stoneC'], -10, -5, -10, 11)
        b.add('pump', -7.5, -3); b.add('trough', -7.5, 2, 0); b.add('barrow', 8, -5, 30)
        b.add('laundry', -2.5, -2.8, 20); b.add('laundry', 3.2, -2.7, 75); b.add('bucket', -1.2, -2.6); b.add('well', 8, 6)
        b.add('clothesline', 16, -5, 90); b.add('clothesline', 12, -5, 90)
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


# ---------------------------------------------------------------- second series: more layouts of each kind
STONE = ('stoneA', 'stoneB', 'stoneC')


def village_tee(seed):
    """village at a T junction: the side road ends on the main street, calvary facing it"""
    b = E('WW2 Village - T junction', 'village', seed)
    b.road('cobble', 6, (-115, 0), (115, 0)); b.road('dirt', 4.5, (0, 0), (-10, 105))
    b.add('calvary', 0, -6.5, 0)
    b.street(0, 0, 115, 0, -1, 7, 114, H2); b.street(0, 0, -115, 0, 1, 7, 114, H1)
    b.street(0, 0, 115, 0, 1, 7, 114, H1); b.street(0, 0, -115, 0, -1, 7, 114, H2)
    b.street(0, 0, -10, 105, 1, 46, 104, H2, width=(27, 33)); b.street(0, 0, -10, 105, -1, 46, 104, H1, width=(27, 33))
    b.poles(0, 0, 115, 0, 12, 110, 4.2); b.poles(0, 0, -115, 0, 12, 110, -4.2)
    return b.done(['village', 'junction'])


def church_end(seed):
    """end of a village street (joins at x=50): walled churchyard on +Z, presbytery side on -Z, field lane between the churchyard and the village"""
    b = E('WW2 Village - church end', 'village', seed)
    b.road('cobble', 6, (50, 0), (-50, 0)); b.road('dirt', 3, (41, 0), (41, 50), (51, 62), (51, 73)); b.road('gravel', 2.5, (0, 4.3), (0, 23))
    b.lots.append([(-34, 5), (36, 5), (36, 62), (-34, 62)])
    b.add('church', 0, 37, 180)
    b.graves(-29, 16, -13, 52); b.graves(14, 16, 30, 52)
    b.line(STONE, -33, 7, 35, 7, gaps=[(29, 37)])
    b.line(STONE, 35, 7, 35, 60); b.line(STONE, 35, 60, -33, 60); b.line(STONE, -33, 60, -33, 7)
    b.add('calvary', 7, 13, 180); b.add('calvary_s', 37.4, 5.2, 180)
    for x, z in ((-30, 10.5), (31, 10.5), (-30, 56), (31, 56)): b.add('juniper', x, z)
    for x in (-20, 20): b.add('hornbeam', x, 56, 0)
    b.street(50, 0, -1, 0, 1, 3, 98, ['h_slate', 'h_long', 'h_grey'], width=(28, 36))
    b.poles(50, 0, -1, 0, 6, 96, 4.4)
    return b.done(['village', 'church', 'churchyard'])


def field_lane(seed):
    """end of a village street (joins at x=0): the street runs out into the fields, a hedged lane turns off round the back of the last lot"""
    b = E('WW2 Road - field lane at a village end', 'road', seed)
    b.road('cobble', 6, (0, 0), (44, 0)); b.road('dirt', 3, (8, 0), (8, 50), (-3, 62), (-3, 75))
    b.bocage(13, 6.5, 13, 64); b.bocage(17, 6.5, 43, 6.5, [(8, 13)]); b.bocage(43, 10, 43, 64); b.bocage(4, -6.5, 43, -6.5)
    for x in (20, 28, 36):
        for z in (16, 25, 34, 43, 52): b.add('apple', x + b.r.uniform(-1, 1), z + b.r.uniform(-1, 1), b.r.uniform(0, 359))
    b.add('calvary_s', 4.6, 5, 180); b.add('cart', 18, 58, 20)
    return b.done(['road', 'lane', 'village edge', 'orchard'])


def lone_farm(seed):
    """farm standing back in the fields: the road is only the guide axis, a 45 m drive between hedges leads to the yard"""
    b = E('WW2 Farm - isolated, end of a drive', 'village', seed)
    b.road('dirt', 4, (-45, 0), (45, 0)); b.road('gravel', 3, (0, 0), (0, 47), (3, 56), (3, 66))
    for x in (-5.2, 5.2): b.bocage(x, 6, x, 42)
    b.add('h_long', 1, 82, 180); b.add('barn3', -20, 66, 90); b.add('barn3o', 24, 66, 270); b.add('shed', -17, 84, 180)
    b.add('haypile', -8, 62, 20); b.add('barrow', -7, 66, 60); b.add('well', 12, 73); b.add('bucket', 10.8, 72); b.add('trough', 15, 58, 90)
    b.add('cart', 13, 65, 15); b.add('woodpile', -11, 75, 0); b.add('plow', -13, 52, 30); b.add('milkcan', 11, 76.5); b.add('henhouse', 20, 82, 180); b.add('latrine', 25, 88, 180)
    b.bocage(-32, 45, -7, 45); b.bocage(9, 45, 34, 45); b.bocage(34, 47, 34, 116); b.bocage(-32, 47, -32, 116); b.bocage(-30, 118, 32, 118, [(28, 33)])
    for z in (92, 95): b.add('veg', -12, z); b.add('veg', -5, z)
    for x in (-24, -14, -4, 6, 16, 26):
        for z in (102, 111): b.add('apple', x + b.r.uniform(-1, 1), z + b.r.uniform(-1, 1), b.r.uniform(0, 359))
    if b.skipped: print('lone farm skipped', b.skipped)
    return b.done(['farm', 'isolated', 'drive'])


def country_cross(seed):
    """crossroads out in the country: inn and its yard, forge, one cottage, the fourth corner left to a meadow and its calvary"""
    b = E('WW2 Crossroads - inn and forge', 'village', seed)
    b.road('dirt', 5, (-55, 0), (55, 0)); b.road('dirt', 4, (0, -50), (0, 50))
    b.add('h_slate', 15, 14.5, 180); b.add('bench', 7.5, 7, 180); b.add('barn2', 30, 28, 180); b.add('cart', 19, 27, 80); b.add('trough', 24, 14, 90); b.add('pump', 24, 10)
    b.line(STONE, 5, 24, 5, 40); b.line(STONE, 5, 40, 41, 40); b.line(STONE, 41, 40, 41, 6)
    b.add('h_gable', -15, 15.5, 180); b.add('lean_to', -27, 12, 180); b.add('barrel', -23, 7.5); b.add('wheel', -30, 7.5, 0); b.add('woodpile', -34, 9, 0); b.add('plow', -33, 14, 40); b.add('bricks', -24, 18)
    b.line(STONE, -40, 31, -6, 31); b.line(STONE, -40, 6, -40, 31)
    b.add('veg', -31, 27); b.add('veg', -31, 23.5)
    b.add('h_white', 16, -13, 0); b.add('shed_s', 27, -22, 0); b.add('veg', 13, -24); b.add('veg', 13, -27); b.add('clothesline', 22, -24, 0)
    b.line(['picket'], 5, -6, 5, -32); b.line(['picket'], 5, -32, 34, -32); b.line(['picket'], 34, -32, 34, -6)
    for x, z in ((20, -29), (28, -28), (30, -14)): b.add('apple', x, z, b.r.uniform(0, 359))
    b.add('calvary', -6.5, -7, 45); b.bocage(-10, -6.5, -52, -6.5, [(20, 24)]); b.bocage(-6, -12, -6, -48)
    b.poles(-55, 0, 1, 0, 6, 104, -3.6)
    if b.skipped: print('country cross skipped', b.skipped)
    return b.done(['crossroads', 'inn', 'forge'])


def roadside(kind, seed):
    """small fillers along a country road; the road is only the guide axis"""
    names = {'cottage': 'House - roadside cottage', 'gate': 'Road - hedges with field gates', 'copse': 'Road - copse on one side', 'meadow': 'Village - walled meadow'}
    b = E('WW2 ' + names[kind], 'village' if kind in ('cottage', 'meadow') else 'road', seed)
    if kind == 'cottage':
        b.road('dirt', 4, (-20, 0), (20, 0)); b.road('gravel', 1.5, (-7, 0), (-7, 6.4))   # the door of this house is at its left end
        b.add('h_grey', 0, 13.5, 180); b.add('lean_to', 11, 21, 180); b.add('woodpile', 6, 23, 0); b.add('well', 11.7, 6); b.add('bench', 4, 6.4, 180)
        b.line(['picket'], -14, 4, -8.2, 4); b.line(['picket'], -5.8, 4, 14, 4)
        for x in (-14, 14): b.line(['picket'], x, 4, x, 26); b.greens(x + (1.4 if x > 0 else -1.4), 26, x, 44, ['hazel', 'elder', 'rose'], 2.6, .5)
        for z in (26, 29, 32): b.add('veg', -8, z); b.add('potato', 5, z)
        for i in range(4): b.add('cabbage', -11.8 + i * 1.05, 23.2, b.r.uniform(0, 359))
        b.add('henhouse', 10, 37, 270); b.add('latrine', -11, 37, 90)
        for x, z in ((-5, 38), (2, 39), (-2, 34.6)): b.add('apple', x, z, b.r.uniform(0, 359))
        b.greens(-13, 45, 13, 45, ['hazel', 'elder', 'bramble'], 2.4, .5)
    elif kind == 'gate':
        b.road('dirt', 4, (-55, 0), (55, 0))
        b.bocage(-54, 6, 54, 6, [(26, 31), (80, 85)]); b.bocage(-54, -6, 54, -6, [(52, 57)])
        b.add('trough', -31, 11, 90); b.add('haypile', 36, 13, 30); b.add('cart', 22, 12, 10); b.add('hayS', 8, -13); b.add('hayS', 13, -14.5, 60); b.add('woodpile', -12, -9.5, 90)
    elif kind == 'copse':
        b.road('dirt', 4, (-45, 0), (45, 0))
        for i in range(150):
            x, z = b.r.uniform(-40, 40), b.r.uniform(8, 46)
            if (x / 41) ** 2 + ((z - 26) / 21) ** 2 > 1: continue
            if all(math.hypot(x - i2['x'], z - i2['z']) > 4.6 for i2 in b.items): b.add(b.r.choice(['hornbeam', 'hornbeam', 'poplar', 'hornbeam', 'hazel']), x, z, b.r.uniform(0, 359))
        for i in range(46):
            a = i / 46 * 2 * math.pi; b.add(b.r.choice(['hazel', 'elder', 'rose', 'bramble']), 42 * math.cos(a), 26 + 20.5 * math.sin(a), b.r.uniform(0, 359))
        b.add('woodpile', -16, 4.2, 90); b.add('woodpile', -11, 4.2, 90)
    else:
        b.road('cobble', 5, (-32, 0), (32, 0))
        b.line(STONE, -28, 5, 28, 5, gaps=[(26, 30)]); b.line(STONE, 28, 5, 28, 48); b.line(STONE, 28, 48, -28, 48, gaps=[(40, 44)]); b.line(STONE, -28, 48, -28, 5)
        for x, z in ((-20, 14), (19, 17), (-14, 38), (16, 40)): b.add('hornbeam', x, z, b.r.uniform(0, 359))
        b.add('trough', 8.5, 10, 90); b.add('pump', 5.5, 10); b.add('shed', -20, 27, 90); b.add('haypile', -12, 25, 40); b.add('calvary_s', -6, 3.8, 180)
        b.greens(-26, 46, 8, 46, ['elder', 'bramble', 'rose'], 5, .5)
    if b.skipped: print(kind, 'skipped', b.skipped)
    return b.done(['road', kind])


def village_green(seed):
    """two roads round a long green planted with limes, houses on the outside only"""
    b = E('WW2 Village - long green', 'village', seed)
    b.road('dirt', 5, (-105, 0), (-55, 14), (-25, 14), (25, 14), (55, 14), (105, 0)); b.road('dirt', 5, (-105, 0), (-55, -14), (-25, -14), (25, -14), (55, -14), (105, 0))
    for x in range(-48, 49, 12):
        if abs(x) > 6: b.put('lime', x, 7, b.r.uniform(0, 359)); b.put('lime', x, -7, b.r.uniform(0, 359))
    b.add('calvary', -36, 0, 90); b.add('well', 0, 0); b.add('trough', 6, 2, 0); b.add('fountain', 34, 0)
    b.street(-55, 14, 110, 0, 1, 0, 110, H1, width=(25, 30)); b.street(-55, -14, 110, 0, -1, 0, 110, H2, width=(25, 30))
    b.poles(-55, 14, 110, 0, 4, 106, 3.8)
    return b.done(['village', 'green'])


def back_lot(seed):
    """one village house and what lies behind it: cart passage, work yard, fenced kitchen garden, small orchard"""
    b = E('WW2 House - back lot', 'village', seed)
    b.road('dirt', 4, (-30, -32), (30, -32))
    b.road('gravel', 3, (10.2, -32), (10.2, -23), (10.2, -15), (8, -10.5), (1, -8.5))      # cart passage beside the house, into the yard
    b.road('dirt', 1.2, (1.4, -7.5), (2, -1.5), (2, 23))                                   # garden path
    b.add('h_white', -3.2, -21, 180)
    # work yard, everything against a wall or the house, the middle left free
    b.add('well', -9.5, -9.5); b.add('bucket', -8, -9); b.add('trough', -12.9, -11.6)
    b.add('bench', -1, -15.2, 0); b.add('doghouse', -5.4, -14.4, 0); b.add('barrel', -11.6, -15.2)
    b.add('lean_to', 12.2, -6, 270); b.add('handcart', 9.6, -5.2, 15); b.add('woodpile', -12.6, -5.6, 0)
    b.add('clothesline', -8.5, -4.2, 90); b.add('clothesline', -3.5, -4.2, 90); b.add('laundry', -6, -3.7, 20)
    # kitchen garden behind a picket fence, gate on the path
    b.line(['picket'], -13.4, -1.5, .6, -1.5); b.line(['picket'], 3.4, -1.5, 13.4, -1.5)
    for z in (1.4, 4.8, 8.2): b.add('veg', -9.6, z); b.add('veg', -3, z)
    for z in (1, 2.6, 4.2, 5.8): b.add('potato', 8, z)
    for z in (8, 9.2, 10.4):
        for i in range(8): b.add('cabbage', 4.2 + i * 1.05, z, b.r.uniform(0, 359))
    b.add('veg_s', -1.6, 11.6); b.add('barrow', -4.6, 11.8, 70)
    b.add('henhouse', -12.6, 14.5, 90); b.add('latrine', -8.6, 17.6, 180); b.add('shed_s', 11.6, 15.4, 270); b.add('barrel', 9.4, 13.4)
    # orchard, hedge at the back with a way out to the fields
    for x, z in ((-9, 23), (-2.5, 24), (6, 22.5), (9.5, 30), (-6, 30), (2, 30.5)): b.add('apple', x, z, b.r.uniform(0, 359))
    b.add('hayS', 10.8, 24.2)
    b.line(STONE, -14, -27, -14, 20, over_road=True); b.line(STONE, 14, 20, 14, -27, over_road=True)
    b.line(STONE, 14, 20, 3.4, 20); b.line(STONE, .6, 20, -14, 20)
    for x in (-15, 15):                                                       # sides: bank and bushes only, the tall trees stay at the back
        b.line(['bankA', 'bankB', 'bankC'], x, 21.5, x, 35, solid=False); b.greens(x, 22, x, 34, ['hazel', 'elder', 'rose', 'bramble'], 2.6, .6, .8); b.thicken(x, 22, x, 34)
    b.bocage(-15, 37, 15, 37, gaps=[(14.5, 19.5)])
    b.greens(-13, -29, 5, -29, ['rose', 'juniper'], 4.5, .3)
    b.poles(0, -32, 1, 0, -20, 20, 3.4)
    if b.skipped: print('back lot skipped', b.skipped)
    return b.done(['village', 'house', 'garden', 'back lot'])


def log_ramp(b, x, z, yaw):
    """sloping 6 m log, low end to the sea, high end 2.9 m up on two posts, a third post half way; the posts go deep in the sand"""
    a = math.radians(yaw); at = lambda u, v: (x + u * math.cos(a) + v * math.sin(a), z - u * math.sin(a) + v * math.cos(a))
    log = lambda u, v, y, pitch: b.add(b.r.choice(['asparagus', 'asparagus2']), *at(u, v), yaw, solid=False, y=y, pitch=pitch)
    log(0, 0, 1.4, 30)   # positive pitch lowers the local +Z end, as SlopeAngles does in the plugin
    log(-.36, -2.3, -.1, 90); log(.36, -2.3, -.1, 90); log(0, .3, -1.85, 90)


def beach_belt(seed):
    """150 m of tidal sand, +Z = sea: hedgehog groups near the shore, then stakes, then log ramps. Two 16 m lanes stay open for
    landing craft. Belgian gates (the outermost line) have no vanilla prefab: left out, their strip is z 140-150."""
    b = E('WW2 Beach obstacle belt - hedgehogs, stakes, log ramps', 'coast', seed)
    r, lanes = b.r, (-31, 31)
    free = lambda x, m: all(abs(x - c) > 8 + m for c in lanes)
    # hedgehogs: staggered groups 5.5 m apart, never one straight continuous line
    for z, spans in ((6, ((-60, -42), (-18, 4), (42, 60))), (17, ((-22, -4), (6, 22))), (29, ((-60, -46), (-12, 20), (44, 58))), (42, ((-22, 2), (12, 22), (48, 60)))):
        for x0, x1 in spans:
            x = x0
            while x <= x1:
                xx, zz = x + r.uniform(-.7, .7), z + r.uniform(-1.8, 1.8)
                if free(xx, 1.5) and r.random() > .07: b.add('hedgehog', xx, zz, r.uniform(0, 359), clear=1.0)
                x += 5.5
    for x, z in ((-56, 17), (-50, 18), (-44, 16.5), (45, 17), (51, 18.5), (57, 16.5)): b.add('pyramid', x, z, r.uniform(0, 359))
    # stakes: about 3 m out of the sand, leaning a little to the sea
    for i, z in enumerate((76, 87)):
        x = -59 + i * 3.3
        while x <= 60:
            xx = x + r.uniform(-.8, .8)
            if free(xx, .6) and r.random() > .08:
                b.add(r.choice(['asparagus', 'asparagus2']), xx, z + r.uniform(-1.5, 1.5), r.uniform(-12, 12), solid=False, pitch=-r.randint(72, 86))
            x += 6.6
    for i, z in enumerate((112, 128)):
        x = -56 + i * 4.2
        while x <= 58:
            xx = x + r.uniform(-.8, .8)
            if free(xx, 1.5) and r.random() > .1: log_ramp(b, xx, z + r.uniform(-1.5, 1.5), r.uniform(-7, 7))
            x += 8.5
    return b.done(['beach', 'obstacles', 'coast'])


def beach_breach(seed):
    """the same belt after the assault: a 46 m (50 yd) gap blown by the demolition teams, marked by poles; blown logs and pushed
    hedgehogs lie along its edges, craters on both sides. +Z = sea. The middle 24 m stay free of objects and craters."""
    b = E('WW2 Beach obstacle belt - breached, 46 m gap', 'coast', seed)
    r, half = b.r, 23
    logs = ['asparagus', 'asparagus2']
    # craters first: standing obstacles keep off them
    spots = [(-17, 40, 2.2), (16.5, 84, 2.4), (-16.5, 116, 2.5), (17, 18, 2), (-39, 30, 3.5), (44, 60, 4), (-47, 98, 3.5), (37, 121, 3), (-30, 62, 3), (54, 32, 2.5), (31, 101, 2.5)]
    b.craters = [{'x': x, 'z': z, 'r': q} for x, z, q in spots]
    clear = lambda x, z, m: all(math.hypot(x - cx, z - cz) > q * 1.3 + m for cx, cz, q in spots)
    side = lambda x, m: abs(x) > half + 5 + m
    for z, spans in ((6, ((-60, -40), (30, 60))), (17, ((-52, -30), (36, 52))), (29, ((-60, -46), (30, 58))), (42, ((-54, -30), (40, 60)))):
        for x0, x1 in spans:
            x = x0
            while x <= x1:
                xx, zz = x + r.uniform(-.7, .7), z + r.uniform(-1.8, 1.8)
                if side(xx, 1) and clear(xx, zz, 1.5) and r.random() > .15: b.add('hedgehog', xx, zz, r.uniform(0, 359), clear=1.0)
                x += 5.5
    # hedgehogs dragged out of the gap, in loose heaps on its edges
    for cx, cz in ((-25.5, 12), (25.5, 27), (-25.5, 46), (25.5, 44)):
        for k in range(3): b.add('hedgehog', cx + r.uniform(-1.5, 1.5), cz + (k - 1) * 2.7 + r.uniform(-.3, .3), r.uniform(0, 359))
    for i, z in enumerate((76, 87)):
        x = -59 + i * 3.3
        while x <= 60:
            xx, zz = x + r.uniform(-.8, .8), z + r.uniform(-1.5, 1.5)
            if side(xx, 0) and clear(xx, zz, 1) and r.random() > .2:
                b.add(r.choice(logs), xx, zz, r.uniform(-12, 12), solid=False, pitch=-r.randint(66, 86))
            elif 13 < abs(xx) < half and clear(xx, zz, .5): b.add(r.choice(logs), xx, zz, r.uniform(0, 359), solid=False, y=-2.5, pitch=88)   # stump, 0.5 m left
            x += 6.6
    for i, z in enumerate((112, 128)):
        x = -56 + i * 4.2
        while x <= 58:
            xx, zz = x + r.uniform(-.8, .8), z + r.uniform(-1.5, 1.5)
            if side(xx, 1) and clear(xx, zz, 3) and r.random() > .2: log_ramp(b, xx, zz, r.uniform(-7, 7))
            x += 8.5
    # blown logs lying flat, half sunk, roughly along the edges of the gap
    for sx in (-1, 1):
        for z in (70, 79, 90, 106, 114, 123, 131):
            x, zz = sx * r.uniform(24, 26.5), z + r.uniform(-2, 2)
            if clear(x, zz, 1): b.add(r.choice(logs), x, zz, r.uniform(-28, 28), y=.08, pitch=r.randint(-3, 3))
        for z in range(4, 140, 22): b.add('snowpole', sx * (half - .8), z, 0)
    return b.done(['beach', 'obstacles', 'coast', 'breach'])


def long_barns(seed):
    """big closed farm: a 45 m and a 35 m range of stone barns end to end along a hard yard, manure heap in the middle"""
    b = E('WW2 Farm - long barns', 'village', seed)
    b.road('dirt', 4, (-52, -32), (52, -32)); b.road('gravel', 4, (0, -32), (0, -13))
    b.road('gravel', 7, (0, -13.5), (-6, -12.8), (-9.3, -9), (-9.3, 9), (-6, 12.8), (0, 13.5), (6, 12.8), (9.3, 9), (9.3, -9), (6, -12.8), (0, -13.5))
    b.add('h_slate', 0, 25.5, 180)
    # gable to gable, 0.2 m into each other so that no gap shows between two gables
    for key, z in (('barn3', -13.2), ('barn3o', 4.4), ('barn2', 17.8)): b.add(key, -19, z + dims(P[key])[2], 90)
    for key, z in (('barn3o', -9.2), ('barn3', 8.4)): b.add(key, 19, z - dims(P[key])[2], 270)
    b.add('haypile', 0, -4, 20); b.add('haypile', .6, -.6, 200, solid=False); b.add('barrow', -2.2, 3, 60); b.add('trough', 2.6, 4.5, 0)
    b.add('well', 14, 19.5); b.add('bucket', 12.8, 18.2); b.add('trough', 14.3, 3, 0); b.add('milkcan', 14.6, 6); b.add('milkcan', 14.5, 6.5)
    b.add('woodpile', -26.6, 6, 0); b.add('cart', 14.6, -14, 80); b.add('handcart', 13.4, -20, 30); b.add('plow', -13.5, -19, 20); b.add('hayS', -26.5, -10); b.add('hayS', -26.3, -15.5, 70)
    b.add('cart', -14.8, -3, 90); b.add('woodpile', -14.2, 7, 0); b.add('trough', -14.3, 1, 0); b.add('bucket', -14, 3.2); b.add('milkcan', 14.7, -2); b.add('cart', 14.8, 9, 90); b.add('woodpile', 14.2, -7, 0)
    b.add('lean_to', 26, 10, 90); b.add('henhouse', 26, -2, 90); b.add('latrine', 21, 24, 180); b.add('clothesline', 23, 32, 0)
    for z in (27.5, 31, 34.5): b.add('veg', -25, z); b.add('veg', -18.5, z)
    b.add('gate_brick', 0, -26, 180, over_road=True)
    b.line(STONE, -30, -26, 30, -26, gaps=[(28.5, 31.5)], over_road=True); b.line(STONE, 30, -26, 30, 38); b.line(STONE, 30, 38, -30, 38, gaps=[(8.5, 11.5)]); b.line(STONE, -30, 38, -30, -26)
    for z in (46, 55, 64):
        for x in range(-24, 28, 9):
            if b.r.random() > .12: b.add('apple', x + b.r.uniform(-1, 1), z + b.r.uniform(-1, 1), b.r.uniform(0, 359))
    b.bocage(-30, 40, -30, 70); b.bocage(-30, 72, 30, 72); b.bocage(30, 70, 30, 40)
    b.greens(-28, -28.6, -6, -28.6, ['rose', 'elder', 'bramble'], 7); b.greens(6, -28.6, 28, -28.6, ['rose', 'bramble'], 8)
    if b.skipped: print('long barns skipped', b.skipped)
    b.poles(-50, -32, 1, 0, 6, 98, -3.6)
    return b.done(['village', 'farm', 'long barns'])


def farm(kind, seed):
    """four farm plans of the Cotentin: closed U court, long house, L-shaped court, farm held by the defenders"""
    names = {'court': 'U-shaped court', 'long': 'long house', 'ell': 'L-shaped court', 'held': 'defended'}
    b = E('WW2 Farm - ' + names[kind], 'village', seed)
    b.road('dirt', 4, (-50, -32), (50, -32)); b.road('dirt', 3, (0, -32), (0, -14))
    gate, W, N = [(26, 34)], 30, 27
    hedged = kind in ('long', 'ell')
    if kind == 'court':
        b.add('h_white', 0, 19, 180); b.add('barn_old', -22, 0, 90); b.add('barn2', 22, 0, 270)
        b.add('well', 7, 3); b.add('trough', -13, 3, 90); b.add('haystack', -9, -12); b.add('haypile', 12, -11)
        b.add('cart', 13, 5, 70); b.add('barrow', -12, -5, 40); b.add('woodpile', 14, 18, 0); b.add('clothesline', -18, 18, 0)
    elif kind == 'long':
        b.add('h_long', -13, 11, 180); b.add('barn2', 15, 9, 180); b.add('lean_to', 24, -8, 270)
        for x in (-25, -21, -17, -13): b.add('veg', x, -16)
        b.line(['fence4'], -28, -9, -8, -9, gaps=[(8, 11)])
        for x in range(-22, 25, 9): b.add('apple', x, 23, b.r.uniform(0, 359))
        b.add('well', -5, -2); b.add('trough', 7, -4, 0); b.add('woodpile', -27, 11, 0); b.add('barrow', -20, -6, 60)
        b.add('cart', 19, -3, 100); b.add('haystack', 15, -17); b.add('bucket', -4, -4)
    elif kind == 'ell':
        b.add('h_ell', -8, 14, 180); b.add('shed', 22, 10, 270); b.add('lean_to', 24, -10, 270)
        b.line(['fence4'], 8, 24, 8, 4); b.add('haystack', 13, 18); b.add('hayS', 14, 9)
        for x in (-25, -21): b.add('veg', x, -14); b.add('veg', x, -20)
        for z in (-20, -12): b.add('apple', 11, z); b.add('apple', 17, z)
        b.add('well', 6, -4); b.add('trough', 14, -3, 0); b.add('woodpile', -26, 4, 0); b.add('barrow', -15, -9, 20); b.add('cart', 17, 1, 60)
        b.add('clothesline', -25, 17, 90)
    else:
        b.add('h_slate', -2, 17, 180); b.add('barn_old', -22, -3, 90); b.add('shed', 22, 4, 270)
        b.add('well', 8, 3); b.add('trough', -13, 2, 90); b.add('haypile', 13, -9); b.add('cart', -8, -17, 90); b.add('barrow', 9, -17, 0)
        for x in (-26, -16, -7, 7, 16, 26): b.add('sb_round', x, -24, 180)   # against the wall, curve towards the road
        for x in (-7, 7): b.add('knife_rest', x, -29, 0, over_road=True)
        b.add('net_s', 0, 38); b.add('ammo', -10, 34); b.add('crates', 9, 33); b.put('wire3', -36, 0, 0); b.put('wire3', 36, 0, 0)
        b.craters = [{'x': -38, 'z': -10, 'r': 2.5}, {'x': 14, 'z': -40, 'r': 3}, {'x': 40, 'z': 18, 'r': 2}]
    for a in ((-W, -26, W, -26, gate), (W, -26, W, N, ()), (W, N, -W, N, ()), (-W, N, -W, -26, ())):
        b.bocage(*a[:4], gaps=a[4]) if hedged else b.line(STONE, *a[:4], gaps=a[4])
    if b.skipped: print(kind, 'skipped', b.skipped)
    b.poles(-50, -32, 1, 0, 6, 98, -3.6)
    return b.done(['village', 'farm', kind])


FIELDS = {'small': ('small pasture', 28, 22, [(4, 10)]), 'strip': ('long strip', 80, 18, []), 'haycocks': ('haycocks after mowing', 55, 38, []),
          'pasture': ('pasture with shade trees', 48, 42, [(40, 46)]), 'potato': ('potatoes and beet', 34, 30, []), 'hay': ('haystacks', 50, 32, [(12, 18)]),
          'held': ('defended by foxholes and MG corners', 58, 40, []), 'double': ('two closes, shared hedge', 64, 26, [(20, 26)])}


def close(kind, seed):
    """bocage closes of different sizes and uses, gate always on -Z"""
    name, w, d, side = FIELDS[kind]
    b = E('WW2 Bocage close - ' + name, 'field', seed)
    b.bocage(-w, d, w, d); b.bocage(-w, -d, w, -d, [(w - 3, w + 3)]); b.bocage(-w, -d + 4, -w, d - 4); b.bocage(w, -d + 4, w, d - 4, side)
    if kind == 'small': b.add('trough', -w + 6, -4, 90); b.add('hornbeam', 10, 8); b.add('lean_to', -12, d - 7, 180)
    if kind == 'strip':
        for x in range(-70, 71, 14): b.add('apple', x + b.r.uniform(-1, 1), 6, b.r.uniform(0, 359))
    if kind == 'haycocks':
        for x in range(-44, 45, 11):
            for z in range(-26, 27, 13): b.add('hayS', x + b.r.uniform(-1.5, 1.5), z + b.r.uniform(-1.5, 1.5), b.r.uniform(0, 359))
    if kind == 'pasture':
        for x, z in ((-20, 12), (14, -8), (30, 24), (-34, -22)): b.add(b.r.choice(['hornbeam', 'lime', 'poplar']), x, z, b.r.uniform(0, 359))
        b.add('trough', 0, -d + 8, 0); b.add('pump', 3, -d + 8, 0)
    if kind == 'potato':
        for x in range(-26, 27, 4):
            for z in range(-22, 23, 4): b.add('potato' if x < 0 else 'veg', x, z, 0)
        b.add('barrow', 0, -25, 30)
    if kind == 'hay':
        for x, z in ((-32, 14), (-14, 4), (6, 16), (24, -4), (-24, -14), (36, 18)): b.add('haystack', x, z, b.r.uniform(0, 359))
        b.add('shed', -38, 22, 180); b.add('haypile', 12, 8)
    if kind == 'held':
        for x in range(-44, 45, 11): b.add('sb_round', x + b.r.uniform(-1, 1), d - 6, 0); b.add('bankS', x, d - 10.4, 0)
        for s in (-1, 1): b.add('sb_round_hi', s * (w - 8), d - 8, 0); b.add('sb_round', s * (w - 6), 6, 0); b.add('sb_round', s * (w - 6), -8, 0)
        b.add('net_s', 0, 14); b.add('ammo', -7, 10); b.add('crates', 7, 11); earth_shelter(b, -24, 16, 180)
    if kind == 'double':
        b.bocage(0, -d + 4, 0, d - 4, [(d - 7, d - 1)]); b.add('trough', -w + 6, 0, 90)
        for x in range(12, 57, 10):
            for z in (-14, -4, 6, 16): b.add('apple', x, z, b.r.uniform(0, 359))
    return b.done(['bocage', 'field', kind])


def track(kind, seed):
    """roads that are not straight or not empty"""
    names = {'bend': 'hedged lane, S bend', 'walled': 'walled village lane', 'ditch': 'main road with drainage ditches', 'held': 'hedged lane with foxholes', 'wood': 'ride through a wood'}
    b = E('WW2 Road - ' + names[kind], 'road', seed)
    if kind == 'bend':
        p = [(-60, -14), (-25, -12), (0, 0), (25, 12), (60, 14)]; b.road('dirt', 4, *p)
        for s in (1, -1):
            q = [(x - 1.6 * s if abs(x) < 26 else x, z + 5.8 * s) for x, z in p]
            for (a, c), (d, e) in zip(q, q[1:]): b.bocage(a, c, d, e)
    elif kind == 'walled':
        b.road('cobble', 4, (-50, 0), (50, 0))
        b.line(STONE, -50, 3.2, 50, 3.2, gaps=[(30, 34), (70, 74)]); b.line(STONE, -50, -3.2, 50, -3.2, gaps=[(48, 52)])
        b.greens(-46, 6, 46, 6, ['elder', 'rose', 'apple'], 8, 1); b.greens(-46, -6, 46, -6, ['rose', 'apple', 'hazel'], 9, 1); b.add('calvary_s', 20, -4.8, 0)
    elif kind == 'ditch':
        b.road('cobble', 6, (-70, 0), (70, 0))
        for s in (1, -1):
            b.cut('ditch', 1.6, .8, (-70, 5.2 * s), (70, 5.2 * s)); b.greens(-68, 7 * s, 68, 7 * s, ['reed', 'bramble'], 5, .3); b.greens(-64, 9.5 * s, 64, 9.5 * s, ['willow', 'poplar'], 14, .5)
        b.poles(0, 0, 1, 0, -65, 66, 12.5)
    elif kind == 'held':
        b.road('dirt', 4, (-60, 0), (60, 0)); b.bocage(-60, 5.4, 60, 5.4); b.bocage(-60, -5.4, 60, -5.4, gaps=[(20, 25), (56, 61), (95, 100)])
        for x in range(-52, 53, 13): b.add('sb_round', x + b.r.uniform(-1.5, 1.5), -9.5, 0)
        b.add('ammo', -18, -15); b.add('crates', 6, -15); b.add('net_s', 26, -20)
    else:
        b.road('dirt', 3.5, (-60, 0), (60, 0))
        for s in (1, -1):
            for d in (6, 12, 18, 25): b.greens(-58, d * s, 58, d * s, ['hornbeam', 'lime', 'hazel', 'hornbeam'], 7.5, 1.8)
        b.add('woodpile', 12, 3.6, 0); b.add('woodpile', 17, 3.6, 0)
    return b.done(['road', kind])


def fork(kind, seed):
    names = {'wye': 'Y fork with calvary', 'offset': 'staggered crossroads', 'us': 'American roadblock'}
    b = E('WW2 Road - ' + names[kind], 'road', seed)
    if kind == 'wye':
        b.road('dirt', 5, (-55, 0), (0, 0)); b.road('dirt', 4, (0, 0), (50, 26)); b.road('dirt', 4, (0, 0), (50, -26))
        b.bocage(-55, 6, -4, 6); b.bocage(-55, -6, -4, -6); b.bocage(-1, 7, 47, 32); b.bocage(-1, -7, 47, -32)
        b.bocage(18, 2.8, 50, 19.5); b.bocage(18, -2.8, 50, -19.5); b.add('calvary', 11, 0, 270)
    elif kind == 'offset':
        b.road('dirt', 5, (-60, 0), (60, 0)); b.road('dirt', 4, (-12, 0), (-12, 50)); b.road('dirt', 4, (12, 0), (12, -50))
        for s in (1, -1):
            c = -12 * s
            b.bocage(-60, 6.2 * s, c - 9, 6.2 * s); b.bocage(c + 9, 6.2 * s, 60, 6.2 * s)
            b.bocage(c - 5.6, 7 * s, c - 5.6, 50 * s); b.bocage(c + 5.6, 7 * s, c + 5.6, 50 * s)
        b.add('calvary_s', 12, 4.2, 180)
    else:
        b.road('dirt', 5, (-55, 0), (55, 0)); b.bocage(-55, 6.8, 55, 6.8, gaps=[(49, 56)]); b.bocage(-55, -6.8, 55, -6.8, gaps=[(49, 56)])
        for s in (1, -1): b.add('sb_long', 6, 4.4 * s, 90); b.add('sb_round', -3, 9.5 * s, 0); b.add('crates', -10, 10 * s); b.add('ammo', -6, 13 * s)
        for x in (18, 24): b.add('knife_rest', x, (x - 21) * .5, 90, over_road=True)
        b.add('barrel', 10, 3.2); b.add('barrel', 10, -3.2); b.add('pup', -20, 12, 90); b.add('pup', -24, 12, 90)
    return b.done(['road', 'junction' if kind != 'us' else 'roadblock', kind])


# supply stacks: item width, depth, columns, rows, height of a second layer (0 = none)
STACK = {'crates': (.95, 1.5, 4, 2, .83), 'crate': (1.2, 1.4, 4, 2, 1.01), 'barrel': (.72, .72, 6, 4, 0), 'ammo': (.9, .6, 5, 4, .33)}


def position(kind, seed):
    """small field positions, enemy on +Z; the weapon itself is added by the mission"""
    names = {'mortar': 'mortar position', 'at': 'anti-tank gun position at a hedge corner', 'mg': 'MG nest with wire', 'cp': 'command post in dugouts',
             'arty': 'field artillery battery, 4 pits', 'dump': 'supply dump under nets', 'ell': 'foxholes round a hedge corner', 'aid': 'forward dressing post'}
    b = E('WW2 Position - ' + names[kind], 'trench', seed)
    if kind == 'mortar':
        b.bocage(-32, 16, 32, 16)
        for x in (-20, 0, 20): gun_pit(b, x, 0)
        earth_shelter(b, -10, -20, 180); b.add('net_ammo', 14, -20); camp(b, -30, -28, 30, -12, 6, 8)
    elif kind == 'at':
        b.bocage(-34, 8, 26, 8, gaps=[(32, 37)]); b.bocage(28, 6, 28, -34)
        gun_pit(b, 1, 0)
        for x in (-26, -16, 14, 22): b.add('sb_round', x, 2, 0)
        b.add('net_s', -14, -16); camp(b, -30, -30, 24, -12, 5, 7)
    elif kind == 'mg':
        b.add('sb_round_hi', 0, 0, 0)
        for s in (-1, 1): b.add('sb_long', s * 7, 1.5, 0); b.add('sb_round', s * 15, -3, 0); b.add('bankS', s * 15, -7.4, 0)
        tape(b, -24, 20, 24, 20); tape(b, -24, 24, 24, 24, key='tape_low')
        b.add('ammo', 3, -7); b.add('crates', -3, -7); b.add('net_s', 0, -15); b.add('barrel', 7, -13); camp(b, -22, -26, 22, -10, 2, 8)
    elif kind == 'cp':
        earth_shelter(b, -17, 0, 180, 'shelter_l'); earth_shelter(b, 17, 0, 180); b.add('net_tent', 0, -20); b.add('pole', 0, 4)
        for x, z in ((-34, 14), (-12, 18), (12, 18), (34, 14), (-34, -22), (34, -22)): b.add('sb_round', x, z, 0)
        for x in (-9, 9): b.add('sb_long', x, 10, 0)
        camp(b, -30, -32, 30, 10, 9, 10); b.greens(-38, 26, 38, 26, ['hornbeam', 'hazel', 'lime'], 7, 1.5)
    elif kind == 'arty':
        for i, x in enumerate((-45, -15, 15, 45)): gun_pit(b, x, 4 if i in (1, 2) else -2)
        for x in (-30, 30): earth_shelter(b, x, -24, 180)
        b.add('net_ammo', 0, -26); b.add('net_s', -52, -26); b.add('net_s', 52, -26); camp(b, -56, -38, 56, -14, 10, 14)
        for x in (-58, 0, 58): b.add('sb_round', x, 18, 0)
    elif kind == 'dump':
        b.road('dirt', 3.5, (-40, 0), (40, 0))
        for x in (-28, 0, 28): b.add('net_ammo', x, 13); b.add('net_s', x, -12)
        # supplies stand in tight stacks, one kind per stack, on both sides of the track
        for x in range(-33, 34, 11):
            for s in (-1, 1):
                k = b.r.choice(['crates', 'barrel', 'crate', 'ammo']); w, d, nx, nz, h = STACK[k]
                for i in range(nx):
                    for n in range(nz):
                        for lay in range(2 if h else 1):
                            if lay and (i in (0, nx - 1) or b.r.random() < .25): continue
                            b.put(k, x + (i - (nx - 1) / 2) * w, s * (4.2 + n * d), 0, 0); b.items[-1]['y'] = lay * h
        b.greens(-38, 23, 38, 23, ['hornbeam', 'hazel', 'lime'], 6.5, 1); b.greens(-38, -23, 38, -23, ['hornbeam', 'hazel', 'elder'], 6.5, 1)
        for s in (-1, 1): b.add('sb_round', s * 38, 8, 0)
    elif kind == 'ell':
        b.bocage(-45, 0, 0, 0); b.bocage(4, -3, 4, -45)
        for i in range(3): b.add('sb_round', -39 + i * 11, -6, 0); b.add('bankS', -39 + i * 11, -10.4, 0)
        for i in range(3): b.add('sb_round', -2, -14 - i * 11, 90)
        b.add('sb_round_hi', -3, -5, 0); b.add('ammo', -14, -16); b.add('crates', -18, -20); b.add('net_s', -30, -26)
    else:
        b.road('dirt', 3.5, (-34, -14), (34, -14)); b.add('tent_big', -14, 4, 0); b.add('tent_med', 10, 4, 0); b.add('net_s', 26, 4)
        for i in range(4): b.add('pup', -24 + i * 6, 20, 0)
        b.bocage(-36, 28, 36, 28); b.add('trough', 4, -8); b.add('barrel', 18, -8); camp(b, -30, -10, 30, 24, 6, 5)
    return b.done(['position', kind])


def us_cemetery(seed):
    """temporary American cemetery: open field, long regular rows, no wall"""
    b = E('WW2 Temporary American cemetery', 'field', seed)
    b.road('dirt', 4, (-50, -34), (50, -34)); b.road('dirt', 3, (0, -34), (0, -24))
    for z in range(-18, 27, 5):
        for x in range(-40, 41, 2):
            if abs(x) > 3:
                b.put('cross', x, z, 0)
                b.items[-1]['y'] = -1.6  # sunk: only the bare cross shows, not the pedestal and plaque
    b.add('pole', 0, -10); b.add('tent_med', 38, -26, 0); b.add('crates', 28, -27)
    b.line(['fence4'], -46, -29, 46, -29, gaps=[(42, 50)]); b.bocage(-46, 33, 46, 33)
    return b.done(['cemetery', 'american'])


def orchard2(kind, seed):
    """cider orchards: large and gappy; with a pressing shed; old one gone wild"""
    names = {'large': 'large', 'press': 'cider press', 'wild': 'overgrown'}
    W, D = {'large': (56, 40), 'press': (34, 34), 'wild': (30, 26)}[kind]
    b = E('WW2 Cider orchard - ' + names[kind], 'field', seed)
    if kind == 'press':
        b.add('barn2', -18, -20, 0); b.add('shed', 6, -24, 0)
        for x in (-4, -1.5, 14, 16.5): b.add('barrel', x, -15)
        b.add('cart', 2, -13, 80); b.add('crates', -8, -12)
    if kind == 'large': b.add('haystack', W - 9, D - 9)
    for z in range(-D + (32 if kind == 'press' else 8), D - 6, 9):
        for x in range(-W + 7, W - 5, 9):
            if kind == 'large' and x > W - 18 and z > D - 18: continue
            if b.r.random() > (.3 if kind == 'wild' else .1): b.add('apple', x + b.r.uniform(-.8, .8), z + b.r.uniform(-.8, .8), b.r.uniform(0, 359))
    if kind == 'wild': camp(b, -W + 4, -D + 4, W - 11, D - 4, 0, 26)
    if kind == 'large': b.add('trough', 0, -D + 5, 0)
    b.bocage(-W, -D, W, -D, [(W - 3, W + 3)]); b.bocage(W, -D + 4, W, D - 4); b.bocage(W, D, -W, D); b.bocage(-W, D - 4, -W, -D + 4)
    return b.done(['orchard', 'bocage', kind])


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
           glider_field(1, 122), glider_field(2, 123), aid_post(), chateau(), water_place(1, 126), water_place(2, 127),
           village_cross(4, 128), village_cross(5, 129), village_row(4, 130), village_tee(131), village_green(132),
           *[farm(k, 133 + i) for i, k in enumerate(('court', 'long', 'ell', 'held'))],
           *[close(k, 140 + i) for i, k in enumerate(FIELDS)],
           *[track(k, 150 + i) for i, k in enumerate(('bend', 'walled', 'ditch', 'held', 'wood'))],
           *[fork(k, 156 + i) for i, k in enumerate(('wye', 'offset', 'us'))],
           *[position(k, 160 + i) for i, k in enumerate(('mortar', 'at', 'mg', 'cp', 'arty', 'dump', 'ell', 'aid'))],
           us_cemetery(170), *[orchard2(k, 171 + i) for i, k in enumerate(('large', 'press', 'wild'))],
           trench('WW2 Trench - squad loop', nets[6], ['loop']), trench('WW2 Trench - long line, 4 communication trenches', nets[7], ['loop']),
           trench('WW2 Trench - loop round a command post', nets[8], ['loop', 'command post'], lambda b: (b.add('net_tent', 0, 0), b.add('ammo', 7, -4), b.add('crates', -7, -4))),
           long_barns(174), back_lot(175), beach_belt(176), beach_breach(177),
           *[dunes(k, 178 + i) for i, k in enumerate(DUNES)], church_end(182), field_lane(183),
           lone_farm(184), country_cross(185), *[roadside(k, 186 + i) for i, k in enumerate(('cottage', 'gate', 'copse', 'meadow'))]]
    json.dump(out, open(OUT, 'w', encoding='utf8', newline='\n'), separators=(',', ':'))
    print(fh_houses.swap_file(OUT), 'houses swapped for their 1944 copy')
    idx = os.path.join(os.path.dirname(OUT), 'index.json')
    names = json.load(open(idx, encoding='utf8'))
    if os.path.basename(OUT) not in names:
        json.dump(names + [os.path.basename(OUT)], open(idx, 'w', encoding='utf8', newline='\n'))
    for o in out: print('%-52s %4d objects  %d x %d m' % (o['name'], len(o['items']), o['bounds'][2] - o['bounds'][0], o['bounds'][3] - o['bounds'][1]))


if __name__ == '__main__': main()

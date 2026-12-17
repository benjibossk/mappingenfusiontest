"""WW2 Normandy 1944 parcels for Reforger Mapper (public/parcels/ww2-normandy.json).

Free parcels (see public/parcels/README.md): metres, item 0 = main building at the origin, yaw 0,
street on the +Z side. Vanilla Arma Reforger prefabs only (GUIDs from the game catalogue).
Each layout has 2-3 variants picked by seed, so a map does not repeat the same farm.

Run: python scripts/ww2parcels/gen_json.py
"""
import json, math, os, random

P = {
    'farmhouse': '{CD370ECB385DE67A}Prefabs/Structures/Houses/Farm/FarmHouse_E_1L01/FarmHouse_E_1L01.et',
    'farmhouse_wood': '{18B2439FBF6CADFD}Prefabs/Structures/Houses/Farm/FarmHouse_E_1L01/FarmHouse_E_1L01_Wood.et',
    'farmhouse_green': '{87D032F62D9FF82F}Prefabs/Structures/Houses/Farm/FarmHouse_E_1L01/FarmHouse_E_1L01_Green.et',
    'barn_old': '{5943A8F87263D906}Prefabs/Structures/Agriculture/Barn/Barn_E_01/Barn_E_01_old.et',
    'barn2': '{F5A2DC0597B53E19}Prefabs/Structures/Agriculture/Barn/Barn_E_02/Barn_E_02.et',
    'shed': '{325991D9993FA95B}Prefabs/Structures/Houses/Village/HouseAddon_Shed_E_01/HouseAddon_Shed_E_01.et',
    'vill1': '{EDBC0E94793BA9F1}Prefabs/Structures/Houses/Village/House_Village_E_1I01/House_Village_E_1I01.et',
    'vill2': '{81E83A74C5FF26DF}Prefabs/Structures/Houses/Village/House_Village_E_1I02/House_Village_E_1I02.et',
    'town1': '{38A5F3E4578087AB}Prefabs/Structures/Houses/Town/House_Town_E_2I01/House_Town_E_2I01.et',
    'town2': '{54F1C704EB440885}Prefabs/Structures/Houses/Town/House_Town_E_2I02/House_Town_E_2I02.et',
    'town3': '{E7EC0E80F0645DFE}Prefabs/Structures/Houses/Town/House_Town_E_2I03/House_Town_E_2I03.et',
    'church': '{0FD764569422DBA7}Prefabs/Structures/Cultural/Churches/ChurchSmall_E_01/ChurchSmall_E_01.et',
    'well': '{52F1B4468BB8AE09}Prefabs/Structures/Infrastructure/Waterworks/Well_01/Well_01.et',
    'cart': '{A208248B503EF831}Prefabs/Props/Civilian/Cart_01.et',
    'wheel': '{FBC8A28A5C908D2F}Prefabs/Props/Agriculture/Cartwheel_01.et',
    'trough': '{57237781CE749464}Prefabs/Props/Agriculture/Farm/Trough_01.et',
    'haystack': '{6BEDCCDEE119AC7C}Prefabs/Props/Agriculture/Farm/HaystackSmall_01.et',
    'haypile': '{E537DCDB9B3F2278}Prefabs/Props/Agriculture/Farm/HayPile_01.et',
    'haybale': '{6A8D0F8B78685E0A}Prefabs/Props/Agriculture/Farm/HayBale_01.et',
    'woodpile': '{13FD3EC5D111AD6D}Prefabs/Props/Forest/WoodPile/WoodPile_01_A.et',
    'wall8': '{EEE23553967B32A8}Prefabs/Structures/Walls/Stone/StoneWall_01/StoneWall_01_8m.et',
    'wall4': '{20304FC74D23C37F}Prefabs/Structures/Walls/Stone/StoneWall_01/StoneWall_01_4m_A.et',
    'fence8': '{422C2BC6C73E34D2}Prefabs/Structures/Walls/Wooden/WoodenFenceOld_01/WoodenFenceOld_01_8m.et',
    'fence4': '{A3B70E75E3769FB4}Prefabs/Structures/Walls/Wooden/WoodenFenceOld_01/WoodenFenceOld_01_4m.et',
    'apple': '{1C6F9AD2669C17F9}Prefabs/Vegetation/Tree/t_malus_domestica/t_malus_domestica_2s.et',
    'poplar': '{63DC62906A5917F3}Prefabs/Vegetation/Tree/t_populus_nigra/t_populus_nigra_3s.et',
    'hornbeam': '{F89B942712FD22D6}Prefabs/Vegetation/Tree/t_carpinus_betulus/t_carpinus_betulus_2s.et',
    'hazel': '{C98A6C1C2372354E}Prefabs/Vegetation/Bush/b_corylus_avellana_1.et',
    'elder': '{D6EC31A48403A52A}Prefabs/Vegetation/Bush/b_sambucus_nigra_1.et',
}


def check_paths():
    """every prefab must exist in the game catalogue (no invented GUIDs)"""
    here = os.path.dirname(os.path.abspath(__file__))
    cat = json.load(open(os.path.join(here, '..', '..', 'library', 'prefabs-catalogue.json'), encoding='utf-8'))['prefabs']
    guids = {r.get('g', '').upper() for r in cat}
    for k, v in P.items():
        if v[1:17].upper() not in guids:
            print('WARN not in catalogue:', k, v)


class B:
    def __init__(self, name, cat, seed):
        self.name, self.cat, self.r, self.items = name, cat, random.Random(seed), []

    def put(self, key, x, z, yaw=0.0, jitter=0.0):
        r = self.r
        if jitter:
            x += r.uniform(-jitter, jitter); z += r.uniform(-jitter, jitter)
        self.items.append({'p': P[key], 'x': round(x, 2), 'z': round(z, 2), 'y': 0, 'yaw': round(yaw) % 360, 'pitch': 0, 'roll': 0})

    def wall(self, key, x0, z0, x1, z1, gaps=()):
        """straight wall from (x0,z0) to (x1,z1) in 8 m (then 4 m) pieces; gaps = [(from_m, to_m)] left open"""
        L = math.hypot(x1 - x0, z1 - z0)
        ux, uz = (x1 - x0) / L, (z1 - z0) / L
        # local +X = (cos yaw, -sin yaw) -> yaw = atan2(-uz, ux)
        yaw = math.degrees(math.atan2(-uz, ux))
        seg = 8.0 if key in ('wall8', 'fence8') else 4.0
        small = 'wall4' if key == 'wall8' else 'fence4'
        t = 0.0
        while t < L - 1.0:
            step = seg if t + seg <= L + 0.5 else 4.0
            k = key if step == seg else small
            if not any(a - 0.5 < t + step / 2 < b + 0.5 for a, b in gaps):
                self.put(k, x0 + ux * t, z0 + uz * t, yaw)
            t += step

    def orchard(self, x0, z0, x1, z1, gap=9.0, miss=0.15):
        z = z0
        row = 0
        while z <= z1:
            x = x0 + (gap / 2 if row % 2 else 0)
            while x <= x1:
                if self.r.random() > miss:
                    self.put('apple', x, z, self.r.uniform(0, 360), jitter=1.2)
                x += gap
            z += gap; row += 1

    def hedge(self, x0, z0, x1, z1, step=4.0):
        L = math.hypot(x1 - x0, z1 - z0); n = max(1, int(L / step))
        for i in range(n + 1):
            t = i / n
            k = self.r.choice(['hazel', 'hazel', 'elder']) if self.r.random() > 0.12 else 'hornbeam'
            self.put(k, x0 + (x1 - x0) * t, z0 + (z1 - z0) * t, self.r.uniform(0, 360), jitter=0.6)

    def done(self, tags):
        xs = [i['x'] for i in self.items]; zs = [i['z'] for i in self.items]
        return {'name': self.name, 'anchor': self.items[0]['p'], 'cat': self.cat, 'free': True, 'source': 'library',
                'bounds': [round(min(xs) - 2, 1), round(min(zs) - 2, 1), round(max(xs) + 2, 1), round(max(zs) + 2, 1)],
                'tags': tags, 'items': self.items}


# farmhouse footprint: x -10.3..5.9, z -9.5..11.7 (front on +Z)

def farm_courtyard(v):
    """Normandy 'cour masure': farmhouse on the lane, closed courtyard behind it with barn, cart shed,
    well and hay; walled on the lane side, apple orchard behind, hedge bank round the back"""
    b = B(f'WW2 Farm courtyard {v + 1}', 'farm', 1000 + v)
    b.put(['farmhouse', 'farmhouse_wood', 'farmhouse_green'][v], 0, 0)
    # big barn across the back of the yard, small barn on the side
    b.put('barn_old', -2 + v * 2, -30, 180 if v == 1 else 0)
    b.put('barn2', -24, -16 + v * 3, 90)
    b.put('shed', 13, -14, 0 if v != 2 else 180)
    b.put('well', -3 + v, -15)
    b.put('trough', 1 + v, -12.5, 90)
    b.put('haystack', 12, -26 + v * 2, b.r.uniform(0, 360))
    if v != 1: b.put('haystack', 15, -31, b.r.uniform(0, 360))
    b.put('haypile', -14, -27, b.r.uniform(0, 360))
    b.put('cart', 7.5, -20, 30 + v * 40)
    b.put('wheel', 9.5, -21.5, 80)
    b.put('woodpile', -14, -6, 90)
    # yard wall: lane side (+Z) with a gate in front of the yard, west and east sides
    b.wall('wall8', -32, 15, -12, 15)
    b.wall('wall8', 8, 15, 20, 15, gaps=[(0, 4)] if v == 2 else ())
    b.wall('wall8', -32, 15, -32, -40, gaps=[(20, 28)])
    b.wall('wall8', 20, -40, 20, 15)
    # orchard behind the yard and a hedge bank at the back
    b.orchard(-30, -70, 18, -46)
    b.hedge(-34, -76, 22, -76)
    if v == 0:
        b.put('poplar', -36, 18, 0); b.put('poplar', 23, 18, 0)
    return b.done(['ww2', 'normandy', 'farm', 'courtyard'])


def farm_small(v):
    """small farm: farmhouse, one barn at right angle, fenced pasture with orchard trees"""
    b = B(f'WW2 Farm small {v + 1}', 'farm', 2000 + v)
    b.put(['farmhouse', 'farmhouse_wood', 'farmhouse'][v], 0, 0)
    side = 1 if v != 1 else -1
    b.put('barn2', side * 18, -6, 90 * side)
    b.put('shed', -side * 15, -2, 0)
    b.put('well', 6 * side, -14)
    b.put('haystack', side * 22, -20, b.r.uniform(0, 360))
    b.put('woodpile', -side * 13, -10, 0)
    if v == 2: b.put('cart', side * 10, -16, 120)
    b.wall('fence8', -26, -22, 30, -22, gaps=[(24, 28)])
    b.wall('fence8', -26, -22, -26, -50)
    b.wall('fence8', 30, -50, 30, -22)
    b.wall('fence8', -26, -50, 30, -50)
    b.orchard(-20, -45, 24, -28, gap=10, miss=0.3)
    return b.done(['ww2', 'normandy', 'farm'])


def town_house(v, key, cat, depth):
    """bourg house on the street: front on +Z, walled garden behind with a shed and a fruit tree"""
    b = B(f'WW2 Town house {cat} {v + 1}', cat, 3000 + v * 7 + len(key))
    b.put(key, 0, 0)
    back = -depth - 1
    b.wall('wall4', -7, back - 12, 7, back - 12)
    b.wall('wall4', -7, back, -7, back - 12)
    b.wall('wall4', 7, back - 12, 7, back)
    if v != 1:
        b.put('apple', b.r.uniform(-3, 3), back - 7, b.r.uniform(0, 360))
    b.put('woodpile', 5, back - 3, 90)
    return b.done(['ww2', 'normandy', 'town'])


def church_square(v):
    """village church on its walled churchyard, square in front (+Z) with a well and lime-like trees"""
    b = B(f'WW2 Church square {v + 1}', 'civic', 4000 + v)
    b.put('church', 0, 0)
    b.wall('wall8', -16, 16, -4, 16)
    b.wall('wall8', 4, 16, 16, 16)
    b.wall('wall8', -16, -20, -16, 16)
    b.wall('wall8', 16, 16, 16, -20)
    b.wall('wall8', 16, -20, -16, -20)
    b.put('well', 8 if v else -8, 24)
    for x in (-14, 14):
        b.put('hornbeam' if v else 'poplar', x, 28, b.r.uniform(0, 360))
    return b.done(['ww2', 'normandy', 'civic', 'church'])


def main():
    check_paths()
    out = []
    out += [farm_courtyard(v) for v in range(3)]
    out += [farm_small(v) for v in range(3)]
    out += [town_house(v, k, 'houseS', 6.1) for v, k in enumerate(['vill1', 'vill1'])]
    out += [town_house(v, k, 'houseM', 11.3) for v, k in enumerate(['vill2', 'vill2'])]
    out += [town_house(v, k, 'houseL', d) for v, (k, d) in enumerate([('town1', 8.7), ('town2', 6.7), ('town3', 6.2)])]
    out += [church_square(v) for v in range(2)]
    here = os.path.dirname(os.path.abspath(__file__))
    dst = os.path.join(here, '..', '..', 'public', 'parcels')
    json.dump(out, open(os.path.join(dst, 'ww2-normandy.json'), 'w', encoding='utf-8'), indent=1)
    idx = os.path.join(dst, 'index.json')
    names = json.load(open(idx, encoding='utf-8'))
    if 'ww2-normandy.json' not in names:
        names.append('ww2-normandy.json')
        json.dump(names, open(idx, 'w', encoding='utf-8'))
    print(len(out), 'parcels,', sum(len(p['items']) for p in out), 'items')


if __name__ == '__main__':
    main()

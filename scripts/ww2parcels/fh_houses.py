"""1944 copies of the vanilla houses that carry a TV aerial: same house, furniture without post-war items.

Vanilla stays untouched: each copy keeps the vanilla parent (_Base) and points to its own FH_ furniture prefab.
usage: python -E -B fh_houses.py <folder with the extracted vanilla files> <addon folder> [more addon folders]
"""
import hashlib, os, re, sys

DST = 'Prefabs/Structures/Houses/Normandy1944/'
HOUSES = {  # vanilla resource -> its furniture resource
    '{6A4927BB36DFC030}Prefabs/Structures/Houses/Village/House_Village_E_1I08/House_Village_E_1I08t_white.et': '{8E3FEEDED2D8D741}Prefabs/Structures/Houses/Village/House_Village_E_1I08/Furniture/House_Village_E_1I08_furniture_01.et',
    '{54F1C704EB440885}Prefabs/Structures/Houses/Town/House_Town_E_2I02/House_Town_E_2I02.et': '{D81A03126A4E3067}Prefabs/Structures/Houses/Town/House_Town_E_2I02/Furniture/House_Town_E_2I02_furniture_01.et',
    '{E7EC0E80F0645DFE}Prefabs/Structures/Houses/Town/House_Town_E_2I03/House_Town_E_2I03.et': '{4B6956651BC34AF9}Prefabs/Structures/Houses/Town/House_Town_E_2I03/Furniture/House_Town_E_2I03_furniture_01.et',
    '{EDBC0E94793BA9F1}Prefabs/Structures/Houses/Village/House_Village_E_1I01/House_Village_E_1I01.et': '{B2395C1124F5F755}Prefabs/Structures/Houses/Village/House_Village_E_1I01/Furniture/House_Village_E_1I01_furniture_01.et',
    '{DE43119351D125AC}Prefabs/Structures/Houses/Village/House_Village_E_1L02/House_Village_E_1L02t.et': '{B685BC96054374AE}Prefabs/Structures/Houses/Village/House_Village_E_1L02/Furniture/House_Village_E_1L02_furniture_01.et',
    '{5CADC96916FF1CC4}Prefabs/Structures/Houses/Villa/Villa_E_2I01/Villa_E_2I01.et': '{1A0CAD7682207D3A}Prefabs/Structures/Houses/Villa/Villa_E_2I01/Furniture/Villa_E_2I01_furniture_01.et',
}
MODERN = re.compile(r'TvAntenna|TVSet|Fridge|WashingMachine|RadioSmall|LawnMower|LampFluorescent|Heater_01_orange')
META = '''MetaFileClass {
 Name "%s"
 Configurations {
  EntityTemplateResourceClass PC {
  }
  EntityTemplateResourceClass XBOX_ONE : PC {
  }
  EntityTemplateResourceClass XBOX_SERIES : PC {
  }
  EntityTemplateResourceClass PS4 : PC {
  }
  EntityTemplateResourceClass PS5 : PC {
  }
  EntityTemplateResourceClass HEADLESS : PC {
  }
 }
}
'''


def fh(res):
    """FH_ resource name of a vanilla resource, with a GUID that never changes"""
    path = DST + 'FH_' + res.split('/')[-1]
    return '{%s}%s' % (hashlib.sha256(path.encode()).hexdigest()[:16].upper(), path)


SWAP = {h: fh(h) for h in HOUSES}


def swap_file(path):
    """vanilla houses -> 1944 copies in a parcel file; returns how many"""
    s = open(path, encoding='utf-8').read(); n = 0
    for a, b in SWAP.items(): n += s.count(a); s = s.replace(a, b)
    open(path, 'w', encoding='utf-8', newline='\n').write(s)
    return n


def strip_modern(text):
    """drop the direct children that name a modern item, whole { } block"""
    out, gone, lines, i = [], [], text.replace('\r\n', '\n').split('\n'), 0
    while i < len(lines):
        if re.match(r'  (\$grp )?\w+ .*: "\{', lines[i]) and MODERN.search(lines[i]):
            gone.append(lines[i].split('/')[-1].split('.et')[0]); depth = 0
            while True:
                depth += lines[i].count('{') - lines[i].count('}'); i += 1   # the GUID braces cancel out
                if depth <= 0: break
        else: out.append(lines[i]); i += 1
    return '\n'.join(out), gone


def main():
    src, dst = sys.argv[1], sys.argv[2:]
    for house, furn in HOUSES.items():
        h = open(os.path.join(src, house[18:]), encoding='utf-8').read()
        f, gone = strip_modern(open(os.path.join(src, furn[18:]), encoding='utf-8').read())
        assert h.count(furn) == 1 and f.count('{') == f.count('}') and not MODERN.search(f), house
        for res, text in ((furn, f), (house, h.replace(furn, fh(furn)))):
            for d in dst:
                p = os.path.join(d, fh(res)[18:]); os.makedirs(os.path.dirname(p), exist_ok=True)
                open(p, 'w', encoding='utf-8', newline='\n').write(text)
                open(p + '.meta', 'w', encoding='utf-8', newline='\n').write(META % fh(res))
        print(fh(house), '- removed', ', '.join(gone))


if __name__ == '__main__': main()

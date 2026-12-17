import os, json, random, secrets, math
OUT = r"C:/Users/benbo/Documents/My Games/ArmaReforgerWorkbench/addons/Mapgenerator/Prefabs/Compositions/WW2Parcels"
os.makedirs(OUT + "/_review", exist_ok=True)
T="Tree"; B="SCR_DestructibleBuildingEntity"; D="SCR_DestructibleEntity"; S="StaticModelEntity"; G="GenericEntity"
P = {
 "apple":(T,"{1C6F9AD2669C17F9}Prefabs/Vegetation/Tree/t_malus_domestica/t_malus_domestica_2s.et"),
 "horn2":(T,"{F89B942712FD22D6}Prefabs/Vegetation/Tree/t_carpinus_betulus/t_carpinus_betulus_2s.et"),
 "horn3":(T,"{8F91FCAFE65FCDA6}Prefabs/Vegetation/Tree/t_carpinus_betulus/t_carpinus_betulus_3s.et"),
 "alder":(T,"{87BE91E8E84DA493}Prefabs/Vegetation/Tree/t_alnus_glutinosa/t_alnus_glutinosa_2s.et"),
 "poplar":(T,"{63DC62906A5917F3}Prefabs/Vegetation/Tree/t_populus_nigra/t_populus_nigra_3s.et"),
 "hazel":(T,"{C98A6C1C2372354E}Prefabs/Vegetation/Bush/b_corylus_avellana_1.et"),
 "hazel2":(T,"{A5DE58FC9FB6BA60}Prefabs/Vegetation/Bush/b_corylus_avellana_2.et"),
 "rose":(T,"{AED5759B653DF6D0}Prefabs/Vegetation/Bush/b_rosa_canina_1s.et"),
 "elder":(T,"{D6EC31A48403A52A}Prefabs/Vegetation/Bush/b_sambucus_nigra_1.et"),
 "willow":(T,"{BA785041AC632123}Prefabs/Vegetation/Bush/b_salix_cinerea_1.et"),
 "reed":(T,"{09E03E65489EEC39}Prefabs/Vegetation/Bush/b_phragmites_australis_1.et"),
 "reed2":(T,"{938E2F2C01769971}Prefabs/Vegetation/Bush/b_phragmites_australis_1b.et"),
 "bank":(S,"{55A3DA68E58453A1}Prefabs/Structures/Military/Fortifications/DirtCover_01/DirtCover_01_long_v2.et"),
 "bank1":(S,"{39F7EE885940DC8F}Prefabs/Structures/Military/Fortifications/DirtCover_01/DirtCover_01_long_v1.et"),
 "dirtS":(S,"{C1576E5555582214}Prefabs/Structures/Military/Fortifications/DirtCover_01/DirtCover_01_short.et"),
 "fence4":(D,"{A3B70E75E3769FB4}Prefabs/Structures/Walls/Wooden/WoodenFenceOld_01/WoodenFenceOld_01_4m.et"),
 "wall8":(D,"{EEE23553967B32A8}Prefabs/Structures/Walls/Stone/StoneWall_01/StoneWall_01_8m.et"),
 "wall4":(D,"{20304FC74D23C37F}Prefabs/Structures/Walls/Stone/StoneWall_01/StoneWall_01_4m_A.et"),
 "wall3_8":(D,"{42BA975ABE8D6175}Prefabs/Structures/Walls/Stone/StoneWall_03/StoneWall_03_8m_A.et"),
 "ret8":(B,"{E8C4D8095BADC7E4}Prefabs/Structures/Walls/Stone/StoneRetainingWall_01/StoneRetainingWall_01_8m.et"),
 "house":(B,"{EDBC0E94793BA9F1}Prefabs/Structures/Houses/Village/House_Village_E_1I01/House_Village_E_1I01.et"),
 "house2":(B,"{81E83A74C5FF26DF}Prefabs/Structures/Houses/Village/House_Village_E_1I02/House_Village_E_1I02.et"),
 "barn":(B,"{5943A8F87263D906}Prefabs/Structures/Agriculture/Barn/Barn_E_01/Barn_E_01_old.et"),
 "barn2":(B,"{F5A2DC0597B53E19}Prefabs/Structures/Agriculture/Barn/Barn_E_02/Barn_E_02.et"),
 "shed":(B,"{325991D9993FA95B}Prefabs/Structures/Houses/Village/HouseAddon_Shed_E_01/HouseAddon_Shed_E_01.et"),
 "church":(B,"{0FD764569422DBA7}Prefabs/Structures/Cultural/Churches/ChurchSmall_E_01/ChurchSmall_E_01.et"),
 "town1":(B,"{38A5F3E4578087AB}Prefabs/Structures/Houses/Town/House_Town_E_2I01/House_Town_E_2I01.et"),
 "town2":(B,"{54F1C704EB440885}Prefabs/Structures/Houses/Town/House_Town_E_2I02/House_Town_E_2I02.et"),
 "town3":(B,"{E7EC0E80F0645DFE}Prefabs/Structures/Houses/Town/House_Town_E_2I03/House_Town_E_2I03.et"),
 "hay":(S,"{6BEDCCDEE119AC7C}Prefabs/Props/Agriculture/Farm/HaystackSmall_01.et"),
 "bunker":(B,"{A2726797F70F52D8}Prefabs/Structures/Military/Bunkers/Bunker_01/Bunker_01_1fp_Camo.et"),
 "bunker3":(B,"{501A020C34E2FB63}Prefabs/Structures/Military/Bunkers/Bunker_01/Bunker_01_3fp_Camo.et"),
 "tr":(S,"{918E6FC14B162369}Prefabs/Structures/Military/Fortifications/Trenches/TrenchOld_01/TrenchOld_01_6m_wood.et"),
 "trb":(S,"{56DC80CF8932FC9A}Prefabs/Structures/Military/Fortifications/Trenches/TrenchOld_01/TrenchOld_01_6m_bare.et"),
 "tre":(S,"{349214338129EA51}Prefabs/Structures/Military/Fortifications/Trenches/TrenchOld_01/TrenchOld_01_6m_wood_end.et"),
 "trc":(S,"{4D03C04D2DAA9A62}Prefabs/Structures/Military/Fortifications/Trenches/TrenchOld_01/TrenchOld_01_6m_corner_30.et"),
 "wire":(S,"{18822FB3F0D2ED00}Prefabs/Structures/Walls/BarbedWire/BarbedTape_01/BarbedTape_01_Long.et"),
 "wire3":(S,"{93E06E731212BD96}Prefabs/Structures/Walls/BarbedWire/BarbedTape_01/BarbedTape_01_Triple.et"),
 "hedgehog":(S,"{AE28D47CF26E91EA}Prefabs/Props/Military/Fortification/CzechHedgehog_01_rusty.et"),
 "sbRound":(G,"{B31A14BC1A0E7776}Prefabs/Props/Military/Sandbags/Sandbag_01_round_burlap.et"),
 "sbRoundH":(G,"{7AF4B627D5C90235}Prefabs/Props/Military/Sandbags/Sandbag_01_round_high_burlap.et"),
 "sbLong":(G,"{21D83950DF36F250}Prefabs/Props/Military/Sandbags/Sandbag_01_long_burlap.et"),
 "sbBunker":(G,"{5821AF9613353C80}Prefabs/Props/Military/Sandbags/Sandbag_01_bunker_burlap_camonet.et"),
}
rnd = random.Random(1944)
def hid(): return secrets.token_hex(8).upper()
def E(k,x,z,yaw=0.0,y=0.0): return (k,x,y,z,yaw)
def line(k,x0,z0,x1,z1,step,yaw_off=0,jit=0.0):
    out=[]; L=math.hypot(x1-x0,z1-z0); n=max(1,int(L//step)); yaw=math.degrees(math.atan2(x1-x0,z1-z0))
    for i in range(n):
        t=(i+0.5)/n; out.append(E(k,x0+(x1-x0)*t+rnd.uniform(-jit,jit),z0+(z1-z0)*t+rnd.uniform(-jit,jit),yaw+yaw_off))
    return out
def hedge(x0,z0,x1,z1,gaps=()):
    # earth bank + hedge (hazel/rose/elder) + standard trees (hornbeam/alder) every ~9 m
    out=[]; L=math.hypot(x1-x0,z1-z0); yaw=math.degrees(math.atan2(x1-x0,z1-z0))
    s=0.0
    while s<L:
        t=s/L; x=x0+(x1-x0)*t; z=z0+(z1-z0)*t
        if not any(abs(s-g)<3 for g in gaps):
            out.append(E(rnd.choice(["bank","bank1"]),x,z,yaw+90))
            out.append(E(rnd.choice(["hazel","hazel2","rose","elder","hazel"]),x+rnd.uniform(-.5,.5),z+rnd.uniform(-.5,.5),rnd.uniform(0,360),0.4))
            if int(s)%9<3: out.append(E(rnd.choice(["horn2","horn3","alder","horn3"]),x,z,rnd.uniform(0,360),0.4))
        s+=3.0
    for g in gaps:
        t=g/L; out.append(E("fence4",x0+(x1-x0)*t,z0+(z1-z0)*t,yaw+90))
    return out
def rect_hedge(w,d,gates):
    hw,hd=w/2,d/2; o=[]
    o+=hedge(-hw,hd,hw,hd,gates.get("N",()))
    o+=hedge(hw,hd,hw,-hd,gates.get("E",()))
    o+=hedge(hw,-hd,-hw,-hd,gates.get("S",()))
    o+=hedge(-hw,-hd,-hw,hd,gates.get("W",()))
    return o
def grid(k,x0,z0,x1,z1,step,jit=1.0):
    o=[]; x=x0
    while x<=x1:
        z=z0
        while z<=z1: o.append(E(k,x+rnd.uniform(-jit,jit),z+rnd.uniform(-jit,jit),rnd.uniform(0,360))); z+=step
        x+=step
    return o
def ring(k,cx,cz,r,n,yaw_off=0):
    return [E(k,cx+r*math.sin(2*math.pi*i/n),cz+r*math.cos(2*math.pi*i/n),math.degrees(2*math.pi*i/n)+yaw_off) for i in range(n)]

parcels=[]
def add(name,typ,w,d,tags,src,ents,notes=""):
    parcels.append(dict(name=name,type=typ,w=w,d=d,tags=tags,sources=src,ents=ents,notes=notes))

SRC_BOC=["https://www.pritzkermilitary.org/node/552","https://www.pritzkermilitary.org/node/550","https://commons.wikimedia.org/wiki/File:Bocage_Country.jpg","https://digitalcollections.museumofflight.org/items/show/47882"]
SRC_FARM=["https://www.dday-overlord.com/en/battle-of-normandy/tactics/hedgerow-warfare","https://www.iwm.org.uk/history/second-world-war/d-day/what-happened-after-d-day"]
SRC_SME=["https://www.army.mil/article/276909","https://www.hmdb.org/m.asp?m=290089","https://www.dday-overlord.com/?p=254231"]
SRC_UTAH=["https://ibiblio.org/hyperwar/OnlineLibrary/photos/images/s200000/s275829c.htm","https://www.dday-overlord.com/?p=207566","https://ncap.org.uk/frame/24-1-6-10-404"]
SRC_OBST=["https://relecture.patrimoine.bzh/illustration/pdf/1d52a4f3-a0c5-493f-b3f1-8590c17442ba/ivr5320042904045nuca.pdf","https://www.history.navy.mil/research/library/online-reading-room/title-list-alphabetically/d/d-day-the-normandy-invasion-combat-demolition-units.html"]
SRC_WALL=["https://www.history.navy.mil/our-collections/art/exhibits/conflicts-and-operations/wwii/the-invasion-of-normandy/d-day-6-june-1944/the-sea-wall-at-the-eastern-american-beach-utah-beach.html","https://www.worldhistory.org/image/19035/breaching-the-sea-wall-utah-beach/"]
SRC_MARSH=["https://ncap.org.uk/frame/1-1-2-10-178?pos=182","https://ibiblio.org/hyperwar/OnlineLibrary/photos/images/g250000/g252693c.htm"]

# 1 bocage pasture
add("FH_Bocage_Pasture_80x60","bocage_field",80,60,["bocage","pasture","hedgerow"],SRC_BOC,
    rect_hedge(80,60,{"N":(40,),"S":(20,)}),"Gate gaps N (x=0) and S (x=+20); field interior empty for pasture.")
# 2 bocage orchard
add("FH_Bocage_Orchard_60x50","bocage_orchard",60,50,["bocage","orchard","apple","hedgerow"],SRC_BOC+SRC_FARM,
    rect_hedge(60,50,{"N":(30,)})+grid("apple",-24,-19,24,19,8,1.2),"Norman cider-apple orchard (pommeraie) inside a hedgerow; gate N.")
# 3 bocage small field
add("FH_Bocage_SmallField_50x40","bocage_field",50,40,["bocage","pasture","hedgerow","small"],SRC_BOC,
    rect_hedge(50,40,{"E":(20,),"W":(10,)}),"Small enclosed field, gates E and W.")
# 4 sunken lane
lane=hedge(-50,4,50,4,(50,))+hedge(-50,-4,50,-4)
add("FH_Bocage_SunkenLane_100x12","bocage_lane",100,12,["bocage","lane","road_edge"],SRC_BOC,lane,"Two hedgebanks 8 m apart flanking a lane along X; road itself placed by the generator.")
# 5 farm courtyard
farm=[E("house",0,14,180),E("barn",-18,-6,90),E("barn2",18,-4,-90),E("shed",10,14,180),E("hay",-8,-16,30),E("hay",-4,-18,70)]
farm+=line("wall8",-28,24,-4,24,8,90)+line("wall8",4,24,28,24,8,90)  # road side wall with gate gap
farm+=line("wall8",28,24,28,-24,8,90)+line("wall8",-28,-24,-28,24,8,90)
farm+=line("wall8",-28,-24,28,-24,8,90)
farm+=grid("apple",-22,-36,22,-30,7,1.0)
add("FH_Farm_Courtyard_60x76","farm",60,76,["farm","courtyard","stone","orchard"],SRC_FARM,farm,"Cour fermee: logis facing N road, two barns, stone wall with 8 m gate N, apple orchard south of the wall.")
# 6 small farm
sf=[E("house2",-6,6,180),E("barn",10,-4,-90),E("shed",-14,-8,90),E("hay",0,-12,10)]
sf+=hedge(-20,-18,20,-18)+hedge(20,-18,20,16,(17,))+hedge(-20,16,-20,-18)
sf+=line("wall4",-20,16,-4,16,4,90)+line("wall4",4,16,20,16,4,90)
add("FH_Farm_Small_40x36","farm",40,36,["farm","small","hedgerow","stone"],SRC_FARM,sf,"Small holding: house, barn, shed, hedge on 3 sides, low stone wall + gate on road side (N).")
# 7 SME church square
sq=[E("church",0,0,0)]
for i,x in enumerate(range(-30,31,15)):
    sq.append(E(["town1","town2","town3"][i%3],x,36,180)); sq.append(E(["town2","town3","town1"][i%3],x,-36,0))
for z in (-15,15): sq.append(E("town1",-36,z,90)); sq.append(E("town3",36,z,-90))
sq+=line("horn3",-24,22,24,22,8)+line("horn3",-24,-22,24,-22,8)+line("horn3",-22,-14,-22,14,9)+line("horn3",22,-14,22,14,9)
sq+=line("wall4",-10,12,10,12,4,90)
add("FH_SME_ChurchSquare_84x84","village_square",84,84,["sainte_mere_eglise","church","square","town"],SRC_SME,sq,"Church at centre, tree-lined square (period photos show large trees around the place), 2-storey stone houses facing in. Hornbeam stands in for lime/elm.")
# 8 SME street
st=[]
for i,x in enumerate(range(-24,25,12)):
    st.append(E(["town1","town2","town3","town2","town1"][i],x,10,180)); st.append(E(["town3","town1","town2","town3","town2"][i],x,-10,0))
add("FH_SME_Street_60x30","village_street",60,30,["sainte_mere_eglise","street","town"],SRC_SME,st,"Continuous frontage both sides of a street along X (12 m road corridor). Rue du Cap de Laine type.")
# 9 village edge
ve=[E("house",-10,6,180),E("house2",8,6,180),E("shed",-10,-6,0)]+line("wall3_8",-24,-2,24,-2,8,90)+grid("apple",-18,-16,18,-12,9)
add("FH_Village_Edge_50x36","village_edge",50,36,["village","houses","orchard"],SRC_SME+SRC_FARM,ve,"Two village houses on road (N), low stone wall, garden orchard behind.")
# 10 WN strongpoint
wn=[E("bunker",0,6,180),E("bunker3",-18,2,180)]
wn+=[E("tr",x,-4,90) for x in (-15,-9,-3,3,9)]+[E("tre",15,-4,90),E("tre",-21,-4,-90)]
wn+=[E("sbRoundH",18,6,180),E("sbRoundH",-26,8,180),E("sbBunker",10,10,180)]
wn+=line("wire3",-30,18,30,18,10,90)+line("wire",-30,-14,30,-14,10,90)
add("FH_Utah_WN_Strongpoint_60x36","utah_strongpoint",60,36,["utah","WN5","bunker","trench","mg_nest","barbed_wire"],SRC_UTAH,wn,"+Z faces the sea. Two casemates (vanilla Bunker_01 camo as stand-in for R-type casemates/Tobruks), connecting trench, MG nests, wire belts sea-side and land-side.")
# 11 seawall
sw=line("ret8",-32,0,32,0,8,90)+line("wire",-30,-4,30,-4,10,90)
sw+=[E(rnd.choice(["reed","reed2","rose"]),rnd.uniform(-30,30),rnd.uniform(-12,-6),rnd.uniform(0,360)) for _ in range(18)]
add("FH_Utah_Seawall_Dunes_64x24","utah_seawall",64,24,["utah","seawall","dunes","barbed_wire"],SRC_WALL,sw,"+Z = sea. Low masonry seawall (retaining wall) with wire on top/behind, dune grass behind (reed stand-in).")
# 12 beach obstacles
ob=[]
for row,z in enumerate((-12,0,12)):
    for x in range(-36,37,8): ob.append(E("hedgehog",x+(4 if row%2 else 0),z,rnd.uniform(0,90)))
add("FH_Utah_BeachObstacles_80x30","utah_obstacles",80,30,["utah","beach","obstacles","hedgehog"],SRC_OBST,ob,"Three staggered rows of Czech hedgehogs, 8 m spacing. Belgian gates (Element C) and Rommel asparagus/log ramps: no vanilla or allowed WW2 prefab exists.")
# 13 marsh causeway
ms=[]
for side in (-1,1):
    ms+=line("alder",side*6,-28,side*6,28,7,jit=1)
    ms+=[E(rnd.choice(["reed","reed2","reed","willow"]),side*rnd.uniform(8,28),rnd.uniform(-28,28),rnd.uniform(0,360)) for _ in range(40)]
add("FH_Utah_MarshCauseway_60x60","marsh_causeway",60,60,["utah","marsh","flooded","causeway"],SRC_MARSH,ms,"Causeway along Z (road 8 m by generator); alder lines on the embankment, reeds/willow on the flooded meadow. Water level must come from terrain/generator.")
# 14 German trench line
gt=[E("trc",-15,0,90),E("tr",-9,2,90),E("trb",-3,2,90),E("tr",3,2,90),E("trc",9,0,90),E("tre",15,-1,90),E("tre",-21,0,-90)]
gt+=[E("sbRound",-6,6,180),E("sbRound",8,6,180)]+line("wire",-24,10,24,10,10,90)
add("FH_GER_TrenchLine_50x22","ger_trench",50,22,["german","trench","barbed_wire","field_position"],["https://www.iwm.org.uk/collections/item/object/205359839"],gt,"+Z = enemy side. Zigzag trench, two sandbag fire positions, wire belt in front.")
# 15 AT gun pit
at=ring("sbLong",0,0,5,8,90)+[E("dirtS",0,7,180),E("dirtS",-5,5,135),E("dirtS",5,5,-135)]
add("FH_GER_ATGunPit_14x14","ger_at_pit",14,14,["german","at_gun","pak","emplacement"],["https://www.iwm.org.uk/collections/item/object/205359839"],at,"Open circular sandbag pit (5 m radius) for a PaK 40; gun is not part of the parcel.")
# 16 mortar pit + foxholes
mp=[E("sbRound",0,0,0),E("sbRound",0,0,180),E("sbRoundH",-8,4,180),E("sbRoundH",8,4,180),E("sbRound",-14,-2,200),E("sbRound",14,-2,160)]
add("FH_GER_MortarFoxholes_32x12","ger_mortar",32,12,["german","mortar","foxhole"],["https://www.iwm.org.uk/collections/item/object/205359839"],mp,"Central mortar pit (closed round sandbag ring) with four 1-2 man foxholes in an arc.")

man=[]
def fmt(v): return ("%.3f"%v).rstrip("0").rstrip(".") if v!=0 else "0"
for p in parcels:
    lines=['GenericEntity {',' ID "%s"'%hid(),' components {','  Hierarchy "{%s}" {'%hid(),'   Enabled 1','  }',' }',' coords 0 0 0',' {']
    for k,x,y,z,yaw in p["ents"]:
        cls,path=P[k]
        yaw=((yaw+180)%360)-180
        # prefabs that already carry a Hierarchy component (buildings, sandbag bunker) must not get a second one:
        # Workbench refuses the entity ("component Hierarchy cannot be combined with component Hierarchy")
        own_hier = cls==B or "Sandbag_01_bunker" in path
        lines+=['  %s : "%s" {'%(cls,path),'   ID "%s"'%hid()]
        if not own_hier: lines+=['   components {','    Hierarchy "{%s}" {'%hid(),'     Enabled 1','    }','   }']
        lines+=['   coords %s %s %s'%(fmt(x),fmt(y),fmt(z))]
        if abs(yaw)>0.01: lines.append('   angles 0 %s 0'%fmt(yaw))
        lines.append('  }')
    lines+=[' }','}','']
    fn=p["name"]+".et"; open(os.path.join(OUT,fn),"w",newline="\n").write("\n".join(lines))
    meta_path=os.path.join(OUT,fn+".meta")
    if os.path.exists(meta_path):
        g=open(meta_path).read().split("{")[2].split("}")[0]
    else: g=secrets.token_hex(8).upper()
    rel="Prefabs/Compositions/WW2Parcels/"+fn
    open(meta_path,"w",newline="\n").write('MetaFileClass {\n Name "{%s}%s"\n Configurations {\n  EntityTemplateResourceClass PC {\n  }\n  EntityTemplateResourceClass XBOX_ONE : PC {\n  }\n  EntityTemplateResourceClass XBOX_SERIES : PC {\n  }\n  EntityTemplateResourceClass PS4 : PC {\n  }\n  EntityTemplateResourceClass PS5 : PC {\n  }\n  EntityTemplateResourceClass HEADLESS : PC {\n  }\n }\n}\n'%(g,rel))
    used=sorted({P[e[0]][1] for e in p["ents"]})
    man.append(dict(name=p["name"],prefab="{%s}%s"%(g,rel),guid=g,footprint={"w":p["w"],"d":p["d"]},orientation="+Z = north / road side (sea side for utah_*, enemy side for ger_*)",origin="parcel centre",type=p["type"],tags=p["tags"],photo_sources=p["sources"],child_count=len(p["ents"]),main_prefabs=used,notes=p["notes"]))
json.dump(dict(version=1,period="June 1944",sector="Utah Beach / Sainte-Mere-Eglise",units="metres",parcels=man),open(os.path.join(OUT,"parcels.json"),"w"),indent=2)
for m in man: print(m["name"],m["guid"],m["child_count"])

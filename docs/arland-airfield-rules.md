# Arland airfield: construction rules (measured in Workbench)

Source: worlds/Arland/Arland.ent, opened read-only. All editor entities inside the box x 500-1900, z 1950-3200 were dumped with a custom NetApi handler. Distances below are along/lateral to the runway axis.

## Runways
- **Main 08/26**: thresholds (652, 2570) to (1734, 2858). 1120 m long, bearing 075/255, 60 m wide (RG_Runway_60m; edge lights at lateral ±31). Flat: elevation 38.9-39.3 m, gradient under 0.05 %.
- **Cross 14/32**: thresholds (834, 2769) to (1287, 2122). 790 m long, bearing 145/325, 40 m wide (RG_Runway_40m; edge lights at ±23).
- **Taxiways and links**: RG_Runway_20m (20 m wide). Junction pieces are Runway_40m_Cross_*, Runway_20m_Cross_T(_Sharp) and Runway_Corner_L/R. Edges use RG_RunwayBorder_01/02.

## Lights
- **Edge (LightRunway_01_white)**: one row each side, 1-3 m outside the paved edge, about 63 m apart.
- **Threshold (LightRunway_01_green_red)**: a row across each end, about 10 m apart (5 lights on a 40 m runway), 30-65 m beyond the end markings.
- **LightRunway_02**: about 120 m apart, 35-45 m off the axis on the taxiway side.
- **Apron flood lighting**: LightTower_01 and LampTower_01.
- **RunwayLightPortable_01_red**: 54 lights in clusters 4-5 m apart, near the hold areas.

## Markings
- **Designators**: two Runway_NumN digits at each threshold, rotated to face the approach.
- **Centreline**: Runway_Line_2x30 segments.
- **Taxiway lines**: Runway_Line_6x30, at lateral 10-35 m.
- **Crossings**: Runway_CrossWalk_2x30 where taxiways cross a runway.
- **Hold lines**: Runway_Line_WaitStart, at taxiway entries 100-200 m off the axis.

## Surface decals
- DecalModel_Runway_Cracks: about one every 10 m along the pavement.
- RG_SkidMarks_01_Light: on the centreline, in the touchdown zones.
- AircraftTirePrints: on the taxiways and apron.

## Shelters and blast protection
- **Aircraft shelters**: 2 groups of 4 (camo_v2 and winch variants). Group setback is 176-252 m from the 08/26 axis and 243-334 m from 14/32. Shelters in a group are 17-18 m apart along the row.
- **JetBlastDeflector_E_01**: rows of 12 pieces, 4.6 m apart, with yaw = runway yaw + 90.
- **BlastCover_E_01**: sizes 18x5, 13x18, 8x13 and 8x5, 70-140 m apart.

## Buildings
- **Hangar**: 1 Hangar_01 (114 x 116 m), 153 m off the cross-runway axis, near its far end.
- **Control tower**: ControlTowerMilitary_E_01, 198 m off the main axis at 70 % of the runway length. Its yaw is the runway yaw minus 90, so it faces the runway.
- **Radar and antennas**: ApproachRadar_RPL5_01 (7 pieces) 100-115 m off the axis, just past a runway end. AntennaAirport_01 sits next to the tower.
- **Fuel**: FuelTank_02 and its pumps, AirfieldBunker_E_01 (big and small), AirfieldPipeline_01 and RG_FuelChannel_01, all 170-430 m off the axis, behind the shelters and apron.
- **Support**: Garage_E_02 and Workshop_01 at 200-400 m.

## Perimeter and clear zones
- **Fence**: NetFence_03_8m perimeter, 447 segments, 190-450 m off the axis, running 90-130 m past the runway ends.
- **Security**: GuardTower_01, GuardHouse_01 and GuardBox at the gates in the fence line (220-350 m).
- **Obstacles**: Dragontooth and CzechHedgehog lines, 170-330 m off the axis.
- **Tree clearance**: no trees closer than about 50 m to the axis along the main runway (156 trees within 100 m). The cross runway has trees down to 30 m.
- **Helipads and windsock**: none placed.

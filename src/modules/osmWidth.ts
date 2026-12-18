// Road width and structure detection from OpenStreetMap tags.
// Ported from ARTE (01_engineer.py:189-261, 432-440), MIT licence, Copyright (c) 2026 Icebird.
// See CREDITS.md.

export type OsmTags = Record<string, string | undefined>

const num = (s: string | undefined) => {
  const m = /[0-9]+(?:[.,][0-9]+)?/.exec(s ?? '')
  return m ? Number.parseFloat(m[0].replace(',', '.')) : NaN
}

//! surface of a way: its own tag, otherwise a default by class (track: by tracktype)
export function osmSurface(t: OsmTags): string {
  if (t.surface) return t.surface
  const h = (t.highway ?? '').replace(/_link$/, '')
  if (/^(motorway|trunk|primary|secondary|tertiary|residential)$/.test(h)) return 'asphalt'
  if (/^(unclassified|service|living_street)$/.test(h)) return 'paved'
  if (h === 'track') return t.tracktype === 'grade1' ? 'paved' : t.tracktype === 'grade2' || t.tracktype === 'grade3' ? 'gravel' : 'dirt'
  return 'unpaved'
}

//! road / rail width in metres: `width` tag, else lanes x lane width, else a table by class
export function osmWidth(t: OsmTags): number {
  const w = num(t.width)
  if (w > 0) return w
  const h = (t.highway ?? '').replace(/_link$/, '')
  const lanes = num(t.lanes)
  if (h && lanes > 0) return lanes * (/^(motorway|trunk|primary)$/.test(h) ? 3.65 : 3.15)
  if (t.railway) return num(t.tracks) >= 2 || t.usage === 'main' || t.usage === 'trunk' ? 8 : 4.5
  switch (h) {
    case 'motorway': return 14.5
    case 'trunk': return 11.5
    case 'primary': return 9.5
    case 'secondary': return 7.5
    case 'tertiary': return 6.5
    case 'residential': case 'unclassified': return 5.5
    case 'service': case 'living_street': return 4
    case 'track': {
      const s = osmSurface(t)
      return /^(asphalt|paved|concrete)/.test(s) ? 4.5 : s === 'gravel' ? 3.5 : 3
    }
  }
  return 2.5
}

//! bridge / tunnel (any value but "no": viaduct, culvert, building_passage...): never flatten or carve
export function isStructure(t: OsmTags): boolean {
  const on = (v: string | undefined) => !!v && v !== 'no'
  return on(t.bridge) || on(t.tunnel)
}

// P2 #16: tunnels are left out of the import (the terrain has no tunnel), bridges are kept and marked
//! road in a tunnel (any tunnel value but "no"; a building_passage stays a road at ground level)
export function isTunnel(t: OsmTags): boolean {
  return !!t.tunnel && t.tunnel !== 'no' && t.tunnel !== 'building_passage'
}
//! road on a bridge (bridge=yes / viaduct / ... or man_made=bridge)
export function isBridge(t: OsmTags): boolean {
  return (!!t.bridge && t.bridge !== 'no') || t.man_made === 'bridge'
}

//! vanilla road type from the class default and the `surface` tag: an unpaved secondary is a dirt road,
//! a cobbled street is cobble, a paved track is a narrow asphalt lane. Unknown surfaces keep the default.
export function osmRoadType<T extends string>(t: OsmTags, base: T): T | 'dirt' | 'cobble' | 'concrete' | 'asphaltNarrow' | 'trailGravel' {
  const s = (t.surface ?? '').toLowerCase()
  if (!s) return base
  const paved = /^(asphalt|paved|chipseal)$/.test(s)
  const footpath = /^trail/.test(base)
  if (/^(sett|cobblestone|unhewn_cobblestone|paving_stones)/.test(s)) return footpath ? base : 'cobble'
  if (/^concrete/.test(s)) return footpath ? base : 'concrete'
  if (/^(gravel|fine_gravel|pebblestone)$/.test(s)) return footpath ? 'trailGravel' : 'dirt'
  if (/^(unpaved|dirt|ground|earth|compacted|mud|sand|grass)$/.test(s)) return footpath ? base : 'dirt'
  if (paved && base === 'dirt') return 'asphaltNarrow'
  return base
}

//! 1944 Normandy surfaces (option era1944), vanilla only: N13 and town streets worn pale asphalt
//! (RG_Road_Asphalt_E_03, no centre line), departementales / vicinaux / service lanes and the Utah causeways
//! gravel, bocage tracks and paths bare earth. A cobbled `surface` tag is kept.
export function osmRoadType1944(t: OsmTags, base: string): string {
  if (t.railway) return base
  const h = (t.highway ?? '').replace(/_link$/, '')
  if (/^(sett|cobblestone|unhewn_cobblestone|paving_stones)/.test((t.surface ?? '').toLowerCase()) && !/^(track|path|footway|bridleway|cycleway)$/.test(h)) return 'cobble'
  if (/^(motorway|trunk|primary|residential|living_street)$/.test(h)) return 'asphalt3'
  if (/^(secondary|tertiary|unclassified|service)$/.test(h)) return 'gravel'
  if (h === 'track') return 'dirt'
  if (/^(path|footway|bridleway|cycleway)$/.test(h)) return 'trailDirt'
  return base
}

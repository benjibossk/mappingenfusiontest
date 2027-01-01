// The vanilla trench pieces (TrenchOld_01) are hollow shells: read from the mesh, the outer rim of their banks stops
// 10-50 cm above the ground, on flat ground too, and the inside shows through the slit. The dirt mounds (DirtCover_01)
// go 1 m into the ground and stand 0.55 m out of it: one against every open rim closes it. Pure, no random draw.
import { toWorld } from './gen-common'

const DC = 'Prefabs/Structures/Military/Fortifications/DirtCover_01/DirtCover_01_'
const LONG = [`{39F7EE885940DC8F}${DC}long_v1.et`, `{55A3DA68E58453A1}${DC}long_v2.et`, `{B03F9691E961C4CA}${DC}long_v3.et`]
const SHORT = `{C1576E5555582214}${DC}short.et`

export interface BankItem { p: string; x: number; z: number; yaw: number }

/** half length of a mound where it still stands above the rim, and how far from its crest it hides it */
const REACH_LONG = 2.6, REACH_SHORT = 1.8, REACH_SIDE = 0.85
const RIM = 3.4, LANE = 1.3

type V = [number, number]
const local = (o: BankItem, x: number, z: number): V => {
  const [ax, az] = toWorld(0, 0, o.yaw, 1, 0), [bx, bz] = toWorld(0, 0, o.yaw, 0, 1)
  return [(x - o.x) * ax + (z - o.z) * az, (x - o.x) * bx + (z - o.z) * bz]
}
const isTrench = (p: string) => /TrenchOld_01_6m_/.test(p)
const isMound = (p: string) => /DirtCover_01_/.test(p)
/** the junction and corner meshes only reach from local x -2.8 to 0 along the trench */
const span = (p: string): V => (/junction|corner/.test(p) ? [-2.8, 0] : [-3.2, 3.2])

/** open rims of a piece: a line of local points, and where the mound that closes it goes */
function rims(p: string): { pts: V[]; at: (t: number) => V; turn: number }[] {
  const [a, b] = span(p), xs: number[] = []
  for (let x = a; x <= b + 1e-6; x += 0.4) xs.push(x)
  const side = (s: number) => ({ pts: xs.map((x): V => [x, s * RIM]), at: (t: number): V => [t, s * 3.65], turn: 0 })
  if (/junction/.test(p)) return [side(-1)] // the other side is the mouth of the branch
  const out = [side(1), side(-1)]
  if (/corner/.test(p)) return out
  const zs = [1.7, 2.1, 2.5, 2.9]
  if (/_end/.test(p)) out.push({ pts: [-2.8, -2.1, -1.4, -0.7, 0, 0.7, 1.4, 2.1, 2.8].map((z): V => [-3.4, z]), at: (t) => [-3.65, t], turn: 90 })
  // a run that starts or stops without an end piece: its two banks are open boxes, the way in stays free
  for (const e of /_end/.test(p) ? [1] : [1, -1]) for (const s of [1, -1]) out.push({ pts: zs.map((z): V => [e * 3.4, s * z]), at: () => [e * 3.9, s * 3.3], turn: 90 })
  return out
}

/** the mound closes this point, or another trench piece already stands over it */
function closed(items: BankItem[], self: BankItem, x: number, z: number): boolean {
  return items.some((o) => {
    if (o === self) return false
    const [lx, lz] = local(o, x, z)
    if (isMound(o.p)) return Math.abs(lx) <= (/short/.test(o.p) ? REACH_SHORT : REACH_LONG) && Math.abs(lz) <= REACH_SIDE
    if (!isTrench(o.p)) return false
    const [a, b] = span(o.p)
    return lx > a - 0.3 && lx < b + 0.3 && Math.abs(lz) < 3.2
  })
}

/** a mound here would stand in the walkway of a trench */
function inLane(trenches: BankItem[], m: BankItem, half: number): boolean {
  for (let u = -half; u <= half + 1e-6; u += half / 4) for (const v of [-0.7, 0, 0.7]) {
    const [x, z] = toWorld(m.x, m.z, m.yaw, u, v)
    for (const t of trenches) {
      const [lx, lz] = local(t, x, z), [a, b] = span(t.p)
      if (lx > a - 0.8 && lx < b + 0.8 && Math.abs(lz) < LANE && !(/_end/.test(t.p) && lx < -2)) return true
    }
  }
  return false
}

const around = (items: BankItem[], t: BankItem) => items.filter((i) => Math.abs(i.x - t.x) < 15 && Math.abs(i.z - t.z) < 15)

/** rim points still open: [x, z] */
export function openRims(items: BankItem[]): V[] {
  const near = items.filter((i) => isTrench(i.p) || isMound(i.p)), out: V[] = []
  for (const t of near) if (isTrench(t.p)) {
    const by = around(near, t)
    for (const r of rims(t.p)) for (const [lx, lz] of r.pts) {
      const [x, z] = toWorld(t.x, t.z, t.yaw, lx, lz)
      if (!closed(by, t, x, z)) out.push([x, z])
    }
  }
  return out
}

/** mounds to add so that no trench piece shows its hollow inside; free: the ground may carry one */
export function trenchBanks(items: BankItem[], free: (x: number, z: number, r: number) => boolean = () => true): BankItem[] {
  const near = items.filter((i) => isTrench(i.p) || isMound(i.p)), trenches = near.filter((i) => isTrench(i.p)), added: BankItem[] = []
  for (const t of trenches) { const by = around(near, t), lanes = around(trenches, t); for (const r of rims(t.p)) for (let turn = 0; turn < 4; turn++) {
    const axis = r.turn ? 1 : 0
    const open = r.pts.filter(([lx, lz]) => !closed(by, t, ...toWorld(t.x, t.z, t.yaw, lx, lz))).map((q) => q[axis])
    if (!open.length) break
    const lo = Math.min(...open), hi = Math.max(...open), mid = (lo + hi) / 2, n = added.length
    // the longest mound first, laid from one end of what is open so that it runs on past the next piece
    const tries: [boolean, number][] = r.turn ? [[false, mid], [false, lo - 1], [false, hi + 1]]
      : [...(hi - lo > 1 ? [[true, lo + 2.5], [true, hi - 2.5]] as [boolean, number][] : []), [false, lo + 1.7], [false, hi - 1.7], [false, mid], [false, lo], [false, hi]]
    for (const [long, at] of tries) {
      const wobble = (Math.abs(Math.round(t.x * 7 + t.z * 13 + turn * 5)) % 9) - 4 // same place, same mound
      const [x, z] = toWorld(t.x, t.z, t.yaw, ...r.at(at))
      const m = { p: long ? LONG[(Math.abs(Math.round(x * 3 + z)) % 3)] : SHORT, x: Math.round(x * 100) / 100, z: Math.round(z * 100) / 100, yaw: (((Math.round((t.yaw + r.turn + wobble) * 10) / 10) % 360) + 360) % 360 }
      if (inLane(lanes, m, long ? 2.6 : 1.9) || !free(m.x, m.z, 1.5)) continue
      if (!r.pts.some(([lx, lz]) => { const q = toWorld(t.x, t.z, t.yaw, lx, lz); return !closed(by, t, ...q) && closed([m], t, ...q) })) continue
      near.push(m); by.push(m); added.push(m)
      break
    }
    if (added.length === n) break
  } }
  return added
}

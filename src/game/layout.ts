// The map, as data + geometry queries. Visuals (src/world/*), AI and gameplay all read this.
// Coordinates in metres. +x = east, -z = north (into the Wilds). Ground is flat at y = 0.
import type { BiomeId, OwnerId, ProjectId } from '../data/types'

export interface Circle { x: number; z: number; r: number }
export interface Rect { x: number; z: number; w: number; d: number } // centre + full size, axis aligned
export interface Pt { x: number; z: number }

export interface RouteDef {
  id: string
  biome: BiomeId
  name: string
  /** polyline from the fork to the field edge */
  points: Pt[]
  /** half width of the walkable strip */
  r: number
  exposed: boolean
  /** extra project needed for the player (on top of the biome's own) */
  requires?: ProjectId
  /** a part of the route crosses water on a bridge / stones (visual hint for the builder) */
  crossing?: { at: Pt; kind: 'footbridge' | 'stones' | 'boardwalk' | 'log' | 'ladder' }
}

export interface CoverDef extends Circle {
  kind: 'grass' | 'reeds' | 'ferns' | 'rock' | 'tree' | 'stump' | 'bush'
  /** tall cover you can walk through; hides you while walking */
  hides: boolean
  /** blocks movement and line of sight */
  solid: boolean
}

export interface YardDef {
  owner: OwnerId
  rect: Rect
  /** walkable path from the plaza */
  entrance: { a: Pt; b: Pt; r: number }
  /** crossing this banks an egg */
  mat: Circle
  incubators: Pt[]
  pens: Pt[]
}

export interface BiomeLayout {
  id: BiomeId
  field: Circle
  nest: Pt
  /** respawn point after being caught; also where the biome gate stands */
  fork: Circle
  routes: RouteDef[]
  water: Rect[]
  covers: CoverDef[]
}

export const PLAZA: Circle = { x: 0, z: 0, r: 13 }
/** Village roads from the plaza to each biome fork (always walkable). */
export const CONNECTORS: { pts: Pt[]; r: number }[] = [
  { pts: [{ x: 0, z: 0 }, { x: 0, z: -22 }], r: 2.4 },
  { pts: [{ x: 0, z: 0 }, { x: 10, z: -9 }, { x: 20, z: -14 }], r: 2.4 },
  { pts: [{ x: 0, z: 0 }, { x: -10, z: -9 }, { x: -20, z: -14 }], r: 2.4 },
]
export const BOARD: Pt = { x: 7, z: -5 } // village board (requests + projects)
export const BOUNDS = { minX: -85, maxX: 85, minZ: -145, maxZ: 45 }

const pens = (x0: number, z0: number): Pt[] => {
  const out: Pt[] = []
  for (const dz of [0, 4, 8]) for (const dx of [0, 3.5, 7, 10.5]) out.push({ x: x0 + dx, z: z0 + dz })
  return out
}

export const YARDS: Record<OwnerId, YardDef> = {
  player: {
    owner: 'player',
    rect: { x: 0, z: 28, w: 20, d: 16 },
    entrance: { a: { x: 0, z: 11 }, b: { x: 0, z: 21 }, r: 2.8 },
    mat: { x: 0, z: 21.2, r: 1.6 },
    incubators: [{ x: -7, z: 24 }, { x: -7, z: 27.5 }, { x: -7, z: 31 }],
    pens: pens(-2.5, 25),
  },
  tansy: {
    owner: 'tansy',
    rect: { x: -26, z: 26, w: 16, d: 13 },
    entrance: { a: { x: -8, z: 9 }, b: { x: -22, z: 20 }, r: 2.4 },
    mat: { x: -22, z: 20.4, r: 1.4 },
    incubators: [{ x: -31, z: 23 }],
    pens: pens(-28, 24).slice(0, 8),
  },
  bram: {
    owner: 'bram',
    rect: { x: 26, z: 26, w: 16, d: 13 },
    entrance: { a: { x: 8, z: 9 }, b: { x: 22, z: 20 }, r: 2.4 },
    mat: { x: 22, z: 20.4, r: 1.4 },
    incubators: [{ x: 31, z: 23 }],
    pens: pens(18.5, 24).slice(0, 8),
  },
  nell: {
    owner: 'nell',
    rect: { x: -34, z: 6, w: 16, d: 13 },
    entrance: { a: { x: -12, z: 4 }, b: { x: -26, z: 6 }, r: 2.4 },
    mat: { x: -26.4, z: 6, r: 1.4 },
    incubators: [{ x: -39, z: 2 }],
    pens: pens(-38.5, 4).slice(0, 8),
  },
}

const hide = (kind: CoverDef['kind'], x: number, z: number, r: number): CoverDef => ({ kind, x, z, r, hides: true, solid: false })
const solid = (kind: CoverDef['kind'], x: number, z: number, r: number): CoverDef => ({ kind, x, z, r, hides: false, solid: true })

export const BIOME_LAYOUT: Record<BiomeId, BiomeLayout> = {
  meadow: {
    id: 'meadow',
    field: { x: 0, z: -62, r: 15 },
    nest: { x: 0, z: -64 },
    fork: { x: 0, z: -22, r: 4 },
    water: [{ x: 0, z: -38, w: 52, d: 4 }],
    routes: [
      { id: 'meadow-bridge', biome: 'meadow', name: 'Footbridge', r: 2, exposed: true,
        points: [{ x: 0, z: -22 }, { x: 0, z: -49 }], crossing: { at: { x: 0, z: -38 }, kind: 'footbridge' } },
      { id: 'meadow-reeds', biome: 'meadow', name: 'Reed Bend', r: 2.2, exposed: false,
        points: [{ x: 0, z: -22 }, { x: 12, z: -28 }, { x: 18, z: -38 }, { x: 12, z: -50 }, { x: 5, z: -55 }],
        crossing: { at: { x: 18, z: -38 }, kind: 'stones' } },
      { id: 'meadow-hedge', biome: 'meadow', name: 'Hedge Gap', r: 1.6, exposed: false, requires: 'hedgeGap',
        points: [{ x: 0, z: -22 }, { x: -10, z: -30 }, { x: -12, z: -38 }, { x: -8, z: -50 }, { x: -4, z: -55 }],
        crossing: { at: { x: -12, z: -38 }, kind: 'log' } },
    ],
    covers: [
      hide('reeds', 11, -28, 2.2), hide('reeds', 17, -33, 2), hide('reeds', 15, -45, 2.2), hide('reeds', 8, -52, 2),
      hide('grass', -9, -58, 3), hide('grass', 10, -68, 3), hide('grass', -5, -73, 2.5), hide('grass', 8, -57, 2),
      solid('rock', 4.6, -51, 1.3), solid('rock', -7, -66, 1.5), solid('rock', 6, -72, 1.2), solid('bush', -11, -44, 1.2),
    ],
  },
  marsh: {
    id: 'marsh',
    field: { x: 63, z: -30, r: 14 },
    nest: { x: 64, z: -31 },
    fork: { x: 20, z: -14, r: 3.5 },
    water: [{ x: 37, z: -21, w: 18, d: 12 }],
    routes: [
      { id: 'marsh-boardwalk', biome: 'marsh', name: 'Boardwalk', r: 1.8, exposed: true,
        points: [{ x: 20, z: -14 }, { x: 50, z: -24 }], crossing: { at: { x: 37, z: -19.7 }, kind: 'boardwalk' } },
      { id: 'marsh-lily', biome: 'marsh', name: 'Lily Stones', r: 2.2, exposed: false,
        points: [{ x: 20, z: -14 }, { x: 30, z: -2 }, { x: 48, z: -4 }, { x: 58, z: -18 }] },
    ],
    covers: [
      hide('reeds', 30, -4, 2.2), hide('reeds', 42, -3, 2.3), hide('reeds', 54, -12, 2),
      hide('reeds', 55, -37, 2.5), hide('reeds', 71, -25, 2.5), hide('reeds', 60, -22, 1.8),
      solid('stump', 67, -37, 1.4), solid('rock', 58, -33, 1.2), solid('bush', 36, -8, 1.3),
    ],
  },
  woods: {
    id: 'woods',
    field: { x: -63, z: -30, r: 14 },
    nest: { x: -64, z: -31 },
    fork: { x: -20, z: -14, r: 3.5 },
    water: [{ x: -37, z: -21, w: 18, d: 12 }],
    routes: [
      { id: 'woods-log', biome: 'woods', name: 'Log Bridge', r: 1.5, exposed: true,
        points: [{ x: -20, z: -14 }, { x: -50, z: -24 }], crossing: { at: { x: -37, z: -19.7 }, kind: 'log' } },
      { id: 'woods-fern', biome: 'woods', name: 'Fern Trail', r: 2.2, exposed: false,
        points: [{ x: -20, z: -14 }, { x: -24, z: -30 }, { x: -40, z: -42 }, { x: -55, z: -40 }] },
    ],
    covers: [
      solid('tree', -20.5, -23, 1.1), solid('tree', -28, -34, 1.2), solid('tree', -46, -43.5, 1.2),
      hide('ferns', -24.5, -27, 2), hide('ferns', -36, -40, 2.2), hide('ferns', -50, -41, 2),
      hide('ferns', -56, -38, 2.5), hide('ferns', -71, -25, 2.5), solid('tree', -67, -37, 1.4), solid('tree', -55, -24, 1.2),
    ],
  },
  bluffs: {
    id: 'bluffs',
    field: { x: 0, z: -125, r: 14 },
    nest: { x: 0, z: -127 },
    fork: { x: 0, z: -79, r: 3 },
    water: [],
    routes: [
      { id: 'bluffs-switch', biome: 'bluffs', name: 'Switchback', r: 2.2, exposed: true,
        points: [{ x: 0, z: -79 }, { x: 9, z: -87 }, { x: -7, z: -97 }, { x: 5, z: -106 }, { x: 0, z: -112 }],
        crossing: { at: { x: 0, z: -80 }, kind: 'ladder' } },
      { id: 'bluffs-goat', biome: 'bluffs', name: 'Goat Track', r: 1.7, exposed: false,
        points: [{ x: 0, z: -79 }, { x: -12, z: -84 }, { x: -18, z: -98 }, { x: -13, z: -110 }, { x: -6, z: -113 }] },
    ],
    covers: [
      solid('rock', 4.5, -90, 1.4), solid('rock', -2.5, -100, 1.4), solid('rock', 4, -110, 1.2), solid('rock', -17, -91, 1.3),
      solid('rock', -7, -121, 1.6), solid('rock', 8, -131, 1.6), solid('rock', 6, -118, 1.2), hide('grass', -9, -131, 2.5),
      hide('grass', 10, -124, 2.2), hide('grass', -15.5, -104, 1.6),
    ],
  },
}

// ---------------------------------------------------------------- geometry

const inCircle = (c: Circle, x: number, z: number, pad = 0) => (x - c.x) ** 2 + (z - c.z) ** 2 <= (c.r + pad) ** 2
const inRect = (r: Rect, x: number, z: number, pad = 0) =>
  Math.abs(x - r.x) <= r.w / 2 + pad && Math.abs(z - r.z) <= r.d / 2 + pad

/** distance from p to segment ab */
export function segDist(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax
  const dz = bz - az
  const l2 = dx * dx + dz * dz
  let t = l2 > 0 ? ((px - ax) * dx + (pz - az) * dz) / l2 : 0
  t = Math.max(0, Math.min(1, t))
  return Math.hypot(px - (ax + t * dx), pz - (az + t * dz))
}

function inRoute(r: RouteDef, x: number, z: number, pad = 0): boolean {
  for (let i = 0; i < r.points.length - 1; i++) {
    const a = r.points[i]
    const b = r.points[i + 1]
    if (segDist(x, z, a.x, a.z, b.x, b.z) <= r.r + pad) return true
  }
  return false
}

export const ALL_COVERS: CoverDef[] = Object.values(BIOME_LAYOUT).flatMap((b) => b.covers)
export const ALL_ROUTES: RouteDef[] = Object.values(BIOME_LAYOUT).flatMap((b) => b.routes)
export const ALL_WATER: Rect[] = Object.values(BIOME_LAYOUT).flatMap((b) => b.water)

export interface Access {
  /** projects funded (opens biomes and shortcut routes) */
  projects: readonly ProjectId[]
  /** rivals ignore project gates except biome gates for bluffs (they need the ladder too) */
  rival?: boolean
}

/** Project that opens each biome (kept here so geometry doesn't import content data). */
export const BIOME_GATE: Record<BiomeId, ProjectId | null> = {
  meadow: null,
  marsh: 'boardwalk',
  woods: 'lanterns',
  bluffs: 'ladder',
}

export function routeOpen(r: RouteDef, a: Access): boolean {
  const gate = BIOME_GATE[r.biome]
  if (gate && !a.projects.includes(gate)) return false
  if (r.requires && !a.rival && !a.projects.includes(r.requires)) return false
  return true
}

/** Is (x,z) a place a keeper of radius `rad` can stand? */
export function walkable(x: number, z: number, a: Access, rad = 0.4): boolean {
  if (x < BOUNDS.minX || x > BOUNDS.maxX || z < BOUNDS.minZ || z > BOUNDS.maxZ) return false
  let ok = inCircle(PLAZA, x, z)
  let onRoute = false
  if (!ok) {
    for (const c of CONNECTORS) {
      for (let i = 0; i < c.pts.length - 1 && !ok; i++) {
        if (segDist(x, z, c.pts[i].x, c.pts[i].z, c.pts[i + 1].x, c.pts[i + 1].z) <= c.r) ok = true
      }
      if (ok) break
    }
  }
  if (!ok) {
    for (const y of Object.values(YARDS)) {
      if (inRect(y.rect, x, z) || segDist(x, z, y.entrance.a.x, y.entrance.a.z, y.entrance.b.x, y.entrance.b.z) <= y.entrance.r) {
        ok = true
        break
      }
    }
  }
  if (!ok) {
    for (const b of Object.values(BIOME_LAYOUT)) {
      const gate = BIOME_GATE[b.id]
      const open = !gate || a.projects.includes(gate)
      if (inCircle(b.fork, x, z)) { ok = true; break }
      if (open && inCircle(b.field, x, z)) { ok = true; break }
      for (const r of b.routes) {
        if (routeOpen(r, a) && inRoute(r, x, z)) { ok = true; onRoute = true; break }
      }
      if (ok) break
    }
  }
  if (!ok) return false
  if (!onRoute) for (const w of ALL_WATER) if (inRect(w, x, z)) return false
  for (const c of ALL_COVERS) if (c.solid && inCircle(c, x, z, rad)) return false
  return true
}

/** Slide-move: try full step, then each axis. Returns the new position (mutates nothing). */
export function moveWithin(from: Pt, dx: number, dz: number, a: Access, rad = 0.4): Pt {
  const tx = from.x + dx
  const tz = from.z + dz
  if (walkable(tx, tz, a, rad)) return { x: tx, z: tz }
  // an axis slide with no step on that axis is standing still: skip it so the turned steps get a go
  if (dx && walkable(tx, from.z, a, rad)) return { x: tx, z: from.z }
  if (dz && walkable(from.x, tz, a, rad)) return { x: from.x, z: tz }
  // head-on into a round rock both axis slides fail: try the same step turned ±35°, then ±70°
  for (const ang of [0.61, -0.61, 1.22, -1.22]) {
    const c = Math.cos(ang)
    const s = Math.sin(ang)
    const x = from.x + dx * c - dz * s
    const z = from.z + dx * s + dz * c
    if (walkable(x, z, a, rad)) return { x, z }
  }
  return { x: from.x, z: from.z }
}

/** Line of sight between two points (only solid covers block). */
export function lineOfSight(ax: number, az: number, bx: number, bz: number): boolean {
  for (const c of ALL_COVERS) {
    if (!c.solid) continue
    if (segDist(c.x, c.z, ax, az, bx, bz) < c.r * 0.9) return false
  }
  return true
}

/** Tall cover at this point (grass/reeds/ferns). */
export function inHidingCover(x: number, z: number): boolean {
  for (const c of ALL_COVERS) if (c.hides && inCircle(c, x, z, -0.2)) return true
  return false
}

export function biomeAt(x: number, z: number): BiomeId | 'village' {
  if (z <= -78) return 'bluffs'
  if (x > 17 && z < -6) return 'marsh'
  if (x < -17 && z < -6) return 'woods'
  if (z < -18) return 'meadow' // the fork counts as meadow (signpost travel unlocks there)
  return 'village'
}

/** biomeAt, but standing on a route (outside its fork) counts as that route's biome: the Reed Bend and Lily Stones cross the rectangle borders. */
export function keeperBiomeAt(x: number, z: number): BiomeId | 'village' {
  for (const r of ALL_ROUTES) {
    const fork = BIOME_LAYOUT[r.biome].fork
    if (Math.hypot(x - fork.x, z - fork.z) <= fork.r) continue
    for (let i = 0; i < r.points.length - 1; i++) {
      const a = r.points[i]
      const c = r.points[i + 1]
      if (segDist(x, z, a.x, a.z, c.x, c.z) <= r.r) return r.biome
    }
  }
  return biomeAt(x, z)
}

export function insideYard(owner: OwnerId, x: number, z: number): boolean {
  return inRect(YARDS[owner].rect, x, z)
}

export function onMat(owner: OwnerId, x: number, z: number): boolean {
  return inCircle(YARDS[owner].mat, x, z)
}

/**
 * Waypoints for a keeper going from its yard mat to a biome nest along a route (and the reverse for coming home).
 * Rivals follow these; the player's tutorial arrow uses them too.
 */
export function routeWaypoints(owner: OwnerId, routeId: string): Pt[] {
  const route = ALL_ROUTES.find((r) => r.id === routeId)
  if (!route) return []
  const y = YARDS[owner]
  const b = BIOME_LAYOUT[route.biome]
  const out: Pt[] = [{ x: y.mat.x, z: y.mat.z }, { ...y.entrance.a }, { x: 0, z: 0 }]
  const conn = CONNECTORS.find((c) => {
    const end = c.pts[c.pts.length - 1]
    const fork = route.biome === 'bluffs' ? BIOME_LAYOUT.meadow.fork : b.fork
    return Math.hypot(end.x - fork.x, end.z - fork.z) < 1
  })
  if (conn) out.push(...conn.pts.slice(1, -1))
  if (route.biome === 'bluffs') {
    out.push({ ...BIOME_LAYOUT.meadow.fork }, ...BIOME_LAYOUT.meadow.routes[0].points.slice(1), { x: 0, z: -70 })
  }
  out.push(...route.points)
  out.push({ x: b.nest.x, z: b.nest.z })
  return out
}

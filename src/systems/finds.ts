// Pocket finds: six small things per biome, re-scattered every in-game day along the routes outside every guardian's leash.
// Pure rules (FINDS, seedFinds, collectFind) are separate from the runtime (createFinds).
import * as THREE from 'three'
import { Rng } from '../core/rng'
import { GUARDIANS } from '../data/creatures'
import { BASE } from '../data/economy'
import { SYS } from '../data/text'
import { BIOMES } from '../data/types'
import type { BiomeId, DayPhase, ProjectId } from '../data/types'
import type { Ctx } from '../game/context'
import { ALL_WATER, BIOME_GATE, BIOME_LAYOUT, walkable } from '../game/layout'
import type { Access, Pt } from '../game/layout'
import type { GameState } from '../game/state'
import { buildGlints } from '../world/finds'

export interface FindDef { id: string; biome: BiomeId; /** only appears in this phase of the day */ phase?: DayPhase }

const TABLE: Record<BiomeId, [string, DayPhase?][]> = {
  meadow: [['pebble'], ['clover'], ['button'], ['feather'], ['shell'], ['ribbon', 'dawn']],
  marsh: [['reedwhistle'], ['lilyseed'], ['pondglass'], ['tinyboot'], ['glowcap', 'night'], ['raindrop', 'shower']],
  woods: [['acorn'], ['pinecone'], ['twigring'], ['barknote'], ['amber', 'dawn'], ['glowmoss', 'night']],
  bluffs: [['flint'], ['kitestring'], ['cliffpink'], ['goatbell'], ['skystone', 'night'], ['rainshard', 'shower']],
}
export const FINDS: FindDef[] = BIOMES.flatMap((b) => TABLE[b].map(([k, phase]) => ({ id: `${b}:${k}`, biome: b, phase })))
export const FIND_BY_ID: Record<string, FindDef> = Object.fromEntries(FINDS.map((f) => [f.id, f]))
export const findsOf = (b: BiomeId): FindDef[] => FINDS.filter((f) => f.biome === b)

export const biomeComplete = (s: GameState, b: BiomeId): boolean => findsOf(b).every((f) => (s.finds[f.id] ?? 0) > 0)

/** Count a pickup. Returns the biome whose set it just completed, else null. Unknown ids are ignored. The decor reward comes from syncDecor. */
export function collectFind(s: GameState, id: string): BiomeId | null {
  const f = FIND_BY_ID[id]
  if (!f) return null
  const first = !s.finds[id]
  s.finds[id] = (s.finds[id] ?? 0) + 1
  return first && biomeComplete(s, f.biome) ? f.biome : null
}

/** Ids already picked up on this in-game day. Kept in counters (like statues) so a reload does not put them back. */
export function takenOn(s: GameState, day: number): Set<string> {
  if (s.counters.findsDay !== day) {
    s.counters.findsDay = day
    s.counters.findsTaken = 0
  }
  const mask = s.counters.findsTaken ?? 0
  return new Set(FINDS.filter((_, i) => mask & (1 << i)).map((f) => f.id))
}

export function markTaken(s: GameState, id: string): void {
  const i = FINDS.findIndex((f) => f.id === id)
  if (i >= 0) s.counters.findsTaken = (s.counters.findsTaken ?? 0) | (1 << i)
}

// ---------------------------------------------------------------- placement

const EVERYTHING: Access = { projects: ['boardwalk', 'lanterns', 'ladder', 'hedgeGap'] satisfies ProjectId[] }
const LEASH_PAD = 2
const STEP = 2.5

const dryAndFree = (x: number, z: number): boolean => {
  if (!walkable(x, z, EVERYTHING, 0.8)) return false
  if (ALL_WATER.some((w) => Math.abs(x - w.x) <= w.w / 2 + 0.5 && Math.abs(z - w.z) <= w.d / 2 + 0.5)) return false
  for (const g of GUARDIANS) {
    const n = BIOME_LAYOUT[g.biome].nest
    if (Math.hypot(x - n.x, z - n.z) <= g.leash + LEASH_PAD) return false
  }
  const f = BIOME_LAYOUT.meadow.fork
  return Math.hypot(x - f.x, z - f.z) > f.r // not on the village road
}

const memo = new Map<BiomeId, Pt[]>()
/** points every STEP metres along the biome's routes where a find may lie */
function candidates(b: BiomeId): Pt[] {
  let out = memo.get(b)
  if (out) return out
  out = []
  const fork = BIOME_LAYOUT[b].fork
  for (const r of BIOME_LAYOUT[b].routes) {
    for (let i = 0; i < r.points.length - 1; i++) {
      const a = r.points[i]
      const c = r.points[i + 1]
      const n = Math.max(1, Math.round(Math.hypot(c.x - a.x, c.z - a.z) / STEP))
      for (let k = 0; k <= n; k++) {
        const x = a.x + ((c.x - a.x) * k) / n
        const z = a.z + ((c.z - a.z) * k) / n
        if (Math.hypot(x - fork.x, z - fork.z) > fork.r && dryAndFree(x, z)) out.push({ x, z })
      }
    }
  }
  memo.set(b, out)
  return out
}

export interface PlacedFind { id: string; biome: BiomeId; x: number; z: number; phase?: DayPhase }

/** Where the biome's six finds lie on a given in-game day: same day, same places. */
export function seedFinds(dayIndex: number, biome: BiomeId): PlacedFind[] {
  const rng = new Rng((Math.imul(dayIndex + 1, 0x9e3779b1) ^ Math.imul(BIOMES.indexOf(biome) + 7, 0x85ebca6b)) >>> 0)
  const pool = candidates(biome).slice()
  for (let i = pool.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    [pool[i], pool[j]] = [pool[j], pool[i]]
  }
  const defs = findsOf(biome)
  const picked: Pt[] = []
  for (const gap of [7, 4, 2.5]) {
    for (const c of pool) {
      if (picked.length >= defs.length) break
      if (picked.every((p) => Math.hypot(p.x - c.x, p.z - c.z) >= gap)) picked.push(c)
    }
  }
  const order = defs.slice()
  for (let i = order.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    [order[i], order[j]] = [order[j], order[i]]
  }
  return picked.slice(0, defs.length).map((p, i) => {
    // a small nudge so they are not all dead centre on the path
    const x = p.x + rng.range(-0.7, 0.7)
    const z = p.z + rng.range(-0.7, 0.7)
    const ok = dryAndFree(x, z)
    return { id: order[i].id, biome, x: ok ? x : p.x, z: ok ? z : p.z, phase: order[i].phase }
  })
}

// ---------------------------------------------------------------- runtime

const REACH = 1.8
const CHIME = 6

export function createFinds(ctx: Ctx) {
  const glints = buildGlints(ctx.scene)
  const dayLen = BASE.dayLengthSeconds
  let day = -1
  let placed: PlacedFind[] = []
  let taken = new Set<string>()
  const chimed = new Set<string>()
  let live: PlacedFind[] = []
  let refresh = 0

  const isOpen = (b: BiomeId) => {
    const g = BIOME_GATE[b]
    return !g || ctx.state.projects.includes(g)
  }
  const recompute = () => {
    const acc = ctx.access('player')
    live = placed.filter((f) => !taken.has(f.id) && isOpen(f.biome) && (!f.phase || f.phase === ctx.day.phase) && walkable(f.x, f.z, acc, 0.4))
    for (const id of chimed) if (!live.some((f) => f.id === id)) chimed.delete(id)
    refresh = 0.5
  }

  const pick = (f: PlacedFind) => {
    taken.add(f.id)
    markTaken(ctx.state, f.id)
    collectFind(ctx.state, f.id)
    ctx.fx.burst('sparkle', ctx.player.pos, 6)
    const label = SYS.finds.names[f.id] ?? f.id
    ctx.events.emit('find', { id: f.id, label, at: { x: f.x, z: f.z } })
    ctx.events.emit('toast', { text: label, tone: 'good' })
    ctx.events.emit('save', {})
    recompute()
  }

  let nearest: { f: PlacedFind; d: number } | null = null
  ctx.addInteraction((p) => {
    if (p.carrying || p.stunned > 0 || !nearest) return null
    const { f, d } = nearest
    return { label: 'Pick up', priority: 1, dist: d, run: () => pick(f) }
  })

  const at = new THREE.Vector3()
  let clock = 0
  return {
    update(dt: number) {
      clock += dt
      const d = Math.floor(ctx.time / dayLen)
      if (d !== day) {
        day = d
        placed = BIOMES.flatMap((b) => seedFinds(d, b))
        taken = takenOn(ctx.state, d)
        chimed.clear()
        refresh = 0
      }
      refresh -= dt
      if (refresh <= 0) recompute()
      nearest = null
      const glow = live.map((f) => {
        const dist = Math.hypot(ctx.player.pos.x - f.x, ctx.player.pos.z - f.z)
        if (dist <= REACH && (!nearest || dist < nearest.d)) nearest = { f, d: dist }
        // a soft shimmer the moment you come within chime range
        if (dist <= CHIME && !chimed.has(f.id)) {
          chimed.add(f.id)
          ctx.fx.burst('sparkle', at.set(f.x, 0.5, f.z), 3)
        } else if (dist > CHIME + 2) chimed.delete(f.id)
        return { x: f.x, z: f.z, near: Math.max(0, Math.min(1, (CHIME - dist) / CHIME)) }
      })
      glints.set(glow, clock)
    },
  }
}

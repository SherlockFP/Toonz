// Egg Stand: two plain eggs for coins, restocked by wild eggs you bank (no clock). Opens with the marsh boardwalk.
// Pure rules (standOpen / standOffers / standPrice / restockStand / buyStandEgg) are separate from the world prop (createStand).
import * as THREE from 'three'
import type { Events, GameEvents } from '../core/events'
import { Rng, uid } from '../core/rng'
import { CREATURE_BY_ID, CREATURES } from '../data/creatures'
import { SYS } from '../data/text'
import { BIOMES } from '../data/types'
import type { BiomeId, EggData } from '../data/types'
import type { Ctx, System } from '../game/context'
import { BIOME_GATE } from '../game/layout'
import type { GameState } from '../game/state'
import { wmat } from '../world/gfx'
import { STAND_AT, STAND_EGG_SPOTS, STAND_RY, standEggGeo, standGeo } from '../world/stand'
import { FEATHER } from './home'

export const STAND_CAP = 2
/** price in seconds of the creature's own income, by biome tier (meadow..bluffs); a wild egg pays ~30 s on a clean bank and 30 s on retire */
export const STAND_SECONDS = [240, 360, 480, 600]
const BOUGHT = 'standBought'
const REACH = 2.2

export interface StandOffer { creatureId: string; biome: BiomeId; price: number; fresh: boolean }

/** the UI sets open; walking up to the stall and pressing Action calls it */
export const standUi = { open: null as null | (() => void) }

export const standOpen = (s: GameState): boolean => s.projects.includes(BIOME_GATE.marsh!)

export function standPrice(s: GameState, creatureId: string): number {
  const def = CREATURE_BY_ID[creatureId]
  return Math.ceil(def.income * (1 + FEATHER.income * s.feathers) * STAND_SECONDS[BIOMES.indexOf(def.biome)])
}

/** The two eggs on the counter. Prefers species missing from the Book, then the least owned (eggs waiting count as owned).
 *  Deterministic from state: same save, same offers. Empty while closed; still listed when sold out (stock gates buying). */
export function standOffers(s: GameState): StandOffer[] {
  if (!standOpen(s)) return []
  const owned = new Map<string, number>()
  const add = (id: string, n: number) => owned.set(id, (owned.get(id) ?? 0) + n)
  for (const [k, n] of Object.entries(s.book)) add(k.split(':')[0], n)
  for (const e of [...s.basket, ...s.incubators.map((i) => i.egg)]) if (e) add(e.creatureId, 1)
  const rng = new Rng((s.created + Math.imul((s.counters[BOUGHT] ?? 0) + 1, 0x9e3779b1)) >>> 0)
  return CREATURES
    .filter((c) => c.rarity !== 'epic' && (!BIOME_GATE[c.biome] || s.projects.includes(BIOME_GATE[c.biome]!)))
    .map((c) => ({ c, n: owned.get(c.id) ?? 0, r: rng.next() }))
    .sort((a, b) => a.n - b.n || a.r - b.r)
    .slice(0, 2)
    .map(({ c }) => ({ creatureId: c.id, biome: c.biome, price: standPrice(s, c.id), fresh: !Object.keys(s.book).some((k) => k.startsWith(c.id + ':')) }))
}

/** a wild egg banked by the player puts one more egg on the counter (max 2). Returns true if stock changed. */
export function restockStand(s: GameState, egg: EggData): boolean {
  if (egg.bought || s.stand.stock >= STAND_CAP) return false
  s.stand.stock++
  return true
}

/** Buy offer i: checks open, stock and coins, then debits, decrements stock and puts the egg in the basket in one go. */
export function buyStandEgg(s: GameState, events: Events<GameEvents>, i: number): EggData | null {
  const o = standOffers(s)[i]
  if (!o || s.stand.stock <= 0 || s.coins < o.price) return null
  const def = CREATURE_BY_ID[o.creatureId]
  const egg: EggData = { id: uid('egg'), creatureId: def.id, biome: def.biome, rarity: def.rarity, mutation: 'plain', bought: true }
  s.coins -= o.price
  s.stand.stock--
  s.counters[BOUGHT] = (s.counters[BOUGHT] ?? 0) + 1
  s.basket.push(egg)
  events.emit('stand:buy', { tier: def.biome, cost: o.price })
  events.emit('coins', { delta: -o.price, total: s.coins })
  events.emit('save', {})
  return egg
}

export function createStand(ctx: Ctx): System {
  const stall = new THREE.Mesh(standGeo(), wmat({ lift: 0.24, rim: 1 }))
  stall.name = 'eggStand'
  stall.position.set(STAND_AT.x, 0, STAND_AT.z)
  stall.rotation.y = STAND_RY
  ctx.scene.add(stall)
  const eggs = new THREE.InstancedMesh(standEggGeo(), wmat({ lift: 0.24, rim: 1 }), STAND_CAP)
  const m4 = new THREE.Matrix4()
  STAND_EGG_SPOTS.forEach((p, i) => eggs.setMatrixAt(i, m4.makeTranslation(p[0], p[1], p[2])))
  stall.add(eggs)

  ctx.events.on('egg:bank', ({ who, egg }) => {
    if (who === 'player' && restockStand(ctx.state, egg)) ctx.save()
  })
  ctx.addInteraction((p) => {
    if (p.carrying || p.stunned > 0) return null
    const d = Math.hypot(p.pos.x - STAND_AT.x, p.pos.z - STAND_AT.z)
    if (d > REACH) return null
    return {
      label: 'Stand', priority: 2, dist: d,
      run: () => {
        if (!standOpen(ctx.state)) ctx.events.emit('toast', { text: SYS.stand.closed, tone: 'info' })
        else if (standUi.open) standUi.open()
        else ctx.events.emit('toast', { text: SYS.stand.sub, tone: 'info' })
      },
    }
  })

  return {
    update() {
      eggs.count = standOpen(ctx.state) ? ctx.state.stand.stock : 0
    },
  }
}

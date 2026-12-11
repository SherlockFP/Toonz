// Daily basket: one pick per local calendar day, stored up to 2, nothing expires and nothing counts days in a row.
// Pure rules (localDate / refreshDaily / hatchBonus / chooseDaily) are separate from the world prop (createDaily).
import * as THREE from 'three'
import { uid } from '../core/rng'
import type { Rng } from '../core/rng'
import { CREATURE_BY_ID, MUTATION_DEFS } from '../data/creatures'
import { BASE, bondLevel } from '../data/economy'
import { SYS } from '../data/text'
import { BIOMES } from '../data/types'
import type { EggData } from '../data/types'
import type { Ctx } from '../game/context'
import { BIOME_GATE, BOARD } from '../game/layout'
import type { GameState } from '../game/state'
import { merge, part, wmat } from '../world/gfx'
import { rollCreatureId } from './eggs'
import { FEATHER } from './home'

export const DAILY_CAP = 2
export const HATCH_BONUS_EVERY = 10
const COIN_SECONDS = 300
const MIN_COINS = 50
const BERRIES = 2
const REACH = 2.2
const AT = { x: BOARD.x - 3.2, z: BOARD.z + 2.4 }

export type DailyChoice = 'coins' | 'berries' | 'egg'
export interface DailyResult {
  reward: DailyChoice
  coins: number
  berries: number
  egg: EggData | null
}

const p2 = (n: number) => String(n).padStart(2, '0')
/** local calendar date, YYYY-MM-DD */
export function localDate(now: number): string {
  const d = new Date(now)
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`
}
const dayNumber = (date: string): number => {
  const [y, m, d] = date.split('-').map(Number)
  return Date.UTC(y, m - 1, d) / 864e5
}

/** A new local date adds one stored pick per day gone by (max 2). A date earlier than the last one only moves `last` back to today,
 *  so one launch with a wrong future clock cannot block the basket until that date. Returns true if the state changed. */
export function refreshDaily(state: GameState, now: number): boolean {
  if (!Number.isFinite(now)) return false
  const today = localDate(now)
  const dy = state.daily
  if (!dy.last) {
    dy.last = today // the first pick is already in stored
    return true
  }
  const gap = dayNumber(today) - dayNumber(dy.last)
  if (gap < 0) {
    dy.last = today
    return true
  }
  if (!(gap > 0)) return false
  dy.stored = Math.min(DAILY_CAP, dy.stored + Math.min(gap, DAILY_CAP))
  dy.last = today
  return true
}

/** Call after a 'hatch': every 10th hatch stores one more pick (cap 2). Pays once per count, so bought hatches (which leave stats.hatches alone) never repeat it. */
export function hatchBonus(state: GameState): boolean {
  const n = state.stats.hatches
  if (n <= (state.counters.dailyHatchMark ?? 0)) return false
  state.counters.dailyHatchMark = n
  if (n % HATCH_BONUS_EVERY !== 0 || state.daily.stored >= DAILY_CAP) return false
  state.daily.stored++
  return true
}

/** coins per second right now, from the pens (mirrors Home.incomePerSecond) */
export function incomeOf(s: GameState): number {
  let sum = 0
  for (const c of s.pens) {
    const def = CREATURE_BY_ID[c.defId]
    if (def) sum += def.income * (MUTATION_DEFS[c.mutation]?.mult ?? 1) * (1 + bondLevel(c.bond) * BASE.bondIncomePerLevel)
  }
  return sum * (1 + FEATHER.income * s.feathers)
}

/** berry pocket size (mirrors Home.berriesMax) */
export function berriesCap(s: GameState): number {
  const buddy = s.pens.find((c) => c.uid === s.buddy)
  return BASE.berriesMax + s.upgrades.pockets + (buddy && CREATURE_BY_ID[buddy.defId]?.biome === 'bluffs' ? 1 : 0)
}

export const coinBasket = (s: GameState): number => Math.max(MIN_COINS, Math.round(incomeOf(s) * COIN_SECONDS))

/** Take one stored pick and apply it. Null when nothing is stored. Mutates state; the caller emits events (see claimDaily). */
export function chooseDaily(state: GameState, choice: DailyChoice, rng: Rng, now: number): DailyResult | null {
  refreshDaily(state, now)
  if (state.daily.stored <= 0) return null
  state.daily.stored--
  const res: DailyResult = { reward: choice, coins: 0, berries: 0, egg: null }
  if (choice === 'coins') res.coins = coinBasket(state)
  else if (choice === 'berries') {
    res.berries = Math.max(0, Math.min(BERRIES, berriesCap(state) - state.berries))
    res.coins = (BERRIES - res.berries) * BASE.berryCost // what does not fit becomes coins
    state.berries += res.berries
  } else {
    const open = BIOMES.filter((b) => !BIOME_GATE[b] || state.projects.includes(BIOME_GATE[b]!))
    const biome = rng.pick(open)
    res.egg = { id: uid('egg'), creatureId: rollCreatureId(rng, biome, 'common'), biome, rarity: 'common', mutation: 'plain' }
    state.basket.push(res.egg)
  }
  state.coins += res.coins
  state.totalEarned += res.coins
  return res
}

/** chooseDaily + events (coins, daily, save). The UI card can call this instead of chooseDaily. */
export function claimDaily(ctx: Ctx, choice: DailyChoice): DailyResult | null {
  const r = chooseDaily(ctx.state, choice, ctx.rng, Date.now())
  if (!r) return null
  if (r.coins) ctx.events.emit('coins', { delta: r.coins, total: ctx.state.coins })
  ctx.events.emit('daily', { reward: r.reward })
  ctx.events.emit('save', {})
  return r
}

/** the line to show after a pick */
export function dailyLine(r: DailyResult): string {
  const G = SYS.daily.got
  if (r.reward === 'coins') return G.coins(r.coins)
  if (r.reward === 'berries') return r.coins ? G.berriesFull(r.berries, r.coins) : G.berries(r.berries)
  return G.egg(CREATURE_BY_ID[r.egg!.creatureId]?.name ?? '')
}

// ---------------------------------------------------------------- world prop

function basketGeo(): THREE.BufferGeometry {
  const ps: THREE.BufferGeometry[] = []
  ps.push(part(new THREE.CylinderGeometry(0.62, 0.46, 0.55, 10), '#b9803f', { p: [0, 0.28, 0], top: '#e0aa5e', y0: 0, y1: 0.55, wob: 0.02 }))
  ps.push(part(new THREE.TorusGeometry(0.62, 0.05, 5, 12), '#8a5a3a', { p: [0, 0.56, 0], r: [Math.PI / 2, 0, 0] }))
  ps.push(part(new THREE.TorusGeometry(0.58, 0.045, 5, 12, Math.PI), '#8a5a3a', { p: [0, 0.56, 0] }))
  ps.push(part(new THREE.CylinderGeometry(0.58, 0.58, 0.05, 10), '#e8433a', { p: [0, 0.5, 0] })) // cloth
  for (const [x, z, c] of [[-0.2, 0.1, '#ff4d6d'], [0.15, -0.15, '#d93a5a'], [0.22, 0.2, '#ff7a8a'], [-0.1, -0.25, '#7a3ac9']] as const) {
    ps.push(part(new THREE.SphereGeometry(0.14, 6, 5), c, { p: [x, 0.62, z] }))
  }
  ps.push(part(new THREE.SphereGeometry(0.2, 7, 5), '#e8a63a', { p: [0, 0.66, 0.02], s: [1.3, 0.8, 1] })) // a loaf, more or less
  return merge(ps)
}

export function createDaily(ctx: Ctx) {
  // saves from before the mark: their current count was already paid under the old rule
  ctx.state.counters.dailyHatchMark ??= ctx.state.stats.hatches
  const mesh = new THREE.Mesh(basketGeo(), wmat({ lift: 0.24, rim: 1 }))
  mesh.name = 'dailyBasket'
  mesh.position.set(AT.x, 0, AT.z)
  mesh.rotation.y = 0.5
  mesh.scale.setScalar(1.15)
  ctx.scene.add(mesh)
  const star = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.2, 0).scale(1, 1.7, 1),
    new THREE.MeshBasicMaterial({ color: '#fff0a0', transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }),
  )
  star.name = 'dailyStar'
  ctx.scene.add(star)

  const ready = () => ctx.state.daily.stored > 0
  const sparkAt = new THREE.Vector3(AT.x, 1.5, AT.z)
  let clock = 0
  let check = 0
  let spark = 0
  ctx.events.on('hatch', () => {
    if (!hatchBonus(ctx.state)) return
    ctx.events.emit('toast', { text: SYS.daily.bonus, tone: 'good' })
    ctx.events.emit('save', {})
  })

  ctx.addInteraction((p) => {
    if (p.carrying || p.stunned > 0) return null
    const d = Math.hypot(p.pos.x - AT.x, p.pos.z - AT.z)
    if (d > REACH) return null
    return {
      label: 'Basket', priority: 2, dist: d,
      run: () => {
        refreshDaily(ctx.state, Date.now())
        if (ready()) ctx.events.emit('daily', { reward: 'open' })
        else ctx.events.emit('toast', { text: SYS.daily.empty, tone: 'info' })
      },
    }
  })

  return {
    update(dt: number) {
      clock += dt
      check -= dt
      if (check <= 0) {
        check = 2
        if (refreshDaily(ctx.state, Date.now())) ctx.save()
      }
      star.visible = ready()
      if (!star.visible) return
      star.position.set(AT.x, 1.55 + Math.sin(clock * 2.2) * 0.12, AT.z)
      star.rotation.y = clock * 1.6
      star.scale.setScalar(0.85 + Math.sin(clock * 4) * 0.15)
      spark -= dt
      if (spark <= 0) {
        spark = 3.2
        if (Math.hypot(ctx.player.pos.x - AT.x, ctx.player.pos.z - AT.z) < 30) ctx.fx.burst('sparkle', sparkAt, 2)
      }
    },
  }
}

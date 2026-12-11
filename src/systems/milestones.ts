// Milestones: 30-odd lifetime goals read from existing stats / stamps / counters. Pure evaluation + a tiny event wiring.
import type { Events, GameEvents } from '../core/events'
import { CREATURES } from '../data/creatures'
import { SYS } from '../data/text'
import type { GameState } from '../game/state'

export interface MilestoneDef {
  id: string
  tier: 1 | 2 | 3
  goal: number
  /** current value; clamps are applied by milestoneProgress */
  value(s: GameState): number
  /** extra label argument for generated entries (epic names) */
  name?: string
}

const stamp = (id: string) => (s: GameState) => (s.stamps.includes(id) ? 1 : 0)
const stat = (k: keyof GameState['stats']) => (s: GameState) => s.stats[k]
const counter = (k: string) => (s: GameState) => s.counters[k] ?? 0
const def = (id: string, tier: 1 | 2 | 3, goal: number, value: MilestoneDef['value'], name?: string): MilestoneDef => ({ id, tier, goal, value, name })

export const MILESTONES: MilestoneDef[] = [
  def('clean1', 1, 1, stat('cleanRuns')), def('clean5', 2, 5, stat('cleanRuns')), def('clean25', 3, 25, stat('cleanRuns')),
  def('near1', 1, 1, counter('nearMisses')), def('near10', 2, 10, counter('nearMisses')),
  def('tag1', 1, 1, stat('tags')), def('tag10', 2, 10, stat('tags')),
  def('hatch10', 1, 10, stat('hatches')), def('hatch50', 2, 50, stat('hatches')), def('hatch100', 3, 100, stat('hatches')),
  def('allMeadow', 1, 1, stamp('allMeadow')), def('allMarsh', 2, 1, stamp('allMarsh')), def('allWoods', 3, 1, stamp('allWoods')), def('allBluffs', 3, 1, stamp('allBluffs')),
  ...CREATURES.filter((c) => c.rarity === 'epic').map((c) => def(`epic:${c.id}`, 3, 1, stamp(`epic:${c.id}`), c.name)),
  def('golden', 2, 1, stamp('firstGolden')), def('prism', 2, 1, stamp('firstPrism')), def('lantern', 2, 1, counter('festivals')),
  def('mig1', 3, 1, (s) => s.season), def('mig3', 3, 3, (s) => s.season),
  def('nick1', 1, 1, counter('nicknames')), def('nick10', 2, 10, counter('nicknames')),
  def('photo1', 1, 1, counter('photos')), def('photo10', 2, 10, counter('photos')),
  def('pat50', 1, 50, stat('pats')), def('pat500', 2, 500, stat('pats')),
  def('berry10', 1, 10, counter('berriesThrown')),
  def('dare1', 2, 1, (s) => Object.values(s.rivals).reduce((a, r) => a + r.daresWon, 0)), def('dare5', 3, 5, (s) => Object.values(s.rivals).reduce((a, r) => a + r.daresWon, 0)),
]

const BERRY_REWARD = new Set(['near1', 'tag1', 'nick1', 'photo1', 'berry10', 'pat50'])
const COINS = { 1: 60, 2: 300, 3: 1500 } as const
/** milestone id -> wardrobe item it also unlocks (cosmetic) */
export const MILESTONE_UNLOCKS: Record<string, { item: string; label: () => string }> = { prism: { item: 'colour:#ff7ad9', label: () => SYS.prism.unlock } }

export const milestoneLabel = (m: MilestoneDef): string => (m.name ? SYS.milestoneEpic(m.name) : m.id === 'prism' ? SYS.prism.milestone : SYS.milestones[m.id] ?? m.id)
export const milestoneProgress = (m: MilestoneDef, s: GameState): number => Math.max(0, Math.min(1, m.value(s) / m.goal))
export const milestoneReward = (m: MilestoneDef): { coins: number } | { berry: true } => (BERRY_REWARD.has(m.id) ? { berry: true } : { coins: COINS[m.tier] })

/** pay out and record every milestone that is newly met; returns them */
export function checkMilestones(s: GameState, events: Events<GameEvents>, grant: (n: number) => void, berriesMax: number): MilestoneDef[] {
  const won: MilestoneDef[] = []
  for (const m of MILESTONES) {
    if (s.milestones.includes(m.id) || m.value(s) < m.goal) continue
    s.milestones.push(m.id)
    const r = milestoneReward(m)
    if ('coins' in r) grant(r.coins)
    else s.berries = Math.max(s.berries, Math.min(berriesMax, s.berries + 1)) // never take one away when already over the cap
    const u = MILESTONE_UNLOCKS[m.id]
    if (u && !s.wardrobe.owned.includes(u.item)) {
      s.wardrobe.owned.push(u.item)
      events.emit('unlock', { item: u.item, label: u.label() })
    }
    const label = milestoneLabel(m)
    events.emit('milestone', { id: m.id, label })
    events.emit('toast', { text: SYS.milestoneToast(label), tone: 'good' })
    won.push(m)
  }
  if (won.length) events.emit('save', {})
  return won
}

const bump = (s: GameState, k: string) => { s.counters[k] = (s.counters[k] ?? 0) + 1 }

/** count the events nothing else records, then check twice a second */
export function createMilestones(state: GameState, events: Events<GameEvents>, home: { grant(n: number): void; berriesMax(): number }) {
  events.on('player:nearMiss', () => bump(state, 'nearMisses'))
  events.on('berry:throw', () => bump(state, 'berriesThrown'))
  events.on('festival', ({ on }) => { if (on) bump(state, 'festivals') })
  events.on('egg:bank', ({ who, egg }) => { if (who === 'player' && !egg.bought) bump(state, 'banked') })
  let t = 0
  return {
    update(dt: number) {
      t -= dt
      if (t > 0) return
      t = 0.5
      if (state.tutorial === -1) checkMilestones(state, events, (n) => home.grant(n), home.berriesMax())
    },
  }
}

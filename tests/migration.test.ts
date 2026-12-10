import { describe, expect, it } from 'vitest'
import { Events } from '../src/core/events'
import type { GameEvents } from '../src/core/events'
import { Rng } from '../src/core/rng'
import { BASE } from '../src/data/economy'
import type { CreatureInstance, EggData } from '../src/data/types'
import { freshState } from '../src/game/state'
import { FEATHER, Home, MIGRATE_HATCHES as H } from '../src/systems/home'

// tests were written at 5000 coins per feather-square; scale with the live constant
const K = FEATHER.coinsPerSquare / 5000

const T0 = 1_700_000_000_000

function setup(tweak?: (s: ReturnType<typeof freshState>) => void, ready = true) {
  const state = freshState(T0)
  state.tutorial = -1
  if (ready) {
    state.projects = ['boardwalk', 'lanterns', 'ladder']
    state.stats.hatches = H
    state.totalEarned = 20000 * K
  }
  tweak?.(state)
  const events = new Events<GameEvents>()
  const log: string[] = []
  events.on('migrate', (p) => log.push(`migrate:${p.feathers}:${p.season}`))
  events.on('save', () => log.push('save'))
  const home = new Home(state, events, new Rng(3))
  return { state, home, log }
}
const mk = (defId: string, bond = 0): CreatureInstance => ({ uid: defId + bond, defId, mutation: 'plain', bornAt: T0, bond })
const egg: EggData = { id: 'e1', creatureId: 'buttonback', biome: 'meadow', rarity: 'common', mutation: 'plain' }

describe('migration preview', () => {
  it('is unavailable until all three biome projects are funded', () => {
    const { home } = setup((s) => { s.projects = ['boardwalk', 'lanterns'] })
    const p = home.migrationPreview()
    expect(p.available).toBe(false)
    expect(p.reason).toContain('Hang the Rope Ladder')
    expect(home.migrate()).toBe(false)
  })
  it('needs 25 hatches', () => {
    const { home } = setup((s) => { s.stats.hatches = H - 1 })
    expect(home.migrationPreview().reason).toContain(`${H - 1}/${H}`)
  })
  it('needs at least one feather worth of coins', () => {
    const { home } = setup((s) => { s.totalEarned = 4999 * K })
    const p = home.migrationPreview()
    expect(p.available).toBe(false)
    expect(p.feathersGain).toBe(0)
  })
  it('gain is floor(sqrt(earned / 5000))', () => {
    for (const [earned, gain] of [[5000 * K, 1], [19999 * K, 1], [20000 * K, 2], [45000 * K, 3], [500000 * K, 10]]) {
      const { home } = setup((s) => { s.totalEarned = earned })
      expect(home.migrationPreview().feathersGain).toBe(gain)
    }
  })
  it('lists keeps and resets, and announces perks that the new total unlocks', () => {
    const { home } = setup((s) => { s.totalEarned = 45000 * K })
    const p = home.migrationPreview()
    expect(p.available).toBe(true)
    expect(p.keeps.join('|')).toContain('Book')
    expect(p.keeps.join('|')).toContain('hedge')
    expect(p.resets.length).toBeGreaterThan(2)
  })
})

describe('migrate', () => {
  it('resets the yard, keeps the memory, adds feathers and a season', () => {
    const { state, home, log } = setup((s) => {
      s.coins = 999; s.berries = 2
      s.pens = [mk('buttonback', 9)]; s.porch = [mk('tasselhop')]; s.basket = [egg]
      s.buddy = s.pens[0].uid
      s.upgrades = { pens: 4, nursery: 2, lamp: 3, paws: 2, pockets: 1, sneakers: 1 }
      s.incubators = [{ egg, startedAt: T0, hatchMs: 5 }, { egg: null, startedAt: 0, hatchMs: 0 }, { egg: null, startedAt: 0, hatchMs: 0 }]
      s.book = { 'buttonback:plain': 3 }; s.stamps = ['firstHatch']
      s.wardrobe.owned.push('hat:straw'); s.wardrobe.hat = 'beanie'
      s.rivals.tansy = { banked: 12, daresWon: 2, beat: 3 }
      s.requests = [{ id: 'old', kind: 'cleanRun', target: '', need: 1, have: 0 } as any]
    })
    expect(home.migrate()).toBe(true)
    expect(state.feathers).toBe(2)
    expect(state.season).toBe(1)
    expect(state.coins).toBe(0)
    expect(state.totalEarned).toBe(0)
    expect(state.pens).toEqual([])
    expect(state.porch).toEqual([])
    expect(state.basket).toEqual([])
    expect(state.buddy).toBeNull()
    expect(state.projects).toEqual([])
    expect(state.incubators).toHaveLength(BASE.incubators)
    expect(state.incubators[0].egg).toBeNull()
    expect(state.upgrades).toEqual({ pens: 0, nursery: 0, lamp: 0, paws: 2, pockets: 1, sneakers: 1 })
    expect(state.tutorial).toBe(-1)
    expect(state.book).toEqual({ 'buttonback:plain': 3 })
    expect(state.stamps).toEqual(['firstHatch'])
    expect(state.wardrobe.owned).toContain('hat:straw')
    expect(state.stats.hatches).toBe(H)
    expect(state.rivals.tansy).toEqual({ banked: 12, daresWon: 2, beat: 3 })
    expect(state.requests).toHaveLength(3)
    expect(state.requests.some((r) => r.id === 'old')).toBe(false)
    expect(log.slice(-2)).toEqual(['migrate:2:1', 'save'])
  })
  it('cannot be repeated straight away (earned resets to zero)', () => {
    const { home } = setup()
    expect(home.migrate()).toBe(true)
    expect(home.migrate()).toBe(false)
  })
  it('feathers stack across seasons', () => {
    const { state, home } = setup((s) => { s.feathers = 2; s.season = 1 })
    home.migrate()
    expect(state.feathers).toBe(4)
    expect(state.season).toBe(2)
  })
  it('3 feathers start with the hedge gap funded', () => {
    const { state, home } = setup((s) => { s.feathers = 1 })
    home.migrate() // 1 + 2
    expect(state.projects).toEqual(['hedgeGap'])
  })
  it('6 feathers start with two incubators and the nursery upgrade still adds one', () => {
    const { state, home } = setup((s) => { s.feathers = 4 })
    home.migrate() // 4 + 2
    expect(state.incubators).toHaveLength(2)
    state.coins = 150
    expect(home.buyUpgrade('nursery')).toBe(true)
    expect(state.incubators).toHaveLength(3)
  })
  it('with 6 feathers the nursery stops at the 3 incubator slots the yard has', () => {
    const { state, home } = setup((s) => { s.feathers = 4 })
    home.migrate()
    state.coins = 1e6
    expect(home.buyUpgrade('nursery')).toBe(true)
    expect(home.buyUpgrade('nursery')).toBe(false)
    expect(state.incubators).toHaveLength(3)
  })
  it('10 feathers double the golden chance', () => {
    const { state, home } = setup()
    expect(home.goldenChanceMult()).toBe(1)
    state.feathers = 9
    expect(home.goldenChanceMult()).toBe(1)
    state.feathers = 10
    expect(home.goldenChanceMult()).toBe(2)
  })
})

describe('feather multipliers', () => {
  it('+5% income each', () => {
    const { state, home } = setup((s) => { s.pens = [mk('buttonback')]; s.feathers = 4 })
    expect(home.incomePerSecond()).toBeCloseTo(1.2)
    state.feathers = 0
    expect(home.incomePerSecond()).toBeCloseTo(1)
  })
  it('+2% hatch speed each', () => {
    const { state, home } = setup((s) => { s.stats.hatches = H + 5 })
    const base = home.hatchMs(egg)
    state.feathers = 5
    expect(home.hatchMs(egg)).toBeCloseTo(base / 1.1)
  })
  it('earning after migration counts toward the next season only', () => {
    const { state, home } = setup()
    home.migrate()
    home.grant(10000 * K)
    expect(state.totalEarned).toBe(10000 * K)
    expect(home.feathersGain()).toBe(1)
  })
})

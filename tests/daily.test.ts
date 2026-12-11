import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { Events, type GameEvents } from '../src/core/events'
import { Rng } from '../src/core/rng'
import type { Ctx } from '../src/game/context'
import { freshState, migrate } from '../src/game/state'
import { DAILY_CAP, chooseDaily, coinBasket, createDaily, hatchBonus, localDate, refreshDaily } from '../src/systems/daily'

const at = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h).getTime()

describe('daily date math', () => {
  it('formats the local date', () => {
    expect(localDate(at(2026, 3, 5, 0))).toBe('2026-03-05')
    expect(localDate(at(2026, 12, 31, 23))).toBe('2026-12-31')
  })
  it('first call only stamps the date; the starting pick stays', () => {
    const s = freshState()
    expect(refreshDaily(s, at(2026, 1, 10))).toBe(true)
    expect(s.daily).toEqual({ last: '2026-01-10', stored: 1 })
  })
  it('same day adds nothing, a new day adds one, capped at 2', () => {
    const s = freshState()
    refreshDaily(s, at(2026, 1, 10, 8))
    s.daily.stored = 0
    expect(refreshDaily(s, at(2026, 1, 10, 23))).toBe(false)
    expect(s.daily.stored).toBe(0)
    refreshDaily(s, at(2026, 1, 11, 0))
    expect(s.daily.stored).toBe(1)
    refreshDaily(s, at(2026, 1, 12))
    refreshDaily(s, at(2026, 1, 13))
    expect(s.daily.stored).toBe(DAILY_CAP)
  })
  it('credits days away up to the cap, across a month and year end', () => {
    const s = freshState()
    s.daily = { last: '2026-12-31', stored: 0 }
    refreshDaily(s, at(2027, 1, 2))
    expect(s.daily).toEqual({ last: '2027-01-02', stored: 2 })
  })
  it('a clock set back pays nothing and moves the last date back, so a wrong future date never blocks the basket', () => {
    const s = freshState()
    s.daily = { last: '2027-12-10', stored: 0 }
    expect(refreshDaily(s, at(2026, 12, 11))).toBe(true)
    expect(s.daily).toEqual({ last: '2026-12-11', stored: 0 })
    expect(refreshDaily(s, at(2026, 12, 11, 20))).toBe(false)
    expect(refreshDaily(s, at(2026, 12, 12))).toBe(true)
    expect(s.daily).toEqual({ last: '2026-12-12', stored: 1 })
  })
  it('ignores a bad clock', () => {
    const s = freshState()
    expect(refreshDaily(s, Number.NaN)).toBe(false)
  })
})

describe('hatch bonus', () => {
  it('adds one pick on every 10th hatch, never past the cap', () => {
    const s = freshState()
    s.daily.stored = 0
    s.stats.hatches = 9
    expect(hatchBonus(s)).toBe(false)
    s.stats.hatches = 10
    expect(hatchBonus(s)).toBe(true)
    s.stats.hatches = 20
    expect(hatchBonus(s)).toBe(true)
    s.stats.hatches = 30
    expect(hatchBonus(s)).toBe(false)
    expect(s.daily.stored).toBe(2)
    s.stats.hatches = 0
    s.daily.stored = 0
    expect(hatchBonus(s)).toBe(false)
  })
  it('pays a count once: bought hatches leave stats.hatches alone and must not repeat it', () => {
    const s = freshState()
    s.daily.stored = 0
    s.stats.hatches = 10
    expect(hatchBonus(s)).toBe(true)
    expect(hatchBonus(s)).toBe(false)
    s.daily.stored = 0
    expect(hatchBonus(s)).toBe(false)
  })
})

describe('chooseDaily', () => {
  const NOW = at(2026, 6, 1)
  const ready = () => {
    const s = freshState(NOW)
    s.daily = { last: localDate(NOW), stored: 1 }
    return s
  }
  it('coins are 5 minutes of income, at least 50', () => {
    const s = ready()
    expect(coinBasket(s)).toBe(50)
    const r = chooseDaily(s, 'coins', new Rng(1), NOW)!
    expect(r.coins).toBe(50)
    expect(s.coins).toBe(50)
    expect(s.totalEarned).toBe(50)
    expect(s.daily.stored).toBe(0)
    const rich = ready()
    rich.pens = [{ uid: 'a', defId: 'siltpuff', mutation: 'plain', bond: 0, name: '', born: 0 } as never]
    expect(coinBasket(rich)).toBe(8 * 300)
  })
  it('berries respect the pocket and overflow becomes coins', () => {
    const s = ready()
    s.berries = 1 // cap is 2
    const r = chooseDaily(s, 'berries', new Rng(1), NOW)!
    expect(s.berries).toBe(2)
    expect(r.berries).toBe(1)
    expect(r.coins).toBe(15)
    const full = ready()
    full.berries = 2
    chooseDaily(full, 'berries', new Rng(1), NOW)
    expect(full.berries).toBe(2)
    expect(full.coins).toBe(30)
    const empty = ready()
    empty.berries = 0
    expect(chooseDaily(empty, 'berries', new Rng(1), NOW)!.coins).toBe(0)
    expect(empty.berries).toBe(2)
  })
  it('an egg is a common one from an unlocked biome, added to the basket', () => {
    for (let seed = 1; seed < 30; seed++) {
      const s = ready()
      const r = chooseDaily(s, 'egg', new Rng(seed), NOW)!
      expect(r.egg!.rarity).toBe('common')
      expect(r.egg!.biome).toBe('meadow') // nothing else is open yet
      expect(s.basket).toEqual([r.egg])
    }
    const s = ready()
    s.projects = ['boardwalk']
    const seen = new Set<string>()
    for (let seed = 1; seed < 60; seed++) {
      s.daily.stored = 1
      seen.add(chooseDaily(s, 'egg', new Rng(seed), NOW)!.egg!.biome)
    }
    expect([...seen].sort()).toEqual(['marsh', 'meadow'])
  })
  it('does nothing when no pick is stored', () => {
    const s = ready()
    s.daily.stored = 0
    expect(chooseDaily(s, 'coins', new Rng(1), NOW)).toBeNull()
    expect(s.coins).toBe(0)
  })
})

describe('hatch bonus on an old save', () => {
  const boot = (hatches: number) => {
    const old = freshState(0)
    old.stats.hatches = hatches
    old.daily.stored = 0
    delete old.counters.dailyHatchMark // written before the mark existed
    const state = migrate(JSON.parse(JSON.stringify(old)))
    const events = new Events<GameEvents>()
    createDaily({ events, state, scene: new THREE.Scene(), addInteraction: () => () => {} } as unknown as Ctx)
    return { state, events }
  }
  it('a bought hatch at an already-paid 10th hatch pays nothing', () => {
    const { state, events } = boot(20)
    events.emit('hatch', { creature: {} } as never) // a Stand egg: stats.hatches stays 20
    expect(state.daily.stored).toBe(0)
  })
  it('the next real 10th hatch still pays', () => {
    const { state, events } = boot(19)
    state.stats.hatches = 20
    events.emit('hatch', { creature: {} } as never)
    expect(state.daily.stored).toBe(1)
  })
})

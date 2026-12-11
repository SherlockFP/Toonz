import { describe, expect, it } from 'vitest'
import { SYS } from '../data/text'
import { ALL_COVERS } from '../game/layout'
import { S } from './i18n'
import { nearestCover, shouldCoach, standBlock } from './waveC'

describe('escape coach', () => {
  const st = { tutorial: -1, quest: 0, counters: {} as Record<string, number> }
  it('fires on quest step 0, for the player carrying an egg, until spent', () => {
    expect(shouldCoach(st, 'player', true, false)).toBe(true)
    expect(shouldCoach(st, 'player', false, false)).toBe(false)
    expect(shouldCoach(st, 'tansy', true, false)).toBe(false)
    expect(shouldCoach({ ...st, quest: 1 }, 'player', true, false)).toBe(false)
    expect(shouldCoach({ ...st, tutorial: 3 }, 'player', true, false)).toBe(false)
    expect(shouldCoach({ ...st, counters: { escapeCoach: 1 } }, 'player', true, false)).toBe(false)
  })
  it('stays quiet in a trial, where berries are off', () => {
    expect(shouldCoach(st, 'player', true, true)).toBe(false)
  })
  it('points at the closest walk-through cover, never a rock, and nothing when none is near', () => {
    const c = ALL_COVERS.find((x) => x.hides)!
    expect(nearestCover(c.x + 0.5, c.z)).toEqual({ x: c.x, z: c.z })
    const rock = ALL_COVERS.find((x) => !x.hides)
    if (rock) expect(nearestCover(rock.x, rock.z, 0.01)).toBeNull()
    expect(nearestCover(5000, 5000)).toBeNull()
  })
})

describe('egg stand buy button', () => {
  it('says sold out before coins, and nothing when it can be bought', () => {
    expect(standBlock({ stand: { stock: 0 }, coins: 0 }, { price: 10 })).toBe(SYS.stand.empty)
    expect(standBlock({ stand: { stock: 1 }, coins: 9 }, { price: 10 })).toBe(S.standNoCoins)
    expect(standBlock({ stand: { stock: 1 }, coins: 10 }, { price: 10 })).toBeNull()
  })
})

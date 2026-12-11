import { describe, expect, it } from 'vitest'
import { daysWith, farewellCast } from './memory'

describe('memory ui helpers', () => {
  it('counts whole days together, never negative', () => {
    const now = Date.UTC(2026, 11, 11)
    expect(daysWith(now, now)).toBe(0)
    expect(daysWith(now - 864e5 + 1, now)).toBe(0)
    expect(daysWith(now - 3 * 864e5, now)).toBe(3)
    expect(daysWith(now + 5000, now)).toBe(0)
  })
  it('puts the buddy first and caps the cast', () => {
    const cs = ['a', 'b', 'c', 'd'].map((uid) => ({ uid }))
    expect(farewellCast(cs, 'c').map((c) => c.uid)).toEqual(['c', 'a', 'b', 'd'])
    expect(farewellCast(cs, null, 2).map((c) => c.uid)).toEqual(['a', 'b'])
    expect(farewellCast(cs, 'gone').map((c) => c.uid)).toEqual(['a', 'b', 'c', 'd'])
  })
})

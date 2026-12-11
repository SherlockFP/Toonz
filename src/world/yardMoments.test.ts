import { describe, expect, it } from 'vitest'
import { insideYard, onMat, YARDS } from '../game/layout'
import { onHomeGround } from './yardMoments'

describe('home ground', () => {
  const m = YARDS.player.mat
  it('covers the mat edge where a centre-path bank happens, which is still outside the yard rect', () => {
    const z = m.z - m.r + 0.04
    expect(onMat('player', 0, z)).toBe(true)
    expect(insideYard('player', 0, z)).toBe(false)
    expect(onHomeGround(0, z)).toBe(true)
  })
  it('starts at the foot of the entrance path, well before the mat', () => {
    const e = YARDS.player.entrance
    expect(onHomeGround(e.a.x, e.a.z)).toBe(true)
    expect(onHomeGround(e.a.x, e.a.z - e.r - 0.1)).toBe(false)
    expect(m.z - m.r - (e.a.z - e.r)).toBeGreaterThan(10)
  })
  it('includes the yard itself', () => {
    const r = YARDS.player.rect
    expect(onHomeGround(r.x, r.z)).toBe(true)
  })
})

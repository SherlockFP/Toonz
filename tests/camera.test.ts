import { describe, expect, it } from 'vitest'
import { wrapYaw } from '../src/core/input'

describe('wrapYaw', () => {
  it('takes the short way back to north', () => {
    expect(wrapYaw(0)).toBe(0)
    expect(wrapYaw(-1.2)).toBeCloseTo(-1.2)
    expect(wrapYaw(Math.PI)).toBeCloseTo(Math.PI)
    expect(wrapYaw(Math.PI * 1.5)).toBeCloseTo(-Math.PI / 2)
    expect(wrapYaw(Math.PI * 4 + 0.3)).toBeCloseTo(0.3)
    expect(wrapYaw(-Math.PI * 3 - 0.3)).toBeCloseTo(Math.PI - 0.3)
  })
})

import { describe, expect, it } from 'vitest'
import { BASE } from '../src/data/economy'
import { isFestivalNight } from '../src/systems/festival'

const L = BASE.dayLengthSeconds

describe('isFestivalNight', () => {
  it('is only the night of every third day', () => {
    expect(isFestivalNight(L * 0.9)).toBe(false)
    expect(isFestivalNight(L + L * 0.9)).toBe(false)
    expect(isFestivalNight(2 * L + L * 0.9)).toBe(true)
    expect(isFestivalNight(5 * L + L * 0.9)).toBe(true)
    expect(isFestivalNight(3 * L + L * 0.9)).toBe(false)
  })
  it('needs the night phase, not just the right day', () => {
    expect(isFestivalNight(2 * L + L * 0.5)).toBe(false)
    expect(isFestivalNight(2 * L + L * 0.78 + 0.01)).toBe(true)
  })
  it('ends at dawn and ignores bad input', () => {
    expect(isFestivalNight(3 * L + 1)).toBe(false)
    expect(isFestivalNight(-1)).toBe(false)
    expect(isFestivalNight(Number.NaN)).toBe(false)
  })
})

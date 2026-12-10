import { describe, expect, it } from 'vitest'
import { BASE } from '../src/data/economy'
import { dayAt, forecast } from '../src/systems/day'

const L = BASE.dayLengthSeconds

describe('dayAt', () => {
  it('walks phases at the right boundaries', () => {
    expect(dayAt(0).phase).toBe('dawn')
    expect(dayAt(L * 0.12 + 0.01).phase).toBe('day')
    expect(dayAt(L * 0.5 + 0.01).phase).toBe('shower')
    expect(dayAt(L * 0.64 + 0.01).phase).toBe('dusk')
    expect(dayAt(L * 0.78 + 0.01).phase).toBe('night')
    expect(dayAt(L * 0.999).next).toBe('dawn')
  })
  it('wraps, handles negatives, reports t and secondsLeft', () => {
    expect(dayAt(L).phase).toBe('dawn')
    expect(dayAt(-1).phase).toBe('night')
    expect(dayAt(L * 0.25).t).toBeCloseTo(0.25)
    expect(dayAt(0).secondsLeft).toBeCloseTo(L * 0.12)
    expect(dayAt(Number.NaN).phase).toBe('dawn')
  })
})

describe('forecast', () => {
  it('lists upcoming phases with time until start', () => {
    const f = forecast(0, 3)
    expect(f.map((x) => x.phase)).toEqual(['day', 'shower', 'dusk'])
    expect(f[0].in).toBeCloseTo(L * 0.12)
    expect(f[1].in).toBeCloseTo(L * 0.5)
    expect(f[2].in).toBeCloseTo(L * 0.64)
  })
  it('wraps past the end of the day', () => {
    const f = forecast(L * 0.9, 2)
    expect(f.map((x) => x.phase)).toEqual(['dawn', 'day'])
    expect(f[0].in).toBeCloseTo(L * 0.1)
  })
})

import { describe, expect, it } from 'vitest'
import { BASE } from '../src/data/economy'
import type { EggData } from '../src/data/types'
import { gateSpot, GROW_SCALE, growStage, KNOCK_LEAD, KNOCKS, knockLead } from '../src/world/yardMoments'

const DAY = 86_400_000
const [lvl1, , lvl3] = BASE.bondLevels

describe('hatchling growth', () => {
  it('starts small and grows by bond level 1 and 3', () => {
    expect(growStage(0, 0, 0)).toBe(0)
    expect(growStage(lvl1, 0, 0)).toBe(1)
    expect(growStage(lvl3 - 1, 0, 0)).toBe(1)
    expect(growStage(lvl3, 0, 0)).toBe(2)
  })
  it('or by 1 and 3 days together, whichever comes first', () => {
    expect(growStage(0, 0, DAY - 1)).toBe(0)
    expect(growStage(0, 0, DAY)).toBe(1)
    expect(growStage(0, 0, 3 * DAY)).toBe(2)
    expect(growStage(lvl3, 0, DAY)).toBe(2)
  })
  it('a missing birth time falls back to bond alone', () => {
    expect(growStage(lvl1, Number.NaN, 0)).toBe(1)
  })
  it('three sizes, ending at full size', () => {
    expect(GROW_SCALE).toEqual([0.75, 0.875, 1])
  })
})

describe('hidden egg knocks', () => {
  const egg = (hid?: boolean) => ({ origin: hid === undefined ? undefined : { hid } }) as unknown as EggData
  it('only an egg that hid on the way knocks', () => {
    expect(knockLead(egg(true))).toBe(KNOCK_LEAD)
    expect(knockLead(egg(false))).toBe(0)
    expect(knockLead(egg())).toBe(0)
    expect(knockLead(null)).toBe(0)
  })
  it('both knocks land before the usual wobble starts', () => {
    expect(KNOCKS[0]).toBeLessThan(KNOCKS[1])
    expect(KNOCKS[1] + 0.15).toBeLessThan(KNOCK_LEAD)
  })
})

describe('gate spots', () => {
  const mat = { x: 0, z: 21.2, r: 1.6 }
  it('sit on the yard side, clear of the mat, and apart', () => {
    const n = 6
    const pts = Array.from({ length: n }, (_, i) => gateSpot(mat, i, n))
    for (const p of pts) {
      expect(p.z).toBeGreaterThan(mat.z)
      expect(Math.hypot(p.x - mat.x, p.z - mat.z)).toBeGreaterThan(mat.r + 0.5)
    }
    for (let i = 1; i < n; i++) expect(Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z)).toBeGreaterThan(0.9)
  })
  it('a single creature waits in the middle', () => {
    const p = gateSpot(mat, 0, 1)
    expect(p.x).toBeCloseTo(mat.x)
    expect(p.z).toBeCloseTo(mat.z + mat.r + 1)
  })
})

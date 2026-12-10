import { describe, expect, it } from 'vitest'
import { BIOME_LAYOUT, keeperBiomeAt, segDist } from '../src/game/layout'

describe('layout', () => {
  it('keeps solid cover off the straight line from a nest to its first route waypoint', () => {
    for (const b of Object.values(BIOME_LAYOUT)) {
      for (const r of b.routes) {
        const end = r.points[r.points.length - 1]
        for (const c of b.covers) if (c.solid) expect(segDist(c.x, c.z, b.nest.x, b.nest.z, end.x, end.z)).toBeGreaterThan(c.r + 0.9)
      }
    }
  })
  it('keeperBiomeAt follows the route, not the rectangle', () => {
    expect(keeperBiomeAt(18, -38)).toBe('meadow')
    expect(keeperBiomeAt(40, -4)).toBe('marsh')
    expect(keeperBiomeAt(0, 0)).toBe('village')
  })
})

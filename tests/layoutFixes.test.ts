import { describe, expect, it } from 'vitest'
import { BIOME_GATE, BIOME_LAYOUT, keeperBiomeAt, moveWithin, segDist, walkable } from '../src/game/layout'
import type { ProjectId } from '../src/data/types'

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
  it('moveWithin slides around a round rock instead of sticking', () => {
    const acc = { projects: Object.values(BIOME_GATE).filter((p): p is ProjectId => p !== null) }
    const from = { x: 57.44, z: -31.5 }
    expect(walkable(from.x, from.z, acc)).toBe(true)
    const to = moveWithin(from, 0.1, 0, acc)
    expect(Math.hypot(to.x - from.x, to.z - from.z)).toBeGreaterThan(0.01)
    expect(walkable(to.x, to.z, acc)).toBe(true)
  })
})

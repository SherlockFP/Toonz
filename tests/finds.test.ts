import { describe, expect, it } from 'vitest'
import { BIOMES } from '../src/data/types'
import { GUARDIANS } from '../src/data/creatures'
import { SYS } from '../src/data/text'
import { BIOME_LAYOUT, walkable } from '../src/game/layout'
import { freshState } from '../src/game/state'
import { FINDS, biomeComplete, collectFind, findsOf, markTaken, seedFinds, takenOn } from '../src/systems/finds'

describe('find definitions', () => {
  it('six per biome with unique ids and a name each', () => {
    expect(new Set(FINDS.map((f) => f.id)).size).toBe(24)
    for (const b of BIOMES) expect(findsOf(b)).toHaveLength(6)
    for (const f of FINDS) expect(SYS.finds.names[f.id]).toBeTruthy()
  })
  it('every biome has a few that need rain, night or dawn, and the rest always show', () => {
    for (const b of BIOMES) {
      const c = findsOf(b).filter((f) => f.phase).length
      expect(c).toBeGreaterThanOrEqual(1)
      expect(c).toBeLessThanOrEqual(2)
    }
  })
})

describe('seedFinds', () => {
  it('same day, same places; another day, other places', () => {
    expect(seedFinds(3, 'meadow')).toEqual(seedFinds(3, 'meadow'))
    expect(seedFinds(3, 'meadow')).not.toEqual(seedFinds(4, 'meadow'))
  })
  it('places all six on walkable ground outside every guardian leash', () => {
    const all = { projects: ['boardwalk', 'lanterns', 'ladder', 'hedgeGap'] as never }
    for (let day = 0; day < 40; day++) {
      for (const b of BIOMES) {
        const list = seedFinds(day, b)
        expect(list).toHaveLength(6)
        expect(new Set(list.map((f) => f.id))).toEqual(new Set(findsOf(b).map((f) => f.id)))
        for (const f of list) {
          expect(walkable(f.x, f.z, all, 0.4)).toBe(true)
          for (const g of GUARDIANS) {
            const n = BIOME_LAYOUT[g.biome].nest
            expect(Math.hypot(f.x - n.x, f.z - n.z)).toBeGreaterThan(g.leash)
          }
        }
      }
    }
  })
})

describe('set completion', () => {
  it('counts pickups and reports the set once, on the sixth distinct find, without fake decor ids', () => {
    const s = freshState()
    const ids = findsOf('marsh').map((f) => f.id)
    for (const id of ids.slice(0, 5)) expect(collectFind(s, id)).toBeNull()
    expect(biomeComplete(s, 'marsh')).toBe(false)
    expect(collectFind(s, ids[0])).toBeNull() // a repeat does not complete anything
    expect(s.finds[ids[0]]).toBe(2)
    expect(collectFind(s, ids[5])).toBe('marsh')
    expect(s.decor.owned).toEqual([])
    expect(collectFind(s, ids[5])).toBeNull() // already complete
    expect(biomeComplete(s, 'meadow')).toBe(false)
  })
  it('remembers what was taken today across a reload, and forgets it on a new day', () => {
    const s = freshState()
    expect(takenOn(s, 4).size).toBe(0)
    markTaken(s, FINDS[0].id)
    markTaken(s, FINDS[23].id)
    markTaken(s, 'nope:nothing')
    const saved = JSON.parse(JSON.stringify(s)) as typeof s
    expect([...takenOn(saved, 4)].sort()).toEqual([FINDS[0].id, FINDS[23].id].sort())
    expect(takenOn(saved, 5).size).toBe(0)
    expect(takenOn(saved, 4).size).toBe(0)
  })
  it('ignores unknown ids', () => {
    const s = freshState()
    expect(collectFind(s, 'nope:nothing')).toBeNull()
    expect(s.finds).toEqual({})
  })
})

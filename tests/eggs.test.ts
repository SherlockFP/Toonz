import { describe, expect, it } from 'vitest'
import { Rng } from '../src/core/rng'
import { BIOME_DEFS, CREATURE_BY_ID } from '../src/data/creatures'
import { BIOMES, RARITIES } from '../src/data/types'
import { rollEgg, rollMutation, rollRarity } from '../src/systems/eggs'

const N = 20000

describe('egg rolls', () => {
  it('rarity follows biome weights', () => {
    for (const b of BIOMES) {
      const rng = new Rng(7)
      const hits = { common: 0, uncommon: 0, rare: 0 }
      for (let i = 0; i < N; i++) hits[rollRarity(rng, b)]++
      const w = BIOME_DEFS[b].rarityWeights
      const total = RARITIES.reduce((s, r) => s + w[r], 0)
      for (const r of RARITIES) expect(hits[r] / N).toBeCloseTo(w[r] / total, 1)
    }
  })

  it('creature matches biome and rarity', () => {
    const rng = new Rng(3)
    for (let i = 0; i < 300; i++) {
      const b = rng.pick(BIOMES)
      const egg = rollEgg(rng, b, 'day', `e${i}`)
      const def = CREATURE_BY_ID[egg.creatureId]
      expect(def.biome).toBe(b)
      expect(egg.biome).toBe(b)
      expect(def.rarity).toBe(egg.rarity)
    }
  })

  it('mutation depends on the phase', () => {
    const count = (phase: Parameters<typeof rollMutation>[1]) => {
      const rng = new Rng(11)
      const c: Record<string, number> = {}
      for (let i = 0; i < N; i++) {
        const m = rollMutation(rng, phase)
        c[m] = (c[m] ?? 0) + 1
      }
      return c
    }
    const day = count('day')
    expect(Object.keys(day).sort()).toEqual(['golden', 'plain'])
    expect(day.golden / N).toBeCloseTo(0.02, 1)
    const night = count('night')
    expect(night.starry / N).toBeCloseTo(0.98 * 0.3, 1)
    expect(night.dewy).toBeUndefined()
    expect(count('dawn').dewy / N).toBeCloseTo(0.98 * 0.35, 1)
    expect(count('shower').mossy / N).toBeCloseTo(0.98 * 0.35, 1)
  })
})

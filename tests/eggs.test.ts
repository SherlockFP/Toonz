import { describe, expect, it } from 'vitest'
import { Rng } from '../src/core/rng'
import { BIOME_DEFS, CREATURE_BY_ID, CREATURES } from '../src/data/creatures'
import { BIOMES, RARITIES } from '../src/data/types'
import { RIVAL_STORY } from '../src/data/text'
import { freshState, migrate } from '../src/game/state'
import { activeEpic, applyDareWin, DARE_BIOME, nestEgg, nestKey, nestRng, nestRollKey, rollEgg, rollMutation, rollQuirk, rollRarity, seededNestEgg, takeNestRoll } from '../src/systems/eggs'

const N = 20000

describe('egg rolls', () => {
  it('rarity follows biome weights', () => {
    for (const b of BIOMES) {
      const rng = new Rng(7)
      const hits = { common: 0, uncommon: 0, rare: 0, epic: 0 }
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

describe('epic eggs', () => {
  const epicOf = (b: (typeof BIOMES)[number]) => CREATURES.find((c) => c.biome === b && c.rarity === 'epic')!
  const rate = (b: (typeof BIOMES)[number], phase: Parameters<typeof rollEgg>[2], festival: boolean) => {
    const rng = new Rng(5)
    let n = 0
    for (let i = 0; i < N; i++) if (rollEgg(rng, b, phase, 'e', 1, 1, festival).rarity === 'epic') n++
    return n / N
  }
  it('never rolls outside its condition', () => {
    expect(rate('meadow', 'day', true)).toBe(0)
    expect(rate('marsh', 'dawn', true)).toBe(0)
    expect(rate('woods', 'night', false)).toBe(0)
    expect(rate('bluffs', 'shower', true)).toBe(0)
    expect(activeEpic('woods', 'night', false)).toBeNull()
  })
  it('rolls about 1 in 12 inside it, with the right species', () => {
    expect(rate('meadow', 'dawn', false)).toBeCloseTo(1 / 12, 1)
    expect(rate('marsh', 'shower', false)).toBeCloseTo(1 / 12, 1)
    expect(rate('woods', 'night', true)).toBeCloseTo(1 / 12, 1)
    expect(rate('bluffs', 'night', false)).toBeCloseTo(1 / 12, 1)
    const e = rollEgg(new Rng(1), 'woods', 'night', 'x', 1, 1, true)
    for (let i = 0; i < 200 && e.rarity !== 'epic'; i++) Object.assign(e, rollEgg(new Rng(i), 'woods', 'night', 'x', 1, 1, true))
    expect(e.creatureId).toBe(epicOf('woods').id)
  })
})

describe('dare bookkeeping', () => {
  it('pays by biome tier, advances the beat and unlocks in order', () => {
    const st = freshState(0)
    const w1 = applyDareWin(st, 'tansy')
    expect(w1.coins).toBe(100)
    expect(w1.beat).toBe(1)
    expect(w1.story).toBe(RIVAL_STORY.tansy[0])
    expect(w1.unlock?.item).toBe('hat:bow')
    applyDareWin(st, 'tansy')
    applyDareWin(st, 'tansy')
    expect(st.rivals.tansy.daresWon).toBe(3)
    expect(st.wardrobe.owned).toEqual(expect.arrayContaining(['hat:bow', 'colour:#ff4d6d', 'colour:#3fd0c9']))
    expect(st.coins).toBe(300)
  })
  it('caps the beat at 5, stops unlocking after 3 and never duplicates', () => {
    const st = freshState(0)
    for (let i = 0; i < 7; i++) applyDareWin(st, 'nell')
    expect(st.rivals.nell.beat).toBe(5)
    expect(applyDareWin(st, 'nell').unlock).toBeNull()
    expect(applyDareWin(st, 'nell').story).toBeNull() // finale card plays once
    expect(new Set(st.wardrobe.owned).size).toBe(st.wardrobe.owned.length)
    expect(DARE_BIOME.nell).toBe('woods')
    expect(st.coins).toBe(1600 * 9)
  })
})

describe('egg quirks', () => {
  it('rolls about 18% heavy, 10% shiny, 8% wobbly on plain nest eggs', () => {
    const rng = new Rng(21)
    const egg = rollEgg(new Rng(1), 'meadow', 'day', 'x')
    egg.rarity = 'common'
    const c = { heavy: 0, shiny: 0, wobbly: 0, none: 0 }
    for (let i = 0; i < N; i++) c[rollQuirk(rng, egg) ?? 'none']++
    expect(c.heavy / N).toBeCloseTo(0.18, 1)
    expect(c.shiny / N).toBeCloseTo(0.1, 1)
    expect(c.wobbly / N).toBeCloseTo(0.08, 1)
  })
  it('never on epics or ribbon (dare) eggs', () => {
    const rng = new Rng(2)
    const epic = { ...rollEgg(new Rng(1), 'meadow', 'day', 'x'), rarity: 'epic' as const }
    const ribbon = { ...epic, rarity: 'common' as const, ribbon: 'tansy' as const }
    for (let i = 0; i < 2000; i++) {
      expect(rollQuirk(rng, epic)).toBeUndefined()
      expect(rollQuirk(rng, ribbon)).toBeUndefined()
    }
  })
})

describe('prism', () => {
  it('rolls about 1 in 250 only when asked (wild nest eggs), never on epics', () => {
    const rng = new Rng(9)
    let n = 0
    for (let i = 0; i < 100000; i++) if (rollMutation(rng, 'day', 1, 1, true) === 'prism') n++
    expect(n / 100000).toBeGreaterThan(0.003)
    expect(n / 100000).toBeLessThan(0.005)
    for (let i = 0; i < 20000; i++) expect(rollMutation(rng, 'day')).not.toBe('prism')
    for (let i = 0; i < 20000; i++) {
      const e = rollEgg(rng, 'woods', 'night', 'x', 1, 1, true, true)
      if (e.rarity === 'epic') expect(e.mutation).not.toBe('prism')
    }
  })
})

describe('nest rolls survive a reload', () => {
  const T = 1_700_000_000_000
  const load = (json: string) => migrate(JSON.parse(json), T + 1000)
  const strip = ({ id: _id, ...rest }: ReturnType<typeof nestEgg>) => rest
  it('two loads of the same save roll identical nest eggs', () => {
    const saved = freshState(T)
    saved.counters[nestKey('meadow')] = 7
    const json = JSON.stringify(saved)
    const a = load(json)
    const b = load(json)
    for (const biome of BIOMES) {
      for (let n = 0; n < 40; n++) {
        const ea = nestEgg(nestRng(a.created, biome, n), a, biome, 'day', false, true)
        const eb = nestEgg(nestRng(b.created, biome, n), b, biome, 'day', false, true)
        expect(strip(ea)).toEqual(strip(eb))
      }
    }
    expect(a.counters[nestKey('meadow')]).toBe(7)
  })
  it('an untaken roll keeps the phase and festival it first spawned under, so reloading later rerolls nothing', () => {
    const saved = freshState(T)
    const first = [...BIOMES].flatMap((b) => Array.from({ length: 200 }, (_, n) => strip(seededNestEgg(saved, b, n, 'night', true))))
    const later = load(JSON.stringify(saved))
    for (const phase of ['dawn', 'day', 'dusk'] as const) {
      expect([...BIOMES].flatMap((b) => Array.from({ length: 200 }, (_, n) => strip(seededNestEgg(later, b, n, phase, false))))).toEqual(first)
    }
  })
  it('taking a roll forgets the phase of every roll up to it', () => {
    const s = freshState(T)
    for (let n = 0; n < 4; n++) seededNestEgg(s, 'woods', n, 'day', false)
    takeNestRoll(s, 'woods', 2)
    expect([0, 1, 2, 3].map((n) => nestRollKey('woods', n) in s.counters)).toEqual([false, false, false, true])
  })
  it('taking a roll moves the nest past it for good; prism shows up in the stream', () => {
    const s = freshState(T)
    takeNestRoll(s, 'marsh', 1)
    expect(s.counters[nestKey('marsh')]).toBe(2)
    takeNestRoll(s, 'marsh', 0) // an older roll never moves it back
    expect(s.counters[nestKey('marsh')]).toBe(2)
    let prism = 0
    for (let n = 0; n < 20000; n++) if (nestEgg(nestRng(s.created, 'meadow', n), s, 'meadow', 'day', false, true).mutation === 'prism') prism++
    expect(prism).toBeGreaterThan(40)
    expect(prism).toBeLessThan(130)
  })
})

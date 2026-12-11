import { describe, expect, it } from 'vitest'
import { Events, type GameEvents } from '../src/core/events'
import { CREATURE_BY_ID } from '../src/data/creatures'
import { BASE } from '../src/data/economy'
import type { EggData } from '../src/data/types'
import { freshState, type GameState } from '../src/game/state'
import { FEATHER, UNSEEN, hatchBonus, streakMult } from '../src/systems/home'
import { STAND_CAP, buyStandEgg, restockStand, standOffers, standOpen, standPrice } from '../src/systems/stand'

const open = (projects: GameState['projects'] = ['boardwalk']): GameState => {
  const s = freshState(1_700_000_000_000)
  s.projects = projects
  s.coins = 1e9
  s.stand.stock = 2
  return s
}
const wild = (creatureId = 'buttonback'): EggData => ({ id: 'w', creatureId, biome: CREATURE_BY_ID[creatureId].biome, rarity: 'common', mutation: 'plain' })

describe('egg stand', () => {
  it('is closed (no offers, no buying) until the marsh boardwalk is mended', () => {
    const s = open([])
    expect(standOpen(s)).toBe(false)
    expect(standOffers(s)).toEqual([])
    expect(buyStandEgg(s, new Events<GameEvents>(), 0)).toBeNull()
    s.projects = ['boardwalk']
    expect(standOffers(s)).toHaveLength(2)
  })

  it('offers two plain, non-epic species from open biomes, missing from the Book first', () => {
    const s = open()
    for (const id of ['buttonback', 'tasselhop', 'cloverhorn', 'siltpuff']) s.book[`${id}:plain`] = 3
    const offers = standOffers(s)
    expect(offers.map((o) => o.creatureId).sort()).toEqual(['cupbill', 'lanternfin'])
    expect(offers.every((o) => o.fresh)).toBe(true)
    // all owned: the least owned wins
    for (const id of ['cupbill', 'lanternfin']) s.book[`${id}:plain`] = 2
    s.book['tasselhop:plain'] = 1
    expect(standOffers(s).map((o) => o.creatureId)).toContain('tasselhop')
    expect(standOffers(s).every((o) => !o.fresh && CREATURE_BY_ID[o.creatureId].rarity !== 'epic' && ['meadow', 'marsh'].includes(o.biome))).toBe(true)
  })

  it('is deterministic from state and changes after a purchase', () => {
    const a = open(), b = open()
    expect(standOffers(a)).toEqual(standOffers(b))
    expect(standOffers(JSON.parse(JSON.stringify(a)))).toEqual(standOffers(a))
    const first = standOffers(a)[0].creatureId
    buyStandEgg(a, new Events<GameEvents>(), 0)
    expect(standOffers(a).map((o) => o.creatureId)).not.toContain(first) // the bought egg counts as owned
  })

  it('prices well above what the creature pays back on a clean bank plus retiring it, and scales with biome tier', () => {
    for (const feathers of [0, 10]) {
      const s = open(['boardwalk', 'lanterns', 'ladder'])
      s.feathers = feathers
      for (const def of Object.values(CREATURE_BY_ID).filter((c) => c.rarity !== 'epic')) {
        const inc = def.income * (1 + FEATHER.income * feathers)
        const bestBank = inc * 60 * BASE.cleanRunBonus * streakMult(9) * (1 + UNSEEN.max)
        const value = hatchBonus(wild(def.id)) + bestBank + inc * BASE.retireIncomeSeconds
        expect(standPrice(s, def.id)).toBeGreaterThan(2 * value)
      }
    }
    const perSec = (id: string) => standPrice(open(), id) / CREATURE_BY_ID[id].income
    expect(perSec('siltpuff')).toBeGreaterThan(perSec('buttonback'))
  })

  it('needs stock and coins; a buy debits, decrements stock and puts a bought plain egg in the basket with events', () => {
    const s = open()
    const ev = new Events<GameEvents>()
    const seen: string[] = []
    for (const k of ['stand:buy', 'coins', 'save'] as const) ev.on(k, () => seen.push(k))
    const o = standOffers(s)[1]
    s.coins = o.price - 1
    expect(buyStandEgg(s, ev, 1)).toBeNull()
    s.coins = o.price + 5
    const egg = buyStandEgg(s, ev, 1)!
    expect(egg).toMatchObject({ creatureId: o.creatureId, biome: o.biome, mutation: 'plain', bought: true })
    expect(egg.quirk).toBeUndefined()
    expect(s.coins).toBe(5)
    expect(s.stand.stock).toBe(1)
    expect(s.basket).toEqual([egg])
    expect(seen).toEqual(['stand:buy', 'coins', 'save'])
    s.stand.stock = 0
    s.coins = 1e9
    expect(buyStandEgg(s, ev, 0)).toBeNull()
    expect(s.basket).toHaveLength(1)
    expect(buyStandEgg({ ...s, stand: { stock: 1 } }, ev, 2)).toBeNull() // only two offers
  })

  it('restocks one per wild egg banked, never from bought eggs, capped at 2', () => {
    const s = open()
    s.stand.stock = 0
    expect(restockStand(s, { ...wild(), bought: true })).toBe(false)
    expect(restockStand(s, wild())).toBe(true)
    expect(restockStand(s, wild())).toBe(true)
    expect(restockStand(s, wild())).toBe(false)
    expect(s.stand.stock).toBe(STAND_CAP)
  })
})

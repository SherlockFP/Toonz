import { describe, expect, it } from 'vitest'
import { freshState } from '../src/game/state'
import { findsOf } from '../src/systems/finds'
import { DECOR_SLOTS, buyDecor, decorDefs, placeDecor, priceOf, removeDecor, syncDecor } from '../src/systems/decor'

describe('decor', () => {
  it('has 13 unique items and 8 slots', () => {
    expect(decorDefs).toHaveLength(13)
    expect(new Set(decorDefs.map((d) => d.id)).size).toBe(13)
    expect(DECOR_SLOTS).toHaveLength(8)
  })

  it('unlocks from stamps, dares, milestones, projects and finds sets, once', () => {
    const s = freshState()
    expect(syncDecor(s)).toEqual([])
    s.stamps.push('allMeadow')
    s.rivals.tansy.daresWon = 1
    s.milestones.push('clean5')
    s.projects.push('porchSwing')
    for (const f of findsOf('marsh')) s.finds[f.id] = 1
    for (const f of findsOf('bluffs')) s.finds[f.id] = 1
    expect(syncDecor(s).sort()).toEqual(['banner', 'birdBath', 'cairn', 'flowerBed', 'porchSwing', 'scarecrow'])
    expect(syncDecor(s)).toEqual([])
  })

  it('drops old finds:<biome> markers from owned', () => {
    const s = freshState()
    s.decor.owned.push('finds:meadow', 'rug')
    syncDecor(s)
    expect(s.decor.owned).toEqual(['rug'])
  })

  it('buys priced items only with enough coins, never twice, never unlock-only items', () => {
    const s = freshState()
    s.coins = 100
    expect(buyDecor(s, 'rug')).toBe(true)
    expect(s.coins).toBe(100 - priceOf('rug')!)
    expect(buyDecor(s, 'rug')).toBe(false)
    expect(buyDecor(s, 'paintedSign')).toBe(false)
    expect(buyDecor(s, 'flowerBed')).toBe(false)
  })

  it('places, moves, replaces and removes', () => {
    const s = freshState()
    s.decor.owned.push('rug', 'banner')
    expect(placeDecor(s, 'scarecrow', 0)).toBe(false)
    expect(placeDecor(s, 'rug', 8)).toBe(false)
    expect(placeDecor(s, 'rug', 2)).toBe(true)
    expect(placeDecor(s, 'rug', 5)).toBe(true)
    expect(s.decor.placed).toEqual([{ item: 'rug', slot: 5, rot: 0 }])
    expect(placeDecor(s, 'banner', 5)).toBe(true)
    expect(s.decor.placed).toEqual([{ item: 'banner', slot: 5, rot: 0 }])
    expect(removeDecor(s, 1)).toBe(false)
    expect(removeDecor(s, 5)).toBe(true)
    expect(s.decor.placed).toEqual([])
  })
})

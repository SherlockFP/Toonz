import { describe, expect, it } from 'vitest'
import { BIOME_LAYOUT } from '../src/game/layout'
import { fmt, initial, rate } from '../src/ui/format'
import { QUEST_TOTAL, questTarget } from '../src/ui/quest'
import { quarterTurn } from '../src/ui/waveB'

describe('ui helpers', () => {
  it('formats short numbers per language: Turkish B is bin, decimals use a comma', () => {
    expect(fmt(999, 'en')).toBe('999')
    expect(fmt(1500, 'en')).toBe('1.5K')
    expect(fmt(2.5e9, 'en')).toBe('2.5B')
    expect(fmt(1500, 'tr')).toBe('1,5B')
    expect(fmt(2.5e6, 'tr')).toBe('2,5Mn')
    expect(fmt(2.5e9, 'tr')).toBe('2,5Mr')
    expect(fmt(120e3, 'tr')).toBe('120B')
    expect(rate(2.5, 'tr')).toBe('2,5')
    expect(rate(2, 'en')).toBe('2')
  })

  it('takes the initial after a leading title in both languages', () => {
    expect(initial('Mayor Pim')).toBe('P')
    expect(initial('Muhtar Pim')).toBe('P')
    expect(initial('Kayıkçı Wren')).toBe('W')
    expect(initial('Wren the ferry-keeper')).toBe('W')
    expect(initial('Hollis Dede')).toBe('H')
    expect(initial('Grandpa Hollis')).toBe('H')
  })

  it('points the HUD at the marsh only for the last quest step', () => {
    expect(questTarget(QUEST_TOTAL - 1)).toBe(BIOME_LAYOUT.marsh.nest)
    for (const q of [-1, 0, 1, 2, 3, 4]) expect(questTarget(q)).toBeNull()
  })

  it('turns decor a real quarter (radians) and wraps after four', () => {
    const q = Math.PI / 2
    expect(quarterTurn(0)).toBeCloseTo(q)
    expect(quarterTurn(q)).toBeCloseTo(2 * q)
    expect(quarterTurn(3 * q)).toBeCloseTo(0)
    // yard Action places items slightly off square
    expect(quarterTurn(-0.12)).toBeCloseTo(q)
    expect(quarterTurn(0.13)).toBeCloseTo(q)
  })
})

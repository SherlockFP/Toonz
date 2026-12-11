import { describe, expect, it } from 'vitest'
import { RIVAL_LINES } from '../data/text'
import * as EN from '../data/text.en'
import { RIVAL_LINES_AFTER, RIVAL_LINES_MID } from '../data/text.en'
import * as TR from '../data/text.tr'
import { RIVALS } from '../data/types'
import { playerTaggable, rivalLines } from './rival'

describe('player tag target', () => {
  const egg = {} as never
  it('is a carrying, unstunned player', () => {
    expect(playerTaggable({ carrying: egg, stunned: 0 }, false)).toBe(true)
    expect(playerTaggable({ carrying: null, stunned: 0 }, false)).toBe(false)
    expect(playerTaggable({ carrying: egg, stunned: 0.3 }, false)).toBe(false)
  })
  it('never during a time trial: the rivals are the times being raced', () => {
    expect(playerTaggable({ carrying: egg, stunned: 0 }, true)).toBe(false)
  })
})

describe('rival lines remember the arc', () => {
  it('uses the base pool early, the mid pool from beat 3, the after pool from beat 5', () => {
    expect(rivalLines('tansy', 'greet', 0)).toBe(RIVAL_LINES.tansy.greet)
    expect(rivalLines('bram', 'bank', 3)).toBe(RIVAL_LINES_MID.bram.bank)
    expect(rivalLines('nell', 'idle', 5)).toBe(RIVAL_LINES_AFTER.nell.idle)
  })
  it('falls back to the base pool for keys the arc pools do not cover', () => {
    expect(rivalLines('tansy', 'tagYou', 5)).toBe(RIVAL_LINES.tansy.tagYou)
  })
  it('never brings up Grandma\'s eleven once Tansy has chalked her own', () => {
    for (const k of ['greet', 'idle', 'bank'] as const) expect(rivalLines('tansy', k, 5).some((l) => l.includes('Grandma got eleven'))).toBe(false)
  })
  it('keeps every arc line to speech-bubble length, in both languages', () => {
    for (const t of [EN, TR]) for (const pool of [t.RIVAL_LINES_MID, t.RIVAL_LINES_AFTER]) for (const id of RIVALS) {
      for (const k of ['greet', 'idle', 'bank'] as const) {
        expect(pool[id][k]?.length).toBeGreaterThanOrEqual(5)
        for (const l of pool[id][k]!) expect(l.length, l).toBeLessThanOrEqual(60)
      }
    }
  })
})

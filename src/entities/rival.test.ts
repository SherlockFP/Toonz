import { describe, expect, it } from 'vitest'
import { playerTaggable } from './rival'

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

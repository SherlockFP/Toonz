import { describe, expect, it } from 'vitest'
import { questBerry } from './quest'

describe('quest berry reward', () => {
  it('grants one berry only below the cap and never takes one away', () => {
    expect(questBerry(0, 3)).toBe(1)
    expect(questBerry(2, 3)).toBe(1)
    expect(questBerry(3, 3)).toBe(0)
    expect(questBerry(5, 3)).toBe(0)
  })
})

import { describe, expect, it } from 'vitest'
import { rivalWarns } from './theory'

describe('rivalWarns', () => {
  it('warns only while carrying and within 8 m', () => {
    expect(rivalWarns(true, 0, 0, 6, 0)).toBe(true)
    expect(rivalWarns(true, 0, 0, 8, 0)).toBe(true)
    expect(rivalWarns(true, 0, 0, 6, 6)).toBe(false)
    expect(rivalWarns(false, 0, 0, 1, 0)).toBe(false)
  })
})

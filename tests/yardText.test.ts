import { describe, expect, it } from 'vitest'
import { twoLines } from '../src/world/yardProps'

describe('porch sign wrap', () => {
  it('breaks at the space nearest the middle', () => {
    expect(twoLines('Waiting on the porch')).toBe('Waiting on\nthe porch')
    expect(twoLines('Verandada bekliyor')).toBe('Verandada\nbekliyor')
  })
  it('leaves a single word alone', () => {
    expect(twoLines('Porch')).toBe('Porch')
  })
})

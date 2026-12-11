import { describe, expect, it } from 'vitest'
import { MUTATIONS } from '../data/types'
import { MUTATION_DEFS } from '../data/creatures'
import { STATUE_MUTATIONS } from './statues'

describe('statue mutation index', () => {
  it('stores every mutation, prism included, and round-trips it', () => {
    for (const m of Object.keys(MUTATION_DEFS)) expect(STATUE_MUTATIONS[STATUE_MUTATIONS.indexOf(m as never)]).toBe(m)
  })
  it('keeps the indices older saves wrote', () => {
    MUTATIONS.forEach((m, i) => expect(STATUE_MUTATIONS[i]).toBe(m))
  })
})

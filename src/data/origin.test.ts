import { describe, expect, it } from 'vitest'
import * as EN from './text.en'
import * as TR from './text.tr'

const f = { c: 'Pip', g: 'Mother Clover', r: 'Fennel', day: 3, when: 'at dusk', where: 'through the clover' }

describe('origin lines', () => {
  // clean and hidden runs include grabs from a napping guardian, so no line may say she was awake and watching
  it('clean and hidden lines fit a guardian who slept through it', () => {
    for (const [t, awake] of [[EN, /look(ed|ing)? (away|the other way)|turned (away|her back)/i], [TR, /başka yere bak|başını çevir/i]] as const) {
      for (const line of [...t.SYS.memory.origin.clean, ...t.SYS.memory.origin.hidden]) expect(line(f)).not.toMatch(awake)
    }
  })
})

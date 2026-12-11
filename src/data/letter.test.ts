import { describe, expect, it } from 'vitest'
import { CREATURES } from './creatures'
import * as EN from './text.en'
import * as TR from './text.tr'

const away = { seconds: 3600, coins: 120, readyEggs: 0 }

describe('welcome-back letter', () => {
  it('names no creatures when the yard is empty', () => {
    for (const t of [EN, TR]) {
      const { body } = t.LETTER({ seconds: 1200, coins: 0, readyEggs: 0 })
      expect(body).not.toMatch(/creatures|Yaratıklar/)
    }
  })
  it('tells what one of your creatures did, by name', () => {
    expect(EN.LETTER(away, [{ name: 'Biscuit', defId: 'buttonback' }]).body).toContain('Biscuit swept the fallen petals')
    expect(TR.LETTER(away, [{ name: 'Biscuit', defId: 'buttonback' }]).body).toContain('Biscuit düşen yaprakları')
  })
  it('has a quirk line for every species in both languages', () => {
    for (const c of CREATURES) {
      expect(EN.LETTER(away, [{ name: 'X', defId: c.id }]).body, c.id).not.toContain('kept the yard company')
      expect(TR.LETTER(away, [{ name: 'X', defId: c.id }]).body, c.id).not.toContain('arkadaşlık etti')
    }
  })
})

import { describe, expect, it } from 'vitest'
import { PRISM_AFTER, PRISM_PRE, prismGlow, shimmerVolume } from '../src/render/prism'
import { shellMutation } from '../src/entities/eggModel'
import * as EN from '../src/data/text.en'
import * as TR from '../src/data/text.tr'

describe('prism ceremony', () => {
  it('lasts 4-6 s before the slow-mo', () => {
    expect(PRISM_PRE + PRISM_AFTER).toBeGreaterThanOrEqual(4)
    expect(PRISM_PRE + PRISM_AFTER).toBeLessThanOrEqual(6)
  })
  it('sky tint rises to full at the crack and is gone at the end', () => {
    expect(prismGlow(0)).toBe(0)
    expect(prismGlow(PRISM_PRE / 2)).toBeGreaterThan(0)
    expect(prismGlow(PRISM_PRE / 2)).toBeLessThan(prismGlow(PRISM_PRE * 0.9))
    expect(prismGlow(PRISM_PRE)).toBe(1)
    expect(prismGlow(PRISM_PRE + PRISM_AFTER)).toBe(0)
    expect(prismGlow(PRISM_PRE + PRISM_AFTER + 5)).toBe(0)
  })
})

describe('prism beam shimmer', () => {
  it('is faint, louder when closer, silent past 14 m', () => {
    expect(shimmerVolume(0)).toBeCloseTo(0.05)
    expect(shimmerVolume(3)).toBeGreaterThan(shimmerVolume(9))
    expect(shimmerVolume(14)).toBe(0)
    expect(shimmerVolume(40)).toBe(0)
  })
})

describe('prism egg', () => {
  it('looks plain until the ceremony reveals it', () => {
    expect(shellMutation('prism', false)).toBe('plain')
    expect(shellMutation('prism', true)).toBe('prism')
    expect(shellMutation('golden', false)).toBe('golden')
    expect(shellMutation('starry', true)).toBe('starry')
  })
})

describe('prism copy', () => {
  const banned = /magical|adorable|epic|ultimate|journey|whimsical|legendary|oops/i
  const emoji = /\p{Extended_Pictographic}/u
  for (const [lang, T] of [['en', EN], ['tr', TR]] as const) {
    it(`${lang}: every rival has prismSeen lines`, () => {
      for (const id of ['tansy', 'bram', 'nell'] as const) {
        const lines = T.RIVAL_LINES[id].prismSeen
        expect(lines.length).toBeGreaterThanOrEqual(2)
        for (const l of lines) { expect(l.length).toBeLessThanOrEqual(60); expect(l).not.toMatch(banned); expect(l).not.toMatch(emoji) }
      }
    })
    it(`${lang}: two prism lines per plaza villager`, () => {
      for (const id of ['hollis', 'wren', 'pim', 'dottie', 'marlow']) {
        const lines = T.SYS.prismVillage[id]
        expect(lines).toHaveLength(2)
        for (const l of lines) { expect(l.split('\n')).toHaveLength(2); expect(l).not.toMatch(banned); expect(l).not.toMatch(emoji) }
      }
    })
  }
})

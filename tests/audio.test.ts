import { describe, expect, it } from 'vitest'
import { AREAS, hash01, coinMidi, heartbeatGap, heartbeatGapByDist, midiToFreq, musicStep, rateLimiter, scaleNote, snoreVolume, stepSeconds, tierSting } from '../src/audio/theory'
import type { AreaId } from '../src/audio/theory'
import { createAudio } from '../src/audio/audio'

describe('note maths', () => {
  it('A4 = 440, octave doubles', () => {
    expect(midiToFreq(69)).toBeCloseTo(440)
    expect(midiToFreq(81)).toBeCloseTo(880)
  })
  it('scaleNote wraps octaves both ways', () => {
    const major = [0, 2, 4, 5, 7, 9, 11]
    expect(scaleNote(major, 60, 0)).toBe(60)
    expect(scaleNote(major, 60, 7)).toBe(72)
    expect(scaleNote(major, 60, 9)).toBe(76)
    expect(scaleNote(major, 60, -1)).toBe(59)
  })
})

describe('rateLimiter', () => {
  it('drops calls inside the gap', () => {
    const ok = rateLimiter(0.1)
    expect([ok(0), ok(0.05), ok(0.11), ok(0.15)]).toEqual([true, false, true, false])
  })
})

describe('musicStep', () => {
  const ids = Object.keys(AREAS) as AreaId[]
  it('is deterministic and in a sane range', () => {
    for (const id of ids) for (let s = 0; s < 64; s++) {
      const a = musicStep(id, s, { tension: false, night: false })
      expect(a).toEqual(musicStep(id, s, { tension: false, night: false }))
      for (const n of a) if (n.voice === 'lead' || n.voice === 'bass') expect(n.midi).toBeGreaterThan(20)
    }
  })
  it('lead notes stay in the area scale', () => {
    for (const id of ids) {
      const a = AREAS[id]
      for (let s = 0; s < 64; s++) for (const n of musicStep(id, s, { tension: false, night: false })) {
        if (n.voice === 'lead') expect(a.scale).toContain(((n.midi - a.root) % 12 + 12) % 12)
      }
    }
  })
  it('tension adds hats and pulse; night removes percussion', () => {
    const count = (o: { tension: boolean; night: boolean }, v: string) => {
      let c = 0
      for (let s = 0; s < 64; s++) c += musicStep('village', s, o).filter((n) => n.voice === v).length
      return c
    }
    expect(count({ tension: true, night: false }, 'hat')).toBeGreaterThan(count({ tension: false, night: false }, 'hat'))
    expect(count({ tension: true, night: false }, 'pulse')).toBeGreaterThan(0)
    expect(count({ tension: false, night: false }, 'pulse')).toBe(0)
    expect(count({ tension: true, night: true }, 'hat')).toBe(0)
  })
  it('night is slower, hash in [0,1)', () => {
    expect(stepSeconds(AREAS.village, true)).toBeGreaterThan(stepSeconds(AREAS.village, false))
    for (let i = 0; i < 100; i++) expect(hash01(i)).toBeGreaterThanOrEqual(0), expect(hash01(i)).toBeLessThan(1)
  })
})

describe('juice helpers', () => {
  it('heartbeat 60 -> 140 bpm as guardian closes', () => {
    expect(60 / heartbeatGapByDist(40)).toBeCloseTo(60)
    expect(60 / heartbeatGapByDist(0)).toBeCloseTo(140)
    expect(heartbeatGapByDist(5)).toBeLessThan(heartbeatGapByDist(10))
  })
  it('tiers escalate', () => {
    expect(tierSting('common').pad).toHaveLength(0)
    expect(tierSting('rare').pad.length).toBeGreaterThan(0)
    expect(tierSting('epic').drop && tierSting('epic').sparkle).toBe(true)
    expect(tierSting('nope')).toEqual(tierSting('common'))
  })
  it('coin pitch steps up and caps at 8', () => {
    expect(coinMidi(2)).toBeGreaterThan(coinMidi(1))
    expect(coinMidi(8)).toBe(coinMidi(20))
    expect(coinMidi(0)).toBe(coinMidi(1))
  })
})

describe('misc', () => {
  it('heartbeat quickens, snore fades', () => {
    expect(heartbeatGap(10)).toBeLessThan(heartbeatGap(0))
    expect(snoreVolume(0)).toBe(1)
    expect(snoreVolume(40)).toBe(0)
  })
  it('createAudio never throws without AudioContext', () => {
    const handlers: Record<string, (p: unknown) => void> = {}
    const ctx = {
      events: { on: (k: string, f: (p: unknown) => void) => { handlers[k] = f; return () => {} }, emit: () => {} },
      state: { settings: { sound: true, music: true, haptics: true } },
      player: { pos: { x: 0, z: 0 }, speed: 3, hidden: false },
      day: { phase: 'day' },
    }
    const a = createAudio(ctx as never)
    expect(() => { a.unlock(); a.update(0.016); handlers['egg:grab']?.({ who: 'player' }); handlers['pause']?.({ paused: true }) }).not.toThrow()
  })
})

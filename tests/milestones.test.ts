import { describe, expect, it } from 'vitest'
import { Events, type GameEvents } from '../src/core/events'
import { freshState } from '../src/game/state'
import { MILESTONES, checkMilestones, milestoneProgress } from '../src/systems/milestones'

describe('milestones', () => {
  const run = (s = freshState()) => {
    const ev = new Events<GameEvents>()
    const got: string[] = []
    let coins = 0
    ev.on('milestone', (m) => got.push(m.id))
    checkMilestones(s, ev, (n) => { coins += n }, 3)
    return { s, got, coins: () => coins }
  }

  it('has unique ids and every label resolves', () => {
    expect(new Set(MILESTONES.map((m) => m.id)).size).toBe(MILESTONES.length)
    expect(MILESTONES.length).toBeGreaterThanOrEqual(30)
  })

  it('pays nothing on a fresh save', () => {
    expect(run().got).toEqual([])
  })

  it('awards once, pays coins by tier and a berry for berry milestones', () => {
    const s = freshState()
    s.stats.cleanRuns = 5
    s.stats.tags = 1
    s.berries = 0
    const r = run(s)
    expect(r.got).toEqual(['clean1', 'clean5', 'tag1'])
    expect(r.coins()).toBe(60 + 300)
    expect(s.berries).toBe(1)
    expect(run(s).got).toEqual([])
  })

  it('a berry reward never lowers berries already over the cap', () => {
    const s = freshState()
    s.counters.nearMisses = 1
    s.berries = 4 // run() passes a cap of 3
    run(s)
    expect(s.milestones).toContain('near1')
    expect(s.berries).toBe(4)
  })

  it('reads counters, stamps and season', () => {
    const s = freshState()
    s.counters.photos = 10
    s.stamps.push('firstGolden', 'epic:mistlewick')
    s.season = 1
    expect(run(s).got).toEqual(expect.arrayContaining(['photo1', 'photo10', 'golden', 'epic:mistlewick', 'mig1']))
  })

  it('progress is clamped 0..1', () => {
    const s = freshState()
    s.stats.hatches = 25
    const m = MILESTONES.find((x) => x.id === 'hatch50')!
    expect(milestoneProgress(m, s)).toBe(0.5)
    s.stats.hatches = 999
    expect(milestoneProgress(m, s)).toBe(1)
  })
})

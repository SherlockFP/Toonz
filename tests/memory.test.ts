import { describe, expect, it } from 'vitest'
import { Events } from '../src/core/events'
import type { GameEvents } from '../src/core/events'
import { Rng } from '../src/core/rng'
import { CREATURES } from '../src/data/creatures'
import { BASE, bondLevel } from '../src/data/economy'
import { SYS } from '../src/data/text'
import { SYS as SYS_EN } from '../src/data/text.en'
import { SYS as SYS_TR } from '../src/data/text.tr'
import type { CreatureInstance, DayPhase, EggData, Origin } from '../src/data/types'
import { freshState } from '../src/game/state'
import { albumEntries, originLine, seedOf, traitIndex, traitLine } from '../src/systems/book'
import { trackRun } from '../src/systems/eggs'
import { ALBUM_CAP, Home, MIGRATE_HATCHES, localDay } from '../src/systems/home'

const T0 = 1_700_000_000_000
const DAY = 86_400_000

function setup(tweak?: (s: ReturnType<typeof freshState>) => void) {
  const state = freshState(T0)
  state.tutorial = -1
  tweak?.(state)
  const events = new Events<GameEvents>()
  const log: string[] = []
  events.on('bond:up', (p) => log.push(`bond:${p.uid}:${p.level}`))
  events.on('goodbye', (p) => log.push(`goodbye:${p.uid}:${p.how}`))
  events.on('coins', () => log.push('coins'))
  events.on('creature:retire', (p) => log.push(`retire:${p.uid}`))
  const home = new Home(state, events, new Rng(5), { autoCollect: true })
  return { state, events, home, log }
}
const mk = (uid: string, bond = 0, extra: Partial<CreatureInstance> = {}): CreatureInstance => ({ uid, defId: 'buttonback', mutation: 'plain', bornAt: T0, bond, ...extra })
const egg = (id = 'e1', extra: Partial<EggData> = {}): EggData => ({ id, creatureId: 'buttonback', biome: 'meadow', rarity: 'common', mutation: 'plain', ...extra })
const at = { x: 0, z: 0 }

describe('trackRun: the run is written onto the banked egg', () => {
  const run = (clock: { phase: DayPhase; day: number; hidden: boolean } = { phase: 'dusk', day: 3, hidden: false }) => {
    const events = new Events<GameEvents>()
    trackRun(events, () => clock)
    return events
  }
  it('records biome, phase and day at the grab, and the clean flag at the bank', () => {
    const ev = run()
    const e = egg()
    ev.emit('egg:grab', { who: 'player', egg: e, nestId: 'n', at })
    ev.emit('egg:bank', { who: 'player', egg: e, clean: true })
    expect(e.origin).toEqual({ biome: 'meadow', phase: 'dusk', day: 3, clean: true, chased: false, berry: false, hid: false })
  })
  it('chase, berry, cover and a rival tag all stick; a tag-dropped egg picked up again is the same run', () => {
    const ev = run()
    const e = egg()
    ev.emit('egg:grab', { who: 'player', egg: e, nestId: 'n', at })
    ev.emit('guardian:chase', { guardianId: 'motherClover', target: 'player' })
    ev.emit('player:hidden', { hidden: true })
    ev.emit('egg:drop', { who: 'player', egg: e, at, reason: 'tagged' })
    ev.emit('keeper:tag', { by: 'bram', target: 'player', at })
    ev.emit('egg:grab', { who: 'player', egg: e, nestId: 'n', at })
    ev.emit('berry:throw', { at })
    ev.emit('egg:bank', { who: 'player', egg: e, clean: false })
    expect(e.origin).toEqual({ biome: 'meadow', phase: 'dusk', day: 3, clean: false, chased: true, berry: true, hid: true, tagged: 'bram' })
  })
  it('ignores what happens while empty-handed, rival banks, and eggs that were not grabbed (bought)', () => {
    const ev = run()
    const e = egg()
    ev.emit('guardian:chase', { guardianId: 'motherClover', target: 'player' })
    ev.emit('egg:grab', { who: 'tansy', egg: e, nestId: 'n', at })
    ev.emit('egg:bank', { who: 'tansy', egg: e, clean: true })
    expect(e.origin).toBeUndefined()
    const bought = egg('b', { bought: true })
    ev.emit('egg:bank', { who: 'player', egg: bought, clean: true })
    expect(bought.origin).toBeUndefined()
  })
  it('a guardian catch ends the run: grabbing the same egg again starts fresh', () => {
    const clock: { phase: DayPhase; day: number; hidden: boolean } = { phase: 'night', day: 1, hidden: false }
    const ev = run(clock)
    const e = egg()
    ev.emit('egg:grab', { who: 'player', egg: e, nestId: 'n', at })
    ev.emit('guardian:chase', { guardianId: 'motherClover', target: 'player' })
    ev.emit('egg:drop', { who: 'player', egg: e, at, reason: 'caught' })
    clock.phase = 'dawn'
    ev.emit('egg:grab', { who: 'player', egg: e, nestId: 'n', at })
    ev.emit('egg:bank', { who: 'player', egg: e, clean: true })
    expect(e.origin).toMatchObject({ phase: 'dawn', chased: false })
  })
  it('a tag-dropped egg that rolls back to its nest ends the run: the next grab is a new story', () => {
    const clock: { phase: DayPhase; day: number; hidden: boolean } = { phase: 'night', day: 1, hidden: true }
    const ev = run(clock)
    const e = egg()
    ev.emit('egg:grab', { who: 'player', egg: e, nestId: 'n', at })
    ev.emit('guardian:chase', { guardianId: 'motherClover', target: 'player' })
    ev.emit('egg:drop', { who: 'player', egg: e, at, reason: 'tagged' })
    ev.emit('keeper:tag', { by: 'bram', target: 'player', at })
    ev.emit('egg:returned', { egg: e, nestId: 'n' })
    Object.assign(clock, { phase: 'day', day: 4, hidden: false })
    ev.emit('egg:grab', { who: 'player', egg: e, nestId: 'n', at })
    ev.emit('egg:bank', { who: 'player', egg: e, clean: true })
    expect(e.origin).toEqual({ biome: 'meadow', phase: 'day', day: 4, clean: true, chased: false, berry: false, hid: false })
  })
  it('another egg rolling home leaves the run alone', () => {
    const ev = run()
    const e = egg()
    ev.emit('egg:grab', { who: 'player', egg: e, nestId: 'n', at })
    ev.emit('egg:drop', { who: 'player', egg: e, at, reason: 'tagged' })
    ev.emit('keeper:tag', { by: 'bram', target: 'player', at })
    ev.emit('egg:returned', { egg: egg('other'), nestId: 'n' })
    ev.emit('egg:grab', { who: 'player', egg: e, nestId: 'n', at })
    ev.emit('egg:bank', { who: 'player', egg: e, clean: false })
    expect(e.origin).toMatchObject({ tagged: 'bram' })
  })
})

describe('hatch carries the story', () => {
  it('copies origin from the egg and rolls a stable trait 0..3 from the uid', () => {
    const { state, home } = setup()
    const origin: Origin = { biome: 'meadow', phase: 'night', day: 2, clean: true, chased: false, berry: false, hid: true }
    state.basket.push(egg('o', { origin }))
    home.tick(0.1, T0)
    const c = home.hatch(0, T0 + 60_000)!
    expect(c.origin).toEqual(origin)
    expect(c.trait).toBe(traitIndex(c.uid))
    expect(c.trait).toBeGreaterThanOrEqual(0)
    expect(c.trait).toBeLessThan(4)
    expect(traitLine(c)).toBe(SYS.memory.traits.buttonback[c.trait!])
  })
  it('trait rolls spread over all four slots', () => {
    const seen = new Set(Array.from({ length: 64 }, (_, i) => traitIndex(`c${i.toString(36)}`)))
    expect(seen.size).toBe(4)
  })
  it('old creatures without a trait still get a line', () => {
    expect(traitLine(mk('old'))).toBe(SYS.memory.traits.buttonback[seedOf('old') % 4])
  })
})

describe('originLine', () => {
  const o = (x: Partial<Origin>): Origin => ({ biome: 'marsh', phase: 'night', day: 3, clean: false, chased: false, berry: false, hid: false, ...x })
  it('is deterministic per uid and built from the facts', () => {
    const line = originLine(o({ tagged: 'bram' }), 'Siltpuff', 'Old Pondmaw', 'u1')
    expect(line).toBe(originLine(o({ tagged: 'bram' }), 'Siltpuff', 'Old Pondmaw', 'u1'))
    expect(line).toContain('Bram')
    expect(originLine(o({ clean: true }), 'Siltpuff', 'Old Pondmaw', 'u1')).not.toContain('Bram')
  })
  it('picks the template group from the facts', () => {
    const groups = SYS.memory.origin
    const f = { c: 'Siltpuff', g: 'Old Pondmaw', r: 'Bram', day: 4, when: SYS.memory.when.night, where: SYS.memory.where.marsh }
    const inGroup = (k: keyof typeof groups, line: string) => groups[k].some((t) => t(f) === line)
    for (let i = 0; i < 12; i++) {
      const u = `u${i}`
      expect(inGroup('tagged', originLine(o({ tagged: 'bram', clean: true }), 'Siltpuff', 'Old Pondmaw', u))).toBe(true)
      expect(inGroup('hidden', originLine(o({ clean: true, hid: true }), 'Siltpuff', 'Old Pondmaw', u))).toBe(true)
      expect(inGroup('clean', originLine(o({ clean: true }), 'Siltpuff', 'Old Pondmaw', u))).toBe(true)
      expect(inGroup('chasedBerry', originLine(o({ chased: true, berry: true }), 'Siltpuff', 'Old Pondmaw', u))).toBe(true)
      expect(inGroup('chased', originLine(o({ chased: true }), 'Siltpuff', 'Old Pondmaw', u))).toBe(true)
      expect(inGroup('berry', originLine(o({ berry: true }), 'Siltpuff', 'Old Pondmaw', u))).toBe(true)
      expect(inGroup('seen', originLine(o({}), 'Siltpuff', 'Old Pondmaw', u))).toBe(true)
    }
  })
  it('every template in en and tr fills cleanly', () => {
    for (const S of [SYS_EN, SYS_TR]) {
      const all = Object.values(S.memory.origin).flat()
      expect(all.length).toBeGreaterThanOrEqual(20)
      for (const t of all) {
        const line = t({ c: 'Siltpuff', g: 'Old Pondmaw', r: 'Bram', day: 4, when: S.memory.when.dusk, where: S.memory.where.woods })
        expect(line).not.toMatch(/undefined|NaN|\$\{/)
        expect(line.length).toBeLessThan(100)
      }
    }
  })
  it('every species has four traits in en and tr', () => {
    for (const S of [SYS_EN, SYS_TR]) for (const c of CREATURES) {
      expect(S.memory.traits[c.id]).toHaveLength(4)
      for (const t of S.memory.traits[c.id]) expect(t.length).toBeGreaterThan(5)
    }
  })
})

describe('bond: time together, never decay', () => {
  it('first pat of each local day gives +5, later pats +1, and emits bond:up on level rises', () => {
    const { state, home, log } = setup()
    state.pens.push(mk('u'))
    home.pat('u', T0)
    expect(state.pens[0].bond).toBe(BASE.bondFirstPat)
    expect(state.pens[0].patDay).toBe(localDay(T0))
    expect(log).toContain(`bond:u:${bondLevel(BASE.bondFirstPat)}`)
    home.tick(3, T0)
    home.pat('u', T0 + 1000)
    expect(state.pens[0].bond).toBe(BASE.bondFirstPat + BASE.bondPerPat)
    home.tick(3, T0)
    home.pat('u', T0 + DAY)
    expect(state.pens[0].bond).toBe(2 * BASE.bondFirstPat + BASE.bondPerPat)
    expect(log.filter((l) => l.startsWith('bond:'))).toEqual(['bond:u:1', 'bond:u:2'])
  })
  it('days away cost nothing', () => {
    const { state, home } = setup()
    state.pens.push(mk('u', 20))
    home.tick(1, T0)
    home.applyOffline(T0 + 30 * DAY)
    home.tick(1, T0 + 30 * DAY)
    expect(state.pens[0].bond).toBe(20)
  })
  it('banking with a buddy +2; a bought egg does not count', () => {
    const { state, events } = setup()
    state.pens.push(mk('b', 8))
    state.buddy = 'b'
    events.emit('egg:bank', { who: 'player', egg: egg('x'), clean: false })
    expect(state.pens[0].bond).toBe(8 + BASE.bondBank)
    events.emit('egg:bank', { who: 'player', egg: egg('y', { bought: true }), clean: false })
    events.emit('egg:bank', { who: 'tansy', egg: egg('z'), clean: false })
    expect(state.pens[0].bond).toBe(8 + BASE.bondBank)
  })
  it('bondGift +2', () => {
    const { state, home, log } = setup()
    state.pens.push(mk('g', 15))
    home.bondGift('g')
    expect(state.pens[0].bond).toBe(15 + BASE.bondGift)
    expect(log).toContain('bond:g:3')
    home.bondGift('missing')
  })
})

describe('goodbyes go in the album', () => {
  it('retire writes the entry and says goodbye before paying', () => {
    const origin: Origin = { biome: 'meadow', phase: 'dawn', day: 0, clean: true, chased: false, berry: false, hid: false }
    const { state, home, log } = setup((s) => { s.season = 2 })
    state.pens.push(mk('r', 12, { nick: 'Pip', origin, bornAt: T0 - 3 * DAY - 5 }))
    home.retire('r', T0)
    expect(albumEntries(state)).toEqual([{ uid: 'r', defId: 'buttonback', mutation: 'plain', nick: 'Pip', bond: 12, origin, days: 3, season: 2, how: 'sanctuary', at: T0 }])
    expect(log.indexOf('goodbye:r:sanctuary')).toBeLessThan(log.indexOf('coins'))
    expect(log.indexOf('coins')).toBeLessThan(log.indexOf('retire:r'))
    expect(state.coins).toBeGreaterThan(0)
    home.retire('r', T0)
    expect(state.album).toHaveLength(1)
  })
  it('migration remembers the whole flock before the wipe, newest first, capped', () => {
    const { state, home, log } = setup((s) => {
      s.projects = ['boardwalk', 'lanterns', 'ladder']
      s.stats.hatches = MIGRATE_HATCHES
      s.totalEarned = 1e8
      s.album = Array.from({ length: ALBUM_CAP }, (_, i) => ({ uid: `old${i}`, defId: 'buttonback', mutation: 'plain' as const, bond: 0, days: 0, season: 0, how: 'sanctuary' as const, at: T0 - DAY }))
    })
    state.pens.push(mk('a'), mk('b'))
    state.porch.push(mk('c'))
    expect(home.migrate(T0)).toBe(true)
    expect(state.pens).toEqual([])
    expect(state.album).toHaveLength(ALBUM_CAP)
    expect(state.album.slice(0, 4).map((a) => a.uid)).toEqual(['a', 'b', 'c', 'old0'])
    expect(state.album[0]).toMatchObject({ how: 'migration', season: 0, at: T0 })
    expect(log.filter((l) => l.startsWith('goodbye'))).toEqual(['goodbye:a:migration', 'goodbye:b:migration', 'goodbye:c:migration'])
  })
})

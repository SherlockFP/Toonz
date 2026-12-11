import { beforeEach, describe, expect, it } from 'vitest'
import { CREATURES } from '../src/data/creatures'
import { SAVE_KEY, SAVE_VERSION, freshState, loadState, migrate, writeState } from '../src/game/state'

const NOW = 2_000_000_000_000
const cid = CREATURES[0].id
const pet = (uid: string, defId = cid) => ({ uid, defId, mutation: 'plain', bornAt: 1, bond: 3 })

function mockStorage() {
  const m = new Map<string, string>()
  ;(globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  }
  return m
}

describe('migrate', () => {
  it('non-objects give a fresh state', () => {
    for (const bad of [null, undefined, 5, 'x', [], true]) expect(migrate(bad, NOW)).toEqual(freshState(NOW))
  })

  it('v1 save gains every newer field and keeps its data', () => {
    const old = { v: 1, coins: 120, totalEarned: 500, berries: 3, pens: [pet('a')], upgrades: { pens: 2 }, tutorial: -1 }
    const s = migrate(old, NOW)
    expect(s.coins).toBe(120)
    expect(s.pens).toHaveLength(1)
    expect(s.upgrades).toMatchObject({ pens: 2, nursery: 0, lamp: 0 })
    expect(s.buddy).toBeNull()
    expect(s.feathers).toBe(0)
    expect(s.season).toBe(0)
    expect(s.wardrobe.hat).toBe('beanie')
    expect(s.tutorial).toBe(-1)
    expect(s.v).toBe(SAVE_VERSION)
    expect(Object.keys(s.rivals)).toEqual(['tansy', 'bram', 'nell'])
  })

  it('a good save round-trips unchanged', () => {
    const g = freshState(NOW)
    g.coins = 77
    g.pens = [pet('a') as never]
    g.buddy = 'a'
    g.feathers = 4
    g.season = 2
    g.book = { [`${cid}:plain`]: 2 }
    g.stamps = ['x']
    g.wardrobe = { hat: 'straw', colour: '#ff4d6d', owned: ['hat:beanie', 'colour:#ffc928', 'hat:straw', 'colour:#ff4d6d'] }
    const back = migrate(JSON.parse(JSON.stringify(g)), NOW)
    expect(back).toEqual(g)
  })

  it('coerces wrong numeric types', () => {
    const s = migrate({ coins: NaN, totalEarned: -5, berries: 'many', feathers: -2, season: 1.7, stats: { hatches: -1, pats: '4', runs: 9 }, upgrades: { pens: -3, lamp: NaN } }, NOW)
    expect(s.coins).toBe(0)
    expect(s.totalEarned).toBe(0)
    expect(s.berries).toBe(1)
    expect(s.feathers).toBe(0)
    expect(s.season).toBe(1)
    expect(s.stats).toMatchObject({ hatches: 0, pats: 0, runs: 9 })
    expect(s.upgrades.pens).toBe(0)
    expect(s.upgrades.lamp).toBe(0)
  })

  it('JSON null (from NaN/Infinity) is survivable', () => {
    const s = migrate(JSON.parse(JSON.stringify({ coins: Infinity, lastSeen: NaN, created: NaN })), NOW)
    expect(s.coins).toBe(0)
    expect(s.lastSeen).toBe(NOW)
    expect(s.created).toBe(NOW)
  })

  it('non-array collections become empty arrays', () => {
    const s = migrate({ pens: {}, porch: 'x', basket: 7, requests: { a: 1 }, stamps: null, projects: 'boardwalk', incubators: 'no' }, NOW)
    expect(s.pens).toEqual([])
    expect(s.porch).toEqual([])
    expect(s.basket).toEqual([])
    expect(s.requests).toEqual([])
    expect(s.stamps).toEqual([])
    expect(s.projects).toEqual([])
    expect(s.incubators).toEqual(freshState(NOW).incubators)
  })

  it('filters junk entries but keeps good ones', () => {
    const s = migrate({ stamps: ['a', 3, null, 'b'], pens: [null, 4, pet('ok'), pet('ghost', 'nope'), { defId: cid }], porch: [pet('p', 'zzz')] }, NOW)
    expect(s.stamps).toEqual(['a', 'b'])
    expect(s.pens.map((c) => c.uid)).toEqual(['ok'])
    expect(s.porch).toEqual([])
  })

  it('drops unknown-species eggs, repairs unknown mutation', () => {
    const s = migrate({ basket: [{ id: 'e1', creatureId: 'gone' }, { id: 'e2', creatureId: cid, mutation: 'shiny' }] }, NOW)
    expect(s.basket).toHaveLength(1)
    expect(s.basket[0]).toMatchObject({ id: 'e2', creatureId: cid, mutation: 'plain' })
  })

  it('repairs incubators with missing fields', () => {
    const s = migrate({ incubators: [{ egg: { id: 'e', creatureId: cid } }, { egg: { creatureId: 'gone' }, startedAt: 5, hatchMs: 9 }, null] }, NOW)
    expect(s.incubators).toHaveLength(3)
    expect(s.incubators[0].egg?.creatureId).toBe(cid)
    expect(s.incubators[0].startedAt).toBe(NOW)
    expect(s.incubators[0].hatchMs).toBe(0)
    expect(s.incubators[1]).toEqual({ egg: null, startedAt: 0, hatchMs: 0 })
    expect(s.incubators[2]).toEqual({ egg: null, startedAt: 0, hatchMs: 0 })
  })

  it('garbage incubator entries keep slot count as empty slots', () => {
    const empty = { egg: null, startedAt: 0, hatchMs: 0 }
    expect(migrate({ incubators: [null, 3] }, NOW).incubators).toEqual([empty, empty])
  })

  it('buddy pointing nowhere becomes null, valid buddy kept', () => {
    expect(migrate({ buddy: 'x', pens: [pet('a')] }, NOW).buddy).toBeNull()
    expect(migrate({ buddy: 42, pens: [pet('a')] }, NOW).buddy).toBeNull()
    expect(migrate({ buddy: 'a', pens: [pet('a')] }, NOW).buddy).toBe('a')
    expect(migrate({ buddy: 'a', pens: [pet('a', 'nope')] }, NOW).buddy).toBeNull()
  })

  it('wardrobe hat not owned or invalid falls back to beanie', () => {
    expect(migrate({ wardrobe: { hat: 'cap', colour: '#ff0000', owned: ['hat:beanie'] } }, NOW).wardrobe.hat).toBe('beanie')
    expect(migrate({ wardrobe: { hat: 'crown', owned: ['hat:crown'] } }, NOW).wardrobe.hat).toBe('beanie')
    const w = migrate({ wardrobe: { hat: 'cap', colour: '#ff0000', owned: ['hat:cap'] } }, NOW).wardrobe
    expect(w.hat).toBe('cap')
    expect(w.colour).toBe('#ff0000')
    expect(w.owned).toContain('hat:beanie')
  })

  it('bad wardrobe shapes do not crash', () => {
    for (const wardrobe of [null, 3, 'x', { owned: 'no', colour: 5 }]) {
      const w = migrate({ wardrobe }, NOW).wardrobe
      expect(w.hat).toBe('beanie')
      expect(w.colour).toBe('#ffc928')
      expect(Array.isArray(w.owned)).toBe(true)
    }
  })

  it('clamps lastSeen and created from the future', () => {
    const s = migrate({ lastSeen: NOW + 1e9, created: NOW + 5 }, NOW)
    expect(s.lastSeen).toBe(NOW)
    expect(s.created).toBe(NOW)
    expect(migrate({ lastSeen: NOW - 1000 }, NOW).lastSeen).toBe(NOW - 1000)
  })

  it('requests: coerces numbers, drops malformed', () => {
    const good = { id: 'r1', kind: 'patTimes', by: 'Mo', text: 'Pat', target: '', need: 5, have: 99, reward: { coins: 10, berries: -1 } }
    const s = migrate({ requests: [good, { id: 'bad' }, null, { ...good, id: 'r2', need: 'x', have: NaN }] }, NOW)
    expect(s.requests.map((r) => r.id)).toEqual(['r1', 'r2'])
    expect(s.requests[0].have).toBe(5)
    expect(s.requests[0].reward).toEqual({ coins: 10 })
    expect(s.requests[1]).toMatchObject({ need: 1, have: 0 })
  })

  it('rivals and settings: partial / wrong types', () => {
    const s = migrate({ rivals: { tansy: { banked: 'x', beat: 99 }, bram: 4 }, settings: { sound: 'yes', music: false } }, NOW)
    expect(s.rivals.tansy).toEqual({ banked: 0, daresWon: 0, beat: 5 })
    expect(s.rivals.bram).toEqual({ banked: 0, daresWon: 0, beat: 0 })
    expect(s.rivals.nell).toBeDefined()
    expect(s.settings.sound).toBe(true)
    expect(s.settings.music).toBe(false)
  })

  it('book drops bad counts', () => {
    expect(migrate({ book: { 'a:plain': 3.9, 'b:plain': -1, 'c:plain': 'x' } }, NOW).book).toEqual({ 'a:plain': 3 })
    expect(migrate({ book: [] }, NOW).book).toEqual({})
  })

  it('prototype pollution keys do not leak', () => {
    const s = migrate(JSON.parse('{"__proto__":{"coins":9},"upgrades":{"__proto__":{"x":1}}}'), NOW)
    expect(s.coins).toBe(0)
    expect(({} as Record<string, unknown>).x).toBeUndefined()
  })

  it('never throws on hostile input', () => {
    const hostile = [{ pens: [{ get uid() { throw new Error('x') } }] }, { upgrades: null, rivals: null, stats: null, settings: null, wardrobe: null }]
    for (const h of hostile) expect(() => migrate(h, NOW)).not.toThrow()
  })
})

describe('loadState / writeState', () => {
  let store: Map<string, string>
  beforeEach(() => { store = mockStorage() })

  it('empty storage gives fresh state', () => {
    expect(loadState(NOW)).toEqual(freshState(NOW))
  })

  it('write then load round-trips', () => {
    const s = freshState(NOW)
    s.coins = 42
    writeState(s, NOW)
    expect(loadState(NOW + 10).coins).toBe(42)
  })

  it('truncated JSON: raw kept under .corrupt, fresh state returned', () => {
    const txt = '{"v":1,"coins":50,"pens":[{"uid":"a"'
    store.set(SAVE_KEY, txt)
    const s = loadState(NOW)
    expect(s).toEqual(freshState(NOW))
    expect(store.get(SAVE_KEY + '.corrupt')).toBe(txt)
  })

  it('corrupt main falls back to .prev', () => {
    const a = freshState(NOW)
    a.coins = 10
    writeState(a, NOW)
    const b = { ...a, coins: 20 }
    writeState(b, NOW + 1)
    expect(JSON.parse(store.get(SAVE_KEY + '.prev')!).coins).toBe(10)
    store.set(SAVE_KEY, '{"coins":2')
    expect(loadState(NOW + 2).coins).toBe(10)
    expect(store.get(SAVE_KEY + '.corrupt')).toBe('{"coins":2')
  })

  it('non-object JSON counts as corrupt', () => {
    store.set(SAVE_KEY, '[1,2]')
    expect(loadState(NOW)).toEqual(freshState(NOW))
    expect(store.get(SAVE_KEY + '.corrupt')).toBe('[1,2]')
  })

  it('a corrupt main never overwrites a good .prev on the next write', () => {
    const a = freshState(NOW)
    a.coins = 10
    writeState(a, NOW)
    writeState({ ...a, coins: 11 }, NOW + 1)
    store.set(SAVE_KEY, 'garbage')
    writeState({ ...a, coins: 12 }, NOW + 2)
    expect(JSON.parse(store.get(SAVE_KEY + '.prev')!).coins).toBe(10)
  })

  it('a quota failure on the .prev backup still writes the main save', () => {
    const store = mockStorage()
    const a = freshState(NOW)
    writeState(a, NOW)
    const ls = globalThis.localStorage
    ;(globalThis as { localStorage?: unknown }).localStorage = {
      getItem: (k: string) => ls.getItem(k),
      setItem: (k: string, v: string) => { if (k.endsWith('.prev')) throw new Error('quota'); ls.setItem(k, v) },
    }
    writeState({ ...a, coins: 77 }, NOW + 1)
    expect(JSON.parse(store.get(SAVE_KEY)!).coins).toBe(77)
  })

  it('an out-of-range tutorial value falls back to 0', () => {
    expect(migrate({ v: SAVE_VERSION, tutorial: 99 }, NOW).tutorial).toBe(0)
  })

  it('throwing storage does not crash', () => {
    ;(globalThis as { localStorage?: unknown }).localStorage = {
      getItem: () => { throw new Error('blocked') },
      setItem: () => { throw new Error('full') },
    }
    expect(loadState(NOW)).toEqual(freshState(NOW))
    expect(() => writeState(freshState(NOW), NOW)).not.toThrow()
  })
})

describe('post-launch fields survive a reload', () => {
  it('keeps quest, milestones, counters, finds, decor and daily', () => {
    const s = freshState(T0_RELOAD)
    s.quest = 3
    s.milestones = ['clean1']
    s.counters = { photos: 2 }
    s.finds = { pebble: 1 }
    s.decor = { owned: ['lantern'], placed: [{ item: 'lantern', slot: 2, rot: 1 }] }
    s.daily = { last: '2026-12-10', stored: 2 }
    const back = migrate(JSON.parse(JSON.stringify(s)), T0_RELOAD)
    expect(back.quest).toBe(3)
    expect(back.milestones).toEqual(['clean1'])
    expect(back.counters).toEqual({ photos: 2 })
    expect(back.finds).toEqual({ pebble: 1 })
    expect(back.decor).toEqual({ owned: ['lantern'], placed: [{ item: 'lantern', slot: 2, rot: 1 }] })
    expect(back.daily).toEqual({ last: '2026-12-10', stored: 2 })
  })

  it('keeps negative decor rotations, drops junk ones', () => {
    const placed = [{ item: 'lantern', slot: 0, rot: -1.5 }, { item: 'lantern', slot: 1, rot: -9 }, { item: 'lantern', slot: 2, rot: 'x' }]
    const back = migrate({ decor: { owned: ['lantern'], placed } }, T0_RELOAD)
    expect(back.decor.placed.map((p) => p.rot)).toEqual([-1.5, 0, 0])
  })
})
const T0_RELOAD = 1_700_000_000_000

describe('memory fields survive a reload', () => {
  it('keeps origin, trait, patDay and the album; drops junk', () => {
    const now = 1_700_000_000_000
    const s = freshState(now)
    const origin = { biome: 'meadow' as const, phase: 'dawn' as const, day: 3, clean: true, chased: false, berry: true, hid: true, tagged: 'bram' as const }
    s.pens = [{ uid: 'c1', defId: CREATURES[0].id, mutation: 'plain', bornAt: now - 1000, bond: 4, origin, trait: 2, patDay: '2026-12-11' }]
    s.album = [{ uid: 'c0', defId: CREATURES[0].id, mutation: 'golden', nick: 'Pip', bond: 30, origin, days: 6, season: 1, how: 'migration', at: now - 5 }]
    const back = migrate(JSON.parse(JSON.stringify(s)), now)
    expect(back.pens[0].origin).toEqual(origin)
    expect(back.pens[0].trait).toBe(2)
    expect(back.pens[0].patDay).toBe('2026-12-11')
    expect(back.album).toEqual(s.album)
    const junk = migrate({ ...JSON.parse(JSON.stringify(s)), album: [{ uid: 1 }, { uid: 'x', defId: 'nope' }] }, now)
    expect(junk.album).toEqual([])
  })
})

import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { Events } from '../src/core/events'
import type { GameEvents } from '../src/core/events'
import { Rng } from '../src/core/rng'
import { BASE, PROJECTS, UPGRADES } from '../src/data/economy'
import { SYS, TUTORIAL } from '../src/data/text'
import type { CreatureInstance, EggData, RequestState } from '../src/data/types'
import type { Ctx } from '../src/game/context'
import { freshState } from '../src/game/state'
import { bookEntries, bookSummary } from '../src/systems/book'
import { checkMilestones, milestoneLabel, MILESTONES } from '../src/systems/milestones'
import { Home, hatchBonus, stampLabel, streakMult, unseenBonus } from '../src/systems/home'
import { createStand } from '../src/systems/stand'

const T0 = 1_700_000_000_000

function setup(tweak?: (s: ReturnType<typeof freshState>) => void, autoCollect = true) {
  const state = freshState(T0)
  state.tutorial = -1
  tweak?.(state)
  const events = new Events<GameEvents>()
  const log: { type: string; payload: any }[] = []
  for (const t of ['hatch', 'incubator:ready', 'coins', 'creature:pat', 'request:done', 'request:progress', 'project:funded', 'stamp', 'toast', 'upgrade', 'creature:retire', 'coin:collect'] as const) {
    events.on(t, (payload) => log.push({ type: t, payload }))
  }
  const home = new Home(state, events, new Rng(7), { autoCollect })
  return { state, events, home, log }
}
const egg = (creatureId = 'buttonback', mutation: EggData['mutation'] = 'plain', id = 'e' + Math.random()): EggData => ({
  id, creatureId, biome: 'meadow', rarity: 'common', mutation,
})
const mk = (defId: string, mutation: CreatureInstance['mutation'] = 'plain', bond = 0, id = defId + mutation + bond): CreatureInstance => ({
  uid: id, defId, mutation, bornAt: T0, bond,
})
const bank = (events: Events<GameEvents>, e: EggData, clean = false, who: 'player' | 'tansy' = 'player') => events.emit('egg:bank', { who, egg: e, clean })

describe('income', () => {
  it('sums creature income with mutation and bond multipliers', () => {
    const { state, home } = setup()
    state.pens.push(mk('buttonback'), mk('tasselhop', 'golden'), mk('cupbill', 'starry', 8, 'b'))
    // 1 + 3*5 + 22*3*(1+2*0.05)
    expect(home.incomePerSecond()).toBeCloseTo(1 + 15 + 66 * 1.1)
  })
  it('ignores porch creatures', () => {
    const { state, home } = setup()
    state.porch.push(mk('buttonback'))
    expect(home.incomePerSecond()).toBe(0)
  })
  it('tick adds whole coins, keeps the remainder, emits coins about once a second', () => {
    const { state, home, log } = setup()
    state.pens.push(mk('buttonback')) // 1/s
    for (let i = 0; i < 25; i++) home.tick(0.04, T0 + i * 40) // 1.0 s
    expect(state.coins).toBe(1)
    expect(state.totalEarned).toBe(1)
    expect(log.filter((l) => l.type === 'coins')).toHaveLength(1)
    home.tick(0.5, T0 + 2000)
    expect(state.coins).toBe(1)
    home.tick(0.5, T0 + 2500)
    expect(state.coins).toBe(2)
  })
})

describe('offline', () => {
  it('pays half rate and caps at the offline limit', () => {
    const { state, home } = setup((s) => s.pens.push(mk('buttonback')))
    const r = home.applyOffline(T0 + 3600_000)
    expect(r.seconds).toBe(3600)
    expect(r.coins).toBe(Math.floor(3600 * BASE.offlineRate))
    expect(state.lastSeen).toBe(T0 + 3600_000)
    const { home: h2, state: s2 } = setup((s) => s.pens.push(mk('buttonback')))
    const r2 = h2.applyOffline(T0 + 100 * 3600_000)
    expect(r2.seconds).toBe(BASE.offlineCapHours * 3600)
    expect(s2.coins).toBe(Math.floor(BASE.offlineCapHours * 3600 * BASE.offlineRate))
  })
  it('treats a clock set back as zero time away', () => {
    const { state, home } = setup((s) => s.pens.push(mk('buttonback')))
    const r = home.applyOffline(T0 - 5000)
    expect(r).toEqual({ seconds: 0, coins: 0, readyEggs: 0 })
    expect(state.coins).toBe(0)
    expect(state.lastSeen).toBe(T0 - 5000)
  })
  it('setting the clock forward, back (reload clamps lastSeen) and forward again pays the cap only once', () => {
    const { state, home } = setup((s) => s.pens.push(mk('buttonback')))
    const cap = BASE.offlineCapHours * 3600_000
    expect(home.applyOffline(T0 + cap).seconds).toBe(cap / 1000)
    const paid = state.coins
    for (let i = 0; i < 3; i++) {
      state.lastSeen = T0 // what migrate does with a future lastSeen after the clock goes back
      expect(home.applyOffline(T0).seconds).toBe(0)
      expect(home.applyOffline(T0 + cap).seconds).toBe(0)
    }
    expect(state.coins).toBe(paid)
    expect(home.applyOffline(T0 + cap + 3600_000).seconds).toBe(3600) // real time after the high mark still pays
  })
  it('counts incubators that finished while away', () => {
    const { state, home } = setup()
    state.incubators[0] = { egg: egg(), startedAt: T0, hatchMs: 15000 }
    expect(home.applyOffline(T0 + 20_000).readyEggs).toBe(1)
    const { state: s2, home: h2 } = setup()
    s2.incubators[0] = { egg: egg(), startedAt: T0, hatchMs: 15000 }
    expect(h2.applyOffline(T0 + 5_000).readyEggs).toBe(0)
  })
})

describe('banking and incubators', () => {
  it('player bank fills a free incubator, extras wait in the basket', () => {
    const { state, events } = setup()
    bank(events, egg('buttonback', 'plain', 'a'))
    bank(events, egg('buttonback', 'plain', 'b'))
    expect(state.incubators[0].egg?.id).toBe('a')
    expect(state.basket.map((e) => e.id)).toEqual(['b'])
    expect(state.stats.runs).toBe(2)
  })
  it('rival bank only counts for the rival', () => {
    const { state, events } = setup()
    bank(events, egg(), false, 'tansy')
    expect(state.rivals.tansy.banked).toBe(1)
    expect(state.basket).toHaveLength(0)
    expect(state.incubators[0].egg).toBeNull()
  })
  it('clean run pays a bonus from creature income and stamps it', () => {
    const { state, events } = setup()
    state.requests.length = 0 // a open cleanRun request would add its reward
    bank(events, egg('tasselhop', 'plain'), true)
    expect(state.coins).toBe(Math.round(3 * 60 * BASE.cleanRunBonus))
    expect(state.stats.cleanRuns).toBe(1)
    expect(state.stamps).toContain('cleanRun')
  })
  it('hatchMs follows the lamp and bottoms out at 30%', () => {
    const { state, home } = setup((s) => (s.stats.hatches = 1))
    const e = egg('tasselhop') // 35 s
    expect(home.hatchMs(e)).toBe(35000)
    state.upgrades.lamp = 2
    expect(home.hatchMs(e)).toBeCloseTo(35000 * 0.76)
    state.upgrades.lamp = 10
    expect(home.hatchMs(e)).toBeCloseTo(35000 * 0.3)
  })
  it('tick moves basket eggs into free incubators and announces ready once', () => {
    const { state, home, log } = setup()
    state.basket.push(egg('buttonback', 'plain', 'x'))
    home.tick(0.016, T0)
    const slot = state.incubators[0]
    expect(slot.egg?.id).toBe('x')
    const ready = slot.startedAt + slot.hatchMs
    home.tick(0.016, ready - 1)
    expect(log.filter((l) => l.type === 'incubator:ready')).toHaveLength(0)
    home.tick(0.016, ready)
    home.tick(0.016, ready + 100)
    expect(log.filter((l) => l.type === 'incubator:ready')).toHaveLength(1)
  })
  it('a start time in the future (clock moved back) is pulled to now', () => {
    const { state, home } = setup()
    state.incubators[0] = { egg: egg(), startedAt: T0 + 999_999, hatchMs: 15000 }
    home.tick(0.016, T0)
    expect(state.incubators[0].startedAt).toBe(T0)
  })
})

describe('hatching', () => {
  const ready = (_home: Home, state: ReturnType<typeof freshState>, e: EggData, slot = 0) => {
    state.incubators[slot] = { egg: e, startedAt: T0, hatchMs: 1000 }
    return T0 + 1000
  }
  it('refuses until ready', () => {
    const { home, state } = setup()
    state.incubators[0] = { egg: egg(), startedAt: T0, hatchMs: 1000 }
    expect(home.hatch(0, T0 + 999)).toBeNull()
    expect(state.stats.hatches).toBe(0)
    expect(home.hatch(5, T0)).toBeNull()
  })
  it('creates a pen creature, updates book, stats, stamps and events', () => {
    const { home, state, log } = setup()
    const now = ready(home, state, egg('buttonback', 'golden'))
    const c = home.hatch(0, now)!
    expect(state.pens).toEqual([c])
    expect(state.book['buttonback:golden']).toBe(1)
    expect(state.stats.hatches).toBe(1)
    expect(state.stamps).toEqual(expect.arrayContaining(['firstHatch', 'hatch:buttonback', 'firstGolden']))
    expect(state.incubators[0].egg).toBeNull()
    expect(log.find((l) => l.type === 'hatch')!.payload.first).toBe(true)
    const now2 = ready(home, state, egg('buttonback', 'golden'))
    home.hatch(0, now2)
    expect(log.filter((l) => l.type === 'hatch')[1].payload.first).toBe(false)
    expect(state.book['buttonback:golden']).toBe(2)
  })
  it('overflow goes to the porch, and a new pen pulls it into the yard', () => {
    const { home, state } = setup((s) => { s.coins = 1e6; s.stats.hatches = 1 })
    for (let i = 0; i < 4; i++) home.hatch(0, ready(home, state, egg()))
    expect(state.pens).toHaveLength(3)
    expect(state.porch).toHaveLength(1)
    expect(home.buyUpgrade('pens')).toBe(true)
    expect(state.pens).toHaveLength(4)
    expect(state.porch).toHaveLength(0)
  })
  it('all<Biome> stamp after all three species hatched', () => {
    const { home, state } = setup()
    for (const id of ['buttonback', 'tasselhop', 'cloverhorn']) home.hatch(0, ready(home, state, egg(id)))
    expect(state.stamps).toContain('allMeadow')
    expect(bookSummary(state).found).toBe(3)
  })
  it('epics: own stamp + toast on first hatch, allEpics at four, no allMeadow credit', () => {
    const { home, state, log } = setup()
    const ids = ['mistlewick', 'puddlequill', 'lanterncub', 'starhoof']
    home.hatch(0, ready(home, state, { ...egg('mistlewick'), rarity: 'epic' }))
    expect(state.stamps).toContain('epic:mistlewick')
    expect(stampLabel('epic:mistlewick')).toBe(SYS.milestoneEpic('Mistlewick')) // localized, not a hardcoded English 'Met'
    expect(state.stamps).not.toContain('allMeadow')
    expect(log.filter((l) => l.type === 'toast')).toHaveLength(1)
    home.hatch(0, ready(home, state, { ...egg('mistlewick'), rarity: 'epic' }))
    expect(log.filter((l) => l.type === 'toast')).toHaveLength(1)
    expect(state.stamps).not.toContain('allEpics')
    for (const id of ids.slice(1)) home.hatch(0, ready(home, state, { ...egg(id), rarity: 'epic' }))
    expect(state.stamps).toContain('allEpics')
  })
  it('hatching pulls the next basket egg into the free slot', () => {
    const { home, state } = setup()
    state.basket.push(egg('tasselhop', 'plain', 'next'))
    home.hatch(0, ready(home, state, egg()))
    expect(state.incubators[0].egg?.id).toBe('next')
  })
})

describe('first egg', () => {
  it('hatches in 8 seconds, later eggs use their normal time', () => {
    const { home, state, events } = setup()
    bank(events, egg('cloverhorn', 'plain', 'first'))
    expect(state.incubators[0].hatchMs).toBe(8000)
    const slot = state.incubators[0]
    expect(home.hatch(0, slot.startedAt + 8000)).not.toBeNull()
    expect(home.hatchMs(egg('buttonback'))).toBe(15000)
  })
})

describe('pat and retire', () => {
  it('pat adds bond with a 2.5 s cooldown and flags level ups (first pat of the day +5, then +1)', () => {
    const { home, state, log } = setup()
    state.pens.push(mk('buttonback', 'plain', 0, 'u'))
    home.pat('u', T0)
    expect(state.pens[0].bond).toBe(5)
    expect(log.find((l) => l.type === 'creature:pat')!.payload.bondLevelUp).toBe(true)
    home.pat('u', T0)
    expect(state.pens[0].bond).toBe(5)
    home.tick(2.6, T0)
    home.pat('u', T0)
    expect(state.pens[0].bond).toBe(6)
    expect(log.filter((l) => l.type === 'creature:pat')[1].payload.bondLevelUp).toBe(false)
    expect(state.stats.pats).toBe(2)
    home.pat('missing')
    expect(state.stats.pats).toBe(2)
  })
  it('bond level 5 gives the stamp', () => {
    const { home, state } = setup()
    state.pens.push(mk('buttonback', 'plain', 49, 'u'))
    home.pat('u')
    expect(state.stamps).toContain('bond5')
  })
  it('retire pays income x seconds, frees the pen, promotes the porch', () => {
    const { home, state, log } = setup()
    state.pens.push(mk('tasselhop', 'plain', 0, 'u'))
    state.porch.push(mk('buttonback', 'plain', 0, 'p'))
    home.retire('u')
    expect(state.coins).toBe(3 * BASE.retireIncomeSeconds)
    expect(state.pens.map((c) => c.uid)).toEqual(['p'])
    expect(log.find((l) => l.type === 'creature:retire')!.payload.coins).toBe(3 * BASE.retireIncomeSeconds)
    home.retire('u')
    expect(state.coins).toBe(3 * BASE.retireIncomeSeconds)
  })
})

describe('upgrades', () => {
  it('costs follow UPGRADES and cap at maxLevel', () => {
    const { home, state } = setup()
    expect(home.upgradeCost('pens')).toBe(UPGRADES.pens.cost(0))
    state.upgrades.nursery = 2
    expect(home.upgradeCost('nursery')).toBe(Infinity)
    state.coins = 1e9
    expect(home.buyUpgrade('nursery')).toBe(false)
  })
  it('needs enough coins and deducts the cost', () => {
    const { home, state } = setup()
    state.coins = UPGRADES.pens.cost(0) - 1
    expect(home.buyUpgrade('pens')).toBe(false)
    state.coins++
    expect(home.buyUpgrade('pens')).toBe(true)
    expect(state.coins).toBe(0)
    expect(home.penCapacity()).toBe(BASE.pens + 1)
  })
  it('nursery adds incubators and starts waiting eggs', () => {
    const { home, state } = setup()
    state.coins = 1e6
    state.basket.push(egg('buttonback', 'plain', 'w1'), egg('buttonback', 'plain', 'w2'))
    home.tick(0.1, T0)
    expect(home.buyUpgrade('nursery')).toBe(true)
    expect(home.incubatorCount()).toBe(2)
    expect(state.incubators.every((s) => s.egg)).toBe(true)
    expect(home.buyUpgrade('nursery')).toBe(true)
    expect(home.incubatorCount()).toBe(3)
  })
  it('pockets raises the berry cap; berries cost coins', () => {
    const { home, state } = setup()
    state.coins = 1000
    state.berries = 1
    expect(home.berriesMax()).toBe(BASE.berriesMax)
    expect(home.buyBerry()).toBe(true)
    expect(state.berries).toBe(2)
    expect(state.coins).toBe(1000 - BASE.berryCost)
    expect(home.buyBerry()).toBe(false)
    home.buyUpgrade('pockets')
    expect(home.berriesMax()).toBe(BASE.berriesMax + 1)
    expect(home.buyBerry()).toBe(true)
  })
})

describe('projects', () => {
  it('gates on hatches, coins, prerequisites and prior funding', () => {
    const { home, state, log } = setup()
    state.coins = 1e7
    expect(home.canFund('hedgeGap').ok).toBe(false)
    expect(home.canFund('hedgeGap').reason).toBeTruthy()
    state.stats.hatches = 20
    expect(home.canFund('lanterns')).toMatchObject({ ok: false })
    expect(home.fundProject('lanterns')).toBe(false)
    expect(home.fundProject('boardwalk')).toBe(true)
    expect(state.coins).toBe(1e7 - PROJECTS.boardwalk.cost)
    expect(home.canFund('boardwalk').ok).toBe(false)
    expect(home.fundProject('lanterns')).toBe(true)
    expect(state.projects).toEqual(['boardwalk', 'lanterns'])
    expect(log.filter((l) => l.type === 'project:funded')).toHaveLength(2)
  })
  it('not enough coins', () => {
    const { home, state } = setup((s) => { s.stats.hatches = 5; s.coins = 119 })
    expect(home.canFund('hedgeGap').ok).toBe(false)
    state.coins = 120
    expect(home.canFund('hedgeGap').ok).toBe(true)
  })
})

describe('tutorial', () => {
  it('advances through every step on the right events', () => {
    const { home, state, events } = setup((s) => (s.tutorial = 0))
    expect(home.nextGoal().text).toBe(TUTORIAL[0])
    events.emit('player:enterBiome', { biome: 'village' })
    expect(state.tutorial).toBe(0)
    events.emit('player:enterBiome', { biome: 'meadow' })
    expect(state.tutorial).toBe(1)
    events.emit('egg:grab', { who: 'tansy', egg: egg(), nestId: 'n', at: { x: 0, z: 0 } })
    expect(state.tutorial).toBe(1)
    events.emit('egg:grab', { who: 'player', egg: egg(), nestId: 'n', at: { x: 0, z: 0 } })
    expect(state.tutorial).toBe(2)
    expect(home.nextGoal().text).toBe(TUTORIAL[2])
    bank(events, egg('buttonback', 'plain', 'first'))
    expect(state.tutorial).toBe(3)
    home.hatch(0, state.incubators[0].startedAt + 8000)
    expect(state.tutorial).toBe(4)
    home.pat(state.pens[0].uid)
    expect(state.tutorial).toBe(-1)
    expect(home.nextGoal().text).not.toBe(TUTORIAL[4])
  })
})

describe('requests', () => {
  const put = (state: ReturnType<typeof freshState>, r: Partial<RequestState>) => {
    state.requests[0] = { id: 'rx', kind: 'patTimes', by: 'Hollis', text: 't', target: '', need: 2, have: 0, reward: { coins: 40, berries: 1, stamp: 'errand:x' }, ...r }
  }
  it('keeps exactly 3 open with unique ids and text', () => {
    const { state } = setup()
    expect(state.requests).toHaveLength(3)
    expect(new Set(state.requests.map((r) => r.id)).size).toBe(3)
    expect(state.requests.every((r) => r.text && r.need > 0 && r.have === 0)).toBe(true)
    // nothing locked is requested at the start
    expect(state.requests.some((r) => r.kind === 'tagRival')).toBe(false)
    expect(state.requests.every((r) => r.kind !== 'bringBiome' || r.target === 'meadow')).toBe(true)
  })
  it('a berry reward never lowers berries held above the cap', () => {
    const { state, events, home } = setup()
    state.berries = home.berriesMax() + 1
    put(state, { need: 1, reward: { berries: 1 } })
    events.emit('creature:pat', { uid: 'u', bondLevelUp: false })
    expect(state.berries).toBe(home.berriesMax() + 1)
  })
  it('re-renders open request text and giver name for the current language', () => {
    const state = freshState(T0)
    state.tutorial = -1
    state.requests = [{ id: 'r0', kind: 'bringMutation', by: 'Muhtar Pim', text: 'stale', target: 'dewy', need: 1, have: 0, reward: {} }]
    const home = new Home(state, new Events<GameEvents>(), new Rng(1))
    expect(state.requests[0].text).not.toBe('stale')
    expect(state.requests[0].by).toBe('Mayor Pim')
    expect(home.requests.open()).toHaveLength(3)
  })
  it('completes, pays out, and replaces immediately', () => {
    const { state, events, log } = setup()
    state.berries = 0
    put(state, {})
    const ids = state.requests.map((r) => r.id)
    state.pens.push(mk('buttonback', 'plain', 0, 'u'), mk('buttonback', 'plain', 0, 'v'))
    events.emit('creature:pat', { uid: 'u', bondLevelUp: false })
    expect(state.requests[0].have).toBe(1)
    expect(log.some((l) => l.type === 'request:progress')).toBe(true)
    events.emit('creature:pat', { uid: 'v', bondLevelUp: false })
    expect(state.requests).toHaveLength(3)
    expect(state.requests.some((r) => r.id === 'rx')).toBe(false)
    expect(state.requests.map((r) => r.id)).not.toEqual(ids)
    expect(state.coins).toBeGreaterThanOrEqual(40)
    expect(state.berries).toBe(1)
    expect(state.stamps).toContain('errand:x')
    expect(log.filter((l) => l.type === 'request:done')).toHaveLength(1)
  })
  it('tracks bank, hatch, tag and earned coins', () => {
    const { state, events, home } = setup((s) => (s.tutorial = -1))
    put(state, { kind: 'bringBiome', target: 'marsh', need: 1 })
    state.requests[1] = { ...state.requests[1], id: 'ry', kind: 'bringMutation', target: 'dewy', need: 1, have: 0 }
    state.requests[2] = { ...state.requests[2], id: 'rz', kind: 'cleanRun', target: '', need: 2, have: 0 }
    bank(events, { ...egg('buttonback'), biome: 'meadow' }) // not marsh, not dewy, not clean
    expect(state.requests.map((r) => r.have)).toEqual([0, 0, 0])
    bank(events, egg('buttonback', 'dewy'), true)
    expect(state.requests.find((r) => r.id === 'ry')).toBeUndefined()
    expect(state.requests.find((r) => r.id === 'rz')!.have).toBe(1)
    // earnCoins counts income
    state.requests[0] = { ...state.requests[0], id: 're', kind: 'earnCoins', target: '', need: 2, have: 0 }
    state.pens.push(mk('buttonback'))
    home.tick(1.1, T0)
    home.tick(1.1, T0)
    expect(state.requests.find((r) => r.id === 're')).toBeUndefined()
    // hatch + tag
    state.requests[0] = { ...state.requests[0], id: 'rh', kind: 'hatchSpecies', target: 'tasselhop', need: 1, have: 0 }
    state.requests[1] = { ...state.requests[1], id: 'rt', kind: 'tagRival', target: 'tansy', need: 1, have: 0 }
    events.emit('keeper:tag', { by: 'bram', target: 'tansy', at: { x: 0, z: 0 } })
    expect(state.requests.find((r) => r.id === 'rt')).toBeDefined()
    events.emit('keeper:tag', { by: 'player', target: 'tansy', at: { x: 0, z: 0 } })
    expect(state.requests.find((r) => r.id === 'rt')).toBeUndefined()
    state.incubators[0] = { egg: egg('tasselhop'), startedAt: T0, hatchMs: 1 }
    home.hatch(0, T0 + 1)
    expect(state.requests.find((r) => r.id === 'rh')).toBeUndefined()
  })
  it('earnCoins reward cannot complete itself', () => {
    const { state, home } = setup()
    state.requests[0] = { id: 'rx', kind: 'earnCoins', by: 'a', text: 't', target: '', need: 10, have: 0, reward: { coins: 50 } }
    home.grant(10)
    expect(state.requests.find((r) => r.id === 'rx')).toBeUndefined()
    expect(state.requests).toHaveLength(3)
    // the replacement did not receive the 50 coin reward as progress
    expect(state.requests.filter((r) => r.kind === 'earnCoins').every((r) => r.have === 0)).toBe(true)
  })
  it('never generates earnCoins; one delivery, skill, collection; distinct villagers; tiered rewards', () => {
    const { state, home } = setup((s) => { s.tutorial = -1; s.projects.push('boardwalk') })
    const cat: Record<string, string> = { bringBiome: 'd', bringMutation: 'd', cleanRun: 's', tagRival: 's', hatchSpecies: 'c', patTimes: 'c' }
    const reward = (biome: string) => {
      let c = 0
      for (let i = 0; i < 300; i++) {
        state.requests.length = 0
        home.requests['refill']()
        expect(state.requests.some((r) => r.kind === 'earnCoins')).toBe(false)
        expect(state.requests.map((r) => cat[r.kind]).sort().join('')).toBe('cds')
        expect(new Set(state.requests.map((r) => r.by)).size).toBe(3)
        const r = state.requests.find((x) => x.kind === 'bringBiome' && x.target === biome && x.need === 1)
        if (r) c = r.reward.coins!
      }
      return c
    }
    expect(reward('marsh')).toBeGreaterThan(reward('meadow'))
  })
  it('unlocks tag requests after the tutorial grabs, and biome requests after projects', () => {
    const { state, home } = setup((s) => { s.projects.push('boardwalk'); s.stats.hatches = 3 })
    const kinds = new Set<string>()
    const targets = new Set<string>()
    for (let i = 0; i < 200; i++) {
      state.requests.length = 0
      home.requests['refill']()
      for (const r of state.requests) { kinds.add(r.kind); if (r.kind === 'bringBiome') targets.add(r.target) }
    }
    expect(kinds.has('tagRival')).toBe(true)
    expect(targets.has('marsh')).toBe(true)
    expect(targets.has('woods')).toBe(false)
  })
})

describe('nextGoal', () => {
  it('prefers the nearest project, then requests, then upgrades', () => {
    const { home, state } = setup()
    state.stats.hatches = 0
    expect(home.nextGoal().text).toContain(PROJECTS.boardwalk.name)
    expect(home.nextGoal().text).toContain('0/2')
    state.stats.hatches = 3
    state.coins = 60
    const g = home.nextGoal()
    expect(g.progress).toBeCloseTo(0.5)
    state.projects.push('boardwalk')
    expect(home.nextGoal().text).toContain(PROJECTS.lanterns.name)
    state.projects.push('lanterns')
    expect(home.nextGoal().text).toContain(PROJECTS.ladder.name)
    state.projects.push('ladder')
    expect(home.nextGoal().text).toContain(PROJECTS.hedgeGap.name)
    for (const p of Object.keys(PROJECTS)) state.projects.push(p as never)
    expect(home.nextGoal().text).toBe(state.requests[0].text)
    state.requests.length = 0
    expect(home.nextGoal().text).toContain(UPGRADES.pens.name)
  })
})

describe('buddy and wardrobe', () => {
  it('canBuddy needs a penned creature at bond level 2+', () => {
    const { state, home } = setup()
    state.pens.push(mk('buttonback', 'plain', 0, 'lo'), mk('buttonback', 'plain', 8, 'hi'))
    state.porch.push(mk('buttonback', 'plain', 8, 'porch'))
    expect(home.canBuddy('lo')).toBe(false)
    expect(home.canBuddy('porch')).toBe(false)
    expect(home.canBuddy('hi')).toBe(true)
  })
  it('setBuddy validates, emits, and retire clears it', () => {
    const { state, home, events } = setup()
    const seen: (string | null)[] = []
    events.on('buddy:set', ({ uid }) => seen.push(uid))
    state.pens.push(mk('buttonback', 'plain', 8, 'hi'))
    expect(home.setBuddy('nope')).toBe(false)
    expect(home.setBuddy('hi')).toBe(true)
    expect(state.buddy).toBe('hi')
    home.retire('hi')
    expect(state.buddy).toBeNull()
    expect(seen).toEqual(['hi', null])
  })
  it('bluffs buddy adds a berry slot', () => {
    const { state, home } = setup()
    state.pens.push(mk('pebbletoe', 'plain', 8, 'b'))
    const base = home.berriesMax()
    home.setBuddy('b')
    expect(home.berriesMax()).toBe(base + 1)
  })
  it('stamps unlock colours once and announce them', () => {
    const { state, home, events } = setup()
    const items: string[] = []
    events.on('unlock', ({ item }) => items.push(item))
    home.addStamp('firstGolden')
    home.addStamp('nearMiss')
    expect(state.wardrobe.owned).toEqual(expect.arrayContaining(['colour:#ffd23f', 'colour:#2b1d3a']))
    expect(items).toEqual(['colour:#ffd23f', 'colour:#2b1d3a'])
  })
  it('setWardrobe only accepts owned items', () => {
    const { state, home } = setup()
    expect(home.setWardrobe('straw', '#ffc928')).toBe(false)
    expect(home.setWardrobe('beanie', '#ffd23f')).toBe(false)
    home.addStamp('firstGolden')
    expect(home.setWardrobe('beanie', '#ffd23f')).toBe(true)
    expect(state.wardrobe.colour).toBe('#ffd23f')
  })
})

describe('hot streak', () => {
  const coinsFor = (n: number) => {
    const { state, events, home } = setup()
    state.requests.length = 0
    for (let i = 0; i < n; i++) bank(events, egg('tasselhop'), true)
    return { state, events, home }
  }
  it('multiplier steps 1, 1.1, 1.2, 1.3 and caps', () => {
    expect([0, 1, 2, 3, 4, 9].map(streakMult)).toEqual([1, 1, 1.1, 1.2, 1.3, 1.3].map((x) => expect.closeTo(x, 5)))
  })
  it('bonus applies to the clean-run coins', () => {
    const base = Math.round(3 * 60 * BASE.cleanRunBonus)
    const { state } = coinsFor(3)
    expect(state.coins).toBe(base + Math.round(base * 1.1) + Math.round(base * 1.2))
  })
  it('unclean bank resets quietly; rivals do not', () => {
    const { events, home } = coinsFor(2)
    bank(events, egg(), true, 'tansy')
    expect(home.streak).toBe(2)
    bank(events, egg(), false)
    expect(home.streak).toBe(0)
  })
  it('toasts once at 3', () => {
    const { events, home } = setup()
    const toasts: string[] = []
    events.on('toast', (t) => toasts.push(t.text))
    for (let i = 0; i < 5; i++) bank(events, egg(), true)
    expect(home.streak).toBe(5)
    expect(toasts.filter((t) => t.startsWith('Three in a row'))).toHaveLength(1)
  })
})

describe('coin bubbles', () => {
  const bubbles = () => setup((s) => s.pens.push(mk('buttonback')), false) // 1/s, cap 60
  it('income lands in the bubble, not the purse, until collected', () => {
    const { state, home, log } = bubbles()
    for (let i = 0; i < 10; i++) home.tick(1, T0 + i * 1000)
    expect(state.coins).toBe(0)
    expect(state.pens[0].held).toBeCloseTo(10)
    expect(home.collect(state.pens[0].uid, { x: 1, z: 2 })).toBe(10)
    expect(state.coins).toBe(10)
    expect(state.totalEarned).toBe(10)
    expect(state.pens[0].held).toBeCloseTo(0)
    expect(log.filter((l) => l.type === 'coin:collect').map((l) => l.payload)).toEqual([{ amount: 10, at: { x: 1, z: 2 } }])
    expect(home.collect(state.pens[0].uid)).toBe(0)
  })
  it('overflow beyond 60 s goes straight to the purse, nothing is lost', () => {
    const { state, home } = bubbles()
    for (let i = 0; i < 100; i++) home.tick(1, T0 + i * 1000)
    expect(state.pens[0].held).toBeCloseTo(60)
    expect(state.coins).toBe(40)
    expect(home.collectAll()).toBe(60)
    expect(state.coins).toBe(100)
  })
  it('offline income fills bubbles up to the cap and pays the rest', () => {
    const { state, home } = bubbles()
    const r = home.applyOffline(T0 + 3600_000)
    expect(r.coins).toBe(Math.floor(3600 * BASE.offlineRate))
    expect(state.pens[0].held).toBeCloseTo(60)
    expect(state.coins).toBe(r.coins - 60)
  })
  it('retiring pays out the bubble', () => {
    const { state, home } = bubbles()
    home.tick(5, T0)
    const before = state.coins
    home.retire(state.pens[0].uid)
    expect(state.coins).toBeGreaterThanOrEqual(before + 5)
  })
})

describe('egg quirks', () => {
  const quirky = (quirk: EggData['quirk'], id = 'q' + Math.random()): EggData => ({ ...egg('tasselhop', 'plain', id), quirk })
  it('heavy eggs take twice as long to hatch; shiny and wobbly do not', () => {
    const { state, home } = setup((s) => { s.stats.hatches = 5 })
    const plain = home.hatchMs(egg('tasselhop'))
    expect(home.hatchMs(quirky('heavy'))).toBeCloseTo(plain * 2)
    expect(home.hatchMs(quirky('shiny'))).toBe(plain)
    expect(home.hatchMs(quirky('wobbly'))).toBe(plain)
    expect(state.stats.hatches).toBe(5)
  })
  it('pays a one-off bonus on hatch: heavy 3x, shiny 2x the clean-run bonus, plain nothing', () => {
    const base = Math.round(3 * 60 * BASE.cleanRunBonus)
    expect(hatchBonus(quirky('heavy'))).toBe(base * 3)
    expect(hatchBonus(quirky('shiny'))).toBe(base * 2)
    expect(hatchBonus(quirky('wobbly'))).toBe(0)
    expect(hatchBonus(egg('tasselhop'))).toBe(0)
    const { state, home } = setup((s) => { s.stats.hatches = 5 })
    const e = quirky('heavy')
    bank(home.events, e, false)
    state.incubators[0].startedAt = T0 - state.incubators[0].hatchMs - 1
    const before = state.coins
    home.hatch(0, T0)
    expect(state.coins - before).toBe(base * 3)
  })
  it('the unseen carry bonus multiplies the clean-run coins, only for the egg that earned it', () => {
    const run = (pct: number, eggId: string) => {
      const { state, events } = setup()
      const before = state.coins
      unseenBonus.eggId = eggId
      unseenBonus.pct = pct
      const e = egg('tasselhop', 'plain', 'u1')
      bank(events, e, true)
      return state.coins - before
    }
    const plain = run(0, 'u1')
    expect(run(0.3, 'u1') - plain).toBe(Math.round(3 * 60 * BASE.cleanRunBonus * 0.3)) // other bank rewards (first-clean-run extras) are not multiplied
    expect(run(0.3, 'other')).toBe(plain)
    unseenBonus.eggId = ''
    unseenBonus.pct = 0
  })
})

describe('bought eggs and the Egg Stand', () => {
  const ready = (state: ReturnType<typeof freshState>) => { state.incubators[0].startedAt = T0 - state.incubators[0].hatchMs - 1 }
  it('a wild bank restocks the Stand by 1, up to 2; a bought egg neither restocks nor counts as a run', () => {
    const { state, events } = setup()
    // the game wires both Home and the Stand to the same egg:bank
    createStand({ events, state, scene: new THREE.Scene(), addInteraction: () => () => {}, save() {} } as unknown as Ctx)
    bank(events, { ...egg(), bought: true }, true)
    expect(state.stand.stock).toBe(0)
    expect(state.stats.runs).toBe(0)
    expect(state.stats.cleanRuns).toBe(0)
    expect(state.incubators[0].egg?.bought).toBe(true)
    bank(events, egg())
    expect(state.stand.stock).toBe(1)
    for (let i = 0; i < 2; i++) bank(events, egg())
    expect(state.stand.stock).toBe(2)
    bank(events, egg(), false, 'tansy')
    expect(state.stand.stock).toBe(2)
  })
  it('a bought hatch fills the Book but not the hatch gates', () => {
    const { state, home, events } = setup((s) => { s.stats.hatches = 1 })
    bank(events, { ...egg('tasselhop'), bought: true })
    ready(state)
    expect(home.hatch(0, T0)).not.toBeNull()
    expect(state.stats.hatches).toBe(1)
    expect(state.book['tasselhop:plain']).toBe(1)
    bank(events, egg('tasselhop'))
    ready(state)
    home.hatch(0, T0)
    expect(state.stats.hatches).toBe(2)
  })
})

describe('prism', () => {
  it('counts on the Book row and in variants, labels its stamp', () => {
    const { state, home, events } = setup((s) => { s.stats.hatches = 1 })
    bank(events, egg('buttonback', 'prism'))
    state.incubators[0].startedAt = T0 - state.incubators[0].hatchMs - 1
    home.hatch(0, T0)
    const row = bookEntries(state).find((e) => e.defId === 'buttonback')!
    expect(row.counts.prism).toBe(1)
    expect(row.total).toBe(1)
    expect(bookSummary(state).variants).toBe(1)
    expect(state.stamps).toContain('firstPrism')
    expect(stampLabel('firstPrism')).toBe(SYS.prism.stamp)
  })
  it('first prism milestone unlocks its colour once', () => {
    const state = freshState(T0)
    state.stamps.push('firstPrism')
    const events = new Events<GameEvents>()
    const unlocks: string[] = []
    events.on('unlock', (u) => unlocks.push(u.item))
    const won = checkMilestones(state, events, () => {}, 3).map((m) => m.id)
    expect(won).toContain('prism')
    expect(milestoneLabel(MILESTONES.find((m) => m.id === 'prism')!)).toBe(SYS.prism.milestone)
    expect(state.wardrobe.owned).toContain('colour:#ff7ad9')
    checkMilestones(state, events, () => {}, 3)
    expect(unlocks).toEqual(['colour:#ff7ad9'])
  })
})

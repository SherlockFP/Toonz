// Progression pacing: a deterministic fresh-player sim on the real Home/Requests logic (no rendering).
// Prints a timeline table; asserts only sanity, so retuning data never makes it brittle.
// Model: one egg run at a time, a fixed round-trip time per biome, 15% caught, 40% of the rest clean,
// the player always runs the best unlocked biome, hatches/spends every time they walk back in.
import { describe, expect, it } from 'vitest'
import { Events } from '../src/core/events'
import type { GameEvents } from '../src/core/events'
import { Rng } from '../src/core/rng'
import { BIOME_DEFS, CREATURE_BY_ID, CREATURES } from '../src/data/creatures'
import { PROJECTS, UPGRADES } from '../src/data/economy'
import { BIOMES } from '../src/data/types'
import type { BiomeId, ProjectId, UpgradeId } from '../src/data/types'
import { freshState } from '../src/game/state'
import { BIOME_LAYOUT, YARDS } from '../src/game/layout'
import { dayAt } from '../src/systems/day'
import { rollEgg } from '../src/systems/eggs'
import { Home } from '../src/systems/home'

const T0 = 1_700_000_000_000
const MEADOW_TRIP: [number, number] = [55, 80] // s, round trip incl. grabbing and depositing
const CAUGHT = 0.15
const CLEAN = 0.4 // share of successful runs that go unseen
const MAX_T = 4 * 3600
const NEED_HATCHES = 25 // Migration as the director specified it: all biomes open + this many hatches
const MARKS = [5, 15, 30, 60, 90, 120] // minutes

const mat = YARDS.player.mat
const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z)
/** round trip scales with straight-line distance from the hatchery mat to the nest */
const tripScale = (b: BiomeId): number => dist(mat, BIOME_LAYOUT[b].nest) / dist(mat, BIOME_LAYOUT.meadow.nest)

const BIOME_PROJECT: ProjectId[] = ['boardwalk', 'lanterns', 'ladder']
const EXTRA_PROJECT: ProjectId[] = ['hedgeGap', 'porchSwing', 'bigBell']

interface Snap { min: number; incomePerSec: number; pens: number; incubators: number; hatches: number; coins: number }
interface Result {
  seed: number
  fundable: Partial<Record<ProjectId, number>>
  /** first time the hatch count / the coin cost alone was satisfied: which one holds the player back */
  hatchesMet: Partial<Record<ProjectId, number>>
  coinsMet: Partial<Record<ProjectId, number>>
  funded: Partial<Record<ProjectId, number>>
  hatch25: number
  migration: number
  snaps: Snap[]
  runs: number
  requestCoins: number
  totalEarned: number
  upgrades: Record<UpgradeId, number>
}

/** Candidate number changes, applied to the live data objects for one run and restored after. Never touches the files. */
interface Tune {
  projects?: Partial<Record<ProjectId, { cost?: number; needsHatches?: number }>>
  /** creature id -> coins/s */
  income?: Record<string, number>
  pensCost?: (level: number) => number
  needHatches?: number
}
function withTune<T>(tune: Tune, fn: () => T): T {
  const saved = {
    projects: Object.fromEntries(Object.entries(PROJECTS).map(([k, p]) => [k, { cost: p.cost, needsHatches: p.needsHatches }])),
    income: Object.fromEntries(CREATURES.map((c) => [c.id, c.income])),
    pens: UPGRADES.pens.cost,
  }
  for (const [k, v] of Object.entries(tune.projects ?? {})) Object.assign(PROJECTS[k as ProjectId], v)
  for (const [k, v] of Object.entries(tune.income ?? {})) CREATURE_BY_ID[k].income = v
  if (tune.pensCost) UPGRADES.pens.cost = tune.pensCost
  try { return fn() } finally {
    for (const [k, v] of Object.entries(saved.projects)) Object.assign(PROJECTS[k as ProjectId], v)
    for (const [k, v] of Object.entries(saved.income)) CREATURE_BY_ID[k].income = v
    UPGRADES.pens.cost = saved.pens
  }
}

function simulate(seed: number, needHatches = NEED_HATCHES): Result {
  const rng = new Rng(seed)
  const state = freshState(T0)
  const events = new Events<GameEvents>()
  const home = new Home(state, events, new Rng(seed * 7 + 1), { autoCollect: true })
  const res: Result = {
    seed, fundable: {}, hatchesMet: {}, coinsMet: {}, funded: {}, hatch25: Infinity, migration: Infinity, snaps: [], runs: 0, requestCoins: 0, totalEarned: 0,
    upgrades: state.upgrades,
  }
  events.on('request:done', ({ request }) => { res.requestCoins += request.reward.coins ?? 0 })
  events.on('project:funded', ({ id }) => { res.funded[id] = t })

  let t = 0
  const open = (b: BiomeId): boolean => { const q = BIOME_DEFS[b].requires; return !q || state.projects.includes(q) }
  const best = (): BiomeId => [...BIOMES].reverse().find(open)!
  const tripSeconds = (b: BiomeId): number => rng.range(MEADOW_TRIP[0], MEADOW_TRIP[1]) * tripScale(b)
  const nextTarget = (): ProjectId | undefined => BIOME_PROJECT.find((p) => !state.projects.includes(p))

  const weakest = () => state.pens.reduce((a, b) => (inc(a) <= inc(b) ? a : b))
  const inc = (c: { defId: string; mutation: string }) => CREATURE_BY_ID[c.defId].income * ({ plain: 1, dewy: 1.5, mossy: 2, starry: 3, golden: 5 } as Record<string, number>)[c.mutation]

  function spend(): void {
    // retire the weakest pen creature when a better one waits on the porch (pens cost 2.6x per level)
    while (state.porch.length && state.pens.length) {
      const w = weakest()
      const bestPorch = Math.max(...state.porch.map(inc))
      if (inc(w) >= bestPorch) break
      home.retire(w.uid)
    }
    for (let guard = 0; guard < 20; guard++) {
      for (const id of [...BIOME_PROJECT, ...EXTRA_PROJECT]) {
        if (res.fundable[id] === undefined && !state.projects.includes(id)) {
          const p = PROJECTS[id]
          if (state.stats.hatches >= p.needsHatches) res.hatchesMet[id] ??= t
          if (state.coins >= p.cost) res.coinsMet[id] ??= t
          if (state.stats.hatches >= p.needsHatches && (!p.requires || state.projects.includes(p.requires)) && state.coins >= p.cost) res.fundable[id] = t
        }
      }
      const target = nextTarget()
      const targetDef = target && PROJECTS[target]
      // 1. the next biome project the moment it is fundable
      if (target && home.canFund(target).ok) { home.fundProject(target); continue }
      // while a biome project is within reach (hatches met, over a third saved), hold coins for it
      const saving = !!targetDef && state.stats.hatches >= targetDef.needsHatches && state.coins >= targetDef.cost * 0.33
      const cap = targetDef ? targetDef.cost * (saving ? 0.1 : 0.4) : Infinity // an upgrade must be small next to the goal
      const cheap = (cost: number): boolean => cost <= cap && state.coins >= cost
      let bought = false
      // 2. a pen when pens are full and something waits (or will), 3. incubator, 4. lamp, 5. small projects
      if (state.pens.length >= home.penCapacity() && cheap(home.upgradeCost('pens')) && home.buyUpgrade('pens')) bought = true
      else if (state.upgrades.nursery < 2 && state.basket.length > 0 && cheap(home.upgradeCost('nursery')) && home.buyUpgrade('nursery')) bought = true
      else if (cheap(home.upgradeCost('lamp') * 3) && home.buyUpgrade('lamp')) bought = true
      else {
        for (const id of EXTRA_PROJECT) {
          if (id === 'bigBell' && target) continue
          if (home.canFund(id).ok && cheap(PROJECTS[id].cost * 2.5)) { home.fundProject(id); bought = true; break }
        }
      }
      if (!bought) break
    }
  }

  function snap(min: number): void {
    res.snaps.push({ min, incomePerSec: home.incomePerSecond(), pens: home.penCapacity(), incubators: home.incubatorCount(), hatches: state.stats.hatches, coins: state.coins })
  }

  let runEnd = tripSeconds('meadow')
  let nextMark = 0
  for (; t < MAX_T; t++) {
    const now = T0 + t * 1000
    home.tick(1, now)
    if (nextMark < MARKS.length && t >= MARKS[nextMark] * 60) snap(MARKS[nextMark++])
    if (t >= runEnd) {
      res.runs++
      const b = best()
      const first = state.stats.runs === 0 && state.stats.hatches === 0
      if (first || !rng.chance(CAUGHT)) {
        const egg = first
          ? { id: 'first', creatureId: 'buttonback', biome: 'meadow' as BiomeId, rarity: 'common' as const, mutation: 'plain' as const }
          : rollEgg(rng, b, dayAt(t).phase, 'egg' + res.runs, 1, 1, false, true) // wild nest egg: prism in the roll
        events.emit('egg:bank', { who: 'player', egg, clean: first || rng.chance(CLEAN) })
      }
      for (let i = 0; i < state.incubators.length; i++) if (home.isReady(i, now)) home.hatch(i, now)
      const pet = state.pens[0]
      if (pet) home.pat(pet.uid)
      spend()
      runEnd = t + tripSeconds(best())
      if (res.hatch25 === Infinity && state.stats.hatches >= needHatches) res.hatch25 = t
      if (res.migration === Infinity && state.projects.includes('ladder') && state.stats.hatches >= needHatches) {
        res.migration = t
        if (t > MARKS[MARKS.length - 1] * 60) break
      }
    }
  }
  res.totalEarned = state.totalEarned
  return res
}

const mm = (s: number | undefined): string => (s === undefined || !Number.isFinite(s) ? '  -  ' : (s / 60).toFixed(1).padStart(5))
const num = (n: number): string => (n >= 1000 ? Math.round(n).toLocaleString('en-US') : n >= 100 ? n.toFixed(0) : n.toFixed(1))

const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9]

function table(label: string, tune: Tune): { rows: string; results: Result[] } {
  const results = withTune(tune, () => SEEDS.map((sd) => simulate(sd, tune.needHatches)))
  const med = [...results].sort((a, b) => a.migration - b.migration)[Math.floor(results.length / 2)]
  const rows: string[] = []
  rows.push(`== ${label}: median seed ${med.seed} of ${SEEDS.length}; runs ${med.runs}, request coins ${num(med.requestCoins)}, trip scale marsh ${tripScale('marsh').toFixed(2)} woods ${tripScale('woods').toFixed(2)} bluffs ${tripScale('bluffs').toFixed(2)}`)
  rows.push('project      hatches coins fundable funded | funded over seeds (min..max), minutes')
  for (const id of [...BIOME_PROJECT, ...EXTRA_PROJECT] as ProjectId[]) {
    const all = results.map((r) => r.funded[id]).filter((x): x is number => x !== undefined).sort((a, b) => a - b)
    rows.push(`${id.padEnd(12)} ${mm(med.hatchesMet[id])} ${mm(med.coinsMet[id])} ${mm(med.fundable[id])}  ${mm(med.funded[id])} | ${mm(all[0])} .. ${mm(all[all.length - 1])}`)
  }
  rows.push(`${tune.needHatches ?? NEED_HATCHES} hatches ${mm(med.hatch25)}   Migration available ${mm(med.migration)} min  (seed spread ${mm(Math.min(...results.map((r) => r.migration)))} .. ${mm(Math.max(...results.map((r) => r.migration)))})`)
  rows.push('min  coins/s  pens  incub  hatches  coins')
  for (const s of med.snaps) rows.push(`${String(s.min).padStart(3)}  ${num(s.incomePerSec).padStart(7)}  ${String(s.pens).padStart(4)}  ${String(s.incubators).padStart(5)}  ${String(s.hatches).padStart(7)}  ${num(s.coins).padStart(6)}`)
  return { rows: rows.join('\n'), results }
}

/** What the pacing table looks like with the numbers in src/data as they are right now. */
const CURRENT: Tune = {}
/** Candidate retune (see the Director log); edit here to try numbers, the data files are not touched. */
const PROPOSED: Tune = {
  needHatches: 65,
  projects: {
    lanterns: { cost: 40_000, needsHatches: 14 },
    ladder: { cost: 2_500_000, needsHatches: 34 },
    bigBell: { cost: 500_000, needsHatches: 22 },
  },
}

describe('economy pacing', () => {
  for (const [label, tune] of [['current data', CURRENT], ['proposed numbers', PROPOSED]] as const) {
    it(`${label}: prints the timeline and keeps the project order`, () => {
      const { rows, results } = table(label, tune)
      console.log('\n' + rows)
      for (const r of results) {
        expect(r.funded.boardwalk!).toBeLessThan(r.funded.lanterns!)
        expect(r.funded.lanterns!).toBeLessThan(r.funded.ladder!)
        expect(Number.isFinite(r.migration)).toBe(true)
      }
    })
  }
})

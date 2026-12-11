import { SNEAKERS_PER_LEVEL } from '../src/entities/player'
// Chase fairness: a deterministic headless re-run of the guardian chase maths (see src/entities/guardian.ts, player.ts).
// Prints a table; asserts only sanity, so retuning data never makes it brittle.
import { describe, expect, it } from 'vitest'
import { GUARDIANS } from '../src/data/creatures'
import { MOVE } from '../src/data/economy'
import type { GuardianDef } from '../src/data/types'
import { QUIRK } from '../src/systems/home'
import { effectiveRange, HIDDEN_SEE_RANGE, noticeRate, STARTLE, startleSeconds, stepNotice, turnToward, visibleGeom, yawOf } from '../src/entities/aiCore'
import { BIOME_LAYOUT, inHidingCover, lineOfSight, moveWithin, type Access, type Pt } from '../src/game/layout'

const DT = 1 / 60
const KEEPER_GAP = 0.9
const BODY_RAD = 0.9
const CHASED_CARRY = 0.9 // player.ts
const SPRINT = { dur: 0.6, speed: 1.3, notice: 2, stumble: 0.8, stumbleSpeed: 0.7 } // player.ts SPRINT (carrying); guardian.ts doubles notice while a carrier dashes
const ACCESS: Access = { projects: ['boardwalk', 'lanterns', 'ladder', 'hedgeGap'], rival: true }
const ANGLES = 13 // guardian starts in the rear half-plane (-90..90 deg step 15) relative to the flee direction; a guardian ahead is a sidestep, not a race
const MAX_T = 45
const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.z - b.z)

type Route = 'exposed' | 'covered'
/** sneak: walk (hidden) inside tall cover unless chased, run elsewhere */
interface Scenario { route: Route; berry: boolean; sneak?: boolean }
/** sprint: none, 'start' = dash the moment the egg is grabbed (doubles notice), 'chase' = dash when the guardian starts chasing */
interface Runner { sneakers: number; sprint: 'none' | 'start' | 'chase'; /** carrying a heavy egg: slower carry, guardian sees it from further */ heavy?: boolean }
/** chase = seconds spent in chase (a 'real chase' lasts a beat, not a point-blank bonk) */
interface Result { caught: boolean; t: number; chase: number }

/** nest -> straight to the route's field end -> back along the route to the fork */
function pathFor(def: GuardianDef, route: Route): Pt[] {
  const b = BIOME_LAYOUT[def.biome]
  const r = b.routes.find((x) => x.exposed === (route === 'exposed') && !x.requires)!
  return [b.nest, ...[...r.points].reverse()]
}

function pointAt(path: Pt[], s: number): { p: Pt; dir: Pt } {
  let left = s
  for (let i = 0; i < path.length - 1; i++) {
    const l = dist(path[i], path[i + 1])
    const dx = (path[i + 1].x - path[i].x) / l
    const dz = (path[i + 1].z - path[i].z) / l
    if (left <= l || i === path.length - 2) return { p: { x: path[i].x + dx * left, z: path[i].z + dz * left }, dir: { x: dx, z: dz } }
    left -= l
  }
  throw new Error('unreachable')
}

/** startle: seconds a guardian within STARTLE.r of the grab stands startled before chasing (0 = the old instant notice) */
function simulate(def: GuardianDef, d0: number, offset: number, sc: Scenario, catchR: number, pl: Runner, startle = 0): Result | null {
  const b = BIOME_LAYOUT[def.biome]
  const nest = b.nest
  const path = pathFor(def, sc.route)
  const behind = Math.atan2(path[0].z - path[1].z, path[0].x - path[1].x) + offset
  const g = { x: nest.x + Math.cos(behind) * d0, z: nest.z + Math.sin(behind) * d0, facing: 0 }
  const range = effectiveRange(def, 'day') * (pl.heavy ? QUIRK.heavy.notice : 1)
  g.facing = yawOf(nest.x - g.x, nest.z - g.z)
  let state: 'notice' | 'chase' | 'distracted' | 'return' | 'startled' = startle > 0 && d0 <= STARTLE.r ? 'startled' : 'notice'
  let startleT = startle
  let chaseDur = 0
  let notice = 0
  let s = 0
  let noLos = 0
  let wind = 0
  let recover = 0
  let dash = 0
  let dashing = false
  let eat = 0
  let travel = 0
  let eatAt: Pt = nest
  let berryLands = -1
  let berryAt: Pt = nest
  let berryThrown = false
  let player: Pt = { x: nest.x, z: nest.z }
  let chased = false
  let chaseT = -1

  for (let t = 0; t < MAX_T; t += DT) {
    // ---- player: runs the route at a fixed speed (a seen runner never gets to sneak)
    const sprinting = pl.sprint === 'start' ? t < SPRINT.dur : pl.sprint === 'chase' && chaseT >= 0 && t - chaseT < SPRINT.dur
    const st0 = pl.sprint === 'start' ? 0 : chaseT
    const stumbling = !sprinting && pl.sprint !== 'none' && st0 >= 0 && t - st0 >= SPRINT.dur && t - st0 < SPRINT.dur + SPRINT.stumble
    const hid = !!sc.sneak && state !== 'chase' && inHidingCover(player.x, player.z) // once chased, run
    const spd = (hid ? MOVE.walk : MOVE.run) * (1 + SNEAKERS_PER_LEVEL * pl.sneakers) * (chased ? CHASED_CARRY : MOVE.carryFactor) * (pl.heavy ? QUIRK.heavy.carry / MOVE.carryFactor : 1) * (sprinting ? SPRINT.speed : stumbling ? SPRINT.stumbleSpeed : 1)
    s += spd * DT
    const pa = pointAt(path, s)
    player = pa.p
    if (sc.berry && !berryThrown && t >= 1) {
      berryThrown = true
      let at: Pt = { x: player.x + pa.dir.x * 6, z: player.z + pa.dir.z * 6 }
      if (dist(nest, at) < MOVE.berryThrowRange) at = nest
      berryAt = at
      berryLands = t + 0.6
    }
    if (berryLands >= 0 && t >= berryLands) {
      berryLands = -1
      if (dist(g, berryAt) <= 10) {
        const dn = dist(berryAt, nest)
        const lim = def.leash * 0.8
        eatAt = dn > lim ? { x: nest.x + ((berryAt.x - nest.x) / dn) * lim, z: nest.z + ((berryAt.z - nest.z) / dn) * lim } : berryAt
        state = 'distracted'
        notice = 0
        travel = 3.5
        eat = MOVE.berryDistractSeconds
        dashing = false
        chased = false
      }
    }
    const pd = dist(g, player)
    const walkTo = (tx: number, tz: number, v: number, turn: number) => {
      const dx = tx - g.x
      const dz = tz - g.z
      const d = Math.hypot(dx, dz)
      if (d < 0.05) return d
      g.facing = turnToward(g.facing, yawOf(dx, dz), turn * DT)
      const step = Math.min(v * DT, d)
      const p = moveWithin(g, (dx / d) * step, (dz / d) * step, ACCESS, BODY_RAD)
      const moved = Math.hypot(p.x - g.x, p.z - g.z)
      g.x = p.x
      g.z = p.z
      const kd = dist(g, player)
      if (kd < KEEPER_GAP) {
        const ux = kd > 0.001 ? (g.x - player.x) / kd : 1
        const uz = kd > 0.001 ? (g.z - player.z) / kd : 0
        g.x = player.x + ux * KEEPER_GAP
        g.z = player.z + uz * KEEPER_GAP
      }
      return d - moved
    }

    // ---- guardian
    if (state === 'notice' || state === 'return') {
      const seen = dist(player, nest) <= def.leash && visibleGeom(g, g.facing, player, range, def.viewAngleDeg, hid) && lineOfSight(g.x, g.z, player.x, player.z)
      if (seen) {
        state = 'notice'
        notice = stepNotice(notice, DT, true, noticeRate(def.noticeSeconds, 0, true, pd, range) * (pl.sprint === 'start' && sprinting ? SPRINT.notice : 1))
        g.facing = turnToward(g.facing, yawOf(player.x - g.x, player.z - g.z), 6 * DT)
        if (notice >= 1) {
          state = 'chase'
          chased = true
          chaseT = t
          noLos = 0
          wind = def.trait === 'charger' ? 0.4 : 0
        }
      } else {
        notice = stepNotice(notice, DT, false, 0)
        if (notice <= 0 && (state === 'notice' || dist(player, nest) > def.leash)) return { caught: false, t, chase: chaseDur } // never noticed / re-notice impossible
      }
    } else if (state === 'chase') {
      if (pd < catchR) return { caught: true, t, chase: chaseDur }
      chaseDur += DT
      if (dist(player, nest) > def.leash || dist(g, nest) > def.leash * 1.15) return { caught: false, t, chase: chaseDur }
      if (lineOfSight(g.x, g.z, player.x, player.z)) noLos = 0
      else if ((noLos += DT) > 1.5) return { caught: false, t, chase: chaseDur }
      if (def.trait !== 'charger') walkTo(player.x, player.z, def.speed, 7)
      else if (recover > 0) { if ((recover -= DT) <= 0) wind = 0.4 }
      else if (wind > 0) {
        g.facing = turnToward(g.facing, yawOf(player.x - g.x, player.z - g.z), 8 * DT)
        if ((wind -= DT) <= 0) { dashing = true; dash = Math.min(pd + 5, 16) }
      } else if (dashing) {
        g.facing = turnToward(g.facing, yawOf(player.x - g.x, player.z - g.z), 0.9 * DT)
        const step = def.speed * DT
        const p = moveWithin(g, -Math.sin(g.facing) * step, -Math.cos(g.facing) * step, ACCESS, BODY_RAD)
        const moved = Math.hypot(p.x - g.x, p.z - g.z)
        g.x = p.x
        g.z = p.z
        dash -= moved
        if (dash <= 0 || moved < step * 0.3) { dashing = false; recover = 0.9 }
      } else wind = 0.4
    } else if (state === 'startled') {
      // guardian.ts updateStartle: stands, no catch; then chases if it can still see the carrier, else searches
      g.facing = turnToward(g.facing, yawOf(player.x - g.x, player.z - g.z), 4 * DT)
      if ((startleT -= DT) <= 0) {
        if (dist(player, nest) <= def.leash && (!hid || pd < HIDDEN_SEE_RANGE) && lineOfSight(g.x, g.z, player.x, player.z)) {
          state = 'chase'
          chased = true
          chaseT = t
          noLos = 0
          if (def.trait === 'charger') { dashing = true; dash = Math.min(pd + 5, 16) } // the startle was the wind-up
        } else { state = 'return'; notice = 0 }
      }
    } else if (state === 'distracted') {
      if (travel > 0) {
        travel -= DT
        if (walkTo(eatAt.x, eatAt.z, Math.max(4, def.speed * 0.8), 6) < 1.4) travel = 0
      } else if ((eat -= DT) <= 0) { state = 'return'; notice = 0 }
    }
    if (dist(player, nest) > def.leash + 3 && state !== 'chase') return { caught: false, t, chase: chaseDur }
  }
  return { caught: false, t: MAX_T, chase: chaseDur }
}

const SCENARIOS: Record<string, Scenario> = {
  'exposed run': { route: 'exposed', berry: false },
  'covered run': { route: 'covered', berry: false },
  'exposed+berry': { route: 'exposed', berry: true },
  'covered+berry': { route: 'covered', berry: true },
}

/** shipped values from src/entities/guardian.ts, and the recommended pair (see the report for why) */
const SHIPPED = { catchR: 1.0, speed: {} as Record<string, number> }
const RECOMMENDED = { catchR: 1.3, speed: { motherClover: 8.0, oldPondmaw: 10.0, hushwing: 7.9, grumbleram: 12.5 } as Record<string, number> }

function table(title: string, cfg: { catchR: number; speed: Record<string, number> }, pl: Runner = { sneakers: 0, sprint: 'none' }): string[] {
  const lines = [`${title}: catch radius ${cfg.catchR}, carry ${(MOVE.run * MOVE.carryFactor).toFixed(2)} m/s (chased ${(MOVE.run * CHASED_CARRY).toFixed(2)}), ${ANGLES} rear-half bearings, catch% / mean seconds to resolution`]
  lines.push('guardian        spd leash | D | ' + Object.keys(SCENARIOS).join(' | '))
  for (const base of GUARDIANS) {
    const def = { ...base, speed: cfg.speed[base.id] ?? base.speed }
    for (const d0 of [3, 5, 8]) {
      const cells = Object.values(SCENARIOS).map((sc) => {
        let caught = 0
        let n = 0
        let tt = 0
        for (let i = 0; i < ANGLES; i++) {
          const r = simulate(def, d0, ((i - (ANGLES - 1) / 2) * Math.PI) / 12, sc, cfg.catchR, pl)
          if (!r) continue
          n++
          if (r.caught) caught++
          tt += r.t
        }
        return `${String(Math.round((100 * caught) / Math.max(1, n))).padStart(3)}% ${(tt / Math.max(1, n)).toFixed(1).padStart(4)}s`
      })
      lines.push(`${def.id.padEnd(14)} ${def.speed.toFixed(1).padStart(4)} ${String(def.leash).padStart(4)}  | ${d0} | ${cells.join(' | ')}`)
    }
  }
  return lines
}

describe('chase fairness', () => {
  it('prints catch rates per guardian, start distance and route', () => {
    const out = [...table('SHIPPED', SHIPPED), '', ...table('RECOMMENDED', RECOMMENDED)]
    // the shipped speeds (guardian.ts / creatures.ts) with the new runner kit
    const live = { catchR: 1.3, speed: {} as Record<string, number> }
    const kits: [string, Runner][] = [
      ['LIVE sneakers 0', { sneakers: 0, sprint: 'none' }],
      ['LIVE sneakers 2', { sneakers: 2, sprint: 'none' }],
      ['LIVE sneakers 3 + sprint when chased', { sneakers: 3, sprint: 'chase' }],
      ['LIVE sneakers 5', { sneakers: 5, sprint: 'none' }],
      ['LIVE sneakers 5 + sprint on grab', { sneakers: 5, sprint: 'start' }],
      ['LIVE sneakers 5 + sprint when chased', { sneakers: 5, sprint: 'chase' }],
    ]
    for (const [name, pl] of kits) out.push('', ...table(name, live, pl))
    // candidate: guardians ~15% faster so the top upgrade tier still leaves them ahead of a sneakers-5 runner
    const fast = { catchR: 1.3, speed: { motherClover: 9.2, oldPondmaw: 11.5, hushwing: 9.0, grumbleram: 14.5 } as Record<string, number> }
    out.push('', ...table('CANDIDATE guardians +15%, sneakers 5', fast, { sneakers: 5, sprint: 'none' }), '', ...table('CANDIDATE guardians +15%, sneakers 5 + sprint when chased', fast, { sneakers: 5, sprint: 'chase' }))
    // risk dial: heavy egg (carry -35%, guardian sees +25% further), same runner kits
    for (const [name, pl] of [['HEAVY sneakers 0', { sneakers: 0, sprint: 'none', heavy: true }], ['HEAVY sneakers 5', { sneakers: 5, sprint: 'none', heavy: true }]] as [string, Runner][]) out.push('', ...table(name, live, pl))
    console.log(['', ...out].join(String.fromCharCode(10)))
    expect(out.length).toBeGreaterThan(20)
  }, 60000)
})

describe('heavy egg risk', () => {
  // mean catch% over guardians x start distances x bearings for one route: heavy must never be the safer carry
  const rate = (sc: Scenario, pl: Runner, d0s = [3, 5, 8]) => {
    let c = 0
    let n = 0
    for (const def of GUARDIANS) for (const d0 of d0s) for (let i = 0; i < ANGLES; i++) {
      const r = simulate(def, d0, ((i - (ANGLES - 1) / 2) * Math.PI) / 12, sc, 1.3, pl)
      if (!r) continue
      n++
      if (r.caught) c++
    }
    return c / Math.max(1, n)
  }
  it('is caught more than a plain egg on every route; straight run from 8 m is mostly lost', () => {
    const out: string[] = []
    for (const [name, sc] of Object.entries(SCENARIOS)) {
      const plain = rate(sc, { sneakers: 0, sprint: 'none' })
      const heavy = rate(sc, { sneakers: 0, sprint: 'none', heavy: true })
      out.push(`${name.padEnd(14)} plain ${(plain * 100).toFixed(0)}%  heavy ${(heavy * 100).toFixed(0)}%  | from 8 m: plain ${(rate(sc, { sneakers: 0, sprint: 'none' }, [8]) * 100).toFixed(0)}%  heavy ${(rate(sc, { sneakers: 0, sprint: 'none', heavy: true }, [8]) * 100).toFixed(0)}%`)
      expect(heavy).toBeGreaterThanOrEqual(plain)
    }
    console.log(['', 'heavy vs plain, mean catch% over 4 guardians x D 3/5/8 x 13 bearings', ...out].join(String.fromCharCode(10)))
  }, 60000)
})


describe('heist middle (startle)', () => {
  // a grab within STARTLE.r of the guardian: it startles (no catch) before the chase. Before: notice-to-catch under 1 s.
  const SC: Record<string, Scenario> = { 'exposed run': SCENARIOS['exposed run'], 'exposed+berry': SCENARIOS['exposed+berry'], 'reeds (walk in cover)': { route: 'covered', berry: false, sneak: true } }
  const REAL = 1.5 // s of chase that reads as a chase, not a bonk
  const runner: Runner = { sneakers: 0, sprint: 'none' }
  const NEAR = [2, 3]
  const cell = (def: GuardianDef, d0s: number[], sc: Scenario, on: boolean) => {
    let c = 0
    let real = 0
    let n = 0
    let len = 0
    for (const d0 of d0s) for (let i = 0; i < ANGLES; i++) {
      const r = simulate(def, d0, ((i - (ANGLES - 1) / 2) * Math.PI) / 12, sc, 1.3, runner, on ? startleSeconds(def) : 0)
      if (!r) continue
      n++
      if (r.caught) c++
      if (r.chase >= REAL) real++
      len += r.chase
    }
    return { caught: c / Math.max(1, n), real: real / Math.max(1, n), len: len / Math.max(1, n) }
  }
  const mean = (sc: Scenario, on: boolean, key: 'caught' | 'real', defs = GUARDIANS) => defs.reduce((a, d) => a + cell(d, NEAR, sc, on)[key], 0) / defs.length

  it('turns a close grab into a real chase that fast guardians still usually win', () => {
    const out: string[] = []
    for (const on of [false, true]) {
      out.push('', `${on ? 'LIVE startle' : 'NO startle (before)'}, grab with the guardian 2-3 m away, sneakers 0: catch% / chase>=${REAL}s% / mean chase s`)
      out.push('guardian        startle | ' + Object.keys(SC).join('         | '))
      for (const def of GUARDIANS) for (const d0 of NEAR) {
        const cells = Object.values(SC).map((sc) => {
          const r = cell(def, [d0], sc, on)
          return `${String(Math.round(r.caught * 100)).padStart(3)}% ${String(Math.round(r.real * 100)).padStart(3)}% ${r.len.toFixed(1).padStart(4)}s`
        })
        out.push(`${def.id.padEnd(14)} ${d0} ${(on ? startleSeconds(def) : 0).toFixed(2)}s | ${cells.join(' | ')}`)
      }
    }
    console.log(out.join(String.fromCharCode(10)))
    const ex = SC['exposed run']
    expect(mean(ex, false, 'real')).toBeLessThan(0.5) // the play-feel bug: mostly bonks
    expect(mean(ex, true, 'real')).toBeGreaterThanOrEqual(0.75)
    expect(mean(ex, true, 'caught')).toBeGreaterThanOrEqual(0.5)
    expect(mean(ex, true, 'caught', GUARDIANS.filter((g) => g.speed >= 9))).toBeGreaterThanOrEqual(0.5)
    expect(mean(SC['exposed+berry'], true, 'caught')).toBeLessThanOrEqual(0.25)
  }, 60000)
})

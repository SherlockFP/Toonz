// Guardians: one per biome nest. FSM = patrol / nap / notice / startled / chase / search / return / distracted / shoo.
import * as THREE from 'three'
import { GUARDIANS } from '../data/creatures'
import { BASE, MOVE } from '../data/economy'
import { GUARDIAN_LINES, SYS, type GuardianLineKey } from '../data/text'
import { QUIRK } from '../systems/home'
import type { CreatureLook, GuardianDef, OwnerId } from '../data/types'
import type { Ctx, Keeper, System } from '../game/context'
import { BIOME_LAYOUT, lineOfSight, moveWithin, walkable, type Access } from '../game/layout'
import type { EggSystem } from '../systems/eggs'
import { effectiveRange, HIDDEN_SEE_RANGE, napScale, noticeRate, registerGuardian, startles, startleSeconds, stepNotice, turnToward, visibleGeom, yawOf, type P2 } from './aiCore'
import { buddyBiome, buddyPerk, buddySave } from './buddy'
import { createCone, createIndicator, type Cone, type IconKind, type Indicator } from './aiIndicators'
import { buildCreature, type CreatureRig, type Mood } from './creatureModel'
import { sprintState } from './player'

export type GuardianState = 'nap' | 'patrol' | 'notice' | 'startled' | 'chase' | 'search' | 'return' | 'distracted' | 'shoo'
export interface GuardianAgent { def: GuardianDef; pos: THREE.Vector3; state: GuardianState; notice: number; target: OwnerId | null; facing: number }
export interface Guardians extends System { agents: GuardianAgent[] }

const TAU = Math.PI * 2
const PATROL_SPEED = 1.7
const CATCH_RANGE = 1.3 // > KEEPER_GAP + one frame of carry run, else a guardian right behind never catches
const BODY_RAD = 0.9
const KEEPER_GAP = 0.9 // < CATCH_RANGE so a chasing guardian can still catch
const SENSING: readonly GuardianState[] = ['patrol', 'return', 'search', 'notice']
// patrol / return ignore project gates so a guardian in a still-closed biome keeps moving
// Per-guardian colours that stand out from their biome ground and the path tones (the data defs keep the journal palette).
// only where the concept colour vanished against its own biome ground; the others match art/src/guardians_sheet.png
const STAND_OUT: Record<string, CreatureLook['colors']> = {
  oldPondmaw: { main: '#2f7fb8', belly: '#fff1b8', accent: '#ffb020' }, // blue frog, warm yellow-orange spots + eye ridges
}
const NAP_OFFSET = 3.2 // metres beside the nest, so a sleeper never merges with the egg area
const STING_GAP = 3 // s between notice stings per guardian, so a flickering sighting does not stutter the game
const REAR_S = 0.3 // 150 ms squat, 150 ms spring back
const OPEN: Access = { projects: ['boardwalk', 'lanterns', 'ladder', 'hedgeGap'], rival: true }

interface G extends GuardianAgent {
  rig: CreatureRig
  ind: Indicator
  cone: Cone
  nest: P2
  napSpot: P2
  speed: number
  patrol: P2[]
  pi: number
  pause: number
  pauseTotal: number
  base: number
  napIn: number
  stuck: number
  napT: number
  zzz: number
  shoo: number
  shooCd: number
  noLos: number
  minD: number
  wind: number
  dash: number
  dashing: boolean
  recover: number
  search: number
  eat: number
  eatAt: P2 | null
  travel: number
  hold: number
  holdMood: Mood
  mood: Mood | ''
  coneA: number
  clock: number
  /** notice sting: seconds of rear-up squash left, '!' flash left, when it last fired, root scale at rest */
  rear: number
  bang: number
  stingAt: number
  bs: number
  /** startled: seconds left of the double-take after a grab under its nose */
  startle: number
  /** highest notice the player reached in this sighting (marsh buddy: did the slower meter save you?) */
  peak: number
  /** the player banked one of its eggs; it says something comforting next time you pass (once per in-game day) */
  robbed: boolean
  comfortDay: number
}

export function createGuardians(ctx: Ctx, eggs: EggSystem): Guardians {
  const { events, rng } = ctx
  const agents: G[] = []

  const genPatrol = (nest: P2): P2[] => {
    const n = rng.int(4, 6)
    const a0 = rng.range(0, TAU)
    const pts: P2[] = []
    for (let i = 0; i < n; i++) {
      for (let tries = 0; tries < 8; tries++) {
        const a = a0 + (i * TAU) / n + rng.range(-0.3, 0.3)
        const r = rng.range(3.5, 6.8)
        const p = { x: nest.x + Math.cos(a) * r, z: nest.z + Math.sin(a) * r }
        if (walkable(p.x, p.z, OPEN, BODY_RAD)) { pts.push(p); break }
      }
    }
    if (pts.length < 3) pts.push({ x: nest.x + 4, z: nest.z + 1 }, { x: nest.x - 4, z: nest.z + 1 }, { x: nest.x, z: nest.z + 5 })
    return pts
  }

  const napDelay = (g: G) => rng.range(g.def.napEvery[0], g.def.napEvery[1]) * napScale(g.def, ctx.day.phase).every

  for (const def of GUARDIANS) {
    const nest = BIOME_LAYOUT[def.biome].nest
    const rig = buildCreature({ ...def.look, colors: STAND_OUT[def.id] ?? def.look.colors }, { outline: true })
    rig.root.name = `guardian:${def.id}`
    const patrol = genPatrol(nest)
    let napSpot: P2 = { x: nest.x + NAP_OFFSET, z: nest.z }
    for (let i = 0; i < 8; i++) {
      const a = Math.PI / 2 + i * 0.8 // start due west of the nest (sideways to the south-facing camera)
      const p = { x: nest.x - Math.sin(a) * NAP_OFFSET, z: nest.z - Math.cos(a) * NAP_OFFSET }
      if (walkable(p.x, p.z, OPEN, BODY_RAD)) { napSpot = p; break }
    }
    rig.root.position.set(patrol[0].x, 0, patrol[0].z)
    ctx.scene.add(rig.root)
    const ind = createIndicator(def.look.size * 1.05 + 0.9, def.look.size)
    const cone = createCone(def.viewAngleDeg)
    ctx.scene.add(ind.group, cone.group)
    const g: G = {
      def, pos: rig.root.position, state: 'patrol', notice: 0, target: null, facing: yawOf(nest.x - patrol[0].x, nest.z - patrol[0].z),
      rig, ind, cone, nest, napSpot, speed: 0, patrol, pi: 1 % patrol.length, pause: rng.range(0.5, 2), pauseTotal: 1, base: 0,
      napIn: 0, stuck: 0, napT: 0, zzz: 0, shoo: 0, shooCd: 0, noLos: 0, minD: 99, wind: 0, dash: 0, dashing: false, recover: 0,
      search: 0, eat: 0, eatAt: null, travel: 0, hold: 0, holdMood: 'idle', mood: '', coneA: 0, clock: rng.range(0, 10),
      rear: 0, bang: 0, stingAt: -99, bs: rig.root.scale.x, startle: 0, peak: 0, robbed: false, comfortDay: -1,
    }
    g.base = g.facing
    g.napIn = napDelay(g)
    agents.push(g)
    registerGuardian(def.biome, g)
  }

  const say = (g: G, key: GuardianLineKey) => {
    const lines = GUARDIAN_LINES[g.def.id]?.[key]
    if (lines?.length) g.ind.say(rng.pick(lines))
  }
  const keeperOf = (g: G): Keeper | null => ctx.keepers.find((k) => k.id === g.target) ?? null
  const dist = (a: P2, b: P2) => Math.hypot(a.x - b.x, a.z - b.z)
  const hold = (g: G, mood: Mood, s: number) => { g.hold = s; g.holdMood = mood }
  const chaseAccess = (): Access => ({ projects: ctx.state.projects, rival: true })

  /** Step toward (tx,tz). Returns the distance still to go. */
  const walkTo = (g: G, tx: number, tz: number, spd: number, turn: number, dt: number, acc: Access): number => {
    const dx = tx - g.pos.x
    const dz = tz - g.pos.z
    const d = Math.hypot(dx, dz)
    if (d < 0.05) { g.speed *= 0.8; return d }
    g.facing = turnToward(g.facing, yawOf(dx, dz), turn * dt)
    const step = Math.min(spd * dt, d)
    const p = moveWithin(g.pos, (dx / d) * step, (dz / d) * step, acc, BODY_RAD)
    const moved = Math.hypot(p.x - g.pos.x, p.z - g.pos.z)
    g.pos.x = p.x
    g.pos.z = p.z
    g.speed += (moved / dt - g.speed) * Math.min(1, dt * 10)
    g.stuck = moved < step * 0.2 ? g.stuck + dt : 0
    // keep a body-length off keepers (never overlap); close enough to the goal counts as arrived
    let pushed = false
    for (const k of ctx.keepers) {
      const kd = dist(g.pos, k.pos)
      if (kd >= KEEPER_GAP) continue
      const ux = kd > 0.001 ? (g.pos.x - k.pos.x) / kd : -Math.sin(g.facing)
      const uz = kd > 0.001 ? (g.pos.z - k.pos.z) / kd : -Math.cos(g.facing)
      g.pos.x = k.pos.x + ux * KEEPER_GAP
      g.pos.z = k.pos.z + uz * KEEPER_GAP
      pushed = true
    }
    const left = d - moved
    return pushed && left < 1.6 ? 0 : left
  }
  /** Slide-only movement wedges on solid cover: after 1.5 s without progress, hop to the (walkable) goal. */
  const walkHome = (g: G, p: P2, spd: number, turn: number, dt: number, acc: Access): number => {
    const left = walkTo(g, p.x, p.z, spd, turn, dt, acc)
    if (g.stuck <= 1.5) return left
    g.pos.x = p.x
    g.pos.z = p.z
    g.stuck = 0
    return 0
  }
  const stand = (g: G, dt: number) => { g.speed *= Math.max(0, 1 - dt * 10) }
  const face = (g: G, x: number, z: number, rate: number, dt: number) => { g.facing = turnToward(g.facing, yawOf(x - g.pos.x, z - g.pos.z), rate * dt) }

  const nearestPatrol = (g: G) => {
    let bi = 0
    let bd = Infinity
    g.patrol.forEach((p, i) => { const d = dist(p, g.pos); if (d < bd) { bd = d; bi = i } })
    return bi
  }
  const toReturn = (g: G) => { g.state = 'return'; g.target = null; g.pi = nearestPatrol(g) }

  // ---------------------------------------------------------------- transitions

  const startNap = (g: G) => {
    g.state = 'nap'
    g.napT = rng.range(g.def.napSeconds[0], g.def.napSeconds[1]) * napScale(g.def, ctx.day.phase).len
    g.notice = 0
    g.target = null
    events.emit('guardian:nap', { guardianId: g.def.id, asleep: true })
  }
  const wake = (g: G) => {
    g.state = 'patrol'
    g.napIn = napDelay(g)
    g.pause = 0.8
    g.pauseTotal = 0.8
    g.base = g.facing
    events.emit('guardian:nap', { guardianId: g.def.id, asleep: false })
  }

  const startChase = (g: G, k: Keeper) => {
    g.state = 'chase'
    g.target = k.id
    g.notice = 1
    g.noLos = 0
    g.minD = dist(g.pos, k.pos)
    k.seenThisRun = true
    g.wind = g.def.trait === 'charger' ? 0.4 : 0
    g.dashing = false
    g.recover = 0
    events.emit('guardian:chase', { guardianId: g.def.id, target: k.id })
    say(g, 'chase')
  }
  const startShoo = (g: G, k: Keeper) => {
    g.state = 'shoo'
    g.target = k.id
    g.notice = 0
    g.shoo = 2.5
    say(g, 'shoo')
  }
  const endChase = (g: G, k: Keeper | null) => {
    if (k?.id === 'player' && g.minD < 1.5) {
      events.emit('player:nearMiss', { guardianId: g.def.id })
      if (buddyPerk(buddyBiome(ctx.state)).speed > 1) buddySave(g.def.name) // meadow buddy: a near miss is where +4% counts
    }
    events.emit('guardian:lost', { guardianId: g.def.id })
    g.state = 'search'
    g.search = 2.5
    g.notice = 0
    g.dashing = false
    say(g, 'lost')
  }
  const catchKeeper = (g: G, k: Keeper) => {
    events.emit('guardian:catch', { guardianId: g.def.id, target: k.id, at: { x: k.pos.x, z: k.pos.z } })
    eggs.drop(k, 'caught')
    ctx.fx.burst('stars', k.pos, 6)
    ctx.fx.burst('hearts', g.pos.clone().setY(g.def.look.size * 0.8), 4)
    hold(g, 'happy', 1.6)
    say(g, 'catch')
    toReturn(g)
    g.notice = 0
    g.dashing = false
    g.shooCd = 1
  }

  /** notice sting: a beat of freeze, a lens pinch, the guardian rears up and a '!' pops */
  const sting = (g: G) => {
    g.stingAt = ctx.time
    g.rear = REAR_S
    g.bang = 0.4
    ctx.cam.hitstop(80)
    ctx.cam.punch(-6, 500)
  }

  // ---------------------------------------------------------------- sensing

  const sense = (g: G, dt: number) => {
    const { def } = g
    const range = effectiveRange(def, ctx.day.phase)
    const perk = buddyPerk(buddyBiome(ctx.state))
    let best: Keeper | null = null
    let bestScore = Infinity
    let bestD = 0
    let bestRange = range
    for (const k of ctx.keepers) {
      const carrier = !!k.carrying && k.carryNest === def.biome
      if (!carrier && g.shooCd > 0) continue
      if (dist(k.pos, g.nest) > def.leash) continue // can't chase past the leash, so don't start noticing there
      const own = k.id === 'player' && perk.hiddenSeeRange !== null // woods buddy: hidden player is seen from 1.5 m, not 2.5
      // risk dial: a heavy egg is easier to spot (+25%), a shiny one from twice as far
      const kRange = range * (carrier ? (k.carrying!.quirk === 'heavy' ? QUIRK.heavy.notice : k.carrying!.quirk === 'shiny' ? QUIRK.shiny.notice : 1) : 1)
      if (!visibleGeom(g.pos, g.facing, k.pos, own && k.hidden ? Math.min(kRange, perk.hiddenSeeRange!) : kRange, def.viewAngleDeg, own ? false : k.hidden)) {
        // woods buddy: the default hidden range would have seen you here
        if (own && k.hidden && visibleGeom(g.pos, g.facing, k.pos, kRange, def.viewAngleDeg, true) && lineOfSight(g.pos.x, g.pos.z, k.pos.x, k.pos.z)) buddySave(def.name)
        continue
      }
      if (!lineOfSight(g.pos.x, g.pos.z, k.pos.x, k.pos.z)) continue
      const d = dist(g.pos, k.pos)
      const score = (carrier ? 0 : 1000) + d
      if (score < bestScore) { best = k; bestScore = score; bestD = d; bestRange = kRange }
    }
    if (best) {
      if (g.state !== 'notice' || g.target !== best.id) {
        g.state = 'notice'
        g.target = best.id
        events.emit('guardian:notice', { guardianId: def.id, target: best.id, at: { x: best.pos.x, z: best.pos.z } })
        g.peak = 0
        if (best.id === 'player' && ctx.time - g.stingAt > STING_GAP) sting(g)
      }
      g.notice = stepNotice(g.notice, dt, true, noticeRate(def.noticeSeconds, ctx.state.upgrades.paws, best.running, bestD, bestRange, !best.running && best.speed > 0.5) * (best.id === 'player' ? perk.noticeRate : 1) * (best.id === 'player' && best.carrying && sprintState.dashing ? 2 : 1))
      if (best.id === 'player') g.peak = Math.max(g.peak, g.notice)
      const carrier = !!best.carrying && best.carryNest === def.biome
      if (carrier && g.notice >= 0.5) best.seenThisRun = true
      if (g.notice >= 1) carrier ? startChase(g, best) : startShoo(g, best)
    } else if (g.state === 'notice') {
      g.notice = stepNotice(g.notice, dt, false, 0)
      if (g.notice > 0) return
      // marsh buddy: the meter got within the perk's margin of full, so without it this was a chase
      if (g.target === 'player' && perk.noticeRate < 1 && g.peak >= perk.noticeRate) buddySave(def.name)
      toReturn(g)
    }
  }

  // ---------------------------------------------------------------- startle (the heist's middle)

  const dozing = (g: G) => g.def.id === 'motherClover' && ctx.state.tutorial >= 0 && ctx.state.tutorial <= 2 // tutorial: Clover sleeps until the first bank
  const startle = (g: G, k: Keeper) => {
    if (g.state === 'nap') events.emit('guardian:nap', { guardianId: g.def.id, asleep: false })
    g.state = 'startled'
    g.target = k.id
    k.seenThisRun = true // it did a double-take at the grabber: not a clean run even if they duck out before the chase
    g.startle = startleSeconds(g.def)
    g.napIn = napDelay(g)
    g.notice = 0
    g.minD = 99
    g.dashing = false
    g.recover = 0
    g.rear = REAR_S // sits up
    const lines = SYS.heist.startle[g.def.id]
    if (lines?.length) g.ind.say(rng.pick(lines))
  }
  // a grab under its nose (or while it already watches the grabber) startles it once; the chase and its sting come after
  events.on('egg:grab', ({ who, nestId, at }) => {
    for (const g of agents) {
      if (g.def.biome !== nestId || dozing(g)) continue
      const watching = (g.state === 'notice' || g.state === 'shoo') && g.target === who
      const k = ctx.keepers.find((x) => x.id === who)
      if (k && startles(g.state, watching, dist(g.pos, at), dist(at, g.nest))) startle(g, k)
    }
  })
  const updateStartle = (g: G, dt: number) => {
    stand(g, dt)
    const k = keeperOf(g)
    // double-take: look back at the nest to recount, then snap round to the keeper
    if (g.startle > startleSeconds(g.def) * 0.5) face(g, g.nest.x, g.nest.z, 6, dt)
    else if (k) face(g, k.pos.x, k.pos.z, 10, dt)
    if ((g.startle -= dt) > 0) return
    if (!k || !k.carrying || k.carryNest !== g.def.biome) return toReturn(g)
    const d = dist(g.pos, k.pos)
    const perk = buddyPerk(buddyBiome(ctx.state))
    const see = k.id === 'player' && perk.hiddenSeeRange !== null ? perk.hiddenSeeRange : HIDDEN_SEE_RANGE
    if (dist(k.pos, g.nest) > g.def.leash || (k.hidden && d > see) || !lineOfSight(g.pos.x, g.pos.z, k.pos.x, k.pos.z)) {
      g.state = 'search' // ducked out of sight during the recount
      g.search = 2.5
      g.target = null
      say(g, 'lost')
      return
    }
    if (k.id === 'player') sting(g)
    events.emit('guardian:notice', { guardianId: g.def.id, target: k.id, at: { x: k.pos.x, z: k.pos.z } })
    startChase(g, k)
    if (g.def.trait === 'charger') { g.wind = 0; g.dashing = true; g.dash = Math.min(d + 5, 16) } // the startle was the wind-up
  }

  // ---------------------------------------------------------------- per-state updates

  const updateChase = (g: G, dt: number) => {
    const { def } = g
    const k = keeperOf(g)
    if (!k || !k.carrying || k.carryNest !== def.biome) return endChase(g, k)
    const d = dist(g.pos, k.pos)
    g.minD = Math.min(g.minD, d)
    if (d < CATCH_RANGE) return catchKeeper(g, k)
    if (dist(k.pos, g.nest) > def.leash || dist(g.pos, g.nest) > def.leash * 1.15) return endChase(g, k)
    if (lineOfSight(g.pos.x, g.pos.z, k.pos.x, k.pos.z)) g.noLos = 0
    else if ((g.noLos += dt) > 1.5) return endChase(g, k)

    const acc = chaseAccess()
    if (def.trait !== 'charger') {
      walkTo(g, k.pos.x, k.pos.z, def.speed, 7, dt, acc)
      return
    }
    // Grumbleram: wind up, then a committed dash that turns slowly, then a dizzy moment. Sidestep it.
    if (g.recover > 0) {
      stand(g, dt)
      if ((g.recover -= dt) <= 0) g.wind = 0.4
    } else if (g.wind > 0) {
      stand(g, dt)
      face(g, k.pos.x, k.pos.z, 8, dt)
      if ((g.wind -= dt) <= 0) { g.dashing = true; g.dash = Math.min(d + 5, 16) }
    } else if (g.dashing) {
      const want = yawOf(k.pos.x - g.pos.x, k.pos.z - g.pos.z)
      g.facing = turnToward(g.facing, want, 0.9 * dt)
      const step = def.speed * dt
      const p = moveWithin(g.pos, -Math.sin(g.facing) * step, -Math.cos(g.facing) * step, acc, BODY_RAD)
      const moved = Math.hypot(p.x - g.pos.x, p.z - g.pos.z)
      g.pos.x = p.x
      g.pos.z = p.z
      g.speed += (moved / dt - g.speed) * Math.min(1, dt * 10)
      g.dash -= moved
      if (g.dash <= 0 || moved < step * 0.3) {
        g.dashing = false
        g.recover = 0.9
        ctx.fx.burst('dust', g.pos, 6)
      }
    } else g.wind = 0.4
  }

  const updateShoo = (g: G, dt: number) => {
    const k = keeperOf(g)
    g.shoo -= dt
    if (!k || g.shoo <= 0 || dist(g.pos, k.pos) > effectiveRange(g.def, ctx.day.phase)) { g.shooCd = 2.5; return toReturn(g) }
    if (k.carrying && k.carryNest === g.def.biome) return startChase(g, k) // grabbed while being shooed
    const d = dist(g.pos, k.pos)
    if (d > 3 && dist(g.pos, g.nest) < 9) walkTo(g, k.pos.x, k.pos.z, g.def.speed * 0.5, 5, dt, OPEN)
    else { stand(g, dt); face(g, k.pos.x, k.pos.z, 5, dt) }
    // gentle push off the nest, no penalty
    const nd = dist(k.pos, g.nest)
    if (nd < 1.5) {
      const dx = nd > 0.01 ? (k.pos.x - g.nest.x) / nd : 0
      const dz = nd > 0.01 ? (k.pos.z - g.nest.z) / nd : 1
      const p = moveWithin(k.pos, dx * 6 * dt, dz * 6 * dt, ctx.access(k.id), 0.4)
      k.pos.x = p.x
      k.pos.z = p.z
    }
  }

  const updatePatrol = (g: G, dt: number) => {
    if ((g.napIn -= dt) <= 0) return startNap(g)
    if (g.pause > 0) {
      g.pause -= dt
      stand(g, dt)
      const u = 1 - g.pause / g.pauseTotal
      g.facing = g.base + Math.sin(u * Math.PI * 2) * 0.9 // slow look-around
      if (g.pause <= 0) g.facing = g.base
      return
    }
    const p = g.patrol[g.pi]
    if (walkHome(g, p, PATROL_SPEED, 2.5, dt, OPEN) < 0.5) {
      g.pi = (g.pi + 1) % g.patrol.length
      g.pauseTotal = g.pause = rng.range(1.2, 2.8)
      g.base = g.facing
    }
  }

  const updateNap = (g: G, dt: number) => {
    // shuffle to the nap spot first; the nap clock only runs once she is lying there
    if (dist(g.pos, g.napSpot) > 0.4) { walkHome(g, g.napSpot, PATROL_SPEED, 3, dt, OPEN); return }
    stand(g, dt)
    const sc = napScale(g.def, ctx.day.phase)
    if (g.def.trait === 'nocturnal' && sc.every > 1 && g.napT > 1.5) g.napT = 1.5 // dusk: sharp again
    g.napT -= dt
    if ((g.zzz -= dt) <= 0) {
      g.zzz = 1.5
      ctx.fx.burst('zzz', g.pos.clone().setY(g.def.look.size * 0.95), 1)
    }
    if (g.napT <= 0) wake(g)
  }

  const updateDistracted = (g: G, dt: number) => {
    const at = g.eatAt!
    if (g.travel > 0) {
      g.travel -= dt
      if (walkTo(g, at.x, at.z, Math.max(4, g.def.speed * 0.8), 6, dt, OPEN) < 1.4) g.travel = 0
      return
    }
    stand(g, dt)
    if ((g.eat -= dt) <= 0) toReturn(g)
  }

  events.on('berry:throw', ({ at }) => {
    for (const g of agents) {
      if (g.state === 'nap' || dist(g.pos, at) > 10) continue
      const dn = dist(at, g.nest)
      const lim = g.def.leash * 0.8
      g.eatAt = dn > lim ? { x: g.nest.x + ((at.x - g.nest.x) / dn) * lim, z: g.nest.z + ((at.z - g.nest.z) / dn) * lim } : { x: at.x, z: at.z }
      g.state = 'distracted'
      g.target = null
      g.notice = 0
      g.travel = 3.5
      g.eat = MOVE.berryDistractSeconds
      g.dashing = false
      events.emit('guardian:distracted', { guardianId: g.def.id, at: { x: at.x, z: at.z } })
      say(g, 'berry')
      // shortcut: counts your last berry as the bluffs buddy's extra one; exact only when you set out with a full pocket
      if (ctx.state.berries === 0 && buddyBiome(ctx.state) === 'bluffs') buddySave(g.def.name)
    }
  })

  // closure: a robbed guardian is fine, and says so once a day when you pass
  events.on('egg:bank', ({ who, egg }) => {
    if (who !== 'player' || egg.bought) return
    for (const g of agents) if (g.def.biome === egg.biome) g.robbed = true
  })
  const comfort = (g: G) => {
    const day = Math.floor(ctx.time / BASE.dayLengthSeconds)
    if (!g.robbed || g.comfortDay === day || g.state !== 'patrol' || ctx.player.carrying || dist(g.pos, ctx.player.pos) > 9) return
    const lines = SYS.heist.comfort[g.def.id]
    if (!lines?.length) return
    g.robbed = false
    g.comfortDay = day
    g.ind.say(rng.pick(lines))
  }

  // ---------------------------------------------------------------- frame

  const MOODS: Record<GuardianState, Mood> = { nap: 'sleep', patrol: 'idle', notice: 'alert', startled: 'confused', chase: 'chase', search: 'search', return: 'idle', distracted: 'alert', shoo: 'alert' }
  const ICONS: Record<GuardianState, IconKind> = { nap: 'z', patrol: 'none', notice: 'q', startled: 'qs', chase: 'x', search: 'qs', return: 'none', distracted: 'none', shoo: 'xs' }
  const CONE_ALPHA: Record<GuardianState, number> = { nap: 0, patrol: 0.42, notice: 0.46, startled: 0.3, chase: 0.3, search: 0.2, return: 0.2, distracted: 0, shoo: 0.26 }

  const update = (dt: number) => {
    const px = ctx.player.pos.x
    const pz = ctx.player.pos.z
    for (const g of agents) {
      g.clock += dt
      g.shooCd -= dt
      if (g.hold > 0) g.hold -= dt
      if (g.rear > 0) g.rear -= dt
      if (g.bang > 0) g.bang -= dt
      if (g.state !== 'notice' && g.state !== 'chase') g.notice = stepNotice(g.notice, dt, false, 0)
      // tutorial fairness: Mother Clover dozes until the first egg is banked
      if (dozing(g)) {
        if (g.state !== 'nap') startNap(g)
        g.napT = Math.max(g.napT, 3)
      }

      if (SENSING.includes(g.state)) sense(g, dt)
      switch (g.state) {
        case 'patrol': updatePatrol(g, dt); comfort(g); break
        case 'nap': updateNap(g, dt); break
        case 'notice': {
          stand(g, dt)
          const k = keeperOf(g)
          if (k) face(g, k.pos.x, k.pos.z, 6, dt)
          break
        }
        case 'startled': updateStartle(g, dt); break
        case 'chase': updateChase(g, dt); break
        case 'shoo': updateShoo(g, dt); break
        case 'distracted': updateDistracted(g, dt); break
        case 'search':
          stand(g, dt)
          g.search -= dt
          g.facing += Math.sin(g.search * 4) * 1.6 * dt
          if (g.search <= 0) toReturn(g)
          break
        case 'return': {
          const p = g.patrol[g.pi]
          if (walkHome(g, p, Math.max(3, g.def.speed * 0.5), 4, dt, chaseAccess()) < 0.6) {
            g.state = 'patrol'
            g.pause = g.pauseTotal = 1
            g.base = g.facing
          }
          break
        }
      }

      // ---- visuals
      const root = g.rig.root
      root.rotation.y = g.facing
      const ru = g.rear > 0 ? 1 - g.rear / REAR_S : 1
      const rs = ru >= 1 ? 0 : ru < 0.5 ? -0.2 * Math.sin(ru * Math.PI) : 0.12 * Math.sin((ru - 0.5) * 2 * Math.PI) // squat, then spring up
      root.scale.set(g.bs * (1 - rs * 0.5), g.bs * (1 + rs), g.bs * (1 - rs * 0.5))
      root.rotation.z = g.state === 'chase' && g.wind > 0 ? Math.sin(g.clock * 60) * 0.05 : 0
      const asleep = g.state === 'nap' && dist(g.pos, g.napSpot) <= 0.4
      const mood: Mood = g.state === 'nap' && !asleep ? 'idle' : g.hold > 0 ? g.holdMood : g.state === 'chase' && g.recover > 0 ? 'confused' : g.state === 'distracted' && g.travel <= 0 ? 'eat' : MOODS[g.state]
      if (mood !== g.mood) { g.mood = mood; g.rig.setMood(mood) }
      g.rig.update(dt, g.speed)

      g.ind.group.position.set(g.pos.x, 0, g.pos.z)
      g.ind.set(g.bang > 0 && (g.state === 'notice' || g.state === 'chase') ? 'bang' : g.hold > 0 && g.state !== 'chase' ? 'none' : g.state === 'nap' && !asleep ? 'none' : ICONS[g.state], g.notice)
      g.ind.update(dt, ctx.camera, 1 - 340 / Math.max(1, ctx.renderer.domElement.clientHeight)) // bubble top >= 170 CSS px down

      const reach = 80 * buddyPerk(buddyBiome(ctx.state)).coneReach
      const near = Math.abs(g.pos.x - px) < reach && Math.abs(g.pos.z - pz) < reach
      const want = near ? CONE_ALPHA[g.state] + (g.state === 'notice' ? 0.2 * g.notice : 0) : 0
      // yellow patrol -> orange notice -> red chase
      const tint = g.state === 'chase' ? 1 : g.state === 'notice' ? 0.5 + g.notice * 0.5 : g.state === 'shoo' ? 0.5 : 0
      g.coneA += (want - g.coneA) * Math.min(1, dt * 8)
      g.cone.set(g.pos.x, g.pos.z, g.facing, effectiveRange(g.def, ctx.day.phase), tint, g.coneA)
    }
  }

  return { agents, update }
}

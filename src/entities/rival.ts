// Rival bots (Tansy, Bram, Nell): idle in their yards, sneak to a nest along a personal route, grab, flee home.
// They also try to tag a carrying player and scoop loose eggs.
import * as THREE from 'three'
import { MOVE } from '../data/economy'
import { LANG, RIVAL_LINES, type RivalLineKey } from '../data/text'
import { RIVAL_LINES_AFTER as AFTER_EN, RIVAL_LINES_MID as MID_EN } from '../data/text.en'
import { RIVAL_LINES_AFTER as AFTER_TR, RIVAL_LINES_MID as MID_TR } from '../data/text.tr'
import type { BiomeId, RivalId } from '../data/types'
import { BIOMES, RIVALS } from '../data/types'
import type { Ctx, Keeper, System } from '../game/context'
import { ALL_COVERS, ALL_ROUTES, BIOME_LAYOUT, biomeAt, inHidingCover, moveWithin, routeOpen, routeWaypoints, segDist, YARDS, type Pt, type RouteDef } from '../game/layout'
import { DARE_BIOME, DARE_COOLDOWN, type EggSystem } from '../systems/eggs'
import { trialState } from '../systems/trials'
import { forward, guardianOf, turnToward, yawOf } from './aiCore'
import { buildKeeper, KEEPER_STYLES, type KeeperRig } from './keeperModel'

type RState = 'yard' | 'travel' | 'dare' | 'cover' | 'watch' | 'approach' | 'flee' | 'home' | 'tag' | 'loose' | 'fest'

interface Brain {
  id: RivalId
  k: Keeper
  rig: KeeperRig
  state: RState
  t: number
  path: Pt[]
  pi: number
  biome: BiomeId | null
  route: RouteDef | null
  forkIdx: number
  forkDone: boolean
  cover: Pt | null
  wander: Pt | null
  wait: number
  watch: number
  looseId: string | null
  stuck: number
  /** progress watchdog: anchor, seconds since last real progress, escalation stage */
  pg: Pt
  pgT: number
  pgStage: number
  dareAt: number
  tagAt: number
  sayAt: number
  festSayAt: number
  greetAt: number
  noGrab: number
  hop: number
  moving: boolean
  scan: number
  carriedId: string | null
  /** seconds the player spent near each route while carrying (Nell remembers) */
  hist: Record<string, number>
  lastEscape: string | null
}

const RUN: Record<RivalId, number> = { tansy: 6.6, bram: 6.1, nell: 6.9 }
const BASE_W: Record<BiomeId, number> = { meadow: 3, marsh: 2, woods: 2, bluffs: 1 }
const PREF_W: Record<RivalId, Partial<Record<BiomeId, number>>> = {
  tansy: { meadow: 2 },
  bram: { marsh: 1, bluffs: 2 },
  nell: { woods: 1 },
}
const FEST_LINES: Record<RivalId, Record<'en' | 'tr', string[]>> = {
  tansy: {
    en: [
      'I lit mine first. It is crooked, but it is lit.',
      'Look at them all lined up. Nobody has to win tonight.',
      'The wax smells like warm bread. I checked twice.',
      'I almost brought a spare lantern for you. Then I ate its candle.',
      'Quiet nights are my favourite kind of busy.',
      'If an egg wanders by, I will pretend I did not see it. Just tonight.',
    ],
    tr: [
      'Benimkini ilk ben yaktım. Eğri ama yanıyor.',
      'Hepsinin sıralanışına bak. Bu gece kimsenin kazanması gerekmiyor.',
      'Mum ılık ekmek gibi kokuyor. İki kere kontrol ettim.',
      'Sana yedek fener getirecektim. Sonra mumunu yedim.',
      'Sessiz geceler benim en sevdiğim meşguliyet.',
      'Bir yumurta yanımdan geçerse görmemiş gibi yapacağım. Sadece bu gece.',
    ],
  },
  bram: {
    en: [
      'I built the stand. The lanterns hang from it. We do not talk about the left leg.',
      'Stand here a while. The light is good for thinking and bad for planning.',
      'Plank, rope, flame. Honestly, that is the whole festival.',
      'My boots are tired. My eyes are not.',
      'Tansy hums when she thinks nobody listens. Do not tell her.',
      'The bluffs are dark tonight. Down here it is all gold.',
    ],
    tr: [
      'Sehpayı ben yaptım. Fenerler ondan sarkıyor. Sol ayağı konuşmuyoruz.',
      'Biraz dur burada. Işık düşünmeye iyi, plan yapmaya kötü.',
      'Tahta, ip, alev. Dürüst olmak gerekirse festival bundan ibaret.',
      'Botlarım yorgun. Gözlerim değil.',
      'Tansy kimse dinlemiyor sanınca mırıldanıyor. Ona söyleme.',
      'Kayalıklar bu gece karanlık. Burada ise her yer altın sarısı.',
    ],
  },
  nell: {
    en: [
      'I counted the lanterns. Twenty-three. I will count again in case I missed one.',
      'You came without a plan. Good. I am keeping mine in my pocket.',
      'The marsh frogs sing flat on festival nights. I find it comforting.',
      'Eggs can wait. Warm hands cannot.',
      'I know every path in the dark. Tonight I would rather stand still.',
      'Someone put a lantern on the well. I will say nothing and pat it.',
    ],
    tr: [
      'Fenerleri saydım. Yirmi üç. Birini atlamış olabilirim diye yine sayacağım.',
      'Plansız geldin. İyi. Benimkini cebimde tutuyorum.',
      'Bataklık kurbağaları festival gecelerinde yanlış ötüyor. Bunu rahatlatıcı buluyorum.',
      'Yumurtalar bekleyebilir. Sıcak eller bekleyemez.',
      'Karanlıkta her patikayı bilirim. Bu gece durmayı tercih ederim.',
      'Biri kuyuya fener koymuş. Hiçbir şey demeyeceğim, sadece okşayacağım.',
    ],
  },
}
const festSpot = (id: RivalId) => {
  const a = { tansy: 2.4, bram: 0.4, nell: 4.5 }[id]
  const r = { tansy: 3.5, bram: 4.5, nell: 4 }[id]
  return { x: Math.cos(a) * r, z: Math.sin(a) * r }
}
const WHISTLE = 'Fweet-fweeo!'
const TAG_COOLDOWN = 20
/** seconds a rival stands and shouts before a tag run: the player's warning */
const TAG_WINDUP = 0.6
const viewV = new THREE.Vector3()
/** A tag may only start from where the player can see it: the rival's head sits inside the screen, with a margin. */
export const inView = (cam: THREE.Camera, x: number, z: number) => {
  viewV.set(x, 1.5, z).project(cam)
  return viewV.z < 1 && Math.abs(viewV.x) < 0.85 && Math.abs(viewV.y) < 0.85
}
const routeLen = (r: RouteDef) => r.points.reduce((s, p, i) => (i ? s + Math.hypot(p.x - r.points[i - 1].x, p.z - r.points[i - 1].z) : 0), 0)
/** A rival may only start a tag when it is empty-handed, out of grace and not stunned. */
export const rivalMayTag = (k: Pick<Keeper, 'carrying' | 'grace' | 'stunned'>) => !k.carrying && k.grace <= 0 && k.stunned <= 0
/** The player is a tag target only while carrying, not stunned, and not in a time trial (rivals are the times being raced, not hazards). */
export const playerTaggable = (p: Pick<Keeper, 'carrying' | 'stunned'>, inTrial: boolean) => !!p.carrying && p.stunned <= 0 && !inTrial
const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.z - b.z)
/** A rival may dare only in the village, close to an empty-handed player, once the cooldown is up and no dare runs. */
export const dareReady = (o: { tutorial: number; now: number; last: number; dist: number; inVillage: boolean; rivalFree: boolean; playerFree: boolean; running: boolean }) =>
  o.tutorial === -1 && o.rivalFree && o.playerFree && !o.running && o.inVillage && o.dist <= 8 && o.now - o.last >= DARE_COOLDOWN
const DARE_END: Record<RivalId, Record<'en' | 'tr', { lose: string; win: string }>> = {
  tansy: {
    en: { lose: 'You got it first! Fine. Fair. Ugh. Fair.', win: 'Got it before you! No hard feelings. A few soft ones.' },
    tr: { lose: 'Önce sen aldın! Tamam. Adil. Off. Adil.', win: 'Senden önce aldım! Kırgınlık yok. Azıcık var belki.' },
  },
  bram: {
    en: { lose: 'You took the short way. I will be thinking about that for days. Well done.', win: 'I won. I am going to sit down now.' },
    tr: { lose: 'Kısa yoldan gittin. Günlerce düşüneceğim bunu. Aferin.', win: 'Kazandım. Şimdi oturacağım.' },
  },
  nell: {
    en: { lose: 'Your route was good. I noted it. Do not let it go to your head.', win: 'That one is mine. You may try again.' },
    tr: { lose: 'Rotan iyiydi. Not ettim. Gururlanma sakın.', win: 'O benim. Yine deneyebilirsin.' },
  },
}

/** The line pool for a rival at her story beat: the finale pool from beat 5, the mid pool from beat 3, else the base pool. */
export function rivalLines(id: RivalId, key: RivalLineKey, beat: number): string[] {
  const after = (LANG === 'tr' ? AFTER_TR : AFTER_EN)[id][key]
  const mid = (LANG === 'tr' ? MID_TR : MID_EN)[id][key]
  return (beat >= 5 && after) || (beat >= 3 && mid) || RIVAL_LINES[id][key]
}

export function createRivals(ctx: Ctx, eggs: EggSystem): System {
  const { events, rng, state } = ctx
  const player = ctx.player

  const brains: Brain[] = RIVALS.map((id) => {
    const k = ctx.keepers.find((x) => x.id === id)!
    const rig = buildKeeper(KEEPER_STYLES[id])
    k.object.add(rig.root)
    return {
      id, k, rig, state: 'yard', t: rng.range(5, 15), path: [], pi: 0, biome: null, route: null, forkIdx: -1, forkDone: false,
      cover: null, wander: null, wait: rng.range(0, 2), watch: 0, looseId: null, stuck: 0, pg: { x: k.pos.x, z: k.pos.z }, pgT: 0, pgStage: 0, dareAt: -999, tagAt: -99, sayAt: -99, festSayAt: 0, greetAt: -99,
      noGrab: 0, hop: 0, moving: false, scan: 0, carriedId: null, hist: {}, lastEscape: null,
    }
  })
  if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__rivals = brains
  const brainOf = (id: string) => brains.find((b) => b.id === id)

  const isActive = (id: RivalId) =>
    id === 'tansy' ? state.tutorial >= 3 || state.tutorial === -1 : id === 'bram' ? state.projects.includes('boardwalk') : state.projects.includes('lanterns')

  const say = (b: Brain, key: RivalLineKey, force = false, line?: string) => {
    if (!force && ctx.time - b.sayAt < 3) return
    const lines = line ? [line] : rivalLines(b.id, key, state.rivals[b.id].beat)
    if (!lines?.length) return
    b.sayAt = ctx.time
    events.emit('rival:say', { who: b.id, line: rng.pick(lines) })
  }

  const runV = (b: Brain) => RUN[b.id] * (b.k.carrying ? MOVE.carryFactor : 1)
  const nestOf = (biome: BiomeId): Pt => BIOME_LAYOUT[biome].nest

  // ---------------------------------------------------------------- movement

  /** Move toward (tx,tz). Returns the distance still to go. */
  const stepTo = (b: Brain, tx: number, tz: number, spd: number, dt: number): number => {
    const k = b.k
    const dx = tx - k.pos.x
    const dz = tz - k.pos.z
    const d = Math.hypot(dx, dz)
    b.moving = true
    if (d < 0.02) return d
    k.facing = turnToward(k.facing, yawOf(dx, dz), 9 * dt)
    const step = Math.min(spd * dt, d)
    const acc = ctx.access(b.id)
    let p = moveWithin(k.pos, (dx / d) * step, (dz / d) * step, acc, 0.4)
    let moved = Math.hypot(p.x - k.pos.x, p.z - k.pos.z)
    if (moved < step * 0.3) {
      // wedged on a corner or a diagonal path edge: try angled steps, alternating sides
      for (const a of [0.6, -0.6, 1.2, -1.2]) {
        const c = Math.cos(a)
        const sn = Math.sin(a)
        const q = moveWithin(k.pos, ((dx * c - dz * sn) / d) * step, ((dx * sn + dz * c) / d) * step, acc, 0.4)
        const m = Math.hypot(q.x - k.pos.x, q.z - k.pos.z)
        if (m > moved) { p = q; moved = m }
        if (moved >= step * 0.6) break
      }
    }
    k.pos.x = p.x
    k.pos.z = p.z
    k.speed += (moved / dt - k.speed) * Math.min(1, dt * 10)
    k.running = spd >= MOVE.walk * 1.6
    b.stuck = moved < step * 0.2 ? b.stuck + dt : 0
    return d - moved
  }

  /** Walk the waypoint list; true when finished. A stuck rival skips to the next waypoint. */
  const follow = (b: Brain, spd: number, dt: number): boolean => {
    if (b.pi >= b.path.length) return true
    const p = b.path[b.pi]
    const left = stepTo(b, p.x, p.z, spd, dt)
    if (left < 1) {
      b.pi++
      if (b.state === 'travel' && b.pi - 1 === b.forkIdx && !b.forkDone) atFork(b)
    }
    return b.pi >= b.path.length
  }

  const homePath = (b: Brain, biome: BiomeId | null, pos: Pt): Pt[] => {
    const mat = YARDS[b.id].mat
    const acc = ctx.access(b.id)
    const route = biome ? (b.route?.biome === biome ? b.route : ALL_ROUTES.find((r) => r.biome === biome && routeOpen(r, acc))) : null
    if (!route) return [{ x: mat.x, z: mat.z }]
    const wp = routeWaypoints(b.id, route.id)
    let bi = 0
    let bd = Infinity
    wp.forEach((p, i) => { const d = dist(p, pos); if (d < bd) { bd = d; bi = i } })
    return wp.slice(0, bi + 1).reverse()
  }

  const goHome = (b: Brain, run = false) => {
    b.path = homePath(b, b.biome ?? biomeOfPos(b.k.pos), b.k.pos)
    b.pi = 0
    b.state = run ? 'flee' : 'home'
  }
  const biomeOfPos = (p: Pt): BiomeId | null => {
    let best: BiomeId | null = null
    let bd = 70
    for (const bi of BIOMES) {
      const d = dist(p, nestOf(bi))
      if (d < bd) { bd = d; best = bi }
    }
    return best
  }
  const goYard = (b: Brain) => {
    b.state = 'yard'
    b.t = rng.range(5, 15)
    b.wander = null
    b.wait = rng.range(0.5, 2)
    b.biome = null
    b.route = null
  }

  // ---------------------------------------------------------------- planning

  const pickRoute = (b: Brain, biome: BiomeId): RouteDef | null => {
    const open = ALL_ROUTES.filter((r) => r.biome === biome && routeOpen(r, ctx.access(b.id)))
    if (!open.length) return null
    if (b.id === 'tansy') {
      const hedge = open.find((r) => r.id === 'meadow-hedge')
      if (hedge && rng.chance(0.7)) return hedge
      const covered = open.filter((r) => !r.exposed)
      if (covered.length && rng.chance(0.6)) return rng.pick(covered)
    } else if (b.id === 'bram') {
      if (rng.chance(0.65)) return open.reduce((a, r) => (routeLen(r) > routeLen(a) ? r : a))
    } else {
      const last = open.find((r) => r.id === b.lastEscape)
      if (last && rng.chance(0.75)) return last
    }
    return rng.pick(open)
  }

  const planTrip = (b: Brain, only?: BiomeId) => {
    if (!only && eggs.dare?.by === b.id) only = eggs.dare.biome
    const w: Partial<Record<BiomeId, number>> = {}
    for (const bi of BIOMES) {
      if (only && bi !== only) continue
      const n = eggs.nests.find((x) => x.id === bi)
      if (n && n.eggs.length === 0) continue
      if (!ALL_ROUTES.some((r) => r.biome === bi && routeOpen(r, ctx.access(b.id)))) continue
      w[bi] = BASE_W[bi] + (PREF_W[b.id][bi] ?? 0)
    }
    if (!Object.keys(w).length) { b.t = 6; return }
    const biome = rng.weighted(w as Record<BiomeId, number>)
    const route = pickRoute(b, biome)
    if (!route) { b.t = 6; return }
    b.biome = biome
    b.route = route
    b.path = routeWaypoints(b.id, route.id)
    b.pi = 0
    const f = route.points[0]
    b.forkIdx = b.path.findIndex((p) => p.x === f.x && p.z === f.z)
    b.forkDone = false
    b.state = 'travel'
  }

  /** Tansy whistles before the hedge; Nell sometimes waits at the fork to dare the player. */
  const atFork = (b: Brain) => {
    b.forkDone = true
    if (b.id === 'tansy' && b.route?.id === 'meadow-hedge') {
      events.emit('rival:say', { who: b.id, line: WHISTLE })
      b.sayAt = ctx.time
      b.rig.emote('whistle')
      b.state = 'dare'
      b.t = 0.9
    } else if (b.id === 'nell' && dist(b.k.pos, player.pos) < 45 && rng.chance(0.4)) {
      say(b, 'dare', true)
      b.state = 'dare'
      b.t = 6
    }
  }

  const startCover = (b: Brain) => {
    const nest = nestOf(b.biome!)
    let best: Pt | null = null
    let bd = Infinity
    for (const c of ALL_COVERS) {
      if (!c.hides) continue
      const d = dist(c, nest)
      if (d >= 5 && d <= 13 && d < bd) { bd = d; best = { x: c.x, z: c.z } }
    }
    if (!best) {
      const d = Math.max(1, dist(b.k.pos, nest))
      best = { x: nest.x + ((b.k.pos.x - nest.x) / d) * 11, z: nest.z + ((b.k.pos.z - nest.z) / d) * 11 }
    }
    b.cover = best
    b.watch = 0
    b.state = 'cover'
  }

  // ---------------------------------------------------------------- player interplay

  const nearPlayerYard = (p: Pt) => dist(p, YARDS.player.mat) < 12
  const canTag = (b: Brain) =>
    rivalMayTag(b.k) && playerTaggable(player, trialState.on) && ctx.time - b.tagAt >= TAG_COOLDOWN &&
    dist(b.k.pos, player.pos) < 6 && inView(ctx.camera, b.k.pos.x, b.k.pos.z) && !nearPlayerYard(player.pos) && !nearPlayerYard(b.k.pos) &&
    (b.state === 'yard' || b.state === 'travel' || b.state === 'home' || b.state === 'cover' || b.state === 'watch' || b.state === 'approach')

  const afterGrab = (b: Brain) => {
    const nest = b.k.carryNest as BiomeId | null
    say(b, 'grab', true)
    b.biome = nest ?? b.biome
    goHome(b, true)
  }

  const tryTag = (b: Brain) => {
    const p = player
    if (p.grace > 0 || !p.carrying) return goHome(b)
    const id = p.carrying.id
    eggs.drop(p, 'tagged')
    p.grace = MOVE.tagGrace
    p.stunned = 0.5
    events.emit('keeper:tag', { by: b.id, target: 'player', at: { x: p.pos.x, z: p.pos.z } })
    say(b, 'tagYou', true)
    b.state = 'loose'
    b.looseId = id
    b.t = 3
  }

  // ---------------------------------------------------------------- events

  events.on('guardian:notice', (e) => {
    const b = brainOf(e.target)
    if (b?.id === 'bram' && b.hop <= 0) {
      b.hop = 0.3
      b.k.stunned = Math.max(b.k.stunned, 0.3)
      b.rig.emote('shock')
    }
  })
  events.on('guardian:catch', (e) => {
    const b = brainOf(e.target)
    if (!b) return
    const biome = (b.k.carryNest as BiomeId | null) ?? b.biome ?? 'meadow'
    const fork = BIOME_LAYOUT[biome].fork
    ctx.fx.burst('stars', b.k.pos, 6)
    b.k.pos.set(fork.x, 0, fork.z)
    b.k.stunned = 1.2
    b.rig.emote('dizzy')
    b.biome = biome
    say(b, 'caught', true)
    goHome(b)
  })
  events.on('keeper:tag', (e) => {
    const b = brainOf(e.target)
    if (!b) return
    b.noGrab = 2.5
    b.rig.emote('dizzy')
    say(b, 'tagged', true)
  })
  events.on('egg:bank', (e) => {
    const b = brainOf(e.who)
    if (b) { say(b, 'bank', true); b.rig.setCarried(null); b.carriedId = null; b.rig.emote('happy') }
    else if (e.who === 'player') {
      let best: string | null = null
      let bv = 0
      for (const [r, v] of Object.entries(brains[2].hist)) if (v > bv) { bv = v; best = r }
      for (const x of brains) { if (best) x.lastEscape = best; x.hist = {} }
    }
  })
  events.on('dare:end', (e) => {
    const b = brainOf(e.by)
    if (b) say(b, 'idle', true, DARE_END[e.by][LANG][e.playerWon ? 'lose' : 'win'])
  })
  // a prism hatch: the closest active rival has something to say about it
  events.on('hatch', (e) => {
    if (e.creature.mutation !== 'prism') return
    let best: Brain | null = null
    for (const b of brains) if (isActive(b.id) && (!best || b.k.pos.distanceTo(ctx.player.pos) < best.k.pos.distanceTo(ctx.player.pos))) best = b
    if (best) say(best, 'prismSeen', true)
  })
  events.on('egg:grab', (e) => { if (e.who === 'player') for (const b of brains) b.hist = {} })
  events.on('egg:drop', (e) => {
    const b = brainOf(e.who)
    if (b) { b.rig.setCarried(null); b.carriedId = null }
  })

  // ---------------------------------------------------------------- per-rival update

  const guardianThreat = (b: Brain) => {
    const g = b.biome ? guardianOf(b.biome) : undefined
    return { g, onMe: !!g && g.target === b.id }
  }

  const PATHED: RState[] = ['travel', 'home', 'flee']
  const MOVING: RState[] = ['travel', 'home', 'flee', 'cover', 'approach', 'tag', 'loose']

  /** No real progress for 1.5 s: next waypoint, then re-plan home, then (6 s) snap to the waypoint ahead. */
  const watchdog = (b: Brain, dt: number) => {
    const k = b.k
    if (!MOVING.includes(b.state) || k.stunned > 0 || dist(k.pos, b.pg) > 0.8) {
      b.pg.x = k.pos.x
      b.pg.z = k.pos.z
      b.pgT = 0
      b.pgStage = 0
      return
    }
    b.pgT += dt
    if (b.pgT < 1.5) return
    b.pgT = 0
    b.pgStage++
    const pathed = PATHED.includes(b.state)
    if (b.pgStage === 1 && pathed && b.pi < b.path.length - 1) b.pi++
    else if (b.pgStage < 4) goHome(b, !!k.carrying)
    else {
      if (!pathed || b.pi >= b.path.length) goHome(b, !!k.carrying)
      const p = b.path[Math.min(b.pi, b.path.length - 1)]
      k.pos.set(p.x, 0, p.z)
      b.pi = Math.min(b.pi + 1, b.path.length)
      b.pgStage = 0
    }
  }

  /** A rival dares an empty-handed player standing near them in the village: ribbon egg in their nest, then a flat-out race for it. */
  const offerDare = (b: Brain, force = false) => {
    const ready = dareReady({
      tutorial: force ? -1 : state.tutorial, now: ctx.time, last: force ? -999 : b.dareAt,
      dist: force ? 0 : dist(b.k.pos, player.pos), inVillage: force || biomeAt(b.k.pos.x, b.k.pos.z) === 'village',
      rivalFree: !b.k.carrying && (force || b.state === 'yard'), playerFree: !player.carrying, running: !!eggs.dare,
    })
    if (!ready) return
    const biome = DARE_BIOME[b.id]
    b.state = 'yard'
    planTrip(b, biome)
    if ((b.state as RState) !== 'travel') return
    if (!eggs.startDare(b.id)) return goYard(b)
    b.dareAt = ctx.time
    say(b, 'dare', true)
  }

  const update = (b: Brain, dt: number) => {
    const k = b.k
    b.moving = false
    k.grace = Math.max(0, k.grace - dt)
    k.stunned = Math.max(0, k.stunned - dt)
    b.noGrab -= dt
    b.scan -= dt

    // carried egg mesh
    if (k.carrying && b.carriedId !== k.carrying.id) {
      const mesh = eggs.meshOf(k.carrying.id)
      if (mesh) { b.rig.setCarried(mesh); b.carriedId = k.carrying.id }
    }
    // Bram's jump
    if (b.hop > 0) {
      b.hop -= dt
      k.pos.y = b.hop > 0 ? Math.sin((1 - b.hop / 0.3) * Math.PI) * 0.7 : 0
    }

    const active = isActive(b.id)
    if (k.stunned <= 0) {
      const dp = dist(k.pos, player.pos)
      if (!k.carrying && dp < 5 && ctx.time - b.greetAt > 30 && b.state !== 'tag') {
        const again = b.greetAt >= 0 && ctx.time - b.greetAt < 120 // still hanging around: chat instead of saying hello twice
        b.greetAt = ctx.time
        b.rig.emote('wave')
        say(b, again ? 'idle' : 'greet')
        k.facing = turnToward(k.facing, yawOf(player.pos.x - k.pos.x, player.pos.z - k.pos.z), 2)
      }
      if (active && !eggs.festival && canTag(b)) {
        b.tagAt = ctx.time
        b.state = 'tag'
        b.t = 5 + TAG_WINDUP
        say(b, 'tagWarn', true)
        b.rig.emote('whistle')
      }
      // loose eggs within 10 m
      if (active && b.scan <= 0 && !k.carrying && b.noGrab <= 0 && (b.state === 'yard' || b.state === 'travel' || b.state === 'home')) {
        b.scan = 0.4
        let best: { id: string; d: number } | null = null
        for (const l of eggs.loose) {
          const d = dist(k.pos, l.pos)
          if (d <= 10 && !nearPlayerYard(l.pos) && (!best || d < best.d)) best = { id: l.egg.id, d }
        }
        if (best) { b.state = 'loose'; b.looseId = best.id; b.t = 8 }
      }
      if (active && eggs.festival && b.state !== 'fest' && !k.carrying) {
        b.state = 'fest'
        b.festSayAt = ctx.time + rng.range(3, 8)
      } else if (b.state === 'fest' && !eggs.festival) goHome(b)
      if (active && b.state !== 'fest') offerDare(b)
      fsm(b, dt, active)
      watchdog(b, dt)
    }

    if (!b.moving) { k.speed *= Math.max(0, 1 - dt * 12); k.running = false }
    k.hidden = !k.running && k.speed < MOVE.walk * 1.3 && inHidingCover(k.pos.x, k.pos.z)
    k.object.rotation.y = k.facing
    b.rig.update(dt, { speed: k.speed, running: k.running, carrying: !!k.carrying, stunned: k.stunned > 0, hidden: k.hidden })
  }

  const fsm = (b: Brain, dt: number, active: boolean) => {
    const k = b.k
    switch (b.state) {
      case 'yard': {
        if (k.carrying && dist(k.pos, YARDS[b.id].mat) > 4) { goHome(b, true); break }
        if (active && !k.carrying && (b.t -= dt) <= 0) planTrip(b)
        if (b.state !== 'yard') break
        if (b.wait > 0) { b.wait -= dt; break }
        if (!b.wander) {
          const r = YARDS[b.id].rect
          b.wander = { x: r.x + rng.range(-r.w / 2 + 2.5, r.w / 2 - 2.5), z: r.z + rng.range(-r.d / 2 + 2.5, r.d / 2 - 2.5) }
        }
        if (stepTo(b, b.wander.x, b.wander.z, MOVE.walk * 0.55, dt) < 0.4 || b.stuck > 0.8) { b.wander = null; b.wait = rng.range(1.5, 4); b.stuck = 0 }
        break
      }
      case 'travel': {
        if (b.biome && dist(k.pos, nestOf(b.biome)) < 15) return startCover(b)
        if (follow(b, runV(b), dt)) startCover(b)
        break
      }
      case 'dare': {
        k.facing = turnToward(k.facing, yawOf(player.pos.x - k.pos.x, player.pos.z - k.pos.z), 5 * dt)
        b.t -= dt
        if (b.t <= 0 || (b.id === 'nell' && dist(k.pos, player.pos) < 8)) b.state = 'travel'
        break
      }
      case 'cover': {
        const { onMe } = guardianThreat(b)
        if (onMe) { goHome(b); break }
        const c = b.cover!
        if (stepTo(b, c.x, c.z, MOVE.walk, dt) < 0.9 || b.stuck > 1.2) b.state = 'watch'
        break
      }
      case 'watch': {
        const { g, onMe } = guardianThreat(b)
        b.watch += dt
        if (!g || b.watch > 40 || (onMe && g.state !== 'notice')) { goHome(b); break }
        if (g.state === 'notice' || g.state === 'chase' || g.state === 'shoo') break
        const dx = k.pos.x - g.pos.x
        const dz = k.pos.z - g.pos.z
        const d = Math.hypot(dx, dz) || 1
        const f = forward(g.facing)
        const away = (f.x * dx + f.z * dz) / d < -0.3
        const safe = g.state === 'nap' || g.state === 'distracted' || away
        if ((safe && b.watch > 1) || b.watch > 12) b.state = 'approach'
        break
      }
      case 'approach': {
        const { g, onMe } = guardianThreat(b)
        const nest = nestOf(b.biome!)
        const d = dist(k.pos, nest)
        if (g && onMe && (g.state === 'chase' || g.state === 'shoo')) { goHome(b); break }
        if (g && onMe && g.state === 'notice' && d > 4) { b.watch = 0; b.state = 'cover'; break }
        if (d > 1.3) {
          stepTo(b, nest.x, nest.z, g?.state === 'nap' ? runV(b) : MOVE.walk, dt)
          if (b.stuck > 2) goHome(b)
          break
        }
        const hit = eggs.nearest(k.pos, MOVE.grabRange + 0.5)
        if ((eggs.dare?.by === b.id && eggs.grab(k, eggs.dare.eggId)) || (hit && eggs.grab(k, hit.egg.id))) afterGrab(b)
        else goHome(b)
        break
      }
      case 'flee':
      case 'home': {
        if (b.state === 'flee' && !k.carrying) return goHome(b)
        if (follow(b, b.state === 'flee' ? runV(b) : RUN[b.id], dt)) {
          // never idle in the yard while still holding an egg away from the mat: re-plan from here
          if (k.carrying && dist(k.pos, YARDS[b.id].mat) > 4) goHome(b, true)
          else goYard(b)
        }
        break
      }
      case 'fest': {
        const sp = festSpot(b.id)
        // shortcut: straight line, wedged on cover off-route -> hop to the spot; upgrade to pathing if the hop looks bad
        if (b.stuck > 1.5) { k.pos.set(sp.x, 0, sp.z); b.stuck = 0 }
        if (stepTo(b, sp.x, sp.z, MOVE.walk, dt) < 0.3) {
          b.moving = false
          k.facing = turnToward(k.facing, yawOf(-k.pos.x, -k.pos.z), 4 * dt)
          if (ctx.time >= b.festSayAt) {
            b.festSayAt = ctx.time + rng.range(14, 24)
            say(b, 'idle', true, rng.pick(FEST_LINES[b.id][LANG]))
          }
        }
        break
      }
      case 'tag': {
        b.t -= dt
        if (b.t <= 0 || !player.carrying || trialState.on || k.carrying || nearPlayerYard(player.pos) || nearPlayerYard(k.pos)) return goHome(b)
        if (b.t > 5) {
          // wind-up: stand, face the player and shout before running
          b.moving = false
          k.facing = turnToward(k.facing, yawOf(player.pos.x - k.pos.x, player.pos.z - k.pos.z), 9 * dt)
        } else if (stepTo(b, player.pos.x, player.pos.z, runV(b), dt) <= MOVE.tagRange * 0.95) tryTag(b)
        break
      }
      case 'loose': {
        // a carried egg's mesh sits at local (0,0,0) in a rig: only chase it while it is still loose
        const m = b.looseId && eggs.loose.some((l) => l.egg.id === b.looseId) ? eggs.meshOf(b.looseId) : null
        b.t -= dt
        if (!m || b.t <= 0 || k.carrying) return k.carrying ? afterGrab(b) : goHome(b)
        const d = dist(k.pos, m.position)
        if (d > 1.4) stepTo(b, m.position.x, m.position.z, runV(b), dt)
        if (d <= 1.9 && eggs.grab(k, b.looseId!)) afterGrab(b)
        break
      }
    }
  }

  const trackEscape = (dt: number) => {
    if (!player.carrying) return
    for (const r of ALL_ROUTES) {
      for (let i = 0; i < r.points.length - 1; i++) {
        const a = r.points[i]
        const c = r.points[i + 1]
        if (segDist(player.pos.x, player.pos.z, a.x, a.z, c.x, c.z) <= r.r + 1.5) {
          brains[2].hist[r.id] = (brains[2].hist[r.id] ?? 0) + dt
          return
        }
      }
    }
  }

  const sys: System = {
    update(dt) {
      trackEscape(dt)
      for (const b of brains) update(b, dt)
    },
  }
  if (import.meta.env.DEV) {
    ;(window as unknown as Record<string, unknown>).__rivalSys = sys
    ;(window as unknown as Record<string, unknown>).__forceDare = (id: RivalId) => { const b = brainOf(id); if (b) offerDare(b, true) }
  }
  return sys
}

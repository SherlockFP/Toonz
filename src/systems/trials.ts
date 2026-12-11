// Rival Time Trials: a flag at each open biome's fork starts a clock; bank the marked nest egg on your yard mat to stop it.
// Fixed loadout (no sneakers, no buddy speed, no berries; player.ts reads trialState) so times compare fairly. Being caught just ends it.
import * as THREE from 'three'
import { BIOME_DEFS } from '../data/creatures'
import { RIVAL_INFO, SYS } from '../data/text'
import { BIOMES, RIVALS, type BiomeId, type RivalId } from '../data/types'
import type { Ctx, System } from '../game/context'
import { BIOME_GATE, BIOME_LAYOUT } from '../game/layout'
import type { GameState } from '../game/state'
import { toon } from '../render/toon'
import type { EggSystem } from './eggs'

// ideal = route out / MOVE.run + route back / (MOVE.run * carryFactor) along the exposed route, fork -> nest -> yard mat
// (meadow 42 + 85 m = 20.8 s, marsh/woods 47 + 93 m = 23.0 s, bluffs 69 + 169 m = 39.3 s); Nell x1.2, Tansy x1.4, Bram x1.65, rounded to 0.5 s
export const RIVAL_MS: Record<BiomeId, Record<RivalId, number>> = {
  meadow: { nell: 25000, tansy: 29000, bram: 34500 },
  marsh: { nell: 27500, tansy: 32000, bram: 38000 },
  woods: { nell: 27500, tansy: 32000, bram: 38000 },
  bluffs: { nell: 47000, tansy: 55000, bram: 65000 },
}
/** beat all three rivals in a biome: a wardrobe colour */
export const TRIAL_COLOUR: Record<BiomeId, string> = { meadow: '#f4a6c0', marsh: '#6fc2a0', woods: '#2f4f8f', bluffs: '#c2703d' }

/** read by player.ts (loadout) and the HUD (clock) */
export const trialState: { on: boolean; biome: BiomeId | null; ms: number } = { on: false, biome: null, ms: 0 }

const REACH = 2
/** a run still going at this many times Bram's time was walked away from: end it so the loadout comes back */
const GIVE_UP = 3
const flagAt = (b: BiomeId) => ({ x: BIOME_LAYOUT[b].fork.x - 2.6, z: BIOME_LAYOUT[b].fork.z }) // opposite side of the Travel signpost

/** Store the run: personal best, rivals beaten, colour unlock when all three fall. Mutates state. */
export function recordTrial(state: GameState, biome: BiomeId, ms: number) {
  const prev = state.trials[biome]
  const best = prev === undefined || ms < prev
  if (best) state.trials[biome] = Math.max(1, Math.floor(ms))
  const beat = RIVALS.filter((r) => ms < RIVAL_MS[biome][r])
  const item = `colour:${TRIAL_COLOUR[biome]}`
  const unlock = beat.length === RIVALS.length && !state.wardrobe.owned.includes(item) ? item : null
  if (unlock) state.wardrobe.owned.push(unlock)
  return { beat, best, unlock }
}

export interface TrialRoute { hid: boolean; chased: boolean; dashed: boolean }
/** who comments and what: the fastest rival you beat (about how you did it), else Bram (the slowest) with his time */
export function trialRemark(biome: BiomeId, beat: readonly RivalId[], route: TrialRoute): { who: RivalId; line: string } {
  const t = SYS.trials
  if (!beat.length) return { who: 'bram', line: t.lost(t.time(RIVAL_MS[biome].bram)) }
  const who = [...beat].sort((a, b) => RIVAL_MS[biome][a] - RIVAL_MS[biome][b])[0]
  const line = route.hid ? t.cover[biome] : route.chased ? t.chased[who] : route.dashed ? t.dash[who] : t.clean[who]
  return { who, line }
}

export function createTrials(ctx: Ctx, eggs: EggSystem): System {
  const { events } = ctx
  const isOpen = (b: BiomeId) => {
    const g = BIOME_GATE[b]
    return !g || ctx.state.projects.includes(g)
  }

  const pole = new THREE.CylinderGeometry(0.06, 0.08, 1.8, 6)
  const cloth = new THREE.BoxGeometry(0.7, 0.45, 0.04)
  const flags = BIOMES.map((b) => {
    const g = new THREE.Group()
    const p = new THREE.Mesh(pole, toon('#8a6a4a'))
    p.position.y = 0.9
    const c = new THREE.Mesh(cloth, toon('#ffffff'))
    c.position.set(0.38, 1.55, 0)
    g.add(p, c)
    const at = flagAt(b)
    g.position.set(at.x, 0, at.z)
    g.scale.setScalar(1.3)
    ctx.scene.add(g)
    return { b, g, at }
  })
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.1, 0.1, 28, 8, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
  )
  beam.visible = false
  ctx.scene.add(beam)

  let eggId: string | null = null
  let route: TrialRoute = { hid: false, chased: false, dashed: false }

  const stop = (why: 'caught' | 'lost' | null) => {
    trialState.on = false
    eggId = null
    beam.visible = false
    if (why) events.emit('toast', { text: why === 'caught' ? SYS.trials.caught : SYS.trials.retry, tone: 'info' })
  }

  const start = (b: BiomeId) => {
    // a plain-quirk nest egg so every run carries the same weight; no egg spawning from outside eggs.ts
    const egg = eggs.nests.find((n) => n.biome === b)?.eggs.find((e) => !e.quirk && !e.ribbon)
    if (!egg) { events.emit('toast', { text: SYS.trials.noEgg, tone: 'info' }); return }
    eggId = egg.id
    route = { hid: false, chased: false, dashed: false }
    Object.assign(trialState, { on: true, biome: b, ms: 0 })
    const r = RIVAL_MS[b]
    events.emit('trial:start', { biome: b })
    events.emit('toast', { text: SYS.trials.start(BIOME_DEFS[b].name, SYS.trials.time(r.bram), SYS.trials.time(r.tansy), SYS.trials.time(r.nell)), tone: 'good' })
  }

  ctx.addInteraction((p) => {
    if (trialState.on || p.carrying || p.stunned > 0 || ctx.state.tutorial >= 0) return null
    for (const f of flags) {
      if (!isOpen(f.b)) continue
      const d = Math.hypot(p.pos.x - f.at.x, p.pos.z - f.at.z)
      if (d <= REACH) return { label: 'Trial', priority: 1, dist: d, run: () => start(f.b) }
    }
    return null
  })

  events.on('player:hidden', ({ hidden }) => { if (hidden && trialState.on) route.hid = true })
  events.on('guardian:chase', ({ target }) => { if (target === 'player' && trialState.on) route.chased = true })
  events.on('sprint', () => { if (trialState.on) route.dashed = true })
  // Grab takes the nearest egg: any egg from the trial nest counts (a quirky one is only slower or easier to drop)
  events.on('egg:grab', ({ who, egg, nestId }) => {
    if (trialState.on && who === 'player' && nestId === trialState.biome && !egg.ribbon) eggId = egg.id
  })
  events.on('player:enterBiome', ({ biome }) => {
    if (trialState.on && biome !== 'village' && biome !== trialState.biome) stop(null) // travelled or wandered off
  })
  events.on('guardian:catch', ({ target }) => { if (target === 'player' && trialState.on) stop('caught') })
  events.on('egg:bank', ({ who, egg }) => {
    if (!trialState.on || egg.id !== eggId) return
    if (who !== 'player') return stop('lost')
    const biome = trialState.biome!
    const ms = Math.round(trialState.ms)
    stop(null)
    const res = recordTrial(ctx.state, biome, ms)
    const say = trialRemark(biome, res.beat, route)
    events.emit('trial:end', { biome, ms, beat: res.beat, best: res.best })
    events.emit('rival:say', { who: say.who, line: say.line })
    events.emit('toast', { text: `${SYS.trials.result(SYS.trials.time(ms), res.best)} ${RIVAL_INFO[say.who].name}: ${say.line}`, tone: res.beat.length ? 'good' : 'info' })
    if (res.unlock) events.emit('unlock', { item: res.unlock, label: SYS.trials.colour[biome] })
    ctx.save()
  })

  return {
    update(dt) {
      for (const f of flags) f.g.visible = isOpen(f.b)
      if (!trialState.on) return
      trialState.ms += dt * 1000
      if (trialState.ms > GIVE_UP * RIVAL_MS[trialState.biome!].bram) return stop(null)
      const mesh = eggs.meshOf(eggId!)
      if (!mesh && ctx.player.carrying?.id !== eggId) return stop('lost') // the egg left the world some other way (meshOf is null during the grab hop)
      const inNest = !!mesh && eggs.nests.some((n) => n.eggs.some((e) => e.id === eggId))
      beam.visible = inNest
      if (inNest) { mesh!.getWorldPosition(beam.position); beam.position.y = 14 }
    },
  }
}

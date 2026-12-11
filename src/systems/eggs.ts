// Egg system: nests that refill, carrying, tagging, loose eggs rolling home, banking, runaway golden eggs.
import { FEATHER, QUIRK, UNSEEN, unseenBonus } from './home'
import * as THREE from 'three'
import type { Events, GameEvents } from '../core/events'
import { Rng, uid } from '../core/rng'
import { BIOME_DEFS, CREATURES, MUTATION_DEFS } from '../data/creatures'
import { MOVE } from '../data/economy'
import { RIVAL_INFO, RIVAL_STORY, SYS } from '../data/text'
import type { BiomeId, DayPhase, EggData, MutationId, Origin, Rarity, RivalId } from '../data/types'
import { BIOMES } from '../data/types'
import { buildEgg } from '../entities/eggModel'
import { createJuice } from '../render/fx'
import type { Ctx, Keeper, System } from '../game/context'
import type { GameState } from '../game/state'
import { DAY_PHASES } from './day'
import { createFestival, FESTIVAL_REFILL_MULT, FESTIVAL_STARRY_MULT } from './festival'
import { BIOME_GATE, BIOME_LAYOUT, moveWithin, onMat, walkable, YARDS } from '../game/layout'

export interface NestInfo { id: string; biome: BiomeId; pos: THREE.Vector3; eggs: EggData[] }
export interface LooseEgg { egg: EggData; nestId: string; pos: THREE.Vector3; age: number }
export interface EggSystem extends System {
  nests: NestInfo[]
  loose: LooseEgg[]
  /** pick up an egg from a nest or the ground (by egg id). false if gone / out of range */
  grab(k: Keeper, eggId: string): boolean
  /** tagged: egg pops loose at the keeper's feet. caught: egg rolls straight back to its nest */
  drop(k: Keeper, reason: 'tagged' | 'caught'): void
  /** nearest grabbable egg within range of pos */
  nearest(pos: THREE.Vector3, range: number): { egg: EggData; dist: number } | null
  /** live mesh of an egg (nest, loose or carried) so rigs can parent it with setCarried */
  meshOf(eggId: string): THREE.Object3D | null
  /** the running dare race, if any */
  readonly dare: DareInfo | null
  /** Lantern Night is on */
  readonly festival: boolean
  /** place a ribbon egg in the rival's dare nest and start the race. false if a dare runs or the nest is busy */
  startDare(by: RivalId): boolean
}

// ---------------------------------------------------------------- dare bookkeeping (pure)

export interface DareInfo { by: RivalId; eggId: string; biome: BiomeId; t: number }
export const DARE_BIOME: Record<RivalId, BiomeId> = { tansy: 'meadow', bram: 'marsh', nell: 'woods' }
export const DARE_COINS: Record<BiomeId, number> = { meadow: 100, marsh: 400, woods: 1600, bluffs: 6400 }
export const DARE_COOLDOWN = 240
const DARE_TIMEOUT = 420
const DARE_COLOUR: Record<RivalId, number> = { tansy: 0xff4d6d, bram: 0x3d8bff, nell: 0x7ed957 }
export const DARE_UNLOCKS: Record<RivalId, { item: string }[]> = {
  tansy: [{ item: 'hat:bow' }, { item: 'colour:#ff4d6d' }, { item: 'colour:#3fd0c9' }],
  bram: [{ item: 'hat:cap' }, { item: 'colour:#3d8bff' }, { item: 'colour:#ffd23f' }],
  nell: [{ item: 'hat:straw' }, { item: 'colour:#7ed957' }, { item: 'colour:#e0359b' }],
}

/** Player banked the ribbon egg first: bump the rival's tally and story beat, pay coins, unlock the next wardrobe item. Mutates state. */
export function applyDareWin(state: GameState, id: RivalId) {
  const r = state.rivals[id]
  r.daresWon++
  const advanced = r.beat < 5
  r.beat = Math.min(r.beat + 1, 5)
  const coins = DARE_COINS[DARE_BIOME[id]]
  state.coins += coins
  state.totalEarned += coins
  const unlock = DARE_UNLOCKS[id][r.daresWon - 1] ?? null
  if (unlock && !state.wardrobe.owned.includes(unlock.item)) state.wardrobe.owned.push(unlock.item)
  const story = advanced ? RIVAL_STORY[id][r.beat - 1] : null // the finale card plays once
  return { coins, beat: r.beat, story, unlock }
}

// ---------------------------------------------------------------- pure roll logic

export function rollRarity(rng: Rng, biome: BiomeId): Rarity {
  return rng.weighted(BIOME_DEFS[biome].rarityWeights)
}

export function rollCreatureId(rng: Rng, biome: BiomeId, rarity: Rarity): string {
  const pool = CREATURES.filter((c) => c.biome === biome && c.rarity === rarity)
  return rng.pick(pool.length ? pool : CREATURES.filter((c) => c.biome === biome)).id
}

/** Prism (wild nest eggs only) goes first, golden is phase independent; otherwise the mutation tied to the current phase gets its chance. */
export function rollMutation(rng: Rng, phase: DayPhase, goldenMult = 1, starryMult = 1, prism = false): MutationId {
  if (prism && rng.chance(MUTATION_DEFS.prism.chance)) return 'prism'
  if (rng.chance(MUTATION_DEFS.golden.chance * goldenMult)) return 'golden'
  for (const m of Object.values(MUTATION_DEFS)) if (m.phase === phase && rng.chance(m.chance * (m.id === 'starry' ? starryMult : 1))) return m.id
  return 'plain'
}

export const EPIC_CHANCE = 1 / 12

/** risk dial: ~18% heavy, ~10% shiny, ~8% wobbly. Never on epics or ribbon (dare) eggs. */
export function rollQuirk(rng: Rng, egg: EggData): EggData['quirk'] {
  if (egg.rarity === 'epic' || egg.ribbon) return undefined
  const r = rng.next()
  if (r < QUIRK.heavy.chance) return 'heavy'
  if (r < QUIRK.heavy.chance + QUIRK.shiny.chance) return 'shiny'
  if (r < QUIRK.heavy.chance + QUIRK.shiny.chance + QUIRK.wobbly.chance) return 'wobbly'
  return undefined
}

/** The biome's epic, if its condition holds right now (phase match or festival on). */
export function activeEpic(biome: BiomeId, phase: DayPhase, festival: boolean): string | null {
  const c = CREATURES.find((x) => x.biome === biome && x.rarity === 'epic' && x.only)
  if (!c?.only) return null
  return (c.only.phase !== undefined && c.only.phase === phase) || (c.only.festival === true && festival) ? c.id : null
}

/** prism: this is a wild nest egg (never an epic) */
export function rollEgg(rng: Rng, biome: BiomeId, phase: DayPhase, id = uid('egg'), goldenMult = 1, starryMult = 1, festival = false, prism = false): EggData {
  const epic = activeEpic(biome, phase, festival)
  if (epic && rng.chance(EPIC_CHANCE)) return { id, creatureId: epic, biome, rarity: 'epic', mutation: rollMutation(rng, phase, goldenMult, starryMult) }
  const rarity = rollRarity(rng, biome)
  return { id, creatureId: rollCreatureId(rng, biome, rarity), biome, rarity, mutation: rollMutation(rng, phase, goldenMult, starryMult, prism) }
}

/** A nest's n-th egg rolls from a seed fixed by the save, so reloading cannot reroll a nest (or farm prism). */
export const nestRng = (created: number, biome: BiomeId, n: number): Rng =>
  new Rng(((created % 4294967296) ^ Math.imul(BIOMES.indexOf(biome) + 1, 0x85ebca6b) ^ Math.imul(n + 1, 0x9e3779b1)) >>> 0)

/** nest egg with its quirk; wild = may be prism (dare eggs pass false) */
export function nestEgg(rng: Rng, s: GameState, biome: BiomeId, phase: DayPhase, festival: boolean, wild: boolean): EggData {
  const egg = rollEgg(rng, biome, phase, undefined, s.feathers >= FEATHER.goldenAt ? 2 : 1, festival ? FESTIVAL_STARRY_MULT : 1, festival, wild)
  const q = rollQuirk(rng, egg)
  if (q) egg.quirk = q
  return egg
}

/** counters['nest:<biome>'] = first nest roll not yet taken; a reload refills the nest from there */
export const nestKey = (biome: BiomeId) => `nest:${biome}`
/** counters['nestRoll:<biome>:<n>'] = phase index * 2 + festival, as roll n first saw them; kept until the roll is taken */
export const nestRollKey = (biome: BiomeId, n: number) => `nestRoll:${biome}:${n}`
export function takeNestRoll(s: GameState, biome: BiomeId, n: number) {
  const from = s.counters[nestKey(biome)] ?? 0
  for (let k = from; k <= n; k++) delete s.counters[nestRollKey(biome, k)]
  s.counters[nestKey(biome)] = Math.max(from, n + 1)
}

/** Nest roll n with the phase and festival it first spawned under, so a reload in another phase rolls the same egg. */
export function seededNestEgg(s: GameState, biome: BiomeId, n: number, phase: DayPhase, festival: boolean): EggData {
  const v = (s.counters[nestRollKey(biome, n)] ??= Math.max(0, DAY_PHASES.findIndex((p) => p.phase === phase)) * 2 + (festival ? 1 : 0))
  return nestEgg(nestRng(s.created, biome, n), s, biome, DAY_PHASES[v >> 1]?.phase ?? phase, (v & 1) === 1, true)
}

// ---------------------------------------------------------------- the player's run, remembered

/**
 * Watches the player's run from grab to bank and writes it onto the banked egg as egg.origin (Home copies it to the creature at hatch).
 * Picking a tag-dropped egg up again is the same run; a guardian catch, or the egg rolling home to its nest, ends it.
 */
export function trackRun(events: Events<GameEvents>, now: () => { phase: DayPhase; day: number; hidden: boolean }): void {
  let run: (Omit<Origin, 'clean'> & { eggId: string; carrying: boolean }) | null = null
  events.on('egg:grab', ({ who, egg }) => {
    if (who !== 'player') return
    if (run?.eggId === egg.id) run.carrying = true
    else {
      const n = now()
      run = { eggId: egg.id, biome: egg.biome, phase: n.phase, day: n.day, chased: false, berry: false, hid: n.hidden, carrying: true }
    }
  })
  events.on('egg:drop', ({ who, reason }) => {
    if (who !== 'player' || !run) return
    if (reason === 'caught') run = null
    else run.carrying = false
  })
  events.on('egg:returned', ({ egg }) => { if (run?.eggId === egg.id) run = null })
  events.on('guardian:chase', ({ target }) => { if (target === 'player' && run?.carrying) run.chased = true })
  events.on('berry:throw', () => { if (run?.carrying) run.berry = true })
  events.on('player:hidden', ({ hidden }) => { if (hidden && run?.carrying) run.hid = true })
  events.on('keeper:tag', ({ by, target }) => { if (target === 'player' && by !== 'player' && run) run.tagged = by })
  events.on('egg:bank', ({ who, egg, clean }) => {
    if (who !== 'player' || !run || run.eggId !== egg.id) return
    const o: Origin = { biome: run.biome, phase: run.phase, day: run.day, clean, chased: run.chased, berry: run.berry, hid: run.hid }
    if (run.tagged) o.tagged = run.tagged
    egg.origin = o
    run = null
  })
}

// ---------------------------------------------------------------- runtime

const RUNAWAY_LIFE = 75
const grabReach = MOVE.grabRange + 0.5

type EggState = 'nest' | 'loose' | 'flying' | 'carried'
interface Flight { from: THREE.Vector3; to: THREE.Vector3; t: number; dur: number; height: number; hops: number; spin: number; land(): void }
interface RunState { life: number; hopT: number; hopDur: number; from: THREE.Vector3; to: THREE.Vector3; sparkle: number }
interface Rec {
  egg: EggData
  mesh: THREE.Group
  state: EggState
  nestId: string
  /** reserved slot in the nest (-1 = none, e.g. a runaway egg) */
  slot: number
  phase: number
  pop: number
  squash: number
  loose: LooseEgg | null
  run: RunState | null
  fl: Flight | null
  /** grab juice: the egg arcs from the nest to the keeper's hands before the rig takes it */
  arc: { t: number; from: THREE.Vector3; k: Keeper } | null
  /** seeded nest roll number (-1 = forced / not from the nest stream) */
  seq: number
}
/** banked egg hopping to its incubator (visual only; the rec is already gone) */
interface Hop { mesh: THREE.Group; from: THREE.Vector3; to: THREE.Vector3; t: number }
const RIM = 3 // plain eggs sit on the rim (slots 0-2); a heavy egg takes the centre (slot 3). A nest never holds more than 3 eggs in all.
const CENTRE = 3
const ARC_S = 0.25
const HOP_S = 0.9
interface NestRt { info: NestInfo; slots: (string | null)[]; spots: THREE.Vector3[]; timer: number; next: number }

function ribbonDecor(colour: number): THREE.Group {
  const g = new THREE.Group()
  const m = new THREE.MeshBasicMaterial({ color: colour })
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.207, 0.022, 6, 20), m)
  band.rotation.x = Math.PI / 2
  band.position.y = -0.055
  g.add(band)
  for (const sx of [-1, 1]) {
    const loop = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), m)
    loop.scale.set(1.5, 1, 0.45)
    loop.position.set(sx * 0.07, -0.04, 0.215)
    loop.rotation.z = sx * 0.4
    g.add(loop)
  }
  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), m)
  knot.position.set(0, -0.055, 0.22)
  g.add(knot)
  return g
}

export function createEggSystem(ctx: Ctx): EggSystem {
  const { scene, events, rng } = ctx
  // ctx.time is wall clock since the save began (wrapped), so origin days count dawns lived through in play instead
  events.on('day:phase', ({ phase }) => { if (phase === 'dawn') ctx.state.counters.playDays = (ctx.state.counters.playDays ?? 0) + 1 })
  trackRun(events, () => ({ phase: ctx.day.phase, day: ctx.state.counters.playDays ?? 0, hidden: ctx.player.hidden }))
  const recs = new Map<string, Rec>()
  const loose: LooseEgg[] = []
  const nests: NestRt[] = BIOMES.map((b) => {
    const p = BIOME_LAYOUT[b].nest
    const pos = new THREE.Vector3(p.x, 0, p.z)
    const spots = [0, 1, 2].map((i) => {
      const a = -Math.PI / 2 + (i * Math.PI * 2) / 3
      return new THREE.Vector3(pos.x + Math.cos(a) * 0.55, 0.1, pos.z + Math.sin(a) * 0.55)
    })
    spots.push(new THREE.Vector3(pos.x, 0.1, pos.z))
    return { info: { id: b, biome: b, pos, eggs: [] }, slots: [null, null, null, null], spots, timer: rng.range(18, 30), next: ctx.state.counters[nestKey(b)] ?? 0 }
  })
  const nestById = (id: string) => nests.find((n) => n.info.id === id)
  let guardianSpots: THREE.Vector3[] = []
  let guardianScan = 0
  let runawayTimer = -1
  let runawayId: string | null = null
  let dare: DareInfo | null = null
  const juice = createJuice(scene)
  const hops: Hop[] = []
  let dollyT = 0
  let beam: THREE.Mesh | null = null
  let ribbon: THREE.Group | null = null

  const mk = (egg: EggData, state: EggState, nestId: string, slot: number, at: THREE.Vector3): Rec => {
    const mesh = buildEgg(egg, 1.1)
    mesh.position.copy(at)
    scene.add(mesh)
    const rec: Rec = { egg, mesh, state, nestId, slot, phase: rng.range(0, 6.28), pop: 0, squash: 0, loose: null, run: null, fl: null, arc: null, seq: -1 }
    recs.set(egg.id, rec)
    return rec
  }

  const festival = createFestival(ctx)

  /** a free rim slot, or -1 when the nest already holds 3 eggs (the centre counts) */
  const freeSlot = (n: NestRt) => (n.slots.filter(Boolean).length >= RIM ? -1 : n.slots.indexOf(null))

  const spawnInNest = (n: NestRt, forced?: EggData, slot = freeSlot(n)) => {
    let i = slot
    if (i < 0) return
    const seq = forced ? -1 : n.next++
    const egg = forced ?? seededNestEgg(ctx.state, n.info.biome, seq, ctx.day.phase, festival.on)
    if (!forced && egg.quirk === 'heavy') {
      if (n.slots[CENTRE] === null) i = CENTRE // the jackpot sits in the middle, next to the guardian's nap
      else delete egg.quirk
    }
    n.slots[i] = egg.id
    n.info.eggs.push(egg)
    mk(egg, 'nest', n.info.id, i, n.spots[i]).seq = seq
    ctx.fx.burst('sparkle', n.spots[i], 3)
  }
  for (const n of nests) {
    spawnInNest(n)
    spawnInNest(n)
  }

  const releaseSlot = (rec: Rec) => {
    const n = nestById(rec.nestId)
    if (n && rec.slot >= 0 && n.slots[rec.slot] === rec.egg.id) n.slots[rec.slot] = null
    rec.slot = -1
  }

  const removeLoose = (rec: Rec) => {
    if (!rec.loose) return
    const i = loose.indexOf(rec.loose)
    if (i >= 0) loose.splice(i, 1)
    rec.loose = null
  }

  const flight = (rec: Rec, to: THREE.Vector3, o: { dur: number; height: number; hops: number; spin: number }, land: () => void) => {
    rec.state = 'flying'
    rec.fl = { from: rec.mesh.position.clone(), to: to.clone(), t: 0, ...o, land }
  }

  const park = (rec: Rec) => {
    // egg lands loose on the trail
    rec.state = 'loose'
    rec.mesh.rotation.set(0, rec.mesh.rotation.y, 0)
    rec.loose = { egg: rec.egg, nestId: rec.nestId, pos: rec.mesh.position, age: 0 }
    loose.push(rec.loose)
  }

  const homeNest = (rec: Rec) => {
    const n = nestById(rec.nestId)!
    rec.state = 'nest'
    rec.fl = null
    n.info.eggs.push(rec.egg)
    rec.mesh.position.copy(n.spots[rec.slot])
    events.emit('egg:returned', { egg: rec.egg, nestId: rec.nestId })
  }

  const vanish = (rec: Rec) => {
    removeLoose(rec)
    releaseSlot(rec)
    ctx.fx.burst('sparkle', rec.mesh.position, 6)
    rec.mesh.removeFromParent()
    recs.delete(rec.egg.id)
    if (runawayId === rec.egg.id) runawayId = null
    if (dare?.eggId === rec.egg.id) finishDare(false)
  }

  function finishDare(playerWon: boolean) {
    if (!dare) return
    const d = dare
    dare = null
    if (ribbon) {
      ribbon.removeFromParent()
      ribbon.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose() })
      ;((ribbon.children[0] as THREE.Mesh).material as THREE.Material).dispose() // one material shared by every part
      ribbon = null
    }
    if (beam) {
      beam.removeFromParent()
      beam.geometry.dispose()
      ;(beam.material as THREE.Material).dispose()
      beam = null
    }
    const egg = recs.get(d.eggId)?.egg
    if (egg) delete egg.ribbon
    events.emit('dare:end', { by: d.by, playerWon })
    if (!playerWon) return
    const w = applyDareWin(ctx.state, d.by)
    events.emit('coins', { delta: w.coins, total: ctx.state.coins })
    // story card waits until the 'Dare won!' card has had its moment
    const story = w.story
    if (story) window.setTimeout(() => events.emit('story:beat', { who: d.by, beat: w.beat, title: story.title, lines: story.lines }), 2800)
    if (w.unlock) events.emit('unlock', { item: w.unlock.item, label: SYS.unlock[`dare:${w.unlock.item}`] })
  }

  const startDare: EggSystem['startDare'] = (by) => {
    if (dare) return false
    const n = nestById(DARE_BIOME[by])!
    let slot = freeSlot(n)
    if (slot < 0) {
      // swap out a plain nest egg; skip if every slot is mid-flight
      slot = n.slots.slice(0, RIM).findIndex((id) => id && recs.get(id)?.state === 'nest')
      if (slot < 0) return false
      const old = recs.get(n.slots[slot]!)!
      n.info.eggs.splice(n.info.eggs.indexOf(old.egg), 1)
      vanish(old)
    }
    const egg = nestEgg(rng, ctx.state, n.info.biome, ctx.day.phase, festival.on, false)
    delete egg.quirk
    egg.ribbon = by
    spawnInNest(n, egg, slot)
    const rec = recs.get(egg.id)!
    ribbon = ribbonDecor(DARE_COLOUR[by])
    rec.mesh.add(ribbon)
    beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.1, 0.1, 28, 8, 1, true),
      new THREE.MeshBasicMaterial({ color: DARE_COLOUR[by], transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
    )
    beam.position.set(n.spots[slot].x, 14, n.spots[slot].z)
    scene.add(beam)
    dare = { by, eggId: egg.id, biome: n.info.biome, t: 0 }
    events.emit('dare:start', { by, eggId: egg.id, biome: n.info.biome })
    events.emit('toast', { text: SYS.dareToast(RIVAL_INFO[by].name, BIOME_DEFS[n.info.biome].name), tone: 'good' })
    return true
  }

  /** loose egg rolls back to its nest */
  const sendHome = (rec: Rec) => {
    const n = nestById(rec.nestId)
    if (!n) return vanish(rec)
    if (rec.slot < 0) {
      rec.slot = freeSlot(n)
      if (rec.slot < 0) return vanish(rec)
      n.slots[rec.slot] = rec.egg.id
    }
    removeLoose(rec)
    rec.run = null
    const to = n.spots[rec.slot]
    const d = Math.hypot(to.x - rec.mesh.position.x, to.z - rec.mesh.position.z)
    flight(rec, to, { dur: Math.min(5, Math.max(1.2, d / 5)), height: 0.35, hops: Math.min(9, Math.max(2, Math.round(d / 2.2))), spin: 7 }, () => homeNest(rec))
  }

  // floating '+N%' over the player's carried egg while it stays unseen (one sprite, redrawn only when the whole percent changes)
  let tag: THREE.Sprite | null = null
  let tagPct = -1
  const hideTag = () => { tag?.removeFromParent() }
  const showTag = (mesh: THREE.Object3D, pct: number) => {
    if (!tag) {
      const cv = document.createElement('canvas')
      cv.width = 128
      cv.height = 48
      tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false }))
      tag.scale.set(0.8, 0.3, 1)
      tag.position.y = 1.15
      tag.renderOrder = 12
    }
    if (tag.parent !== mesh) mesh.add(tag)
    if (pct === tagPct) return
    tagPct = pct
    const mat = tag.material
    const cv = mat.map!.image as HTMLCanvasElement
    const g = cv.getContext('2d')!
    g.clearRect(0, 0, 128, 48)
    g.font = 'bold 34px sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.lineWidth = 7
    g.strokeStyle = '#3a2410'
    g.lineJoin = 'round'
    g.strokeText(`+${pct}%`, 64, 25)
    g.fillStyle = '#ffd86b'
    g.fillText(`+${pct}%`, 64, 25)
    mat.map!.needsUpdate = true
  }

  // ---------------------------------------------------------------- api
  const dist2d = (a: THREE.Vector3, b: THREE.Vector3) => Math.hypot(a.x - b.x, a.z - b.z)

  const nearest: EggSystem['nearest'] = (pos, range) => {
    let best: { egg: EggData; dist: number } | null = null
    for (const rec of recs.values()) {
      if (rec.state !== 'nest' && rec.state !== 'loose') continue
      const d = dist2d(pos, rec.mesh.position)
      if (d <= range && (!best || d < best.dist)) best = { egg: rec.egg, dist: d }
    }
    return best
  }

  const grab: EggSystem['grab'] = (k, eggId) => {
    const rec = recs.get(eggId)
    if (!rec || k.carrying || (rec.state !== 'nest' && rec.state !== 'loose')) return false
    if (dist2d(k.pos, rec.mesh.position) > grabReach) return false
    const fromNest = rec.state === 'nest'
    if (rec.state === 'nest') {
      const n = nestById(rec.nestId)!
      n.info.eggs.splice(n.info.eggs.indexOf(rec.egg), 1)
      if (rec.seq >= 0) takeNestRoll(ctx.state, n.info.biome, rec.seq)
      rec.seq = -1
    } else {
      removeLoose(rec)
      if (rec.run) {
        rec.run = null
        runawayId = null
        events.emit('runaway:caught', { egg: rec.egg })
        const n = nestById(rec.nestId)
        const i = n ? freeSlot(n) : -1
        if (n && i >= 0) {
          n.slots[i] = rec.egg.id
          rec.slot = i
        }
      }
    }
    rec.state = 'carried'
    rec.mesh.rotation.set(0, 0, 0)
    rec.mesh.scale.setScalar(1)
    k.carrying = rec.egg
    k.carryNest = rec.nestId
    // a loose egg dropped by a tag is the same run: a guardian sighting still counts
    if (fromNest) k.seenThisRun = false
    ctx.fx.burst('sparkle', rec.mesh.position, 4)
    if (k.id === 'player') {
      const heavy = rec.egg.quirk === 'heavy'
      rec.arc = { t: 0, from: rec.mesh.position.clone(), k }
      ctx.fx.burst('leaves', rec.mesh.position, heavy ? 6 : 3) // nest puff
      juice.ring(rec.mesh.position.x, rec.mesh.position.z, heavy ? 2.2 : 1.4, 0.3)
      ctx.cam.hitstop(heavy ? 110 : 60)
      if (heavy) ctx.cam.shake(0.25)
    }
    events.emit('egg:grab', { who: k.id, egg: rec.egg, nestId: rec.nestId, at: { x: k.pos.x, z: k.pos.z } })
    return true
  }

  const drop: EggSystem['drop'] = (k, reason) => {
    const egg = k.carrying
    const rec = egg && recs.get(egg.id)
    if (!egg || !rec) return
    k.carrying = null
    k.carryNest = null
    rec.arc = null
    hideTag()
    // listeners (rigs) let go of the mesh first; only then do we put it back in the scene
    events.emit('egg:drop', { who: k.id, egg, at: { x: k.pos.x, z: k.pos.z }, reason })
    scene.add(rec.mesh)
    rec.mesh.rotation.set(0, 0, 0)
    rec.mesh.scale.setScalar(1)
    rec.mesh.position.set(k.pos.x, 1.4, k.pos.z)
    const n = nestById(rec.nestId)
    if (reason === 'caught' && n) {
      if (rec.slot < 0) {
        rec.slot = freeSlot(n)
        if (rec.slot >= 0) n.slots[rec.slot] = egg.id
        else return vanish(rec)
      }
      const to = n.spots[rec.slot]
      const d = dist2d(k.pos, to)
      flight(rec, to, { dur: Math.min(2.4, Math.max(0.9, d / 16)), height: Math.min(7, 2.5 + d / 12), hops: 1, spin: 5 }, () => {
        rec.squash = 1
        ctx.fx.burst('dust', to, 3)
        homeNest(rec)
      })
      return
    }
    // tagged: short arc to a walkable spot near the keeper
    const to = new THREE.Vector3(k.pos.x, 0, k.pos.z)
    const acc = ctx.access('player')
    for (let i = 0; i < 6; i++) {
      const a = rng.range(0, Math.PI * 2)
      const r = rng.range(1.2, 2.4)
      if (walkable(k.pos.x + Math.cos(a) * r, k.pos.z + Math.sin(a) * r, acc, 0.2)) {
        to.set(k.pos.x + Math.cos(a) * r, 0, k.pos.z + Math.sin(a) * r)
        break
      }
    }
    flight(rec, to, { dur: 0.9, height: 1.5, hops: 2, spin: 9 }, () => {
      rec.squash = 1
      ctx.fx.burst('dust', to, 3)
      park(rec)
    })
  }

  const bank = (k: Keeper) => {
    const egg = k.carrying!
    const rec = recs.get(egg.id)
    k.carrying = null
    k.carryNest = null
    const clean = !k.seenThisRun
    hideTag()
    events.emit('egg:bank', { who: k.id, egg, clean })
    ctx.fx.burst('confetti', k.pos, 18)
    if (rec) {
      releaseSlot(rec)
      recs.delete(egg.id)
      if (k.id === 'player') {
        // hop to the incubator that took it (home fills it synchronously in the event above), else the first one
        const inc = YARDS.player.incubators
        const i = Math.max(0, ctx.state.incubators.findIndex((x) => x.egg?.id === egg.id))
        const at = inc[Math.min(i, inc.length - 1)]
        rec.arc = null
        scene.add(rec.mesh)
        rec.mesh.rotation.set(0, 0, 0)
        rec.mesh.scale.setScalar(1)
        rec.mesh.position.set(k.pos.x, 1.2, k.pos.z)
        hops.push({ mesh: rec.mesh, from: rec.mesh.position.clone(), to: new THREE.Vector3(at.x, 0.9, at.z), t: 0 })
        ctx.cam.hitstop(100)
        dollyT = 0.4
        juice.ring(k.pos.x, k.pos.z, 3, 0.35)
        if (clean) for (let y = 0; y < 5; y++) ctx.fx.burst('sparkle', new THREE.Vector3(k.pos.x, y * 0.6, k.pos.z), 3)
      } else rec.mesh.removeFromParent()
    }
    if (dare?.eggId === egg.id) finishDare(k.id === 'player')
    delete egg.ribbon
  }

  ctx.addInteraction((p) => {
    if (p.carrying || p.stunned > 0) return null
    const hit = nearest(p.pos, grabReach)
    return hit ? { label: 'Grab', priority: 0, dist: hit.dist, run: () => { grab(p, hit.egg.id) } } : null
  })

  // ---------------------------------------------------------------- runaway golden egg
  const spawnRunaway = () => {
    const acc = ctx.access('player')
    const open = BIOMES.filter((b) => {
      const g = BIOME_GATE[b]
      return !g || ctx.state.projects.includes(g)
    })
    if (!open.length) return
    const b = rng.pick(open)
    const f = BIOME_LAYOUT[b].field
    for (let i = 0; i < 14; i++) {
      const a = rng.range(0, Math.PI * 2)
      const r = Math.sqrt(rng.next()) * f.r * 0.7
      const x = f.x + Math.cos(a) * r
      const z = f.z + Math.sin(a) * r
      if (!walkable(x, z, acc, 0.5)) continue
      const egg = rollEgg(rng, b, ctx.day.phase)
      egg.mutation = 'golden'
      const at = new THREE.Vector3(x, 0, z)
      const rec = mk(egg, 'loose', b, -1, at)
      rec.loose = { egg, nestId: b, pos: rec.mesh.position, age: 0 }
      loose.push(rec.loose)
      rec.run = { life: RUNAWAY_LIFE, hopT: -rng.range(0.2, 0.6), hopDur: 0.42, from: at.clone(), to: at.clone(), sparkle: 0 }
      runawayId = egg.id
      ctx.fx.burst('sparkle', at, 10)
      events.emit('runaway:start', { biome: b })
      events.emit('toast', { text: SYS.runaway(BIOME_DEFS[b].name), tone: 'good' })
      return
    }
  }

  const tickRunaway = (rec: Rec, dt: number) => {
    const run = rec.run!
    const m = rec.mesh
    run.life -= dt
    if (run.life <= 0) return vanish(rec)
    run.sparkle -= dt
    if (run.sparkle <= 0) {
      run.sparkle = 0.7
      ctx.fx.burst('sparkle', m.position, 2)
    }
    if (run.hopT >= 0) {
      run.hopT += dt / run.hopDur
      const u = Math.min(1, run.hopT)
      m.position.x = run.from.x + (run.to.x - run.from.x) * u
      m.position.z = run.from.z + (run.to.z - run.from.z) * u
      m.position.y = 1.0 * 4 * u * (1 - u)
      m.rotation.x = Math.sin(u * Math.PI) * 0.5
      if (u >= 1) {
        run.hopT = -0.12
        m.position.y = 0
        m.rotation.x = 0
        rec.squash = 0.8
      }
      return
    }
    run.hopT += dt
    if (run.hopT < 0) return
    // threatened? hop away from the nearest keeper
    let near: Keeper | null = null
    let nd = 5
    for (const k of ctx.keepers) {
      const d = dist2d(k.pos, m.position)
      if (d < nd) { nd = d; near = k }
    }
    if (!near) {
      run.hopT = 0
      return
    }
    const base = Math.atan2(m.position.z - near.pos.z, m.position.x - near.pos.x)
    const acc = ctx.access('player')
    // try straight away, then sidestep either way; stay put (catchable) if cornered
    for (const off of [rng.range(-0.5, 0.5), 1.2, -1.2, 2.2, -2.2]) {
      const to = moveWithin(m.position, Math.cos(base + off) * 2.6, Math.sin(base + off) * 2.6, acc, 0.5)
      if (Math.hypot(to.x - m.position.x, to.z - m.position.z) > 1.2) {
        run.from.copy(m.position)
        run.to.set(to.x, 0, to.z)
        run.hopT = 0
        m.rotation.y = -base - Math.PI / 2
        return
      }
    }
    run.hopT = -0.3
  }

  // ---------------------------------------------------------------- per frame
  const animate = (rec: Rec, dt: number, time: number) => {
    const m = rec.mesh
    if (rec.state === 'carried') {
      const a = rec.arc
      if (rec.egg.quirk === 'wobbly' && !a) {
        m.rotation.z = Math.sin(time * 19 + rec.phase) * 0.2
        m.rotation.x = Math.cos(time * 23 + rec.phase) * 0.12
      }
      if (a) {
        a.t += dt / ARC_S
        const u = Math.min(1, a.t)
        m.position.set(a.from.x + (a.k.pos.x - a.from.x) * u, a.from.y + (1.3 - a.from.y) * u + 1.1 * 4 * u * (1 - u), a.from.z + (a.k.pos.z - a.from.z) * u)
        m.rotation.z = Math.sin(u * Math.PI) * 0.6
        if (u >= 1) rec.arc = null
      }
      return
    }
    if (m.parent !== scene) scene.add(m)
    let rx = 0
    let rz = 0
    if (rec.state === 'flying') {
      const f = rec.fl!
      f.t += dt / f.dur
      const u = Math.min(1, f.t)
      const arc = f.hops === 1 ? Math.sin(Math.PI * u) : Math.abs(Math.sin(Math.PI * f.hops * u)) * (1 - 0.6 * u)
      m.position.set(f.from.x + (f.to.x - f.from.x) * u, f.from.y + (f.to.y - f.from.y) * u + f.height * arc, f.from.z + (f.to.z - f.from.z) * u)
      m.rotation.x = Math.sin(u * Math.PI * 2) * 0.35 * (f.spin / 9)
      m.rotation.z = (1 - u) * Math.sin(time * f.spin) * 0.4
      if (u >= 1) {
        rec.fl = null
        m.position.copy(f.to)
        m.rotation.set(0, m.rotation.y, 0)
        f.land()
      }
      rx = rz = 0
    } else if (rec.run) {
      // runaway handled in tickRunaway; keep a cheeky wiggle when idle
      if (rec.run.hopT < 0) rz = Math.sin(time * 14 + rec.phase) * 0.08
    } else {
      let shiver = 0
      if (rec.state === 'nest') {
        for (const g of guardianSpots) if (dist2d(g, m.position) < 4) shiver = 1
        m.position.y = 0.1 + Math.sin(time * 1.6 + rec.phase) * 0.012
      } else if (rec.loose && rec.loose.age > MOVE.looseEggReturnSeconds - 3) shiver = 0.7
      rz = Math.sin(time * (shiver ? 40 : 1.7) + rec.phase) * (shiver ? 0.1 * shiver : 0.045)
      rx = Math.cos(time * (shiver ? 33 : 1.3) + rec.phase) * (shiver ? 0.06 * shiver : 0.03)
      if (rec.egg.quirk === 'wobbly' && !shiver) { // constant jiggle: this one cannot sit still
        rz = Math.sin(time * 17 + rec.phase) * 0.15
        rx = Math.cos(time * 21 + rec.phase) * 0.09
      }
    }
    if (rec.state !== 'flying') {
      m.rotation.x = rx || (rec.run ? m.rotation.x : 0)
      m.rotation.z = rz
    }
    if (rec.pop < 1) rec.pop = Math.min(1, rec.pop + dt * 2.2)
    rec.squash = Math.max(0, rec.squash - dt * 4.5)
    const p = rec.pop
    const pop = p >= 1 ? 1 : 1 + 2.7 * (p - 1) ** 3 + 1.7 * (p - 1) ** 2 // easeOutBack, hits 1 at p = 1
    const q = rec.squash * Math.abs(Math.cos((1 - rec.squash) * 7))
    m.scale.set(pop * (1 + 0.18 * q), pop * (1 - 0.3 * q), pop * (1 + 0.18 * q))
  }

  // first-run guarantee: until the first hatch, an empty-handed player always has a plain Buttonback to grab
  let starterT = 0
  const ensureStarter = () => {
    const s = ctx.state
    if (s.stats.hatches > 0 || s.basket.length || s.incubators.some((x) => x.egg) || ctx.player.carrying) return
    for (const r of recs.values()) if (r.nestId === 'meadow' && r.egg.creatureId === 'buttonback' && r.egg.mutation === 'plain' && r.slot >= 0) return
    const n = nestById('meadow')!
    const slot = 1 // spots 1 and 2 face the fork (south); 1 is the pick
    const old = n.slots[slot]
    const oldRec = old ? recs.get(old) : null
    if (oldRec && oldRec.state !== 'nest') return // mid flight home; retry next tick
    if (oldRec) {
      n.info.eggs.splice(n.info.eggs.indexOf(oldRec.egg), 1)
      vanish(oldRec)
    }
    spawnInNest(n, { id: uid('egg'), creatureId: 'buttonback', biome: 'meadow', rarity: 'common', mutation: 'plain' }, slot)
  }

  const update = (dt: number) => {
    const time = ctx.time
    festival.update()
    if ((starterT -= dt) <= 0) {
      starterT = 0.5
      ensureStarter()
    }
    guardianScan -= dt
    if (guardianScan <= 0) {
      guardianScan = 0.25
      guardianSpots = scene.children.filter((o) => o.name.startsWith('guardian')).map((o) => o.position)
    }

    for (const n of nests) {
      if (freeSlot(n) < 0) continue
      n.timer -= dt * (festival.on ? FESTIVAL_REFILL_MULT : 1)
      if (n.timer <= 0) {
        n.timer = rng.range(18, 30)
        spawnInNest(n)
      }
    }

    if (ctx.state.projects.includes('bigBell')) {
      if (runawayTimer < 0) runawayTimer = rng.range(180, 300)
      if (!runawayId && (runawayTimer -= dt) <= 0) {
        runawayTimer = rng.range(180, 300)
        spawnRunaway()
      }
    }

    for (const rec of recs.values()) {
      if (rec.run) tickRunaway(rec, dt)
      if (!recs.has(rec.egg.id)) continue
      animate(rec, dt, time)
      if (rec.loose && !rec.run && rec.state === 'loose') {
        rec.loose.age += dt
        if (rec.loose.age >= MOVE.looseEggReturnSeconds) sendHome(rec)
      }
    }

    // unseen carry bonus: +1%/s up to +30% while no guardian has noticed the player; a sighting resets it (Home pays it at the bank)
    const pk = ctx.player
    if (pk.carrying) {
      if (unseenBonus.eggId !== pk.carrying.id) { unseenBonus.eggId = pk.carrying.id; unseenBonus.t = 0 }
      unseenBonus.t = pk.seenThisRun ? 0 : unseenBonus.t + dt
      unseenBonus.pct = Math.min(UNSEEN.max, unseenBonus.t * UNSEEN.perSec)
      const rec = recs.get(pk.carrying.id)
      const pct = Math.floor(unseenBonus.pct * 100)
      if (rec && !rec.arc && pct >= 1) showTag(rec.mesh, pct)
      else hideTag()
    } else if (unseenBonus.eggId) {
      unseenBonus.eggId = ''
      unseenBonus.t = unseenBonus.pct = 0
    }

    for (const k of ctx.keepers) if (k.carrying && onMat(k.id, k.pos.x, k.pos.z)) bank(k)

    juice.update(dt)
    if (dollyT > 0) { dollyT -= dt; ctx.cam.dolly(0.06) }
    for (let i = hops.length - 1; i >= 0; i--) {
      const h = hops[i]
      h.t += dt / HOP_S
      const u = Math.min(1, h.t)
      const w = Math.abs(Math.sin(Math.PI * 2 * u)) * (1 - 0.5 * u) // two hops
      h.mesh.position.set(h.from.x + (h.to.x - h.from.x) * u, h.from.y + (h.to.y - h.from.y) * u + 1.1 * w, h.from.z + (h.to.z - h.from.z) * u)
      const sq = Math.max(0, 1 - w * 4) * 0.3 // squash at ground contact, stretch in the air
      const st = w * 0.2
      h.mesh.scale.set(1 + sq - st * 0.5, 1 - sq + st, 1 + sq - st * 0.5)
      if (u >= 1) {
        hops.splice(i, 1)
        ctx.fx.burst('sparkle', h.to, 6)
        h.mesh.removeFromParent()
      }
    }

    if (dare) {
      const d = dare
      const rec = recs.get(d.eggId)
      if ((d.t += dt) > DARE_TIMEOUT) finishDare(false)
      else if (rec && beam) {
        rec.mesh.getWorldPosition(beam.position)
        beam.position.y = 14
        ;(beam.material as THREE.MeshBasicMaterial).opacity = 0.5 + Math.sin(time * 3) * 0.15
      }
    }
  }

  return {
    nests: nests.map((n) => n.info),
    loose,
    grab,
    drop,
    nearest,
    meshOf: (id) => { const r = recs.get(id); return r && !r.arc ? r.mesh : null },
    get dare() { return dare },
    get festival() { return festival.on },
    startDare,
    update,
  }
}

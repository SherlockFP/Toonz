// The player's yard (mat, incubators, pens, porch) and the rival yards' pens, kept in sync with GameState.
import * as THREE from 'three'
import { CREATURE_BY_ID, CREATURES, MUTATION_DEFS } from '../data/creatures'
import { BASE, bondLevel } from '../data/economy'
import type { CreatureDef, CreatureInstance, EggData, OwnerId } from '../data/types'
import { RIVALS } from '../data/types'
import { buildCreature, type CreatureRig } from '../entities/creatureModel'
import { ShimmerPool } from '../entities/parts/rarity'
import { buildEgg } from '../entities/eggModel'
import { PRISM_AFTER, PRISM_PRE, PRISM_SKIP_AFTER, prismCalm, prismGlow, prismSpots } from '../render/prism'
import type { Ctx, System } from '../game/context'
import { YARDS, insideYard } from '../game/layout'
import { addOutline, blobShadow, flat, toon } from '../render/toon'
import type { Home } from '../systems/home'
import { wmat } from './gfx'
import { BULB, buildNestBox, buildYardDecor, canvasTex, dashedTexture, drawGroundRing, haloTexture, matTexture, mergeParts, PEN_R, PenSet, PLAYER_PENS, signTexture, twoLines } from './yardProps'
import { createYardDecor } from './yardDecor'
import { gateSpot, GROW_SCALE, growStage, KNOCKS, knockLead, onHomeGround } from './yardMoments'
import { DECOR_SLOTS } from '../systems/decor'
import { LANG, SYS } from '../data/text'
import { rate } from '../ui/format'
import { S } from '../ui/i18n'

const WANDER_R = PEN_R - 0.42
/** bond level at which a creature is trusted off its pad */
const BOND_FREE = 3
/** how far a bonded creature roams from its pen, metres */
const TETHER_R = 3
/** keep roaming creatures off the incubators and placed decor; refreshed every frame by the view */
let AVOID: { x: number; z: number; r: number }[] = []
const YARD_R = YARDS.player.rect
const inYardPad = (x: number, z: number) => Math.abs(x - YARD_R.x) < YARD_R.w / 2 - 0.9 && z > YARD_R.z - YARD_R.d / 2 + 1 && z < YARD_R.z + YARD_R.d / 2 - 0.9
const rand = (a: number, b: number) => a + Math.random() * (b - a)
const clamp01 = (v: number) => Math.max(0, Math.min(1, v))
const hash = (s: string) => { let h = 7; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h }

// ---------------------------------------------------------------- pets (creature rigs wandering in a spot)

interface Pet {
  uid: string
  inst: Pick<CreatureInstance, 'uid' | 'mutation'> & { bond?: number }
  def: CreatureDef
  rig: CreatureRig
  holder: THREE.Group
  hx: number
  hz: number
  r: number
  tx: number
  tz: number
  wait: number
  yaw: number
  flourishT: number
  coinT: number
  sparkT: number
  moodT: number
  bounceT: number
  pop: number
  baseScale: number
  earn: boolean
  sparkly: boolean
  stamp: number
  nick?: string
  /** bond level >= 3 in a pen: roams a 3 m tether, sleeps at night, brings gifts */
  bonded: boolean
  sleeping: boolean
  zzzT: number
  /** seconds left of heading home and staying there (after a pat or a hatch) */
  recall: number
  /** walking speed override while running a gift errand, 0 = normal */
  run: number
  gift: { kind: 'flower' | 'coins' | 'comfort'; t: number } | null
  /** walk to this spot and stay there until `until` (ctx.time); `at` = when it arrived */
  go: { x: number; z: number; until: number; why: 'fence' | 'gate' | 'mat' | 'leave'; at?: number } | null
  /** growth step (yardMoments.growStage), -1 until first synced */
  stage: number
  /** bonded pets swap every other coin burst for a heart */
  alt: boolean
}

/** creatures closer than this turn their heads to the player, metres */
const NOTICE_R = 3
/** away longer than this and the bonded creatures wait at the gate, ms */
const AWAY_MS = 3_600_000

const MEADOW_MARSH = CREATURES.filter((c) => c.biome === 'meadow' || c.biome === 'marsh')

function makePet(parent: THREE.Object3D, shimmers: ShimmerPool, inst: Pick<CreatureInstance, 'uid' | 'mutation'> & { bond?: number }, def: CreatureDef, hx: number, hz: number, r: number, o: { earn: boolean; instant: boolean; sx?: number; sz?: number; scale?: number }): Pet {
  const rig = buildCreature(def.look, { mutation: inst.mutation, outline: true, seed: hash(inst.uid), shadow: false, shimmers })
  const holder = new THREE.Group()
  holder.add(rig.root)
  const sx = o.sx ?? hx + rand(-r, r) * 0.7
  const sz = o.sz ?? hz + rand(-r, r) * 0.7
  holder.position.set(sx, 0, sz)
  parent.add(holder)
  const p: Pet = {
    uid: inst.uid, inst, def, rig, holder, hx, hz, r, tx: sx, tz: sz, wait: rand(0.2, 2.5), yaw: rand(-Math.PI, Math.PI),
    flourishT: rand(2, 9), coinT: rand(0.5, 3), sparkT: rand(2, 5), moodT: 0, bounceT: 0,
    pop: o.instant ? 1 : 0, baseScale: o.scale ?? 1, earn: o.earn, sparkly: inst.mutation === 'golden' || inst.mutation === 'starry', stamp: 0,
    bonded: false, sleeping: false, zzzT: 0, recall: 0, run: 0, gift: null, go: null, stage: -1, alt: false,
  }
  holder.scale.setScalar(p.baseScale * (o.instant ? 1 : 0.05))
  holder.rotation.y = p.yaw
  return p
}

const tmp = new THREE.Vector3()
const angDiff = (a: number, b: number) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d }

/** next wander spot: inside the tether, inside the yard, clear of incubators and decor (bonded pets only check the extras) */
function pickSpot(p: Pet): void {
  for (let tries = 0; tries < 8; tries++) {
    const a = rand(0, Math.PI * 2)
    const rr = Math.sqrt(Math.random()) * p.r
    const x = p.hx + Math.cos(a) * rr
    const z = p.hz + Math.sin(a) * rr
    if (p.bonded && (!inYardPad(x, z) || AVOID.some((o) => Math.hypot(x - o.x, z - o.z) < o.r))) continue
    p.tx = x
    p.tz = z
    return
  }
  p.tx = p.hx
  p.tz = p.hz
}

function updatePet(ctx: Ctx, p: Pet, dt: number, dist = Infinity): void {
  const h = p.holder
  const pl = ctx.player.pos
  let step = 0
  if (p.go && ctx.time > p.go.until) { p.go = null; p.run = 0; p.recall = 3; p.tx = p.hx; p.tz = p.hz; p.wait = 0 }
  if (p.go) { p.tx = p.go.x; p.tz = p.go.z }
  // bonded creatures go home and curl up at night; a pat, a gift errand or a trip to the gate wakes them
  const sleepy = p.bonded && ctx.day.phase === 'night' && p.moodT <= 0 && !p.gift && !p.go
  if (p.sleeping && !sleepy) { p.sleeping = false; p.rig.setMood('idle'); p.wait = rand(0.3, 1.5) }
  if (sleepy && !p.sleeping && p.wait > 0) p.wait = 0
  if (p.recall > 0) p.recall -= dt
  if (p.wait > 0) p.wait -= dt
  else {
    const dx = p.tx - h.position.x
    const dz = p.tz - h.position.z
    const d = Math.hypot(dx, dz)
    if (d < 0.06) {
      if (p.go) {
        p.wait = 0.2
        if (p.go.at === undefined) {
          p.go.at = ctx.time
          if (p.go.why === 'gate' || p.go.why === 'mat') {
            p.yaw = Math.atan2(h.position.x - pl.x, h.position.z - pl.z)
            ctx.fx.burst('hearts', tmp.set(h.position.x, 1.1 * p.baseScale, h.position.z), 2)
          }
        }
      } else if (sleepy) {
        p.sleeping = true
        p.rig.setMood('sleep')
        p.wait = 1e9
        p.tx = p.hx
        p.tz = p.hz
      } else {
        p.wait = rand(1.2, 3.6)
        // pick the next spot to wander to (porch pets barely move; recalled pets stay put)
        if (p.recall > 0) { p.tx = p.hx; p.tz = p.hz } else pickSpot(p)
      }
    } else {
      if (sleepy && (p.tx !== p.hx || p.tz !== p.hz)) { p.tx = p.hx; p.tz = p.hz }
      const away = Math.hypot(h.position.x - p.hx, h.position.z - p.hz) > p.r + 0.35
      const speed = p.run || (sleepy || p.recall > 0 ? 1.6 : away ? 2.4 : p.bonded ? 1.05 : 0.75)
      step = Math.min(d, speed * dt)
      h.position.x += (dx / d) * step
      h.position.z += (dz / d) * step
      p.yaw += angDiff(p.yaw, Math.atan2(-dx, -dz)) * Math.min(1, dt * 9)
    }
  }
  h.rotation.y = p.yaw
  // close by: the head follows the player (not over the shoulder)
  const look = dist < NOTICE_R && !p.sleeping ? angDiff(p.yaw, Math.atan2(h.position.x - pl.x, h.position.z - pl.z)) : 0
  p.rig.look(Math.abs(look) < 2 ? look : 0)

  // spawn pop (squash and stretch) then settle
  if (p.pop < 1) {
    p.pop = Math.min(1, p.pop + dt * 2.2)
    const t = p.pop
    const s = 1 + Math.sin(t * Math.PI * 2.5) * 0.25 * (1 - t)
    h.scale.set(p.baseScale * t * (2 - s) ** 0.5, p.baseScale * t * s, p.baseScale * t * (2 - s) ** 0.5)
  } else if (h.scale.x !== p.baseScale) h.scale.setScalar(Math.abs(p.baseScale - h.scale.x) < 0.002 ? p.baseScale : h.scale.x + (p.baseScale - h.scale.x) * Math.min(1, dt * 3))
  if (p.bounceT > 0) {
    p.bounceT = Math.max(0, p.bounceT - dt)
    h.position.y = Math.sin((1 - p.bounceT / 0.55) * Math.PI) * 0.4
  } else h.position.y = 0

  if (p.moodT > 0 && (p.moodT -= dt) <= 0) p.rig.setMood('idle')
  if (p.sleeping && dist < 16 && (p.zzzT -= dt) <= 0) {
    p.zzzT = 1.7
    ctx.fx.burst('zzz', tmp.set(h.position.x, 0.8 * p.baseScale, h.position.z), 1)
  }
  if (step === 0 && !p.sleeping && (p.flourishT -= dt) <= 0) {
    p.rig.flourish(p.def.idle)
    p.flourishT = rand(6, 14)
  }
  if (p.earn && (p.coinT -= dt) <= 0) {
    p.coinT = rand(2.6, 3.4)
    // bonded: every other burst is a heart, so the yard reads as home and not a till (income is unchanged)
    if (p.bonded && (p.alt = !p.alt)) ctx.fx.burst('hearts', tmp.set(h.position.x, 0.9 * p.baseScale, h.position.z), 1)
    else ctx.fx.burst('coins', tmp.set(h.position.x, 0.9, h.position.z), Math.max(1, Math.min(5, Math.round(1 + Math.log10(p.def.income) * 1.3))))
  }
  if (p.sparkly && (p.sparkT -= dt) <= 0) {
    p.sparkT = rand(3, 6)
    ctx.fx.burst('sparkle', tmp.set(h.position.x, 0.8, h.position.z), 4)
  }
  p.rig.update(dt, dt > 0 ? step / dt : 0)
}

// ---------------------------------------------------------------- incubators

interface Shell { mesh: THREE.Mesh; vel: THREE.Vector3; spin: number; rest: number }
interface Ceremony {
  /** seconds since the wobbles began; negative while a hidden egg is still knocking */
  t: number
  knocks: number
  cracked: boolean
  pop: Pet | null
  shells: Shell[]
  egg: EggData
  /** 0 common, 1 uncommon, 2 rare, 3 epic / golden / any mutation, 4 prism */
  tier: number
  /** prism only: a tap asked to jump straight to the reveal */
  skip: boolean
  tint: string
  focus: THREE.Vector3
  glow: number
  burst2: boolean
  crack: () => void
  /** hatch=false cancels without hatching (the egg left the incubator, e.g. Migration) */
  cleanup: (hatch?: boolean) => void
}

const PRE = 0.8
/** four wobbles: start and duration in seconds, the period shrinks 120 -> 60 ms */
const WOBBLES: readonly (readonly [number, number])[] = [[0, 0.12], [0.26, 0.1], [0.46, 0.08], [0.62, 0.06]]
const TINTS: Record<string, string> = { common: '#fff2a8', uncommon: '#8dffb0', rare: '#7cc4ff', epic: '#d08cff' }
const tierOf = (e: EggData) => (e.mutation === 'prism' ? 4 : e.mutation !== 'plain' || e.rarity === 'epic' ? 3 : e.rarity === 'rare' ? 2 : e.rarity === 'uncommon' ? 1 : 0)
const PRISM_TINT = '#ff9be8'
/** one rainbow beam over each prism creature, all in one instanced draw */
const BEAM_MAX = 8
const BEAM_H = 26

interface Slot {
  i: number
  x: number
  z: number
  group: THREE.Group
  sale: THREE.Mesh
  halo: THREE.Sprite
  glow: THREE.Sprite
  ring: THREE.Mesh
  ringCanvas: HTMLCanvasElement
  ringTex: THREE.CanvasTexture
  label: THREE.Sprite
  canvas: HTMLCanvasElement
  tex: THREE.CanvasTexture
  eggId: string | null
  egg: THREE.Group | null
  key: string
  wasReady: boolean
  cer: Ceremony | null
}

const LABEL = 192
function drawLabel(c: HTMLCanvasElement, p: number, text: string, ready: boolean): void {
  const g = c.getContext('2d')!
  g.clearRect(0, 0, LABEL, LABEL)
  const m = LABEL / 2
  g.fillStyle = 'rgba(43,29,58,0.86)'
  g.beginPath()
  g.arc(m, m, 74, 0, Math.PI * 2)
  g.fill()
  g.lineWidth = 15
  g.strokeStyle = 'rgba(255,255,255,0.22)'
  g.beginPath()
  g.arc(m, m, 62, 0, Math.PI * 2)
  g.stroke()
  g.lineCap = 'round'
  g.strokeStyle = ready ? '#5cf08a' : p > 0.7 ? '#ff7a2f' : '#ffc233'
  g.beginPath()
  g.arc(m, m, 62, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0.015, p))
  g.stroke()
  g.font = `bold ${ready ? 31 : text.length > 3 ? 38 : 46}px sans-serif`
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.lineWidth = 6
  g.strokeStyle = '#2b1d3a'
  g.fillStyle = ready ? '#d8ffe4' : '#fff'
  g.strokeText(text, m, m + 2)
  g.fillText(text, m, m + 2)
}
const secFmt = new Intl.NumberFormat(LANG, { style: 'unit', unit: 'second', unitDisplay: 'narrow' })
const fmt = (s: number) => (s < 60 ? secFmt.format(s) : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`)

// ---------------------------------------------------------------- the view

export function createYardView(ctx: Ctx, home: Home): System & { welcome(seconds: number): void } {
  const root = new THREE.Group()
  root.name = 'yards'
  ctx.scene.add(root)
  const Y = YARDS.player
  const pens = PLAYER_PENS
  const state = ctx.state

  // ---- hatchery mat
  const matTex = matTexture(S.actions.Home.toLocaleUpperCase(LANG))
  const mat = new THREE.Mesh(new THREE.CircleGeometry(Y.mat.r, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: matTex }))
  mat.position.set(Y.mat.x, 0.035, Y.mat.z)
  const glow = new THREE.Mesh(new THREE.RingGeometry(Y.mat.r + 0.15, Y.mat.r + 0.65, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffe066', transparent: true, opacity: 0.6, depthWrite: false }))
  glow.position.set(Y.mat.x, 0.05, Y.mat.z)
  const arrow = new THREE.Group()
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.8, 5).rotateX(Math.PI), toon('#ffb020'))
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.55, 6), toon('#ffb020'))
  shaft.position.y = 0.65
  arrow.add(cone, shaft)
  cone.position.y = 0.4
  addOutline(arrow, 0.04)
  arrow.position.set(Y.mat.x, 2, Y.mat.z)
  root.add(mat, glow, arrow)

  root.add(buildYardDecor())

  // calm the mown stripes: a translucent plain-green wash over the yard lawn (terrain texture is not ours to edit)
  const R = Y.rect
  const lawn = new THREE.Mesh(
    new THREE.PlaneGeometry(R.w, R.d).rotateX(-Math.PI / 2),
    wmat({ map: canvasTex(4, 4, (g) => { g.fillStyle = '#9cef6e'; g.fillRect(0, 0, 4, 4) }), lift: 0.08, opacity: 0.62 }),
  )
  lawn.position.set(R.x, 0.012, R.z)
  lawn.renderOrder = -9
  const skirt = new THREE.Mesh(new THREE.CircleGeometry(Y.mat.r + 1.1, 28).rotateX(-Math.PI / 2), wmat({ map: canvasTex(4, 4, (g) => { g.fillStyle = '#f1d58f'; g.fillRect(0, 0, 4, 4) }), lift: 0.08, opacity: 0.85 }))
  skirt.position.set(Y.mat.x, 0.016, Y.mat.z)
  skirt.renderOrder = -8
  root.add(lawn, skirt)

  // ---- price tags for the next pen / incubator on sale
  const makeTag = () => {
    const canvas = document.createElement('canvas')
    canvas.width = 192
    canvas.height = 96
    const tex = new THREE.CanvasTexture(canvas)
    tex.colorSpace = THREE.SRGBColorSpace
    const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }))
    spr.scale.set(1.6, 0.8, 1)
    spr.visible = false
    root.add(spr)
    let shown = -1
    return {
      spr,
      show(cost: number, x: number, z: number) {
        spr.visible = Number.isFinite(cost)
        if (!spr.visible) return
        spr.position.set(x, 0.85 + Math.sin(ctx.time * 3) * 0.05, z)
        if (cost === shown) return
        shown = cost
        const g = canvas.getContext('2d')!
        g.clearRect(0, 0, 192, 96)
        g.fillStyle = '#2b1d3a'
        g.beginPath(); g.roundRect(6, 14, 180, 68, 34); g.fill()
        g.fillStyle = '#ffd23f'
        g.beginPath(); g.roundRect(12, 20, 168, 56, 28); g.fill()
        g.fillStyle = '#f29a1f'
        g.beginPath(); g.arc(44, 48, 19, 0, Math.PI * 2); g.fill()
        g.fillStyle = '#ffe98a'
        g.beginPath(); g.arc(44, 48, 13, 0, Math.PI * 2); g.fill()
        g.font = 'bold 40px sans-serif'
        g.textAlign = 'center'
        g.textBaseline = 'middle'
        g.fillStyle = '#2b1d3a'
        g.fillText(String(cost), 117, 51)
        tex.needsUpdate = true
      },
    }
  }
  const penTag = makeTag()
  const incTag = makeTag()

  // ---- pens (player + rival yards share one instanced set)
  const offsets: Record<OwnerId, number> = { player: 0, tansy: 0, bram: 0, nell: 0 }
  const allSpots = [...pens]
  for (const id of RIVALS) { offsets[id] = allSpots.length; allSpots.push(...YARDS[id].pens) }
  const pensSet = new PenSet(allSpots)
  root.add(pensSet.group)

  // ---- incubators
  const slots: Slot[] = []
  const haloTex = haloTexture()
  const saleTex = dashedTexture('box')
  const saleMat = new THREE.MeshBasicMaterial({ map: saleTex, transparent: true, depthWrite: false })
  const saleGeo = new THREE.PlaneGeometry(2.9, 2.9).rotateX(-Math.PI / 2)
  const ringGeo = new THREE.PlaneGeometry(3.1, 3.1).rotateX(-Math.PI / 2)
  Y.incubators.forEach((pt, i) => {
    const group = new THREE.Group()
    group.position.set(pt.x, 0, pt.z)
    group.scale.setScalar(1.2)
    const box = buildNestBox()
    group.add(box)
    addOutline(group, 0.035)
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), flat('#fff2a8'))
    bulb.position.copy(BULB)
    bulb.userData.noOutline = true
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }))
    halo.position.copy(BULB)
    halo.scale.setScalar(1.1)
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }))
    glow.position.set(0, 0.7, 0)
    glow.scale.setScalar(2.4)
    glow.visible = false
    group.add(bulb, halo, glow)
    const ringCanvas = document.createElement('canvas')
    ringCanvas.width = ringCanvas.height = 128
    const ringTex = new THREE.CanvasTexture(ringCanvas)
    ringTex.colorSpace = THREE.SRGBColorSpace
    const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ map: ringTex, transparent: true, depthWrite: false }))
    ring.position.set(pt.x, 0.045, pt.z)
    ring.visible = false
    root.add(ring)
    const sh = blobShadow(1.05)
    group.add(sh)
    const sale = new THREE.Mesh(saleGeo, saleMat)
    sale.position.set(pt.x, 0.04, pt.z)
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = LABEL
    const tex = new THREE.CanvasTexture(canvas)
    tex.colorSpace = THREE.SRGBColorSpace
    const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false }))
    label.renderOrder = 20
    label.scale.setScalar(1.5)
    label.position.set(pt.x, 2.75, pt.z)
    label.visible = false
    root.add(group, sale, label)
    slots.push({ i, x: pt.x, z: pt.z, group, sale, halo, glow, ring, ringCanvas, ringTex, label, canvas, tex, eggId: null, egg: null, key: '', wasReady: false, cer: null })
  })

  // ---- porch sign
  const signTex = signTexture(twoLines(S.porch))
  const sign = new THREE.Group()
  const board = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.1), new THREE.MeshBasicMaterial({ map: signTex, transparent: true }))
  board.position.set(0, 1.45, 0.06)
  board.rotation.x = -0.55
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 1.4, 6), toon('#7a4a2a'))
  pole.position.y = 0.7
  sign.add(board, pole)
  sign.position.set(-9.2, 0, 25.6)
  sign.visible = false
  root.add(sign)

  // ---- pets
  const pets = new Map<string, Pet>()
  // one draw call for the halo + stars of every golden / starry pet
  const shimmers = new ShimmerPool()
  root.add(shimmers.mesh)
  // floating nickname tags: sprite made lazily when a named pet is close, fades in and out
  const NAME_R = 7
  const tags = new Map<string, { spr: THREE.Sprite; tex: THREE.CanvasTexture; nick: string }>()
  const dropTag = (uid: string) => {
    const t = tags.get(uid)
    if (!t) return
    root.remove(t.spr)
    t.tex.dispose()
    t.spr.material.dispose()
    tags.delete(uid)
  }
  const makeNameTag = (nick: string) => {
    const canvas = document.createElement('canvas')
    canvas.width = 512
    canvas.height = 128
    const g = canvas.getContext('2d')!
    g.font = 'bold 56px sans-serif'
    const w = Math.min(488, g.measureText(nick).width + 56)
    g.fillStyle = 'rgba(43,29,58,0.85)'
    g.beginPath(); g.roundRect(256 - w / 2, 22, w, 84, 42); g.fill()
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillStyle = '#fff'
    g.fillText(nick, 256, 66, 440)
    const tex = new THREE.CanvasTexture(canvas)
    tex.colorSpace = THREE.SRGBColorSpace
    const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0, depthWrite: false }))
    spr.scale.set(2.6, 0.65, 1)
    spr.renderOrder = 20
    spr.visible = false
    root.add(spr)
    return { spr, tex, nick }
  }
  const updateTags = (dt: number, chipPet: Pet | null, hide: boolean) => {
    for (const p of pets.values()) {
      const near = !hide && !!p.nick && p !== chipPet && Math.hypot(ctx.player.pos.x - p.holder.position.x, ctx.player.pos.z - p.holder.position.z) < NAME_R
      let t = tags.get(p.uid)
      if (t && t.nick !== p.nick) { dropTag(p.uid); t = undefined }
      if (!t) {
        if (!near) continue
        t = makeNameTag(p.nick!)
        tags.set(p.uid, t)
      }
      const m = t.spr.material
      m.opacity += ((near ? 1 : 0) - m.opacity) * Math.min(1, dt * 6)
      t.spr.visible = m.opacity > 0.02
      t.spr.position.set(p.holder.position.x, 1.55 * p.baseScale, p.holder.position.z)
    }
  }
  const drop = (p: Pet) => {
    dropTag(p.uid)
    root.remove(p.holder)
    p.rig.dispose()
  }

  // one instanced draw grounds every creature with a soft shadow
  const SH_MAX = 80
  const shadows = new THREE.InstancedMesh(
    new THREE.CircleGeometry(1, 16).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0x3a2a55, transparent: true, opacity: 0.26, depthWrite: false }),
    SH_MAX,
  )
  shadows.frustumCulled = false
  shadows.renderOrder = 2
  shadows.count = 0
  root.add(shadows)
  const sm = new THREE.Matrix4()
  const putShadow = (p: Pet) => {
    if (shadows.count + 2 > SH_MAX) return
    const k = (p.baseScale * 0.62 * Math.min(1, p.pop)) / (1 + p.holder.position.y * 0.7)
    sm.makeScale(k * 1.15, 1, k)
    sm.setPosition(p.holder.position.x, 0.1, p.holder.position.z)
    shadows.setMatrixAt(shadows.count++, sm)
    // the creature's own round blob (it used to be a draw call per creature); the two stack to the old darkness
    const b = p.rig.root.scale.x * p.holder.scale.x * 0.62
    sm.makeScale(b, 1, b)
    sm.setPosition(p.holder.position.x, p.holder.position.y + 0.02 * p.holder.scale.x, p.holder.position.z)
    shadows.setMatrixAt(shadows.count++, sm)
  }

  // name + income chip over the nearest creature, only when the player is close
  const chipCanvas = document.createElement('canvas')
  chipCanvas.width = 256
  chipCanvas.height = 96
  const chipTex = new THREE.CanvasTexture(chipCanvas)
  chipTex.colorSpace = THREE.SRGBColorSpace
  const chip = new THREE.Sprite(new THREE.SpriteMaterial({ map: chipTex, transparent: true, depthTest: false, depthWrite: false }))
  chip.scale.set(2.6, 0.98, 1)
  chip.renderOrder = 21
  chip.visible = false
  root.add(chip)
  let chipKey = ''
  let chipPet: Pet | null = null
  const incomeOf = (p: Pet) => p.def.income * (MUTATION_DEFS[p.inst.mutation]?.mult ?? 1) * (1 + bondLevel(p.inst.bond ?? 0) * BASE.bondIncomePerLevel)
  const updateChip = () => {
    let best: Pet | null = null
    let bd = 3.2
    for (const p of pets.values()) {
      const d = Math.hypot(ctx.player.pos.x - p.holder.position.x, ctx.player.pos.z - p.holder.position.z)
      if (d < bd) { bd = d; best = p }
    }
    chipPet = best
    chip.visible = !!best
    if (!best) return
    // lift the chip clear of a coin bubble
    chip.position.set(best.holder.position.x, 1.95 * best.baseScale + (Math.floor(state.pens.find((c) => c.uid === best!.uid)?.held ?? 0) >= 1 ? 0.5 : 0), best.holder.position.z)
    const nm = best.nick ?? best.def.name
    const key = best.uid + nm + rate(incomeOf(best))
    if (key === chipKey) return
    chipKey = key
    const g = chipCanvas.getContext('2d')!
    g.clearRect(0, 0, 256, 96)
    g.fillStyle = 'rgba(43,29,58,0.92)'
    g.beginPath(); g.roundRect(6, 8, 244, 64, 32); g.fill()
    g.beginPath(); g.moveTo(112, 70); g.lineTo(128, 90); g.lineTo(144, 70); g.fill()
    g.textBaseline = 'middle'
    g.font = 'bold 30px sans-serif'
    g.textAlign = 'left'
    g.fillStyle = '#fff'
    g.font = `bold ${nm.length > 8 ? 25 : 30}px sans-serif`
    g.fillText(nm, 26, 41, 130)
    g.textAlign = 'right'
    g.fillStyle = '#ffd23f'
    g.fillText(`+${rate(incomeOf(best))}${S.perSec}`, 232, 41)
    chipTex.needsUpdate = true
  }
  const pending: { x: number; z: number; at: number }[] = []
  let frame = 0
  let firstSync = true

  const penSpot = (i: number) => pens[i % pens.length]
  // porch: a strip just inside the fence, in front of the west cottage's east-facing door (door at about x -11, z 30)
  const porchSpot = (i: number) => ({ x: -9.5 + Math.floor(i / 6) * 1.1, z: 27.4 + (i % 6) * 1.0 })

  let grewToast = false
  /** a growth step the player has not seen yet: a puff and a small toast (seen steps live in counters['grow:<uid>']) */
  const grew = (p: Pet, c: CreatureInstance, st: number) => {
    const key = `grow:${c.uid}`
    const seen = state.counters[key]
    if (seen !== undefined && st <= seen) return
    state.counters[key] = st
    // pets from before growth existed, and fresh hatchlings, start at their current step without a fuss
    if (seen === undefined) return
    const at = tmp.set(p.holder.position.x, 0.4, p.holder.position.z)
    ctx.fx.burst('dust', at, 6)
    ctx.fx.burst('sparkle', at.setY(0.9 * p.baseScale), 4)
    if (grewToast) return
    grewToast = true
    ctx.events.emit('toast', { text: SYS.yardMoments.grew(c.nick ?? p.def.name, st), tone: 'good' })
  }

  const syncPets = (list: CreatureInstance[], porch: boolean, now: number) => {
    for (let i = 0; i < list.length; i++) {
      const c = list[i]
      const def = CREATURE_BY_ID[c.defId]
      if (!def) continue
      const sp = porch ? porchSpot(i) : penSpot(i)
      const st = growStage(c.bond ?? 0, c.bornAt, now)
      const scale = (porch ? 0.85 : 1) * GROW_SCALE[st]
      let p = pets.get(c.uid)
      if (!p) {
        const from = pending.length ? pending.shift()! : null
        p = makePet(root, shimmers, c, def, sp.x, sp.z, porch ? 0.25 : WANDER_R, {
          earn: !porch, instant: firstSync || !!from, sx: from?.x, sz: from?.z, scale,
        })
        if (!firstSync) ctx.fx.burst('sparkle', tmp.set(p.holder.position.x, 0.6, p.holder.position.z), 8)
        if (porch) p.yaw = 0.35
        pets.set(c.uid, p)
      }
      if (p.hx !== sp.x || p.hz !== sp.z) {
        p.hx = sp.x
        p.hz = sp.z
        p.tx = sp.x
        p.tz = sp.z
        p.wait = 0
      }
      p.stamp = frame
      p.nick = c.nick
      p.inst = c
      p.earn = !porch
      p.baseScale = scale
      if (st !== p.stage) { grew(p, c, st); p.stage = st }
      p.bonded = !porch && bondLevel(c.bond ?? 0) >= BOND_FREE
      p.r = porch ? 0.25 : p.bonded ? TETHER_R : WANDER_R
    }
  }

  // ---- rivals
  const rivalPets: Record<string, Pet[]> = { tansy: [], bram: [], nell: [] }
  const syncRival = (id: 'tansy' | 'bram' | 'nell') => {
    const want = Math.min(ctx.quality === 'low' ? 3 : 6, state.rivals[id].banked)
    const arr = rivalPets[id]
    const spots = YARDS[id].pens
    while (arr.length > want) {
      drop(arr.pop()!)
    }
    while (arr.length < want) {
      const i = arr.length
      const def = MEADOW_MARSH[(hash(id) + i * 5 + (hash(id + i) % 3)) % MEADOW_MARSH.length]
      const sp = spots[i]
      arr.push(makePet(root, shimmers, { uid: `${id}${i}`, mutation: 'plain' }, def, sp.x, sp.z, WANDER_R, { earn: false, instant: firstSync }))
    }
    for (let i = 0; i < spots.length; i++) pensSet.set(offsets[id] + i, i < want ? 1 : 0, arr[i]?.def.biome)
  }

  // ---- hatch ceremony
  const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }))
  flash.renderOrder = 30
  flash.visible = false
  const lightShaft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.45, 0.9, 7, 14, 1, true),
    new THREE.MeshBasicMaterial({ color: '#fff6c0', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }),
  )
  lightShaft.visible = false
  root.add(flash, lightShaft)
  // prism ceremony: a soft wash over the whole view (the camera rarely sees sky, so the light itself changes colour) and a tall column
  const tintGeo = new THREE.SphereGeometry(150, 16, 8)
  const tc = new THREE.Color()
  const tcTop = new THREE.Color('#a99bff')
  const tintCols: number[] = []
  const tp = tintGeo.attributes.position
  for (let i = 0; i < tp.count; i++) { tc.set('#ffb0e6').lerp(tcTop, clamp01(tp.getY(i) / 120)); tintCols.push(tc.r, tc.g, tc.b) }
  tintGeo.setAttribute('color', new THREE.Float32BufferAttribute(tintCols, 3))
  const skyTint = new THREE.Mesh(tintGeo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, side: THREE.BackSide, depthTest: false, depthWrite: false, fog: false }))
  skyTint.renderOrder = -50
  skyTint.frustumCulled = false
  skyTint.visible = false
  root.add(skyTint)
  /** 0..1, set each frame by a running prism ceremony */
  let prismK = 0

  const beamGeo = new THREE.CylinderGeometry(0.08, 0.12, BEAM_H, 6, 16, true)
  const bp = beamGeo.attributes.position
  const beamCols: number[] = []
  for (let i = 0; i < bp.count; i++) {
    const h = bp.getY(i) / BEAM_H + 0.5
    const fade = Math.min(1, h / 0.05) * (1 - h) ** 1.4
    tc.setHSL((h * 4) % 1, 0.9, 0.5).multiplyScalar(fade)
    beamCols.push(tc.r, tc.g, tc.b)
  }
  beamGeo.setAttribute('color', new THREE.Float32BufferAttribute(beamCols, 3))
  const beams = new THREE.InstancedMesh(beamGeo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide }), BEAM_MAX)
  beams.frustumCulled = false
  beams.renderOrder = 3
  beams.count = 0
  beams.visible = false
  beams.userData.noOutline = true
  root.add(beams)
  const beamM = new THREE.Matrix4()
  const updateBeams = () => {
    prismSpots.length = 0
    for (const p of pets.values()) {
      if (p.inst.mutation !== 'prism' || prismSpots.length >= BEAM_MAX) continue
      const h = p.holder.position
      beamM.makeTranslation(h.x, h.y + 1.1 * p.baseScale + BEAM_H / 2, h.z)
      beams.setMatrixAt(prismSpots.length, beamM)
      prismSpots.push({ x: h.x, z: h.z })
    }
    beams.count = prismSpots.length
    beams.visible = beams.count > 0 && !ctx.photo.on
    if (!beams.visible) return
    beams.instanceMatrix.needsUpdate = true
    beams.material.opacity = prismCalm.on ? 0.65 : 0.55 + 0.15 * Math.sin(ctx.time * 1.6)
  }

  const fl = { t: 1, dur: 1, s0: 1, s1: 1 }
  let shaftT = 1
  const doFlash = (x: number, y: number, z: number, color: string, dur: number, s0: number, s1: number) => {
    flash.position.set(x, y, z)
    flash.material.color.set(color)
    fl.t = 0; fl.dur = dur; fl.s0 = s0; fl.s1 = s1
  }
  const stepFx = (dt: number) => {
    fl.t += dt
    const k = fl.t / fl.dur
    flash.visible = k < 1
    if (flash.visible) { flash.material.opacity = 1 - k; flash.scale.setScalar(fl.s0 + (fl.s1 - fl.s0) * k) }
    shaftT += dt
    skyTint.visible = prismK > 0
    if (prismK > 0) {
      skyTint.position.copy(ctx.camera.position)
      skyTint.material.opacity = 0.2 * prismK
      lightShaft.visible = true
      lightShaft.material.opacity = 0.4 * prismK
      lightShaft.material.color.setHSL(prismCalm.on ? 0.88 : (ctx.time * 0.15) % 1, 0.75, 0.6)
      lightShaft.scale.set(0.5 + 0.5 * prismK, 1.6, 0.5 + 0.5 * prismK)
      return
    }
    const sk = shaftT / 0.3
    lightShaft.visible = sk < 1
    if (lightShaft.visible) { lightShaft.material.opacity = 0.4 * (1 - sk); lightShaft.scale.set(1 + sk * 0.3, 1, 1 + sk * 0.3) }
  }

  const startCeremony = (slot: Slot, egg: EggData) => {
    const def = CREATURE_BY_ID[egg.creatureId]
    const shells: Shell[] = []
    const tier = tierOf(egg)
    const tint = tier === 4 ? PRISM_TINT : egg.mutation === 'golden' ? '#ffd23f' : TINTS[egg.rarity] ?? TINTS.common
    // an egg that hid on the way home knocks twice first: the ceremony clock starts below zero
    const cer: Ceremony = { t: -knockLead(egg), knocks: 0, cracked: false, pop: null, shells, egg, tier, tint, skip: false, focus: new THREE.Vector3(slot.x, 0, slot.z), glow: 0, burst2: false, crack: () => {}, cleanup: () => {} }
    slot.cer = cer
    // prism: the shell shows its colours at last, the column rises, and any tap / key jumps to the reveal
    const onSkip = (e: Event) => { if (!(e instanceof KeyboardEvent && e.repeat) && cer.t > PRISM_SKIP_AFTER) cer.skip = true }
    if (tier === 4) {
      if (slot.egg) {
        const shown = buildEgg(egg, 1.1, true)
        shown.position.copy(slot.egg.position)
        slot.group.remove(slot.egg)
        slot.group.add(shown)
        slot.egg = shown
      }
      lightShaft.position.set(slot.x, 5.6, slot.z)
      addEventListener('pointerdown', onSkip, true)
      addEventListener('keydown', onSkip, true)
    }
    // bonded creatures come back to their pens to watch
    for (const q of pets.values()) if (q.bonded) { q.recall = 8; q.tx = q.hx; q.tz = q.hz; if (!q.sleeping) q.wait = Math.min(q.wait, 0.2) }
    ctx.events.emit('hatch:begin', { slot: slot.i, rarity: egg.rarity, mutation: egg.mutation })
    const burst = (n: number) => {
      const at = tmp.set(slot.x, 0.7, slot.z)
      ctx.fx.burst('confetti', at, n)
      ctx.fx.burst('sparkle', at, Math.ceil(n / 2))
      ctx.fx.burst('stars', at, 6)
    }
    cer.crack = () => {
      cer.cracked = true
      if (slot.egg) slot.egg.visible = false
      const [c0, c1] = def?.eggColors ?? ['#fff6e0', '#ff9a3c']
      const half = (top: boolean, color: string) => {
        const g = new THREE.SphereGeometry(0.34, 10, 8, 0, Math.PI * 2, top ? 0 : Math.PI / 2, Math.PI / 2)
        const m = new THREE.Mesh(g, toon(color, { side: THREE.DoubleSide }))
        m.scale.set(1, 1.3, 1)
        m.position.set(slot.x, top ? 0.62 : 0.45, slot.z)
        root.add(m)
        return m
      }
      shells.push(
        { mesh: half(true, c0), vel: new THREE.Vector3(0.9, 3.4, 0.5), spin: 5, rest: 0.18 },
        { mesh: half(false, c1), vel: new THREE.Vector3(-0.5, 1.2, 0.4), spin: -3, rest: 0.1 },
      )
      burst(28)
      doFlash(slot.x, 0.8, slot.z, '#ffffff', 0.08, 14, 14)
      ctx.cam.hitstop(60)
      if (tier >= 1) for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2
        ctx.fx.burst('sparkle', tmp.set(slot.x + Math.cos(a) * 1.1, 0.8, slot.z + Math.sin(a) * 1.1), 2)
      }
      if (tier === 2) { lightShaft.position.set(slot.x, 3.5, slot.z); lightShaft.material.color.set('#fff6c0'); shaftT = 0 }
      if (tier >= 3) {
        if (!cer.skip) ctx.cam.slowmo(tier === 4 ? 1100 : 700, tier === 4 ? 0.25 : 0.3)
        doFlash(slot.x, 0.9, slot.z, tint, tier === 4 ? 0.8 : 0.45, 3, tier === 4 ? 30 : 20)
      }
      if (tier === 4) ctx.fx.burst('stars', tmp.set(slot.x, 1.2, slot.z), 14)
      if (def) cer.pop = makePet(root, shimmers, { uid: 'hatching', mutation: egg.mutation }, def, slot.x, slot.z, 0, { earn: false, instant: true, sx: slot.x, sz: slot.z, scale: GROW_SCALE[0] })
      if (cer.pop) {
        cer.pop.rig.setMood('happy')
        cer.pop.wait = 99
        cer.pop.yaw = 0
      }
    }
    cer.cleanup = (hatch = true) => {
      removeEventListener('pointerdown', onSkip, true)
      removeEventListener('keydown', onSkip, true)
      for (const s of shells) { root.remove(s.mesh); s.mesh.geometry.dispose() }
      if (cer.pop) drop(cer.pop)
      slot.cer = null
      slot.glow.material.color.set('#ffffff')
      if (!slots.some((x) => x.cer)) ctx.cam.focus(null)
      if (!hatch) return
      const at = cer.pop?.holder.position
      if (at) pending.push({ x: at.x, z: at.z, at: ctx.time })
      const before = state.pens.length + state.porch.length
      const got = home.hatch(slot.i, Date.now())
      if (!got || state.pens.length + state.porch.length === before) pending.length = 0
    }
  }

  const updateCeremony = (slot: Slot, dt: number) => {
    const cer = slot.cer!
    if (cer.skip) {
      if (!cer.cracked) cer.crack()
      cer.cleanup()
      return
    }
    cer.t += dt
    ctx.cam.focus(cer.focus, 0.6)
    ctx.cam.dolly(0.25)
    const pre = cer.tier === 4 ? PRISM_PRE : PRE
    if (cer.tier === 4) prismK = prismGlow(Math.max(0, cer.t))
    if (!cer.cracked) {
      if (cer.t >= pre) cer.crack()
      else if (slot.egg && cer.t < 0) {
        // two soft knocks from inside: a small jolt and a puff each
        const s = cer.t + knockLead(cer.egg)
        if (cer.knocks < KNOCKS.length && s >= KNOCKS[cer.knocks]) { cer.knocks++; ctx.fx.burst('dust', tmp.set(slot.x, 0.35, slot.z), 3) }
        const w = cer.knocks ? (s - KNOCKS[cer.knocks - 1]) / 0.14 : 1
        const j = w < 1 ? Math.sin(w * Math.PI) : 0
        slot.egg.position.y = 0.48 + j * 0.035
        slot.egg.rotation.z = j * 0.06 * (cer.knocks % 2 ? 1 : -1)
        slot.egg.rotation.x = 0
        slot.egg.scale.set(1 + j * 0.03, 1 - j * 0.04, 1 + j * 0.03)
      } else if (slot.egg) {
        const k = cer.t / pre
        // the four wobbles stretch over a longer build-up
        const wt = cer.t * (PRE / pre)
        let ang = 0
        WOBBLES.forEach(([st, dur], i) => {
          const w = (wt - st) / dur
          if (w >= 0 && w < 1) ang = Math.sin(w * Math.PI * 2) * (0.16 + i * 0.07)
        })
        slot.egg.position.y = 0.48
        slot.egg.rotation.z = ang
        slot.egg.rotation.x = 0
        const s = 1 + k * 0.1
        slot.egg.scale.set(s, s, s)
        // crack glow in the rarity colour at 40% and 70% of the build-up
        cer.glow += ((k >= 0.7 ? 1 : k >= 0.4 ? 0.5 : 0) - cer.glow) * Math.min(1, dt * 18)
        const g = slot.glow
        g.visible = true
        if (cer.tier === 4 && !prismCalm.on) g.material.color.setHSL((cer.t * 0.4) % 1, 0.9, 0.72)
        else g.material.color.set(cer.tint)
        g.material.opacity = 0.3 + cer.glow * 0.7
        g.scale.setScalar(2.4 + cer.glow * 1.2)
      }
      return
    }
    const u = cer.t - pre
    const end = cer.tier === 4 ? PRISM_AFTER : cer.tier === 3 ? 1.6 : 0.6
    slot.glow.visible = false
    if (cer.tier === 2 && !cer.burst2 && u >= 0.38) {
      cer.burst2 = true
      ctx.fx.burst('confetti', tmp.set(slot.x, 0.9, slot.z), 20)
      ctx.fx.burst('sparkle', tmp.set(slot.x, 0.9, slot.z), 12)
    }
    for (const s of cer.shells) {
      s.vel.y -= 11 * dt
      s.mesh.position.addScaledVector(s.vel, dt)
      if (s.mesh.position.y < s.rest) { s.mesh.position.y = s.rest; s.vel.set(0, 0, 0); s.spin *= 0.8 }
      s.mesh.rotation.z += s.spin * dt
      const sc = clamp01((end - u) / 0.4)
      s.mesh.scale.set(sc, sc * 1.3, sc)
    }
    const p = cer.pop
    if (p) {
      let y = 0
      let sy = 1
      if (cer.tier >= 3) {
        // three squash-bounces, each lower than the last, then settle
        const n = Math.min(2, Math.floor(u / 0.45))
        const k = u < 1.35 ? (u - n * 0.45) / 0.45 : 0
        y = u < 1.35 ? Math.sin(k * Math.PI) * (1.1 - n * 0.3) : 0
        sy = 1 + (u < 1.35 ? 0.28 * Math.sin(k * Math.PI) - 0.3 * Math.max(0, 1 - Math.min(k, 1 - k) / 0.12) : 0)
      } else if (u < 0.45) { const k = u / 0.45; y = Math.sin(k * Math.PI) * 1.0; sy = 1 + 0.3 * Math.sin(k * Math.PI) }
      else sy = 1 - 0.3 * Math.sin(Math.min(1, (u - 0.45) / 0.15) * Math.PI)
      p.holder.position.y = y
      p.holder.scale.set(p.baseScale / Math.sqrt(sy), p.baseScale * sy, p.baseScale / Math.sqrt(sy))
      p.holder.rotation.y = Math.sin(u * 8) * 0.35
      p.rig.update(dt, 0)
    }
    if (u >= end) cer.cleanup()
  }

  // ---- interactions
  ctx.addInteraction((pl) => {
    const now = Date.now()
    let best: Slot | null = null
    let bd = 2
    for (const s of slots) {
      if (s.cer || !s.egg || s.i >= home.incubatorCount()) continue
      const inc = state.incubators[s.i]
      if (!inc?.egg || now - inc.startedAt < inc.hatchMs) continue
      const d = Math.hypot(pl.pos.x - s.x, pl.pos.z - s.z)
      if (d < bd) { bd = d; best = s }
    }
    if (!best) return null
    const slot = best
    return { label: 'Hatch', priority: 0, dist: bd, run: () => { if (!slot.cer && state.incubators[slot.i]?.egg) startCeremony(slot, state.incubators[slot.i].egg!) } }
  })

  ctx.addInteraction((pl) => {
    let best: Pet | null = null
    let bd = 1.8
    for (const p of pets.values()) {
      const d = Math.hypot(pl.pos.x - p.holder.position.x, pl.pos.z - p.holder.position.z)
      if (d < bd) { bd = d; best = p }
    }
    if (!best) return null
    const pet = best
    return {
      label: 'Pat', priority: 1, dist: bd,
      run: () => {
        home.pat(pet.uid)
        pet.rig.setMood('happy')
        pet.moodT = 2.6
        pet.bounceT = 0.55
        pet.wait = 2
        if (pet.bonded) { pet.recall = 6; pet.tx = pet.hx; pet.tz = pet.hz }
        pet.yaw = Math.atan2(pet.holder.position.x - pl.pos.x, pet.holder.position.z - pl.pos.z)
        pet.rig.flourish(pet.def.idle)
        ctx.fx.burst('hearts', tmp.set(pet.holder.position.x, 1.1, pet.holder.position.z), 5)
      },
    }
  })

  // ---- coin bubbles: one instanced draw for every bubble and for the coins flying to the player
  const BUB_MAX = 24
  const FLY_MAX = 24
  const bubbles = new THREE.InstancedMesh(
    new THREE.SphereGeometry(1, 10, 8),
    new THREE.MeshBasicMaterial({ color: '#ffd23f', transparent: true, opacity: 0.88, depthWrite: false }),
    BUB_MAX + FLY_MAX,
  )
  bubbles.frustumCulled = false
  bubbles.renderOrder = 3
  bubbles.count = 0
  root.add(bubbles)
  const flyers: { t: number; x: number; y: number; z: number }[] = []
  const amtCanvas = document.createElement('canvas')
  amtCanvas.width = 192
  amtCanvas.height = 80
  const amtTex = new THREE.CanvasTexture(amtCanvas)
  amtTex.colorSpace = THREE.SRGBColorSpace
  const amt = new THREE.Sprite(new THREE.SpriteMaterial({ map: amtTex, transparent: true, depthTest: false, depthWrite: false }))
  amt.scale.set(1.2, 0.5, 1)
  amt.renderOrder = 22
  amt.visible = false
  root.add(amt)
  let amtKey = ''
  const COLLECT_R = 1.2
  const SHOW_R = 5
  const bm = new THREE.Matrix4()
  const updateBubbles = (dt: number, photo: boolean) => {
    let n = 0
    let near: { x: number; y: number; z: number; held: number; uid: string; r: number } | null = null
    let nd = SHOW_R
    const pp = ctx.player.pos
    for (const c of state.pens) {
      const p = pets.get(c.uid)
      const held = Math.floor(c.held ?? 0)
      if (!p || p.stamp !== frame || held < 1 || photo) continue
      const px = p.holder.position.x
      const pz = p.holder.position.z
      const d = Math.hypot(pp.x - px, pp.z - pz)
      const k = clamp01(held / Math.max(1, home.heldCap(c)))
      const r = (0.16 + 0.26 * k) * (k > 0.95 ? 1 + Math.sin(ctx.time * 9) * 0.07 : 1)
      const y = 1.3 * p.baseScale + 0.1 + Math.sin(ctx.time * 2.4 + hash(c.uid)) * 0.06
      if (d < COLLECT_R) {
        if (home.collect(c.uid, { x: px, z: pz }) > 0) {
          for (let i = 0, m = Math.min(6, 2 + Math.floor(Math.log10(held + 1) * 2)); i < m && flyers.length < FLY_MAX; i++) flyers.push({ t: -i * 0.06, x: px, y, z: pz })
          ctx.fx.burst('sparkle', tmp.set(px, y, pz), 4)
        }
        continue
      }
      if (n < BUB_MAX) {
        bm.makeScale(r, r, r)
        bm.setPosition(px, y, pz)
        bubbles.setMatrixAt(n++, bm)
      }
      if (d < nd) { nd = d; near = { x: px, y, z: pz, held, uid: c.uid, r } }
    }
    for (let i = flyers.length - 1; i >= 0; i--) {
      const f = flyers[i]
      f.t += dt / 0.55
      if (f.t >= 1) { flyers.splice(i, 1); continue }
      if (f.t < 0) continue
      const e = f.t * f.t
      const sc = 0.12 * (1 - 0.4 * f.t)
      bm.makeScale(sc, sc, sc)
      bm.setPosition(f.x + (pp.x - f.x) * e, f.y + (pp.y + 1 - f.y) * e + Math.sin(f.t * Math.PI) * 0.7, f.z + (pp.z - f.z) * e)
      bubbles.setMatrixAt(n++, bm)
    }
    bubbles.count = n
    bubbles.instanceMatrix.needsUpdate = true
    amt.visible = !!near
    if (!near) return
    amt.position.set(near.x, near.y, near.z)
    const key = near.uid + rate(near.held)
    if (key === amtKey) return
    amtKey = key
    const g = amtCanvas.getContext('2d')!
    g.clearRect(0, 0, 192, 80)
    g.fillStyle = 'rgba(43,29,58,0.9)'
    g.beginPath(); g.roundRect(6, 8, 180, 64, 32); g.fill()
    g.font = 'bold 36px sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillStyle = '#ffd23f'
    g.fillText('+' + rate(near.held), 96, 42, 160)
    amtTex.needsUpdate = true
  }

  // ---- lawn decoration
  const decor = createYardDecor(ctx)
  root.add(decor.group)
  const incAvoid = Y.incubators.map((i) => ({ x: i.x, z: i.z, r: 1.5 }))
  AVOID = incAvoid

  // ---- gifts: when the player comes back into the yard, one bonded creature trots over with something small
  const flower = mergeParts([
    { geo: new THREE.CylinderGeometry(0.015, 0.02, 0.22, 4), color: '#3fae5a', p: [0, -0.11, 0] },
    ...[0, 1, 2, 3, 4].map((k) => ({ geo: new THREE.SphereGeometry(0.06, 6, 4), color: '#ff7ab0', p: [Math.cos(k * 1.2566) * 0.07, 0, Math.sin(k * 1.2566) * 0.07] as [number, number, number], s: [1, 0.6, 1] as [number, number, number] })),
    { geo: new THREE.SphereGeometry(0.05, 6, 4), color: '#ffd23f', p: [0, 0.03, 0] },
  ])
  flower.visible = false
  let giftPet: Pet | null = null
  let giftCd = 0
  let wasIn: boolean | null = null
  let wasHome: boolean | null = null
  const endGift = (p: Pet) => {
    p.gift = null
    p.run = 0
    p.recall = 5
    p.tx = p.hx
    p.tz = p.hz
    p.wait = 0
    flower.visible = false
    flower.removeFromParent()
    giftPet = null
  }
  const happy = (p: Pet, hearts: number) => {
    p.rig.setMood('happy')
    p.moodT = 2.4
    p.bounceT = 0.55
    ctx.fx.burst('hearts', tmp.set(p.holder.position.x, 1.1 * p.baseScale, p.holder.position.z), hearts)
  }
  const sendTo = (p: Pet, x: number, z: number, secs: number, why: NonNullable<Pet['go']>['why']) => {
    p.go = { x, z, until: ctx.time + secs, why }
    p.wait = 0
    p.run = why === 'leave' ? 1.3 : why === 'fence' ? 2.2 : why === 'mat' ? 3 : 0
  }
  const free = (p: Pet) => p.stamp === frame && !p.gift && !p.go
  /** lost an egg to a guardian or a rival since the last bank: the next empty-handed walk home gets a lean */
  let rough = false
  /** back after a long time away: the bonded ones meet you at the gate the first time you are in the yard */
  let gatherArmed = false
  const gather = () => {
    const list = [...pets.values()].filter((p) => p.bonded && free(p)).slice(0, 6)
    list.forEach((p, i) => { const sp = gateSpot(Y.mat, i, list.length); sendTo(p, sp.x, sp.z, 7, 'gate') })
  }
  const updateGifts = (dt: number) => {
    const pp = ctx.player.pos
    const inside = insideYard('player', pp.x, pp.z)
    giftCd -= dt
    if (wasIn === null) wasIn = inside
    const calm = !ctx.photo.on && state.tutorial < 0
    if (gatherArmed && inside && calm) { gatherArmed = false; gather() }
    // bond 5: they come and wait at the mat for the egg, cued at the foot of the path so they get there first
    const onPath = onHomeGround(pp.x, pp.z)
    if (wasHome === null) wasHome = onPath
    if (onPath && !wasHome && calm && ctx.player.carrying) {
      const list = [...pets.values()].filter((p) => p.earn && free(p) && bondLevel(p.inst.bond ?? 0) >= 5)
      list.forEach((p, i) => { const sp = gateSpot(Y.mat, i, list.length); sendTo(p, sp.x, sp.z, 30, 'mat') })
    }
    wasHome = onPath
    const back = inside && !wasIn && calm && !ctx.player.carrying
    if (back && rough && !giftPet) {
      rough = false
      const buddy = state.buddy ? pets.get(state.buddy) : undefined
      const pool = buddy && free(buddy) ? [buddy] : [...pets.values()].filter((p) => p.bonded && free(p))
      const p = pool[Math.floor(Math.random() * pool.length)]
      if (p) { p.gift = { kind: 'comfort', t: 0 }; p.run = 3.4; giftPet = p }
    } else if (back && giftCd <= 0 && !giftPet) {
      const pool = [...pets.values()].filter((p) => p.bonded && !p.sleeping && free(p) && p.moodT <= 0)
      if (pool.length) {
        const p = pool[Math.floor(Math.random() * pool.length)]
        p.gift = { kind: Math.random() < 0.5 ? 'flower' : 'coins', t: 0 }
        p.run = 4.4
        giftCd = 30
        giftPet = p
        if (p.gift.kind === 'flower') { p.holder.add(flower); flower.position.set(0, p.rig.height + 0.12, 0); flower.visible = true }
      }
    }
    wasIn = inside
    const p = giftPet
    if (!p) return
    if (!p.gift || p.stamp !== frame || !inside || (p.gift.t += dt) > 9) { endGift(p); return }
    const dx = pp.x - p.holder.position.x
    const dz = pp.z - p.holder.position.z
    const d = Math.hypot(dx, dz)
    const comfort = p.gift.kind === 'comfort'
    if (d > (comfort ? 0.95 : 1.3)) {
      p.tx = pp.x - (dx / d) * (comfort ? 0.7 : 1.0)
      p.tz = pp.z - (dz / d) * (comfort ? 0.7 : 1.0)
      p.wait = 0
      return
    }
    const at = tmp.set(p.holder.position.x, 1.1 * p.baseScale, p.holder.position.z)
    if (comfort) {
      // a lean against the keeper's leg for a second, nothing said
      p.yaw = Math.atan2(-dx, -dz)
      p.rig.flourish('lean')
      ctx.fx.burst('hearts', at, 2)
      endGift(p)
      p.wait = 1.6
      return
    }
    // delivery: a hop, hearts, then the gift
    const name = p.nick ?? p.def.name
    home.bondGift(p.uid)
    if (p.gift.kind === 'coins') {
      const inst = state.pens.find((c) => c.uid === p.uid)
      const n = Math.max(1, Math.round((inst ? home.heldCap(inst) : 30) * (0.01 + Math.random() * 0.04)))
      home.grant(n)
      ctx.fx.burst('coins', at, 4)
      ctx.events.emit('toast', { text: SYS.pets.giftCoins(name, n), tone: 'good' })
    } else ctx.events.emit('toast', { text: SYS.pets.giftFlower(name), tone: 'good' })
    ctx.fx.burst('hearts', at, 6)
    p.rig.setMood('happy')
    p.moodT = 1.8
    p.bounceT = 0.55
    p.yaw = Math.atan2(-dx, -dz)
    endGift(p)
    p.wait = 1.8
  }

  // ---- memory moments: noticing the bank, bond level-ups, the walk to the gate on retirement
  /** the egg is home: whoever waited at the mat cheers, and the one or two nearest the mat hop to their fence */
  const cheer = () => {
    const m = Y.mat
    const near: Pet[] = []
    for (const p of pets.values()) {
      if (p.stamp !== frame || p.gift || !p.earn) continue
      if (p.go?.why === 'mat') { happy(p, 4); p.go.until = ctx.time + 1.2 } else if (!p.go) near.push(p)
    }
    near.sort((a, b) => Math.hypot(a.holder.position.x - m.x, a.holder.position.z - m.z) - Math.hypot(b.holder.position.x - m.x, b.holder.position.z - m.z))
    for (const p of near.slice(0, 2)) {
      const a = Math.atan2(m.z - p.hz, m.x - p.hx)
      sendTo(p, p.hx + Math.cos(a) * PEN_R * 0.8, p.hz + Math.sin(a) * PEN_R * 0.8, 2.6, 'fence')
      happy(p, 3)
    }
  }
  const ups: { uid: string; level: number; t: number }[] = []
  const levelUp = (uid: string, level: number) => {
    const c = state.pens.find((x) => x.uid === uid) ?? state.porch.find((x) => x.uid === uid)
    const def = c && CREATURE_BY_ID[c.defId]
    if (!c || !def) return
    const p = pets.get(uid)
    if (p) {
      // a ring of hearts and the creature's own flourish
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2
        ctx.fx.burst('hearts', tmp.set(p.holder.position.x + Math.cos(a) * 0.9, 0.7 * p.baseScale, p.holder.position.z + Math.sin(a) * 0.9), 1)
      }
      happy(p, 2)
      p.rig.flourish(def.idle)
    }
    const M = SYS.yardMoments
    const name = c.nick ?? def.name
    ctx.events.emit('toast', { text: level >= 5 ? M.five(name) : (M.bond[def.id] ?? M.bondAny)(name), tone: 'good' })
  }
  const leaving: { p: Pet; waved: boolean }[] = []
  const walkOff = (uid: string) => {
    const p = pets.get(uid)
    if (!p) return
    if (giftPet === p) endGift(p)
    pets.delete(uid)
    dropTag(uid)
    if (p.sleeping) { p.sleeping = false; p.rig.setMood('idle') }
    // the gate is the gap in the north fence, just past the mat
    sendTo(p, Y.mat.x, Y.rect.z - Y.rect.d / 2 + 0.3, Infinity, 'leave')
    leaving.push({ p, waved: false })
  }
  const updateLeaving = () => {
    for (let i = leaving.length - 1; i >= 0; i--) {
      const l = leaving[i]
      const p = l.p
      const at = p.go?.at
      if (at !== undefined) {
        if (!l.waved) {
          // turn back to the yard, one hop and its flourish
          l.waved = true
          p.yaw = Math.atan2(p.holder.position.x - Y.rect.x, p.holder.position.z - Y.rect.z)
          p.bounceT = 0.55
          p.rig.setMood('happy')
          p.rig.flourish(p.def.idle)
          ctx.fx.burst('hearts', tmp.set(p.holder.position.x, 1.1 * p.baseScale, p.holder.position.z), 2)
        }
        const f = 1 - (ctx.time - at - 1.7) / 0.8
        if (f <= 0) {
          ctx.fx.burst('sparkle', tmp.set(p.holder.position.x, 0.6 * p.baseScale, p.holder.position.z), 6)
          drop(p)
          leaving.splice(i, 1)
          continue
        }
        if (f < 1) p.holder.scale.setScalar(p.baseScale * f)
      }
      putShadow(p)
    }
  }
  ctx.events.on('guardian:catch', (e) => { if (e.target === 'player') rough = true })
  ctx.events.on('keeper:tag', (e) => { if (e.target === 'player' && e.by !== 'player') rough = true })
  ctx.events.on('egg:bank', (e) => { if (e.who === 'player') { rough = false; cheer() } })
  // after the pat's own hop, so the two do not land on the same frame
  ctx.events.on('bond:up', (e) => ups.push({ ...e, t: 0.45 }))
  ctx.events.on('goodbye', (e) => {
    delete state.counters[`grow:${e.uid}`]
    if (e.how === 'sanctuary') walkOff(e.uid)
  })
  // back from the background: the save on hiding stamped lastSeen
  ctx.events.on('pause', (e) => { if (!e.paused && Date.now() - state.lastSeen > AWAY_MS) gatherArmed = true })

  // ---- per frame
  const slotUpdate = (s: Slot, dt: number, now: number, owned: boolean) => {
    // the egg can vanish mid-ceremony (Migration resets incubators): cancel, or focus and the slot stay stuck
    if (s.cer && state.incubators[s.i]?.egg?.id !== s.cer.egg.id) s.cer.cleanup(false)
    s.group.visible = owned
    s.sale.visible = !owned && s.i === home.incubatorCount()
    if (s.sale.visible) s.sale.scale.setScalar(1 + Math.sin(ctx.time * 3) * 0.03)
    if (!owned) { s.label.visible = false; s.ring.visible = false; s.glow.visible = false; if (s.egg) s.egg.visible = false; return }
    const inc = state.incubators[s.i]
    const egg = inc?.egg ?? null
    if ((egg?.id ?? null) !== s.eggId) {
      if (s.egg) {
        s.group.remove(s.egg)
        // shared shell is a LatheGeometry; only per-egg decor is disposable
        s.egg.traverse((o) => { if (o instanceof THREE.Mesh && !(o.geometry instanceof THREE.LatheGeometry)) o.geometry.dispose() })
        s.egg = null
      }
      s.eggId = egg?.id ?? null
      if (egg) {
        s.egg = buildEgg(egg, 1.1)
        s.egg.position.set(0, 0.48, 0)
        s.group.add(s.egg)
      }
      s.key = ''
      s.wasReady = false
    }
    s.halo.material.opacity = egg ? 0.7 + Math.sin(ctx.time * 3 + s.i) * 0.2 : 0.18
    s.ring.visible = s.glow.visible = !!egg && !s.cer
    s.glow.material.opacity = 0.55 + Math.sin(ctx.time * 2.4 + s.i) * 0.15
    s.label.visible = !!egg && !s.cer
    if (!egg || !inc || !s.egg) return
    const t = ctx.time
    const left = inc.hatchMs - (now - inc.startedAt)
    const ready = left <= 0
    const p = clamp01(inc.hatchMs > 0 ? 1 - left / inc.hatchMs : 1)
    if (s.cer) { updateCeremony(s, dt); s.label.visible = false; return }
    s.egg.visible = true
    s.egg.scale.set(1, 1, 1)

    // label (redraw only when something visible changes)
    const secs = Math.max(0, Math.ceil(left / 1000))
    const key = ready ? 'r' : `${secs}:${Math.round(p * 80)}`
    if (key !== s.key) {
      s.key = key
      drawLabel(s.canvas, p, ready ? `${S.actions.Hatch.toLocaleUpperCase(LANG)}!` : fmt(secs), ready)
      s.tex.needsUpdate = true
      drawGroundRing(s.ringCanvas, p, ready)
      s.ringTex.needsUpdate = true
    }

    if (ready) {
      if (!s.wasReady) {
        s.wasReady = true
        ctx.fx.burst('stars', tmp.set(s.x, 1.1, s.z), 8)
      }
      const ph = t * 4.4 + s.i * 1.7
      const u = Math.abs(Math.sin(ph))
      const sy = 1 + 0.12 * u - 0.16 * (1 - u) ** 8
      s.egg.position.y = 0.48 + u * 0.28
      s.egg.scale.set(1 / Math.sqrt(sy), sy, 1 / Math.sqrt(sy))
      s.egg.rotation.z = Math.sin(t * 13) * 0.09
      s.egg.rotation.x = 0
      s.label.position.y = 2.8 + u * 0.2
      s.glow.material.opacity = 0.9
      s.label.scale.setScalar(1.6 + Math.sin(t * 8) * 0.06)
      if (Math.random() < dt * 1.4) ctx.fx.burst('sparkle', tmp.set(s.x + rand(-0.4, 0.4), 1.0, s.z + rand(-0.3, 0.3)), 2)
    } else {
      const amp = 0.025 + 0.2 * p * p
      const shiver = p > 0.55 ? Math.max(0, Math.sin(t * 1.3 + s.i * 2.1)) ** 10 * 0.22 * p : 0
      s.egg.position.y = 0.48
      s.egg.rotation.z = Math.sin(t * (2.6 + 5 * p)) * amp + Math.sin(t * 46) * shiver
      s.egg.rotation.x = Math.cos(t * (2 + 4 * p)) * amp * 0.5
      s.label.position.y = 2.75 + Math.sin(t * 2 + s.i) * 0.03
      s.label.scale.setScalar(1.5)
    }
  }

  return {
    /** a cold start after time away (Game calls this with the offline report's seconds) */
    welcome(seconds: number) { if (seconds * 1000 > AWAY_MS) gatherArmed = true },
    update(dt) {
      frame++
      grewToast = false
      const now = Date.now()
      const t = ctx.time

      // mat
      const carrying = !!ctx.player.carrying
      glow.visible = arrow.visible = carrying
      if (carrying) {
        const k = 1 + Math.sin(t * 5) * 0.09
        glow.scale.set(k, 1, k)
        ;(glow.material as THREE.MeshBasicMaterial).opacity = 0.45 + Math.sin(t * 5) * 0.2
        arrow.position.y = 2 + Math.abs(Math.sin(t * 3.2)) * 0.45
        arrow.rotation.y = t * 1.6
      }

      // pens: capacity
      const cap = home.penCapacity()
      for (let i = 0; i < pens.length; i++) {
        const c = state.pens[i]
        pensSet.set(i, i < cap ? 1 : i === cap ? 2 : 0, c ? CREATURE_BY_ID[c.defId]?.biome : undefined)
      }

      const pensNext = pens[cap]
      if (pensNext) penTag.show(home.upgradeCost('pens'), pensNext.x, pensNext.z)
      else penTag.spr.visible = false

      // incubators (only the next one is shown for sale)
      const count = home.incubatorCount()
      const incNext = Y.incubators[count]
      if (incNext) incTag.show(home.upgradeCost('nursery'), incNext.x, incNext.z)
      else incTag.spr.visible = false
      prismCalm.on = state.settings.reduceMotion
      prismK = 0
      for (const s of slots) slotUpdate(s, dt, now, s.i < count)

      // creatures
      // the buddy is out on the run with the player: don't draw it twice
      const out = state.buddy && !insideYard('player', ctx.player.pos.x, ctx.player.pos.z) ? state.buddy : null
      syncPets(out ? state.pens.filter((c) => c.uid !== out) : state.pens, false, now)
      syncPets(state.porch, true, now)
      for (const [uid, p] of pets) {
        if (p.stamp === frame) continue
        drop(p)
        pets.delete(uid)
        ctx.fx.burst('dust', tmp.set(p.holder.position.x, 0.3, p.holder.position.z), 6)
      }
      while (pending.length && ctx.time - pending[0].at > 1) pending.shift()
      sign.visible = state.porch.length > 0
      if (frame % 15 === 1) AVOID = state.decor.placed.length ? incAvoid.concat(state.decor.placed.flatMap((d) => (DECOR_SLOTS[d.slot] ? [{ ...DECOR_SLOTS[d.slot], r: 1 }] : []))) : incAvoid
      updateGifts(dt)
      for (let i = ups.length - 1; i >= 0; i--) if ((ups[i].t -= dt) <= 0) { levelUp(ups[i].uid, ups[i].level); ups.splice(i, 1) }
      for (const p of pets.values()) updatePet(ctx, p, dt, Math.hypot(ctx.player.pos.x - p.holder.position.x, ctx.player.pos.z - p.holder.position.z))
      for (const l of leaving) updatePet(ctx, l.p, dt)
      shadows.count = 0
      for (const p of pets.values()) putShadow(p)
      updateLeaving()
      for (const [x, z, r] of decor.shadows()) {
        if (shadows.count >= SH_MAX) break
        sm.makeScale(r * 1.1, 1, r)
        sm.setPosition(x, 0.1, z)
        shadows.setMatrixAt(shadows.count++, sm)
      }
      updateChip()
      const photo = ctx.photo.on
      updateTags(dt, chipPet, photo)

      // rivals: only animate when near the player
      for (const id of RIVALS) {
        const arr = rivalPets[id]
        if (arr.length !== Math.min(ctx.quality === 'low' ? 3 : 6, state.rivals[id].banked)) syncRival(id)
        const yd = YARDS[id].rect
        const near = Math.hypot(ctx.player.pos.x - yd.x, ctx.player.pos.z - yd.z) < 45
        for (const p of arr) {
          p.holder.visible = near
          if (near) { updatePet(ctx, p, dt); putShadow(p) }
        }
      }
      if (photo) {
        chip.visible = sign.visible = penTag.spr.visible = incTag.spr.visible = false
        for (const s of slots) s.label.visible = s.ring.visible = s.sale.visible = false
      }
      decor.update(dt, photo)
      updateBeams()
      stepFx(dt)
      updateBubbles(dt, photo)
      shadows.instanceMatrix.needsUpdate = true
      firstSync = false
      pensSet.flush()
    },
  }
}

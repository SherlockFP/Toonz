// The player keeper: movement, hiding, tagging, berries, respawn after a catch.
import * as THREE from 'three'
import { RUN_THRESHOLD } from '../core/input'
import { GUARDIANS } from '../data/creatures'
import { MOVE } from '../data/economy'
import { SYS } from '../data/text'
import type { BiomeId } from '../data/types'
import type { Ctx, Keeper, System } from '../game/context'
import { BIOME_LAYOUT, inHidingCover, keeperBiomeAt, moveWithin } from '../game/layout'
import { createJuice } from '../render/fx'
import { flat } from '../render/toon'
import type { EggSystem } from '../systems/eggs'
import { QUIRK } from '../systems/home'
import { installSignposts } from '../systems/runSignposts'
import { trialState } from '../systems/trials'
import { guardianOf } from './aiCore'
import { buddyBiome, buddyPerk, createBuddy } from './buddy'
import { buildKeeper, KEEPER_STYLES, type KeeperRig, type KeeperStyle } from './keeperModel'

const CHASED_CARRY = 0.9 // vs MOVE.carryFactor 0.82
const TAU = Math.PI * 2
const RESPAWN_AT = 0.45 // stun seconds left when the teleport happens
const berryGeo = new THREE.SphereGeometry(0.16, 8, 6)

/** read by the HUD (cooldown01: 0 = ready, 1 = just used) and by guardians (dashing while carrying doubles their notice rate) */
// balance sim: +4%/level let a maxed runner outpace 3 of 4 guardians; +2% keeps the dare (tests/balance.test.ts)
export const SNEAKERS_PER_LEVEL = 0.02
export const sprintState = { cooldown01: 0, dashing: false }
// carrying: the dash is a dodge, not an escape — short burst then a stumble, so net distance is ~even (tests/balance.test.ts)
export const SPRINT = { dur: 1.2, cooldown: 6, speed: 1.3, tapMs: 300, carryDur: 0.6, stumbleDur: 0.8, stumbleSpeed: 0.7 }
const CHASE_FOV = 6 // degrees of FOV pull when a guardian is on your heels
const CHASE_NEAR = 3 // metres: micro shake inside this
const guardianBiome = new Map(GUARDIANS.map((g) => [g.id, g.biome]))

interface Berry { mesh: THREE.Mesh; from: THREE.Vector3; to: THREE.Vector3; t: number }

export function createPlayer(ctx: Ctx, eggs: EggSystem): System {
  const k = ctx.player
  const { events, input } = ctx
  const outfit = (): KeeperStyle => ({ ...KEEPER_STYLES.player, hatKind: ctx.state.wardrobe.hat, hat: ctx.state.wardrobe.colour })
  let rig: KeeperRig = buildKeeper(outfit())
  // k.object turns; body squashes; rig animates
  const body = new THREE.Group()
  body.add(rig.root)
  k.object.add(body)
  const buddy = createBuddy(ctx)
  const juice = createJuice(ctx.scene)
  events.on('wardrobe', () => {
    body.remove(rig.root)
    rig.dispose()
    rig = buildKeeper(outfit())
    body.add(rig.root)
    carriedId = null // update() hands the carried egg to the new rig
  })

  let carriedId: string | null = null
  let vx = 0
  let vz = 0
  let prevSpeed = 0
  let squash = 0
  let dustT = 0
  let lastBiome: BiomeId | 'village' = 'village'
  let respawning = false
  let dashT = 0
  let cdT = 0
  let lastTap = -1e9
  let crouchT = 0
  let caughtIn: BiomeId = 'meadow'
  const berries: Berry[] = []
  const to2 = (v: THREE.Vector3) => ({ x: v.x, z: v.z })

  // hand egg meshes to the rig; let go on drop / bank (events fire before the mesh is re-parented)
  events.on('egg:drop', (e) => { if (e.who === 'player') { rig.setCarried(null); carriedId = null } })
  events.on('egg:grab', (e) => {
    if (e.who !== 'player') return
    crouchT = 0.12
  })
  events.on('egg:bank', (e) => {
    if (e.who !== 'player') return
    rig.setCarried(null)
    carriedId = null
    rig.emote('happy')
  })

  events.on('guardian:catch', (e) => {
    if (e.target !== 'player' || respawning) return
    respawning = true
    const cb = keeperBiomeAt(k.pos.x, k.pos.z)
    if (cb !== 'village') caughtIn = cb
    k.stunned = 1
    dashT = 0
    sprintState.dashing = false
    ctx.state.stats.catches++
    ctx.cam.hitstop(120) // freeze on the grab, then the keeper flops before the usual respawn
    rig.emote('flop')
    ctx.fx.burst('stars', k.pos, 6)
    if (k.carrying) eggs.drop(k, 'caught')
    ctx.save()
  })

  ctx.addInteraction((p) => {
    if (p.stunned > 0) return null
    let best: Keeper | null = null
    let bd = MOVE.tagRange
    for (const r of ctx.keepers) {
      if (r === p || !r.carrying || r.grace > 0) continue
      const d = Math.hypot(r.pos.x - p.pos.x, r.pos.z - p.pos.z)
      if (d <= bd) { bd = d; best = r }
    }
    const target = best
    if (!target) return null
    return {
      label: 'Tag', priority: 0, dist: bd,
      run: () => {
        eggs.drop(target, 'tagged')
        target.grace = MOVE.tagGrace
        target.stunned = 0.6
        ctx.state.stats.tags++
        ctx.fx.burst('stars', target.pos, 6)
        rig.emote('happy')
        events.emit('keeper:tag', { by: 'player', target: target.id, at: to2(target.pos) })
        ctx.save()
      },
    }
  })

  const posts = installSignposts(ctx, (x, z) => {
    k.pos.set(x, 0, z)
    vx = vz = 0
    input.reset()
  })

  // adrenaline: a guardian on your heels lends the carry speed a little extra, so the faster guardians stay beatable
  const chasers = new Set<string>()
  const lostWatch = new Set<string>() // chasers that have not given up yet (chasers itself clears on bank/drop, this one drives the phew)
  events.on('guardian:chase', (e) => { if (e.target === 'player') { chasers.add(e.guardianId); lostWatch.add(e.guardianId) } })
  events.on('guardian:lost', (e) => {
    chasers.delete(e.guardianId)
    if (lostWatch.delete(e.guardianId)) { ctx.fx.burst('leaves', k.pos, 7); rig.emote('happy') } // phew
  })
  events.on('guardian:catch', () => { chasers.clear(); lostWatch.clear() })
  events.on('egg:drop', (e) => { if (e.who === 'player') chasers.clear() })
  events.on('egg:bank', (e) => { if (e.who === 'player') chasers.clear() })

  let runMode = false

  // sprint: double-tap Action when nothing is in reach, or Shift+Space
  let stumbleT = 0
  const sprintOk = () => dashT <= 0 && cdT <= 0 && k.stunned <= 0 && !k.hidden && !respawning && !ctx.modal && input.move.mag > 0
  const startSprint = () => {
    if (k.carrying?.quirk === 'wobbly') { // wobbly egg: a dash shakes it loose (that is its trade-off)
      eggs.drop(k, 'tagged')
      events.emit('toast', { text: SYS.quirks.wobbleDrop, tone: 'warn' })
    }
    dashT = k.carrying ? SPRINT.carryDur : SPRINT.dur
    stumbleT = k.carrying ? SPRINT.carryDur + SPRINT.stumbleDur : 0
    cdT = SPRINT.cooldown
    sprintState.dashing = true
    ctx.fx.burst('dust', k.pos, 5)
    events.emit('sprint', { carrying: !!k.carrying })
  }
  const trigger = input.trigger.bind(input)
  input.trigger = (id) => {
    if (id === 'action') {
      const now = performance.now()
      if (now - lastTap < SPRINT.tapMs && !ctx.currentInteraction && k.running && sprintOk()) { startSprint(); lastTap = -1e9 } else lastTap = now
    }
    trigger(id)
  }
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space' && e.shiftKey && !e.repeat && !ctx.currentInteraction && sprintOk()) startSprint()
  })

  const throwBerry = () => {
    const dir = new THREE.Vector3(-Math.sin(k.facing), 0, -Math.cos(k.facing))
    const at = k.pos.clone().addScaledVector(dir, 6)
    let nd = MOVE.berryThrowRange
    for (const b of Object.values(BIOME_LAYOUT)) {
      const d = Math.hypot(b.nest.x - at.x, b.nest.z - at.z)
      if (d < nd) { nd = d; at.set(b.nest.x, 0, b.nest.z) }
    }
    ctx.state.berries--
    ctx.save()
    const mesh = new THREE.Mesh(berryGeo, flat('#ff3d6e'))
    mesh.position.set(k.pos.x, 1.3, k.pos.z)
    ctx.scene.add(mesh)
    berries.push({ mesh, from: mesh.position.clone(), to: at, t: 0 })
    rig.emote('whistle')
  }

  const respawn = () => {
    respawning = false
    const f = BIOME_LAYOUT[caughtIn].fork
    k.pos.set(f.x, 0, f.z)
    vx = vz = 0
    input.reset()
    ctx.fx.burst('dust', k.pos, 6)
    events.emit('player:respawn', { at: to2(k.pos), biome: caughtIn })
  }

  const update = (dt: number) => {
    // ---- timers
    k.grace = Math.max(0, k.grace - dt)
    const wasStunned = k.stunned > 0
    k.stunned = Math.max(0, k.stunned - dt)
    if (respawning && k.stunned <= RESPAWN_AT) respawn()
    const free = k.stunned <= 0
    cdT = Math.max(0, cdT - dt)
    sprintState.cooldown01 = cdT / SPRINT.cooldown
    if (dashT > 0 && (dashT -= dt) <= 0) sprintState.dashing = false
    const dashing = dashT > 0

    // ---- carried egg mesh
    if (k.carrying && carriedId !== k.carrying.id) {
      const mesh = eggs.meshOf(k.carrying.id)
      if (mesh) { rig.setCarried(mesh); carriedId = k.carrying.id }
    }

    // ---- berry
    if (input.consume('berry') && free && ctx.state.berries > 0 && !trialState.on) throwBerry() // trials: fixed loadout

    // ---- movement
    const mag = free ? input.move.mag : 0
    // hysteresis around RUN_THRESHOLD so a thumb hovering there does not flicker walk/run
    if (mag >= RUN_THRESHOLD + 0.02) runMode = true
    else if (mag < RUN_THRESHOLD - 0.05) runMode = false
    if (dashing && free) runMode = true
    if (stumbleT > 0) stumbleT -= dt
    const stumbling = !dashing && stumbleT > 0
    let target = runMode ? MOVE.run * (1 + SNEAKERS_PER_LEVEL * (trialState.on ? 0 : ctx.state.upgrades.sneakers)) * (dashing ? SPRINT.speed : stumbling ? SPRINT.stumbleSpeed : 1) : MOVE.walk * Math.min(1, mag / RUN_THRESHOLD)
    if (!trialState.on) target *= buddyPerk(buddyBiome(ctx.state)).speed
    const heavy = k.carrying?.quirk === 'heavy'
    if (k.carrying) target *= (chasers.size ? CHASED_CARRY : MOVE.carryFactor) * (heavy ? QUIRK.heavy.carry / MOVE.carryFactor : 1)
    const tx = mag > 0 ? (input.move.x / mag) * target : 0
    const tz = mag > 0 ? (input.move.z / mag) * target : 0
    const dx = tx - vx
    const dz = tz - vz
    const dl = Math.hypot(dx, dz)
    const step = (free ? MOVE.accel : MOVE.accel * 0.6) * dt
    if (dl <= step) { vx = tx; vz = tz } else { vx += (dx / dl) * step; vz += (dz / dl) * step }

    const before = { x: k.pos.x, z: k.pos.z }
    const np = moveWithin(before, vx * dt, vz * dt, ctx.access('player'))
    k.pos.x = np.x
    k.pos.z = np.z
    const moved = Math.hypot(np.x - before.x, np.z - before.z) / Math.max(dt, 1e-4)
    k.speed = moved
    k.running = free && runMode && moved > 3
    if (moved < Math.hypot(vx, vz) * 0.5) { vx *= 0.5; vz *= 0.5 } // pressed into a wall

    // snappy turn toward travel direction (three.js yaw: forward = -z)
    if (mag > 0 && free) {
      const want = Math.atan2(-tx, -tz)
      let d = (want - k.facing) % TAU
      if (d > Math.PI) d -= TAU
      else if (d < -Math.PI) d += TAU
      k.facing += d * (1 - Math.exp(-dt * 20))
    }
    k.object.rotation.y = k.facing

    // ---- hiding
    const hidden = inHidingCover(k.pos.x, k.pos.z) && !k.running
    if (hidden !== k.hidden) {
      k.hidden = hidden
      events.emit('player:hidden', { hidden })
    }

    // ---- biome
    const b = keeperBiomeAt(k.pos.x, k.pos.z)
    if (b !== lastBiome) {
      lastBiome = b
      events.emit('player:enterBiome', { biome: b })
    }

    // ---- feel: squash on start / stop, run bob, carry wobble, dizzy sway
    const acc = (k.speed - prevSpeed) / Math.max(dt, 1e-4) / MOVE.accel
    prevSpeed = k.speed
    squash += (Math.min(1, Math.abs(acc)) - squash) * (1 - Math.exp(-dt * 16))
    const sp = Math.min(1, k.speed / MOVE.run)
    const bob = Math.sin(ctx.time * (k.running ? 17 : 12)) * 0.035 * sp
    let sy = 1 - squash * 0.14 + bob * (heavy ? 1.8 : 1) - (heavy ? 0.03 * sp : 0)
    if (crouchT > 0) { crouchT -= dt; sy *= 1 - 0.12 * Math.sin(Math.PI * (1 - Math.max(0, crouchT) / 0.12)) } // grab crouch to 0.88
    const sxz = 1 + squash * 0.1 - bob * 0.6
    body.scale.set(sxz, sy, sxz)
    body.rotation.z = k.carrying ? Math.sin(ctx.time * (heavy ? 7 : 9)) * (heavy ? 0.13 : 0.07) * sp : 0
    body.rotation.x = -sp * 0.1 // lean into the run
    if (!free) body.rotation.z += Math.sin(ctx.time * 11) * 0.12
    if (wasStunned && free) body.rotation.z = 0

    if (k.running) {
      dustT -= dt
      if (dustT <= 0) { dustT = dashing ? 0.05 : 0.13; ctx.fx.burst('dust', k.pos, dashing ? 2 : 1) }
    }

    // ---- camera + speed lines: carrying pulls the camera back so the guardian stays in view; a chase tightens the lens
    if (k.carrying) ctx.cam.dolly(-0.08)
    if (chasers.size) {
      let md = Infinity
      for (const id of chasers) {
        const gv = guardianOf(guardianBiome.get(id)!)
        if (gv) md = Math.min(md, Math.hypot(gv.pos.x - k.pos.x, gv.pos.z - k.pos.z))
      }
      if (md < Infinity) {
        ctx.cam.fovHold(CHASE_FOV * (1 - Math.min(1, md / 10)))
        if (md < CHASE_NEAR) ctx.cam.shake(0.1)
      }
    }
    if ((dashing || chasers.size) && k.speed > 4 && !ctx.state.settings.reduceMotion) {
      const l = Math.hypot(vx, vz) || 1
      juice.streaks(k.pos.x, k.pos.z, vx / l, vz / l, (k.speed - 4) * (dashing ? 9 : 4), dt)
    }
    juice.update(dt)

    // ---- berries in flight
    for (let i = berries.length - 1; i >= 0; i--) {
      const br = berries[i]
      br.t += dt / 0.6
      const u = Math.min(1, br.t)
      br.mesh.position.set(br.from.x + (br.to.x - br.from.x) * u, br.from.y * (1 - u) + 4 * u * (1 - u) * 2.2, br.from.z + (br.to.z - br.from.z) * u)
      if (u >= 1) {
        berries.splice(i, 1)
        br.mesh.removeFromParent()
        ctx.fx.burst('splash', br.to, 5)
        events.emit('berry:throw', { at: to2(br.to) })
      }
    }

    posts.update()
    buddy.update(dt)
    rig.update(dt, { speed: k.speed, running: k.running, carrying: !!k.carrying, stunned: !free, hidden: k.hidden })
  }

  return { update }
}

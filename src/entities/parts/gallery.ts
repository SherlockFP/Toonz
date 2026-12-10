// Dev-only helper for screenshot galleries (used through scripts/shot.mjs --eval). Not imported by the game.
import * as THREE from 'three'
import { CREATURES, GUARDIANS } from '../../data/creatures'
import type { MutationId, EggData } from '../../data/types'
import { buildCreature, type CreatureRig, type Mood } from '../creatureModel'
import { buildKeeper, KEEPER_STYLES, type KeeperRig } from '../keeperModel'
import { buildEgg } from '../eggModel'

interface Ctxish { scene: THREE.Scene; camera: THREE.PerspectiveCamera; fx?: { burst(k: never, p: THREE.Vector3, n?: number): void; update(dt: number): void } }

const added: THREE.Object3D[] = []
const ticks: Array<(dt: number) => void> = []
let looping = false

function loop() {
  if (looping) return
  looping = true
  let last = performance.now()
  const f = () => {
    const now = performance.now()
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    for (const t of ticks) t(dt)
    requestAnimationFrame(f)
  }
  requestAnimationFrame(f)
}

export function clear() {
  for (const o of added) o.removeFromParent()
  added.length = 0
  ticks.length = 0
}

/** Freeze the game camera and aim it at a point. */
export function frame(ctx: Ctxish, at: [number, number, number], dist: number, pitchDeg = 20, fov = 32, yawDeg = 0) {
  const cam = ctx.camera as THREE.PerspectiveCamera & { _lk?: (x: number, y: number, z: number) => void }
  if (!cam._lk) {
    cam._lk = cam.lookAt.bind(cam) as never
    cam.lookAt = (() => {}) as never
    cam.position.copy = function (this: THREE.Vector3) { return this } as never
    cam.position.addScaledVector = function (this: THREE.Vector3) { return this } as never
  }
  cam.fov = fov
  cam.updateProjectionMatrix()
  const p = THREE.MathUtils.degToRad(pitchDeg)
  const y = THREE.MathUtils.degToRad(yawDeg)
  cam.position.set(at[0] + Math.sin(y) * Math.cos(p) * dist, at[1] + Math.sin(p) * dist, at[2] + Math.cos(y) * Math.cos(p) * dist)
  cam._lk!(at[0], at[1], at[2])
}

export function showCreatures(ctx: Ctxish, kind: 'creatures' | 'guardians', mutation: MutationId = 'plain', mood: Mood = 'idle', speed = 0, cols = 6, spacing = 3.2, origin: [number, number] = [0, 10]) {
  clear()
  const list = kind === 'creatures' ? CREATURES : GUARDIANS
  list.forEach((d, i) => {
    const rig: CreatureRig = buildCreature(d.look, { mutation, outline: true })
    const gs = kind === 'guardians' ? 2.6 : 1
    const col = i % cols
    const row = Math.floor(i / cols)
    rig.root.position.set(origin[0] + (col - (cols - 1) / 2) * spacing * gs, 0, origin[1] - row * spacing * gs * 1.5)
    rig.root.rotation.y = Math.PI + 0.5
    rig.setMood(mood)
    ctx.scene.add(rig.root)
    added.push(rig.root)
    ticks.push((dt) => rig.update(dt, speed))
    ;(window as unknown as Record<string, unknown>)['rig_' + d.id] = rig
  })
  loop()
}

export function showKeepers(ctx: Ctxish, speed = 0, opts: Partial<{ running: boolean; carrying: boolean; stunned: boolean; hidden: boolean }> = {}, origin: [number, number] = [0, 10]) {
  clear()
  const ids = ['player', 'tansy', 'bram', 'nell'] as const
  ids.forEach((id, i) => {
    const rig: KeeperRig = buildKeeper(KEEPER_STYLES[id])
    rig.root.position.set(origin[0] + (i - 1.5) * 2.4, 0, origin[1])
    rig.root.rotation.y = Math.PI + 0.5
    if (opts.carrying) {
      const egg = buildEgg({ id: 'e', creatureId: 'buttonback', biome: 'meadow', rarity: 'common', mutation: 'plain' }, 1)
      rig.setCarried(egg)
    }
    ctx.scene.add(rig.root)
    added.push(rig.root)
    ticks.push((dt) => rig.update(dt, { speed, running: !!opts.running, carrying: !!opts.carrying, stunned: !!opts.stunned, hidden: !!opts.hidden }))
    ;(window as unknown as Record<string, unknown>)['keeper_' + id] = rig
  })
  loop()
}

export function showEggs(ctx: Ctxish, scale = 1.6, origin: [number, number] = [0, 10]) {
  clear()
  const muts: MutationId[] = ['plain', 'dewy', 'mossy', 'starry', 'golden']
  CREATURES.forEach((d, i) => {
    muts.forEach((m, j) => {
      const egg: EggData = { id: `e${i}${j}`, creatureId: d.id, biome: d.biome, rarity: d.rarity, mutation: m }
      const g = buildEgg(egg, scale)
      g.position.set(origin[0] + (j - 2) * 1.2, 0, origin[1] - i * 1.2 + 6)
      ctx.scene.add(g)
      added.push(g)
    })
  })
}

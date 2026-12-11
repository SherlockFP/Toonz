// Buddy: the pen creature that trails the player on runs, plus the small perk its biome grants.
import * as THREE from 'three'
import { CREATURE_BY_ID } from '../data/creatures'
import { SYS } from '../data/text'
import { BIOMES, type BiomeId } from '../data/types'
import type { Ctx } from '../game/context'
import { moveWithin } from '../game/layout'
import type { GameState } from '../game/state'
import { guardianOf, yawOf } from './aiCore'
import { buildCreature, type CreatureRig } from './creatureModel'

export interface BuddyPerk { speed: number; noticeRate: number; coneReach: number; hiddenSeeRange: number | null }
const NONE: BuddyPerk = { speed: 1, noticeRate: 1, coneReach: 1, hiddenSeeRange: null }
const PERKS: Partial<Record<BiomeId, Partial<BuddyPerk>>> = {
  meadow: { speed: 1.04 }, // +4% move speed
  marsh: { noticeRate: 0.85 }, // guardians notice 15% slower
  woods: { coneReach: 2, hiddenSeeRange: 1.5 }, // cones show from twice as far; hidden stays hidden up to 1.5 m (default 2.5)
}
export const buddyPerk = (biome: BiomeId | null | undefined): BuddyPerk => ({ ...NONE, ...(biome ? PERKS[biome] : undefined) })

/** Biome of the current buddy, or null when none is set / it left the pens. */
export function buddyBiome(state: Pick<GameState, 'buddy' | 'pens'>): BiomeId | null {
  const c = state.pens.find((p) => p.uid === state.buddy)
  return c ? CREATURE_BY_ID[c.defId]?.biome ?? null : null
}

let onSave: ((guardian: string) => void) | null = null
/** The buddy's perk just changed the outcome against this guardian: say so, once per run (guardian.ts calls it). */
export const buddySave = (guardian: string): void => onSave?.(guardian)

const FOLLOW = 1.6
const SCALE = 0.85

export function createBuddy(ctx: Ctx) {
  const { events } = ctx
  const k = ctx.player
  const holder = new THREE.Group()
  holder.visible = false
  ctx.scene.add(holder)
  let rig: CreatureRig | null = null
  let uid: string | null = null
  const pos = new THREE.Vector3()
  let facing = 0
  let speed = 0
  let happy = 0
  let shock = 0
  let mood = ''

  const snap = () => { pos.set(k.pos.x + Math.sin(k.facing) * FOLLOW, 0, k.pos.z + Math.cos(k.facing) * FOLLOW) }
  const rebuild = () => {
    if (rig) { holder.remove(rig.root); rig.dispose(); rig = null }
    uid = ctx.state.buddy
    const c = ctx.state.pens.find((p) => p.uid === uid)
    const def = c && CREATURE_BY_ID[c.defId]
    holder.visible = !!def
    if (!c || !def) return
    rig = buildCreature(def.look, { mutation: c.mutation, outline: true })
    rig.root.scale.multiplyScalar(SCALE)
    holder.add(rig.root)
    snap()
  }

  events.on('player:respawn', snap)
  events.on('egg:bank', (e) => {
    if (e.who !== 'player' || !rig) return
    happy = 1.2
    ctx.fx.burst('hearts', pos.clone().setY(1), 4)
  })
  let saved = false // once per run: a bank or a catch ends it
  events.on('guardian:catch', (e) => { if (e.target === 'player') { shock = 0.7; saved = false } })
  events.on('egg:bank', (e) => { if (e.who === 'player') saved = false })
  onSave = (guardian) => {
    const c = ctx.state.pens.find((p) => p.uid === uid)
    const def = c && CREATURE_BY_ID[c.defId]
    const lines = def && SYS.heist.buddy[def.biome]
    if (saved || !rig || !c || !lines) return
    saved = true
    events.emit('toast', { text: ctx.rng.pick(lines)(c.nick ?? def.name, guardian), tone: 'good' })
    ctx.fx.burst('sparkle', pos.clone().setY(1), 6)
    happy = 1.2
  }

  const spotted = () => BIOMES.some((b) => {
    const g = guardianOf(b)
    return !!g && g.target === 'player' && (g.state === 'notice' || g.state === 'chase')
  })

  const update = (dt: number) => {
    if (ctx.state.buddy !== uid || (uid && !rig)) rebuild()
    if (!rig) return
    const dx = k.pos.x - pos.x
    const dz = k.pos.z - pos.z
    const d = Math.hypot(dx, dz)
    if (d > 9) snap()
    else if (d > FOLLOW) {
      // soft lag: close the gap, never faster than a hair over the player's run
      const v = Math.min(8, (d - FOLLOW) * 3 + k.speed * 0.9)
      const np = moveWithin(pos, (dx / d) * v * dt, (dz / d) * v * dt, ctx.access('player'), 0.3)
      speed = Math.hypot(np.x - pos.x, np.z - pos.z) / Math.max(dt, 1e-4)
      pos.x = np.x
      pos.z = np.z
    } else speed = 0
    const want = d > 0.3 ? yawOf(dx, dz) : facing
    let a = (want - facing) % (Math.PI * 2)
    if (a > Math.PI) a -= Math.PI * 2
    else if (a < -Math.PI) a += Math.PI * 2
    facing += a * (1 - Math.exp(-dt * 8))

    happy = Math.max(0, happy - dt)
    shock = Math.max(0, shock - dt)
    const hide = spotted() && shock <= 0
    const m = hide ? 'sleep' : shock > 0 ? 'alert' : happy > 0 ? 'happy' : 'idle'
    if (m !== mood) { mood = m; rig.setMood(m) }
    rig.update(dt, hide ? 0 : speed)

    const hop = happy > 0 ? Math.abs(Math.sin(happy * 9)) * 0.35 : shock > 0 ? Math.sin((shock / 0.7) * Math.PI) * 0.3 : 0
    holder.position.set(pos.x, hop, pos.z)
    holder.rotation.y = facing
    holder.scale.y = hide ? 0.8 : 1
  }
  return { update }
}

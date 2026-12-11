// Five plaza villagers: reuse the keeper rig, play one idle tell each, and answer the Talk action with a short bark.
import * as THREE from 'three'
import { CREATURE_BY_ID } from '../data/creatures'
import { LANG, SYS } from '../data/text'
import { WREN_FERRY as WREN_EN } from '../data/text.en'
import { WREN_FERRY as WREN_TR } from '../data/text.tr'
import type { ProjectId } from '../data/types'
import type { Ctx, FxKind, System } from '../game/context'
import { VILLAGE_PROPS } from '../world/structures'
import { YARDS } from '../game/layout'
import { turnToward, yawOf } from './aiCore'
import { buildKeeper, VILLAGER_STYLES, type KeeperRig, type KeeperTell } from './keeperModel'

const TALK_RANGE = 2.2
const SHOW_RANGE = 55 // beyond this the rig is hidden and not animated (keeps draw calls down)
const FACE_HOLD = 4 // seconds the villager keeps looking at you after talking
const PRISM_LOOK = 8 // seconds the plaza stares at the yard after a prism hatch
const MOVE_AWAY = 30 // a villager with a new spot moves there only while you are this far off
const WREN = LANG === 'tr' ? WREN_TR : WREN_EN

interface Def {
  id: keyof typeof VILLAGER_STYLES
  x: number; z: number
  /** where they look when idle (yaw, 0 = north) */
  yaw: number
  /** y of the rig root (sitting on a bench) */
  y?: number
  tell: KeeperTell
  project: ProjectId
  /** tell particles: kind, seconds between puffs, offset from the root along the facing */
  fx?: { kind: FxKind; every: number; fwd: number; up: number; n: number }
  /** where they stand once their project's payoff scene has played (counters.wrenBell) */
  spot?: { x: number; z: number; yaw: number }
}

const { bench, bellPost, crate, table } = VILLAGE_PROPS
const DEFS: Def[] = [
  { id: 'hollis', x: bench.x, z: bench.z - 0.05, yaw: yawOf(-bench.x, -bench.z), y: 0.5, tell: 'whittle', project: 'porchSwing', fx: { kind: 'dust', every: 1.7, fwd: 0.55, up: 0.6, n: 2 } },
  { id: 'wren', x: 15.5, z: -8.2, yaw: yawOf(4.5, -5.8), tell: 'sky', project: 'boardwalk', spot: { x: 26.5, z: -13.2, yaw: yawOf(10.5, -7.8) } },
  { id: 'pim', x: bellPost.x, z: bellPost.z + 0.95, yaw: 0, tell: 'polish', project: 'bigBell', fx: { kind: 'sparkle', every: 2.6, fwd: 0.5, up: 1.0, n: 2 } },
  { id: 'dottie', x: table.x, z: table.z + 0.75, yaw: 0, tell: 'knead', project: 'lanterns', fx: { kind: 'dust', every: 2.2, fwd: 0.5, up: 0.85, n: 3 } },
  { id: 'marlow', x: crate.x, z: crate.z + 0.95, yaw: 0, tell: 'rummage', project: 'hedgeGap' },
]

interface V { def: Def; home: Def; rig: KeeperRig; root: THREE.Group; yaw: number; faceT: number; fxT: number; last: string }

export function createVillagers(ctx: Ctx): System {
  const { events, rng, state } = ctx
  // a new season unfunds the boardwalk: she goes back to the plaza until it is mended again
  const rung = () => !!state.counters.wrenBell && state.projects.includes('boardwalk')
  const vs: V[] = DEFS.map((d) => {
    const def = { ...d, ...(d.spot && rung() ? d.spot : {}) }
    const rig = buildKeeper(VILLAGER_STYLES[def.id])
    const root = new THREE.Group()
    root.position.set(def.x, def.y ?? 0, def.z)
    root.rotation.y = def.yaw
    root.add(rig.root)
    ctx.scene.add(root)
    rig.setTell(def.tell)
    return { def, home: d, rig, root, yaw: def.yaw, faceT: 0, fxT: rng.range(0, def.fx?.every ?? 1), last: '' }
  })

  // the player's last hatch, for the barks
  let hatch: { rare: boolean; name: string; at: number } | null = null
  // a prism hatch: everyone turns to the yard, and the next villager you talk to mentions it (once)
  let prism: { name: string; at: number } | null = null
  let prismToTell = false
  events.on('hatch', ({ creature }) => {
    const d = CREATURE_BY_ID[creature.defId]
    hatch = { rare: d?.rarity === 'rare' || d?.rarity === 'epic' || creature.mutation === 'golden' || creature.mutation === 'starry' || creature.mutation === 'prism', name: d?.name ?? '', at: ctx.time }
    if (creature.mutation === 'prism') { prism = { name: creature.nick ?? d?.name ?? '', at: ctx.time }; prismToTell = true }
  })
  const yard = YARDS.player.rect

  const bark = (v: V): string => {
    // the boardwalk's payoff: the first talk after funding, Wren rings the ferry bell; then she keeps a spot at the water
    if (v.def.id === 'wren' && state.projects.includes('boardwalk') && !rung()) {
      state.counters.wrenBell = 1
      v.rig.emote('happy')
      ctx.fx.burst('sparkle', new THREE.Vector3(v.def.x, 2.2, v.def.z), 8)
      return (v.last = WREN.bell)
    }
    if (prismToTell && prism) {
      prismToTell = false
      return (v.last = rng.pick(SYS.prismVillage[v.def.id]).replace('{c}', prism.name))
    }
    const b = SYS.villagers[v.def.id]
    const pool = [...(v.def.id === 'wren' && rung() ? WREN.river : b.phase[ctx.day.phase])]
    if (hatch && ctx.time - hatch.at < 240) pool.push(...(hatch.rare ? b.hatch.rare : b.hatch.plain).map((l) => l.replace('{c}', hatch!.name)))
    pool.push(...(state.projects.includes(v.def.project) ? b.project.done : b.project.open))
    const fresh = pool.filter((l) => l !== v.last)
    return (v.last = rng.pick(fresh.length ? fresh : pool))
  }

  ctx.addInteraction((p) => {
    if (p.stunned > 0 || ctx.modal) return null
    let best: V | null = null
    let bd = TALK_RANGE
    for (const v of vs) {
      const d = Math.hypot(v.def.x - p.pos.x, v.def.z - p.pos.z)
      if (d <= bd) { bd = d; best = v }
    }
    const v = best
    if (!v) return null
    return {
      label: 'Talk', priority: 4, dist: bd,
      run: () => {
        v.faceT = FACE_HOLD
        v.rig.emote('wave')
        const p = v.rig.root.getWorldPosition(new THREE.Vector3())
        const line = bark(v)
        events.emit('villager:talk', { id: v.def.id, line, at: { x: p.x, z: p.z }, bell: line === WREN.bell })
      },
    }
  })

  return {
    update(dt) {
      const p = ctx.player.pos
      for (const v of vs) {
        const sp = v.def.spot && (rung() ? v.def.spot : v.home)
        if (sp && v.def.x !== sp.x && Math.hypot(v.def.x - p.x, v.def.z - p.z) > MOVE_AWAY) {
          Object.assign(v.def, sp)
          v.root.position.set(sp.x, v.def.y ?? 0, sp.z)
          v.yaw = sp.yaw
        }
        const near = Math.hypot(v.def.x - p.x, v.def.z - p.z) < SHOW_RANGE
        v.root.visible = near
        if (!near) continue
        v.faceT = Math.max(0, v.faceT - dt)
        const want = v.faceT > 0 ? yawOf(p.x - v.def.x, p.z - v.def.z) : prism && ctx.time - prism.at < PRISM_LOOK ? yawOf(yard.x - v.def.x, yard.z - v.def.z) : v.def.yaw
        v.yaw = turnToward(v.yaw, want, 4 * dt)
        v.root.rotation.y = v.yaw
        v.rig.update(dt, { speed: 0, running: false, carrying: false, stunned: false, hidden: false })
        const f = v.def.fx
        if (f && v.faceT <= 0 && (v.fxT -= dt) <= 0) {
          v.fxT = f.every * rng.range(0.8, 1.25)
          ctx.fx.burst(f.kind, new THREE.Vector3(v.def.x - Math.sin(v.yaw) * f.fwd, (v.def.y ?? 0) + f.up, v.def.z - Math.cos(v.yaw) * f.fwd), f.n)
        }
      }
    },
  }
}

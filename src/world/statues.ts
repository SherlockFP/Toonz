// Migration rank flex: the keeper's laurel (rank = state.season) and up to 5 plaza statues of each season's top earner.
// Statue data lives in state.counters as numbers: 'statue:<season>' = CREATURES index, 'statuem:<season>' = MUTATIONS index.
import * as THREE from 'three'
import { CREATURES } from '../data/creatures'
import { SYS } from '../data/text'
import { MUTATIONS, type CreatureInstance } from '../data/types'
import { MUTATION_DEFS } from '../data/creatures'
import type { Ctx, System } from '../game/context'
import type { GameState } from '../game/state'
import { buildCreature } from '../entities/creatureModel'
import { gradientMap } from '../render/toon'

const MAX_STATUES = 5
// ring spots clear of the three roads, the yard entrances and the villagers' props
const SPOTS: [number, number][] = [[10.5, 5.2], [-5.5, 6.5], [5.5, 7], [-8.5, 0.5], [13.5, -3]]
const PLINTH_H = 0.5

const income = (c: CreatureInstance): number => (CREATURES.find((d) => d.id === c.defId)?.income ?? 0) * (MUTATION_DEFS[c.mutation]?.mult ?? 1)
/** the pen creature that earns the most right now (what a Migration would freeze) */
export function topPen(s: GameState): CreatureInstance | null {
  let best: CreatureInstance | null = null
  for (const c of s.pens) if (!best || income(c) > income(best)) best = c
  return best
}

const plaqueTex = new Map<number, THREE.CanvasTexture>()
function plaque(season: number): THREE.CanvasTexture {
  let t = plaqueTex.get(season)
  if (t) return t
  const c = document.createElement('canvas')
  c.width = 128; c.height = 64
  const g = c.getContext('2d')!
  g.fillStyle = '#5a3d1e'; g.fillRect(0, 0, 128, 64)
  g.strokeStyle = '#ffcf2e'; g.lineWidth = 4; g.strokeRect(4, 4, 120, 56)
  g.fillStyle = '#ffe27a'; g.font = 'bold 38px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'
  g.fillText(SYS.rank.plaque(season), 64, 34, 110)
  t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  plaqueTex.set(season, t)
  return t
}

export function createStatues(ctx: Ctx): System {
  const { state } = ctx
  const stone = new THREE.MeshToonMaterial({ color: '#c4bdb0', gradientMap: gradientMap() })
  const gold = new THREE.MeshToonMaterial({ color: '#f0b82a', gradientMap: gradientMap() })
  const group = new THREE.Group()
  group.name = 'statues'
  ctx.scene.add(group)

  let rigs: { dispose(): void }[] = []
  let sig = ''
  const rebuild = () => {
    for (const r of rigs) r.dispose()
    rigs = []
    group.clear()
    let n = 0
    for (let season = Math.max(1, state.season - MAX_STATUES + 1); season <= state.season; season++) {
      const ci = state.counters[`statue:${season}`]
      const def = ci === undefined ? undefined : CREATURES[ci]
      if (!def) continue
      const mut = MUTATIONS[state.counters[`statuem:${season}`] ?? 0] ?? 'plain'
      const [x, z] = SPOTS[n++]
      const g = new THREE.Group()
      g.position.set(x, 0, z)
      g.rotation.y = Math.atan2(-x, -z) // face the plaza centre (yaw 0 = north / -z)
      const mat = mut === 'golden' ? gold : stone
      const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.9, PLINTH_H, 8), stone)
      plinth.position.y = PLINTH_H / 2
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.78, 0.78, 0.07, 8), gold)
      band.position.y = PLINTH_H - 0.1
      const sign = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.3, 0.05), new THREE.MeshBasicMaterial({ map: plaque(season) }))
      sign.position.set(0, 0.25, -0.86)
      sign.rotation.set(0.35, Math.PI, 0)
      g.add(plinth, band, sign)
      const rig = buildCreature(def.look, { mutation: mut, outline: true, shadow: false, seed: season })
      rig.root.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) (o as THREE.Mesh).material = mat })
      rig.root.position.y = PLINTH_H
      rig.root.scale.multiplyScalar(Math.min(1, 1.7 / Math.max(0.1, rig.height)))
      rig.update(0.016, 0)
      g.add(rig.root)
      group.add(g)
      rigs.push({ dispose: () => { rig.dispose(); plinth.geometry.dispose(); band.geometry.dispose(); sign.geometry.dispose(); (sign.material as THREE.Material).dispose() } })
    }
  }

  // the player's rig is rebuilt by the wardrobe, so re-find it and re-apply the laurel when the season or rig changes
  let rankRig: { setRank(n: number): void } | null = null
  let rankSeason = -1
  const findRig = (): { setRank(n: number): void } | null => {
    let r: { setRank(n: number): void } | null = null
    ctx.player.object.traverse((o) => { if (!r && o.userData.keeperRig) r = o.userData.keeperRig })
    return r
  }

  // every second remember the top pen creature: the Migration resets pens before anyone can look
  let snap: { ci: number; mi: number } | null = null
  const remember = () => {
    const c = topPen(state)
    if (c) snap = { ci: CREATURES.findIndex((d) => d.id === c.defId), mi: Math.max(0, MUTATIONS.indexOf(c.mutation)) }
  }
  remember()
  ctx.events.on('migrate', ({ season }) => {
    if (snap && snap.ci >= 0 && state.counters[`statue:${season}`] === undefined) {
      state.counters[`statue:${season}`] = snap.ci
      state.counters[`statuem:${season}`] = snap.mi
      ctx.save()
    }
    snap = null
  })

  let acc = 0
  return {
    update(dt) {
      acc += dt
      if (acc < 0.5 && sig) return
      acc = 0
      remember()
      const s = `${state.season}|${Object.keys(state.counters).filter((k) => k.startsWith('statue')).map((k) => `${k}=${state.counters[k]}`).join(',')}`
      if (s !== sig) { sig = s; rebuild() }
      const r = findRig()
      if (r && (r !== rankRig || rankSeason !== state.season)) { rankRig = r; rankSeason = state.season; r.setRank(state.season) }
    },
  }
}

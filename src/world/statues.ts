// Migration rank flex: the keeper's laurel (rank = state.season) and up to 5 plaza statues of each season's top earner.
// Statue data lives in state.counters as numbers: 'statue:<season>' = CREATURES index, 'statuem:<season>' = STATUE_MUTATIONS index.
import * as THREE from 'three'
import { CREATURES } from '../data/creatures'
import { SYS } from '../data/text'
import { MUTATIONS, type CreatureInstance, type MutationId } from '../data/types'
import { MUTATION_DEFS } from '../data/creatures'
import type { Ctx, System } from '../game/context'
import type { GameState } from '../game/state'
import { buildCreature } from '../entities/creatureModel'
import { gradientMap } from '../render/toon'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

const MAX_STATUES = 5
// ring spots clear of the three roads, the yard entrances and the villagers' props
const SPOTS: [number, number][] = [[10.5, 5.2], [-5.5, 6.5], [5.5, 7], [-8.5, 0.5], [13.5, -3]]
const PLINTH_H = 0.5
/** saved statue mutation indices; prism is appended so indices from older saves keep their meaning */
export const STATUE_MUTATIONS: readonly MutationId[] = [...MUTATIONS, 'prism']

const income = (c: CreatureInstance): number => (CREATURES.find((d) => d.id === c.defId)?.income ?? 0) * (MUTATION_DEFS[c.mutation]?.mult ?? 1)
/** the pen creature that earns the most right now (what a Migration would freeze) */
export function topPen(s: GameState): CreatureInstance | null {
  let best: CreatureInstance | null = null
  for (const c of s.pens) if (!best || income(c) > income(best)) best = c
  return best
}

/** bake a posed skinned mesh into static world-space position + normal.
 * shortcut: uses only the first skin index (buildCreature binds every vertex fully to one bone); blend weights if that changes */
function bakeSkinned(sk: THREE.SkinnedMesh): THREE.BufferGeometry {
  const src = sk.geometry.index ? sk.geometry.toNonIndexed() : sk.geometry
  const { bones, boneInverses } = sk.skeleton
  const mats = bones.map((b, i) => new THREE.Matrix4().multiplyMatrices(sk.matrixWorld, sk.bindMatrixInverse).multiply(b.matrixWorld).multiply(boneInverses[i]).multiply(sk.bindMatrix))
  const nmats = mats.map((m) => new THREE.Matrix3().getNormalMatrix(m))
  const pos = src.attributes.position, nor = src.attributes.normal, si = src.attributes.skinIndex
  const P = new Float32Array(pos.count * 3), N = new Float32Array(pos.count * 3)
  const v = new THREE.Vector3()
  for (let i = 0; i < pos.count; i++) {
    const b = si.getX(i)
    v.fromBufferAttribute(pos, i).applyMatrix4(mats[b]).toArray(P, i * 3)
    v.fromBufferAttribute(nor, i).applyMatrix3(nmats[b]).normalize().toArray(N, i * 3)
  }
  if (src !== sk.geometry) src.dispose()
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(P, 3))
  g.setAttribute('normal', new THREE.BufferAttribute(N, 3))
  return g
}

/** world-space copy of a plain mesh's geometry, position + normal (+ uv) only so the pieces merge */
function baked(m: THREE.Mesh, uv = false): THREE.BufferGeometry {
  const g = m.geometry.toNonIndexed().applyMatrix4(m.matrixWorld)
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && !(uv && k === 'uv')) g.deleteAttribute(k)
  return g
}

export function createStatues(ctx: Ctx): System {
  const { state } = ctx
  const stone = new THREE.MeshToonMaterial({ color: '#c4bdb0', gradientMap: gradientMap() })
  const gold = new THREE.MeshToonMaterial({ color: '#f0b82a', gradientMap: gradientMap() })
  // every plaque lives in one atlas row so all signs are a single mesh
  const atlas = document.createElement('canvas')
  atlas.width = 128; atlas.height = 64 * MAX_STATUES
  const atlasTex = new THREE.CanvasTexture(atlas)
  atlasTex.colorSpace = THREE.SRGBColorSpace
  const signMat = new THREE.MeshBasicMaterial({ map: atlasTex })
  const plaque = (row: number, season: number) => {
    const g = atlas.getContext('2d')!
    const y = row * 64
    g.fillStyle = '#5a3d1e'; g.fillRect(0, y, 128, 64)
    g.strokeStyle = '#ffcf2e'; g.lineWidth = 4; g.strokeRect(4, y + 4, 120, 56)
    g.fillStyle = '#ffe27a'; g.font = 'bold 38px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'
    g.fillText(SYS.rank.plaque(season), 64, y + 34, 110)
  }
  const group = new THREE.Group()
  group.name = 'statues'
  ctx.scene.add(group)

  // statues are static: plinths, bands, signs and the posed creatures bake into one mesh per material (stone, gold, signs)
  let rigs: { dispose(): void }[] = []
  let merged: THREE.Mesh[] = []
  let sig = ''
  const rebuild = () => {
    for (const r of rigs) r.dispose()
    for (const m of merged) m.geometry.dispose()
    rigs = []
    merged = []
    group.clear()
    const parts = { stone: [] as THREE.BufferGeometry[], gold: [] as THREE.BufferGeometry[], sign: [] as THREE.BufferGeometry[] }
    let n = 0
    for (let season = Math.max(1, state.season - MAX_STATUES + 1); season <= state.season; season++) {
      const ci = state.counters[`statue:${season}`]
      const def = ci === undefined ? undefined : CREATURES[ci]
      if (!def) continue
      const mut = STATUE_MUTATIONS[state.counters[`statuem:${season}`] ?? 0] ?? 'plain'
      const row = n
      const [x, z] = SPOTS[n++]
      const g = new THREE.Group()
      g.position.set(x, 0, z)
      g.rotation.y = Math.atan2(-x, -z) // face the plaza centre (yaw 0 = north / -z)
      const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.9, PLINTH_H, 8))
      plinth.position.y = PLINTH_H / 2
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.78, 0.78, 0.07, 8))
      band.position.y = PLINTH_H - 0.1
      const sign = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.3, 0.05))
      sign.position.set(0, 0.25, -0.86)
      sign.rotation.set(0.35, Math.PI, 0)
      g.add(plinth, band, sign)
      const rig = buildCreature(def.look, { mutation: mut, outline: true, shadow: false, seed: season })
      rig.root.position.y = PLINTH_H
      rig.root.scale.multiplyScalar(Math.min(1, 1.7 / Math.max(0.1, rig.height)))
      rig.update(0.016, 0)
      g.add(rig.root)
      group.add(g)
      g.updateMatrixWorld(true)
      parts.stone.push(baked(plinth))
      parts.gold.push(baked(band))
      const sg = baked(sign, true)
      const uv = sg.attributes.uv as THREE.BufferAttribute
      for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - (row + 1 - uv.getY(i)) / MAX_STATUES)
      parts.sign.push(sg)
      plaque(row, season)
      // the rig root stays for a golden/starry shimmer; its skinned body is baked and hidden
      rig.root.traverse((o) => {
        if (!(o as THREE.SkinnedMesh).isSkinnedMesh) return
        parts[mut === 'golden' ? 'gold' : 'stone'].push(bakeSkinned(o as THREE.SkinnedMesh))
        o.visible = false
      })
      for (const m of [plinth, band, sign]) { g.remove(m); m.geometry.dispose() }
      rigs.push(rig)
    }
    atlasTex.needsUpdate = true
    for (const [k, mat] of [['stone', stone], ['gold', gold], ['sign', signMat]] as const) {
      if (!parts[k].length) continue
      const m = new THREE.Mesh(mergeGeometries(parts[k], false)!, mat)
      parts[k].forEach((p) => p.dispose())
      group.add(m)
      merged.push(m)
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
    if (c) snap = { ci: CREATURES.findIndex((d) => d.id === c.defId), mi: Math.max(0, STATUE_MUTATIONS.indexOf(c.mutation)) }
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

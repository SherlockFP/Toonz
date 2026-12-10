// Lawn decorations in the player yard: placed items merge into one static mesh; windchime, banner and pond keep their own
// small meshes so they can move. 4 draw calls at most, however many items are placed.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { SYS } from '../data/text'
import type { Ctx } from '../game/context'
import { insideYard } from '../game/layout'
import { DECOR_BY_ID, DECOR_SLOTS, buyDecor, decorDefs, placeDecor, priceOf, removeDecor, syncDecor } from '../systems/decor'
import { mergeParts, type Part } from './yardProps'

const { BoxGeometry: Box, CylinderGeometry: Cyl, SphereGeometry: Sph, ConeGeometry: Cone, TorusGeometry: Tor, DodecahedronGeometry: Dod } = THREE
const WOOD = '#8a5a32'
const PI = Math.PI

/** blob-shadow radius per item (0 = none) */
export const DECOR_SHADOW: Record<string, number> = {
  flowerBed: 0.85, porchSwing: 0.9, scarecrow: 0.5, windchime: 0.35, banner: 0.8, birdBath: 0.6, toadstoolStool: 0.5, paintedSign: 0.8, lanternPost: 0.35, rockGarden: 0.8, cairn: 0.45,
}

/** static look of each item, local origin = ground centre, facing +z (towards the camera) */
function staticParts(id: string): Part[] {
  const P: Part[] = []
  const add = (geo: THREE.BufferGeometry, color: string, p: [number, number, number], s?: [number, number, number], r?: [number, number, number]) => P.push({ geo, color, p, s, r })
  switch (id) {
    case 'lanternPost':
      add(new Cyl(0.05, 0.07, 1.7, 6), '#5b3d2a', [0, 0.85, 0])
      add(new Box(0.5, 0.05, 0.05), '#5b3d2a', [0.2, 1.62, 0])
      add(new Box(0.26, 0.3, 0.26), '#ffd23f', [0.4, 1.4, 0])
      add(new Cone(0.22, 0.18, 4), '#ff5d73', [0.4, 1.64, 0], undefined, [0, PI / 4, 0])
      add(new Cyl(0.16, 0.2, 0.06, 8), '#7a4a2a', [0, 0.03, 0])
      break
    case 'flowerBed': {
      add(new Box(1.5, 0.22, 0.7), '#b9743c', [0, 0.11, 0])
      add(new Box(1.3, 0.24, 0.5), '#5b3d2a', [0, 0.12, 0])
      const heads = ['#ff5d9e', '#ffd23f', '#ffffff', '#b07bff', '#ff8a3d']
      for (let k = 0; k < 8; k++) {
        const x = -0.58 + k * 0.165
        const z = (k % 2 ? 0.1 : -0.1)
        const h = 0.28 + (k % 3) * 0.07
        add(new Cyl(0.018, 0.022, h, 4), '#3fae5a', [x, 0.2 + h / 2, z])
        add(new Sph(0.1, 6, 4), heads[k % heads.length], [x, 0.24 + h, z], [1, 0.75, 1])
      }
      break
    }
    case 'porchSwing':
      for (const x of [-0.7, 0.7]) add(new Cyl(0.06, 0.07, 1.7, 6), WOOD, [x, 0.85, 0])
      add(new Box(1.6, 0.07, 0.07), WOOD, [0, 1.68, 0])
      for (const x of [-0.5, 0.5]) add(new Cyl(0.012, 0.012, 1.0, 4), '#fff7e6', [x, 1.15, 0])
      add(new Box(1.2, 0.07, 0.45), '#d98a4e', [0, 0.62, 0])
      add(new Box(1.2, 0.4, 0.06), '#d98a4e', [0, 0.85, -0.2], undefined, [-0.2, 0, 0])
      break
    case 'rug':
      add(new Cyl(0.78, 0.78, 0.03, 20), '#e0563a', [0, 0.02, 0], [1.15, 1, 0.8])
      add(new Cyl(0.6, 0.6, 0.03, 20), '#ffd166', [0, 0.035, 0], [1.15, 1, 0.8])
      add(new Cyl(0.42, 0.42, 0.03, 20), '#4fb56a', [0, 0.05, 0], [1.15, 1, 0.8])
      add(new Cyl(0.22, 0.22, 0.03, 20), '#fff4dc', [0, 0.065, 0], [1.15, 1, 0.8])
      break
    case 'scarecrow':
      add(new Cyl(0.05, 0.06, 1.7, 6), WOOD, [0, 0.85, 0])
      add(new Box(1.2, 0.07, 0.07), WOOD, [0, 1.25, 0])
      add(new Box(0.4, 0.55, 0.22), '#4f7fd0', [0, 1.1, 0])
      add(new Box(0.16, 0.16, 0.02), '#ffd23f', [0.08, 1.05, 0.12])
      add(new Sph(0.2, 8, 6), '#f3d9a0', [0, 1.62, 0])
      add(new Cyl(0.3, 0.3, 0.03, 10), '#d9a441', [0, 1.78, 0])
      add(new Cone(0.17, 0.3, 8), '#d9a441', [0, 1.92, 0])
      for (const x of [-0.65, 0.65]) add(new Cone(0.07, 0.3, 5), '#e8c26a', [x, 1.1, 0], undefined, [PI, 0, 0])
      break
    case 'windchime':
      add(new Cyl(0.05, 0.07, 1.8, 6), WOOD, [0, 0.9, 0])
      add(new Box(0.9, 0.05, 0.05), WOOD, [0.45, 1.78, 0])
      break
    case 'miniPond':
      add(new Cyl(0.78, 0.82, 0.12, 14), '#bfa985', [0, 0.06, 0])
      add(new Cyl(0.66, 0.66, 0.05, 14), '#6cc8ff', [0, 0.12, 0])
      for (let k = 0; k < 9; k++) {
        const a = (k / 9) * PI * 2
        add(new Sph(0.15, 6, 4), k % 2 ? '#cfc7d8' : '#a89f94', [Math.cos(a) * 0.76, 0.1, Math.sin(a) * 0.76], [1, 0.7, 1])
      }
      add(new Cyl(0.16, 0.16, 0.02, 8), '#3fae5a', [0.25, 0.15, 0.1])
      add(new Sph(0.06, 6, 4), '#ff8fb8', [0.25, 0.18, 0.1])
      break
    case 'banner':
      for (const x of [-0.75, 0.75]) add(new Cyl(0.04, 0.05, 1.5, 6), WOOD, [x, 0.75, 0])
      break
    case 'birdBath':
      add(new Cyl(0.13, 0.22, 0.6, 8), '#cfc7d8', [0, 0.3, 0])
      add(new Cyl(0.5, 0.26, 0.2, 10), '#e6e0f0', [0, 0.68, 0])
      add(new Cyl(0.4, 0.4, 0.05, 10), '#6cc8ff', [0, 0.78, 0])
      add(new Sph(0.1, 7, 5), '#5b8def', [0.15, 0.9, 0.05], [1.2, 1, 1])
      add(new Sph(0.07, 7, 5), '#5b8def', [0.27, 0.99, 0.05])
      add(new Cone(0.03, 0.09, 4), '#ffd23f', [0.35, 0.98, 0.05], undefined, [0, 0, -PI / 2])
      break
    case 'toadstoolStool':
      add(new Cyl(0.18, 0.22, 0.34, 8), '#fff4dc', [0, 0.17, 0])
      add(new Sph(0.42, 10, 6, 0, PI * 2, 0, PI / 2), '#e0453a', [0, 0.32, 0], [1, 0.75, 1])
      for (const [x, z] of [[0.18, 0.2], [-0.2, 0.12], [0.02, -0.26], [0.28, -0.1]]) add(new Sph(0.06, 5, 4), '#ffffff', [x, 0.56, z], [1, 0.5, 1])
      break
    case 'paintedSign':
      for (const x of [-0.6, 0.6]) add(new Cyl(0.05, 0.06, 1.1, 6), WOOD, [x, 0.55, 0])
      add(new Box(1.5, 0.7, 0.06), '#ffe9c0', [0, 0.9, 0])
      add(new Cyl(0.15, 0.15, 0.03, 10), '#ffc233', [-0.35, 1.05, 0.04], undefined, [PI / 2, 0, 0])
      add(new Cone(0.5, 0.25, 4), '#4fb56a', [0.15, 0.7, 0.04], [1.3, 1, 0.1], [0, PI / 4, 0])
      add(new Box(1.5, 0.08, 0.07), '#6cc8ff', [0, 0.62, 0.01])
      break
    case 'rockGarden':
      add(new Cyl(0.78, 0.8, 0.04, 14), '#f1d58f', [0, 0.02, 0])
      for (const [x, z, s, c] of [[-0.3, -0.1, 0.3, '#9a9aa6'], [0.2, 0.15, 0.22, '#b3b0bd'], [0.35, -0.25, 0.16, '#8d8a96'], [-0.1, 0.35, 0.14, '#a9a6b5'], [-0.45, 0.25, 0.1, '#bdbac6']] as const)
        add(new Dod(s, 0), c, [x, s * 0.7, z], [1, 0.75, 1])
      add(new Tor(0.55, 0.012, 4, 20), '#d9b96c', [0, 0.05, 0], undefined, [PI / 2, 0, 0])
      add(new Tor(0.35, 0.012, 4, 16), '#d9b96c', [0, 0.05, 0], undefined, [PI / 2, 0, 0])
      break
    case 'cairn': {
      // flat stones stacked small-on-big, each nudged off-centre so the pile leans a little
      let y = 0
      for (const [r, h, dx, rot, c] of [[0.42, 0.2, 0, 0.2, '#8d8a96'], [0.34, 0.18, 0.04, 1.1, '#bdbac6'], [0.26, 0.16, -0.03, 0.5, '#9a9aa6'], [0.19, 0.14, 0.02, 1.7, '#c9c6d2'], [0.12, 0.12, -0.01, 0.9, '#a9a6b5']] as const) {
        add(new Dod(r, 0), c, [dx, y + h / 2, dx * 0.5], [1, h / (r * 1.6), 0.85], [0, rot, 0])
        y += h * 0.92
      }
      break
    }
  }
  return P
}

const CHIME_AT = new THREE.Vector3(0.9, 1.75, 0)
const BANNER_FLAGS = ['#ff5d73', '#ffd23f', '#2ec4b6', '#fff4dc', '#9b6bff']
const FLAGS = BANNER_FLAGS.length

export function createYardDecor(ctx: Ctx) {
  const state = ctx.state
  const group = new THREE.Group()
  group.name = 'yardDecor'

  // ---- static merged mesh (rebuilt only when the placement changes)
  const staticGeo = new Map<string, THREE.BufferGeometry>()
  const geoOf = (id: string) => {
    let g = staticGeo.get(id)
    if (!g) {
      const parts = staticParts(id)
      g = parts.length ? mergeParts(parts).geometry : new THREE.BufferGeometry()
      staticGeo.set(id, g)
    }
    return g
  }
  // animated bits share the vertex-colour toon material that mergeParts hands out
  const chimeMesh = mergeParts([
    { geo: new Cyl(0.012, 0.012, 0.1, 4), color: '#fff7e6', p: [0, -0.05, 0] },
    { geo: new Cyl(0.2, 0.2, 0.04, 10), color: '#8a5a32', p: [0, -0.12, 0] },
    ...[0, 1, 2, 3, 4].map((k): Part => {
      const a = (k / 5) * PI * 2
      const h = 0.38 + (k % 3) * 0.09
      return { geo: new Cyl(0.018, 0.018, h, 5), color: k % 2 ? '#ffd166' : '#8ad7ff', p: [Math.cos(a) * 0.13, -0.14 - h / 2, Math.sin(a) * 0.13] }
    }),
    { geo: new Sph(0.05, 6, 4), color: '#ff7a59', p: [0, -0.3, 0] },
  ])
  const mat = chimeMesh.material as THREE.MeshToonMaterial
  chimeMesh.position.copy(CHIME_AT)

  const pondMesh = mergeParts([
    { geo: new Tor(0.4, 0.012, 4, 24), color: '#e8fbff', r: [PI / 2, 0, 0] },
    { geo: new Tor(0.24, 0.012, 4, 20), color: '#e8fbff', r: [PI / 2, 0, 0] },
  ])
  pondMesh.position.y = 0.16

  // banner cloth: a row of pennants whose bottom corners ride a travelling wave
  const flagPos = new Float32Array(FLAGS * 2 * 3 * 3)
  const flagCol = new Float32Array(FLAGS * 2 * 3 * 3)
  const flagBase: number[] = []
  const bannerGeo = new THREE.BufferGeometry()
  {
    const col = new THREE.Color()
    for (let f = 0; f < FLAGS; f++) {
      const x0 = -0.68 + (f / FLAGS) * 1.36 + 0.03
      const x1 = x0 + 1.36 / FLAGS - 0.06
      const sag = (x: number) => 1.42 - 0.16 * (1 - (x / 0.75) ** 2)
      // front face then back face (reverse winding) so both sides render
      const tri = [[x0, sag(x0), 0], [x1, sag(x1), 0], [(x0 + x1) / 2, sag((x0 + x1) / 2) - 0.34, 0]]
      col.set(BANNER_FLAGS[f])
      for (let side = 0; side < 2; side++) {
        const order = side ? [0, 2, 1] : [0, 1, 2]
        for (let v = 0; v < 3; v++) {
          const i = (f * 2 + side) * 9 + v * 3
          const t = tri[order[v]]
          flagPos[i] = t[0]; flagPos[i + 1] = t[1]; flagPos[i + 2] = t[2]
          flagCol[i] = col.r; flagCol[i + 1] = col.g; flagCol[i + 2] = col.b
          flagBase.push(t[0], t[1], t[2])
        }
      }
    }
  }
  bannerGeo.setAttribute('position', new THREE.BufferAttribute(flagPos, 3))
  bannerGeo.setAttribute('color', new THREE.BufferAttribute(flagCol, 3))
  bannerGeo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(flagPos.length), 3))
  const bannerMesh = new THREE.Mesh(bannerGeo, mat)
  bannerMesh.frustumCulled = false

  const staticMesh = new THREE.Mesh(new THREE.BufferGeometry(), mat)
  staticMesh.visible = false
  const anim = {
    windchime: new THREE.Group().add(chimeMesh),
    miniPond: new THREE.Group().add(pondMesh),
    banner: new THREE.Group().add(bannerMesh),
  }
  group.add(staticMesh, anim.windchime, anim.miniPond, anim.banner)
  for (const g of Object.values(anim)) g.visible = false

  const pad = new Cyl(0.5, 0.54, 0.04, 10)
  let sig = ''
  const hasOption = () => {
    const s = state
    const placed = new Set(s.decor.placed.map((p) => p.item))
    const buyable = decorDefs.some((d) => { const p = priceOf(d.id); return p !== null && !s.decor.owned.includes(d.id) && s.coins >= p })
    return buyable || s.decor.owned.some((id) => DECOR_BY_ID[id] && !placed.has(id))
  }
  const rebuild = (showPads: boolean) => {
    const geos: THREE.BufferGeometry[] = []
    const m = new THREE.Matrix4()
    const put = (g: THREE.BufferGeometry, x: number, z: number, rot: number) => {
      const c = g.clone()
      c.applyMatrix4(m.makeRotationY(rot).setPosition(x, 0, z))
      geos.push(c)
    }
    for (const g of Object.values(anim)) g.visible = false
    const taken = new Set<number>()
    for (const p of state.decor.placed) {
      const at = DECOR_SLOTS[p.slot]
      if (!at || !DECOR_BY_ID[p.item]) continue
      taken.add(p.slot)
      const sg = geoOf(p.item)
      if (sg.attributes.position) put(sg, at.x, at.z, p.rot)
      const a = (anim as Record<string, THREE.Group | undefined>)[p.item]
      if (a) { a.visible = true; a.position.set(at.x, 0, at.z); a.rotation.y = p.rot }
    }
    if (showPads) {
      const padGeo = mergeParts([{ geo: pad, color: '#efe2bf', p: [0, 0.03, 0] }]).geometry
      DECOR_SLOTS.forEach((at, i) => { if (!taken.has(i)) put(padGeo, at.x, at.z, 0) })
    }
    staticMesh.geometry.dispose()
    staticMesh.visible = geos.length > 0
    staticMesh.geometry = geos.length ? mergeGeometries(geos)! : new THREE.BufferGeometry()
    geos.forEach((g) => g.dispose())
  }

  // ---- Action button: at a lawn spot, cycle  empty -> owned items -> items for sale -> empty
  const nameOf = (id: string) => SYS.decor.names[id] ?? id
  const near = (x: number, z: number) => {
    let best = -1
    let bd = 1.6
    DECOR_SLOTS.forEach((s, i) => { const d = Math.hypot(x - s.x, z - s.z); if (d < bd) { bd = d; best = i } })
    return { slot: best, dist: bd }
  }
  const press = (slot: number) => {
    const s = state
    const here = s.decor.placed.find((p) => p.slot === slot)?.item ?? ''
    const elsewhere = new Set(s.decor.placed.filter((p) => p.slot !== slot).map((p) => p.item))
    const list = ['', ...decorDefs.map((d) => d.id).filter((id) => (s.decor.owned.includes(id) && !elsewhere.has(id)) || (priceOf(id) !== null && !s.decor.owned.includes(id)))]
    let toasted = false
    for (let step = 1; step <= list.length; step++) {
      const next = list[(list.indexOf(here) + step) % list.length]
      if (next === '') {
        if (removeDecor(s, slot)) ctx.events.emit('toast', { text: SYS.decor.cleared(nameOf(here)), tone: 'info' })
        break
      }
      if (!s.decor.owned.includes(next)) {
        const price = priceOf(next)!
        if (!buyDecor(s, next)) {
          if (!toasted) { ctx.events.emit('toast', { text: SYS.decor.costs(nameOf(next), price), tone: 'warn' }); toasted = true }
          continue
        }
        ctx.events.emit('toast', { text: SYS.decor.bought(nameOf(next), price), tone: 'good' })
        ctx.events.emit('decor', { owned: [...s.decor.owned] })
      } else ctx.events.emit('toast', { text: SYS.decor.placed(nameOf(next)), tone: 'info' })
      placeDecor(s, next, slot, (slot % 2) * 0.25 - 0.12)
      break
    }
    ctx.save()
  }
  ctx.addInteraction((pl) => {
    if (state.tutorial >= 0 || pl.carrying || !insideYard('player', pl.pos.x, pl.pos.z)) return null
    const { slot, dist } = near(pl.pos.x, pl.pos.z)
    if (slot < 0) return null
    return { label: SYS.decor.act, priority: 2, dist, run: () => press(slot) }
  })

  let syncT = 0
  return {
    group,
    /** placed items for shadows: [x, z, radius] */
    shadows(): [number, number, number][] {
      const out: [number, number, number][] = []
      for (const p of state.decor.placed) {
        const at = DECOR_SLOTS[p.slot]
        const r = DECOR_SHADOW[p.item]
        if (at && r) out.push([at.x, at.z, r])
      }
      return out
    },
    update(dt: number, photo: boolean) {
      if ((syncT -= dt) <= 0) {
        syncT = 1
        const added = syncDecor(state)
        if (added.length) {
          ctx.events.emit('decor', { owned: [...state.decor.owned] })
          for (const id of added) ctx.events.emit('toast', { text: SYS.decor.unlocked(nameOf(id)), tone: 'good' })
          ctx.save()
        }
      }
      const showPads = state.tutorial < 0 && !photo && hasOption()
      const key = JSON.stringify(state.decor.placed) + showPads
      if (key !== sig) { sig = key; rebuild(showPads) }
      group.visible = !photo || state.decor.placed.length > 0
      const t = ctx.time
      if (anim.windchime.visible) {
        chimeMesh.rotation.z = Math.sin(t * 1.7) * 0.11 + Math.sin(t * 4.3) * 0.035
        chimeMesh.rotation.x = Math.sin(t * 1.3 + 1) * 0.08
        chimeMesh.position.copy(CHIME_AT)
      }
      if (anim.miniPond.visible) {
        const k = 0.78 + 0.22 * Math.sin(t * 1.6)
        pondMesh.scale.set(k, 1, k)
      }
      if (anim.banner.visible) {
        const pos = bannerGeo.attributes.position as THREE.BufferAttribute
        for (let i = 0; i < pos.count; i++) {
          const x = flagBase[i * 3]
          const y = flagBase[i * 3 + 1]
          // corners hang from the string: only the lower point (y below the string) moves much
          const hang = Math.max(0, 1.42 - y) * 2.5
          pos.setXYZ(i, x + Math.sin(t * 3 + x * 4) * 0.015 * hang, y, flagBase[i * 3 + 2] + Math.sin(t * 4.2 + x * 6) * 0.07 * hang)
        }
        pos.needsUpdate = true
        bannerGeo.computeVertexNormals()
      }
    },
  }
}

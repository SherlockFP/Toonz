// Plants, rocks and trees: exact-position covers plus seeded decorative scatter. Everything is InstancedMesh.
import * as THREE from 'three'
import { Rng } from '../core/rng'
import type { ProjectId } from '../data/types'
import { ALL_COVERS, ALL_ROUTES, ALL_WATER, BIOME_LAYOUT, PLAZA, YARDS, biomeAt, segDist, walkable, type Circle, type CoverDef } from '../game/layout'
import { Inst, merge, paintByNormal, part, wmat } from './gfx'
import { CONNECTORS, X0, X1, Z0, Z1, allPathSegs } from './terrain'

const ALL_P: { projects: ProjectId[] } = { projects: ['boardwalk', 'lanterns', 'ladder', 'hedgeGap', 'porchSwing', 'bigBell'] }
const DIRS: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]]
const SEGS = allPathSegs()

// ---------------------------------------------------------------- geometry builders
type V3 = [number, number, number]

function meshFrom(pos: V3[], tris: number[][], cols: THREE.Color[], swayH: number): THREE.BufferGeometry {
  const p: number[] = []
  const c: number[] = []
  const s: number[] = []
  for (const t of tris) {
    for (const i of t) {
      p.push(...pos[i])
      c.push(cols[i].r, cols[i].g, cols[i].b)
      s.push(swayH ? Math.pow(Math.max(0, Math.min(1, pos[i][1] / swayH)), 1.6) : 0)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3))
  g.setAttribute('sway', new THREE.Float32BufferAttribute(s, 1))
  g.computeVertexNormals()
  return g
}

/** Tapered, bent blade (3 triangles). */
function blade(x: number, z: number, h: number, w: number, yaw: number, bend: number, c1: string, c2: string, swayH: number): THREE.BufferGeometry {
  const dx = Math.sin(yaw), dz = Math.cos(yaw)
  const sx = dz, sz = -dx
  const pos: V3[] = [
    [x - (sx * w) / 2, 0, z - (sz * w) / 2],
    [x + (sx * w) / 2, 0, z + (sz * w) / 2],
    [x + dx * bend * 0.45 - sx * w * 0.32, h * 0.55, z + dz * bend * 0.45 - sz * w * 0.32],
    [x + dx * bend * 0.45 + sx * w * 0.32, h * 0.55, z + dz * bend * 0.45 + sz * w * 0.32],
    [x + dx * bend, h, z + dz * bend],
  ]
  const a = new THREE.Color(c1), b = new THREE.Color(c2)
  const m = a.clone().lerp(b, 0.5)
  return meshFrom(pos, [[0, 1, 2], [1, 3, 2], [2, 3, 4]], [a, a, m, m, b], swayH)
}

/** Flat leaf from base A along direction d (arched). */
function leaf(ax: number, ay: number, az: number, d: V3, len: number, wid: number, c1: string, c2: string, swayH: number): THREE.BufferGeometry {
  const l = Math.hypot(...d)
  const n: V3 = [d[0] / l, d[1] / l, d[2] / l]
  // side = up x n
  let sx = n[2], sz = -n[0]
  const sl = Math.hypot(sx, sz) || 1
  sx /= sl; sz /= sl
  const A: V3 = [ax, ay, az]
  const M: V3 = [ax + n[0] * len * 0.45, ay + n[1] * len * 0.45, az + n[2] * len * 0.45]
  const T: V3 = [ax + n[0] * len, ay + n[1] * len, az + n[2] * len]
  const pos: V3[] = [A, [M[0] + (sx * wid) / 2, M[1], M[2] + (sz * wid) / 2], T, [M[0] - (sx * wid) / 2, M[1], M[2] - (sz * wid) / 2]]
  const a = new THREE.Color(c1), b = new THREE.Color(c2)
  return meshFrom(pos, [[0, 1, 2], [0, 2, 3]], [a, a.clone().lerp(b, 0.5), b, a.clone().lerp(b, 0.5)], swayH)
}

function grassTuft(c1: string, c2: string, seed: number): THREE.BufferGeometry {
  const r = new Rng(seed)
  const parts: THREE.BufferGeometry[] = []
  for (let i = 0; i < 7; i++) {
    const a = r.range(0, 6.28), d = r.range(0, 0.28)
    parts.push(blade(Math.cos(a) * d, Math.sin(a) * d, r.range(0.8, 1.45), r.range(0.1, 0.17), a + r.range(-0.6, 0.6), r.range(0.1, 0.42), c1, c2, 1.4))
  }
  return merge(parts)
}

function reedClump(): THREE.BufferGeometry {
  const r = new Rng(5)
  const parts: THREE.BufferGeometry[] = []
  for (let i = 0; i < 6; i++) {
    const a = r.range(0, 6.28), d = r.range(0.02, 0.22)
    const h = r.range(1.7, 2.3)
    const x = Math.cos(a) * d, z = Math.sin(a) * d
    const lx = Math.cos(a) * 0.12, lz = Math.sin(a) * 0.12
    parts.push(part(new THREE.CylinderGeometry(0.025, 0.04, h, 4), '#3fbf88', { p: [x + lx / 2, h / 2, z + lz / 2], r: [lz * 0.5, 0, -lx * 0.5], top: '#b8f08a', y0: 0.2, y1: h, sway: 2.2 }))
    if (i % 2 === 0) parts.push(part(new THREE.CylinderGeometry(0.075, 0.075, 0.38, 6), '#a0522d', { p: [x + lx, h - 0.28, z + lz], top: '#d0763a', y0: h - 0.5, y1: h - 0.1, sway: 2.2 }))
  }
  for (let i = 0; i < 4; i++) parts.push(blade(0, 0, r.range(1.2, 1.8), 0.16, (i / 4) * 6.28 + r.range(-0.4, 0.4), r.range(0.3, 0.6), '#1e9c7c', '#8fe8a0', 2.2))
  return merge(parts)
}

function fernClump(): THREE.BufferGeometry {
  const r = new Rng(9)
  const parts: THREE.BufferGeometry[] = []
  const n = 10
  for (let i = 0; i < n; i++) {
    const yaw = (i / n) * 6.28 + r.range(-0.2, 0.2)
    const lift = r.range(0.55, 1.05)
    let x = 0, y = 0.05, z = 0
    for (let k = 0; k < 4; k++) {
      const pitch = lift - k * 0.38
      const dir: V3 = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)]
      const len = 0.5 - k * 0.06
      parts.push(leaf(x, y, z, dir, len, 0.5 - k * 0.07, k % 2 ? '#1f8a55' : '#1a7a50', k % 2 ? '#9ff0a8' : '#7fe098', 1.4))
      x += dir[0] * len; y += dir[1] * len; z += dir[2] * len
    }
  }
  return merge(parts)
}

export function oakGeo(): THREE.BufferGeometry {
  const ps: THREE.BufferGeometry[] = [
    part(new THREE.CylinderGeometry(0.2, 0.36, 2.4, 6), '#8a5a3a', { p: [0, 1.2, 0], wob: 0.04, top: '#b0794a', y0: 0, y1: 2.4 }),
    part(new THREE.ConeGeometry(0.5, 0.5, 6), '#8a5a3a', { p: [0, 0.2, 0] }),
  ]
  const blobs: [number, number, number, number][] = [[0, 3.5, 0, 1.55], [-1.0, 3.0, 0.3, 1.2], [1.05, 3.1, -0.2, 1.25], [0.2, 4.3, 0.1, 1.15], [0.1, 3.1, 1.0, 1.1], [-0.2, 3.3, -1.0, 1.1]]
  blobs.forEach(([x, y, z, r], i) =>
    ps.push(part(new THREE.IcosahedronGeometry(r, i < 2 ? 1 : 0), '#2fa84a', { p: [x, y, z], wob: 0.22, seed: i + 1, top: '#a4ee5c', y0: y - r * 0.7, y1: y + r, sway: 5 })),
  )
  return merge(ps)
}

function pineGeo(): THREE.BufferGeometry {
  const ps: THREE.BufferGeometry[] = [
    part(new THREE.CylinderGeometry(0.28, 0.5, 2.2, 6), '#6b4a6a', { p: [0, 1.1, 0], wob: 0.04 }),
    part(new THREE.ConeGeometry(0.9, 0.5, 6), '#6b4a6a', { p: [0, 0.15, 0] }),
  ]
  const tiers = [[1.9, 2.2, 1.9], [3.1, 1.75, 1.6], [4.3, 1.4, 1.35], [5.4, 1.05, 1.1], [6.4, 0.7, 0.9]]
  tiers.forEach(([y, r, h], i) =>
    ps.push(part(new THREE.ConeGeometry(r, h, 7), i % 2 ? '#2a9a8c' : '#4f6fd0', { p: [0, y + h / 2, 0], wob: 0.12, seed: i, top: i % 2 ? '#8ff0c8' : '#b0a0ff', y0: y, y1: y + h, sway: 7 })),
  )
  ps.push(part(new THREE.OctahedronGeometry(0.22), '#ffe26b', { p: [0, 7.2, 0] }))
  return merge(ps)
}

function willowGeo(): THREE.BufferGeometry {
  const ps: THREE.BufferGeometry[] = [
    part(new THREE.CylinderGeometry(0.3, 0.5, 2.6, 6), '#7a5a48', { p: [0, 1.3, 0], r: [0, 0, 0.12], wob: 0.06 }),
    part(new THREE.IcosahedronGeometry(2.0, 1), '#4fc47a', { p: [0, 3.4, 0], s: [1, 0.62, 1], wob: 0.2, top: '#a8f0a0', y0: 2.8, y1: 4.5, sway: 5 }),
  ]
  const r = new Rng(21)
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * 6.28 + r.range(-0.1, 0.1)
    const rad = r.range(1.5, 2.1)
    ps.push(leaf(Math.cos(a) * rad, 3.2, Math.sin(a) * rad, [Math.cos(a) * 0.15, -1, Math.sin(a) * 0.15], r.range(2.2, 3.0), 0.34, '#9be8a8', '#3fb882', 3.4))
  }
  return merge(ps)
}

function bentShrubGeo(): THREE.BufferGeometry {
  const ps: THREE.BufferGeometry[] = [
    part(new THREE.CylinderGeometry(0.1, 0.2, 1.5, 5), '#8a4a3a', { p: [0.35, 0.7, 0], r: [0, 0, -0.5], wob: 0.05 }),
    part(new THREE.CylinderGeometry(0.06, 0.1, 0.9, 5), '#8a4a3a', { p: [0.95, 1.4, 0.1], r: [0, 0, -1.1] }),
  ]
  const bl: [number, number, number, number, string][] = [[1.0, 1.4, 0, 0.62, '#ffb02e'], [1.5, 1.35, 0.2, 0.5, '#ff7f3f'], [0.6, 1.1, -0.25, 0.45, '#ffd04a'], [1.3, 1.15, -0.2, 0.42, '#ff9a3a']]
  bl.forEach(([x, y, z, r, c], i) => ps.push(part(new THREE.IcosahedronGeometry(r, 0), c, { p: [x, y, z], wob: 0.1, seed: i, top: '#ffe27a', y0: y - r, y1: y + r, sway: 1.8 })))
  return merge(ps)
}

function bushGeo(): THREE.BufferGeometry {
  const ps: THREE.BufferGeometry[] = []
  const bl: [number, number, number, number][] = [[0, 0.55, 0, 0.75], [-0.6, 0.4, 0.2, 0.55], [0.6, 0.42, -0.1, 0.58], [0.1, 0.45, 0.55, 0.5]]
  bl.forEach(([x, y, z, r], i) => ps.push(part(new THREE.IcosahedronGeometry(r, 0), '#2aa05a', { p: [x, y, z], wob: 0.14, seed: i + 3, top: '#9bec62', y0: y - r * 0.6, y1: y + r, sway: 1.4 })))
  for (const [x, y, z] of [[0.2, 0.95, 0.5], [-0.5, 0.75, 0.55], [0.7, 0.8, 0.3], [0, 1.15, -0.2]]) ps.push(part(new THREE.OctahedronGeometry(0.085), '#ff4d6d', { p: [x, y, z] }))
  return merge(ps)
}

function rockGeo(mossy: boolean): THREE.BufferGeometry {
  const g = part(new THREE.IcosahedronGeometry(1, 1), mossy ? '#a7a3cc' : '#e0785a', { s: [1, 0.82, 0.95], p: [0, 0.35, 0], wob: 0.22, seed: mossy ? 2 : 6, top: mossy ? '#cfcbe8' : '#ffb48a', y0: 0, y1: 1.1 })
  paintByNormal(g, (ny, _y, base) => {
    if (ny > 0.55) return mossy ? new THREE.Color('#79d85f') : new THREE.Color('#ffd9a8')
    if (ny < 0.15) return base.multiplyScalar(0.82).lerp(new THREE.Color(mossy ? '#6a58b8' : '#a8483a'), 0.25)
    return null
  })
  return g
}

function stumpGeo(): THREE.BufferGeometry {
  return merge([
    part(new THREE.CylinderGeometry(0.85, 1.0, 0.8, 9), '#8a5a3a', { p: [0, 0.4, 0], wob: 0.06, top: '#b98552', y0: 0, y1: 0.8 }),
    part(new THREE.CylinderGeometry(0.78, 0.78, 0.06, 9), '#f0cf90', { p: [0, 0.82, 0] }),
    part(new THREE.TorusGeometry(0.5, 0.03, 4, 12), '#c99a5a', { p: [0, 0.86, 0], r: [Math.PI / 2, 0, 0] }),
    part(new THREE.TorusGeometry(0.25, 0.03, 4, 10), '#c99a5a', { p: [0, 0.86, 0], r: [Math.PI / 2, 0, 0] }),
    part(new THREE.SphereGeometry(0.2, 6, 4, 0, 6.28, 0, 1.6), '#ff7a3a', { p: [0.8, 0.45, 0.4], s: [1, 0.6, 1] }),
    part(new THREE.IcosahedronGeometry(0.3, 0), '#5fd36a', { p: [-0.6, 0.78, 0.1], s: [1, 0.5, 1] }),
  ])
}

function crystalGeo(): THREE.BufferGeometry {
  const ps: THREE.BufferGeometry[] = []
  const spec: [number, number, number, number, number, number][] = [[0, 0, 0.3, 1.5, 0, 0], [0.4, 0.1, 0.2, 1.0, 0.3, 0.4], [-0.35, 0.1, 0.22, 0.9, -0.3, -0.5], [0.1, -0.3, 0.17, 0.7, 0.5, 0.1]]
  spec.forEach(([x, z, r, h, rx, rz], i) => {
    ps.push(part(new THREE.CylinderGeometry(r * 0.55, r, h * 0.7, 6), '#ffffff', { p: [x, h * 0.35, z], r: [rx, 0, rz], top: '#ffffff', y0: 0, y1: 1 }))
    ps.push(part(new THREE.ConeGeometry(r * 0.55, h * 0.45, 6), '#ffffff', { p: [x - Math.sin(rz) * h * 0.55, h * 0.7 + h * 0.2 * Math.cos(rx), z + Math.sin(rx) * h * 0.55], r: [rx, 0, rz], seed: i }))
  })
  return merge(ps)
}

function flowerGeo(): THREE.BufferGeometry {
  return merge([
    part(new THREE.CylinderGeometry(0.02, 0.025, 0.5, 3, 1, true), '#3fb04a', { p: [0, 0.25, 0], sway: 0.55 }),
    part(new THREE.CircleGeometry(0.17, 6), '#ffffff', { p: [0, 0.52, 0], r: [-Math.PI / 2 + 0.55, 0, 0], sway: 0.55 }),
    part(new THREE.CircleGeometry(0.075, 4), '#ffd23f', { p: [0, 0.525, 0.015], r: [-Math.PI / 2 + 0.55, 0, 0], sway: 0.55 }),
  ])
}

function cloverGeo(): THREE.BufferGeometry {
  const ps: THREE.BufferGeometry[] = [part(new THREE.CylinderGeometry(0.015, 0.02, 0.4, 3, 1, true), '#3fb04a', { p: [0, 0.2, 0], sway: 0.5 })]
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * 6.28
    ps.push(part(new THREE.CircleGeometry(0.27, 6), '#3fd85a', {
      p: [Math.sin(a) * 0.26, 0.38, Math.cos(a) * 0.26], r: [-Math.PI / 2 + Math.cos(a) * 0.3, a, -Math.sin(a) * 0.3], top: '#8dfc7a', y0: 0.3, y1: 0.5, sway: 0.5,
    }))
  }
  return merge(ps)
}

function mushroomGeo(cap: string, capTop: string, spot: string): THREE.BufferGeometry {
  const ps: THREE.BufferGeometry[] = [
    part(new THREE.CylinderGeometry(0.06, 0.09, 0.26, 6), '#fff0d0', { p: [0, 0.13, 0] }),
    part(new THREE.SphereGeometry(0.22, 7, 3, 0, 6.28, 0, Math.PI / 2), cap, { p: [0, 0.24, 0], s: [1, 0.8, 1], top: capTop, y0: 0.24, y1: 0.42 }),
  ]
  for (const [x, z] of [[0.08, 0.1], [-0.1, 0.05], [0.0, -0.12], [0.12, -0.04]]) ps.push(part(new THREE.OctahedronGeometry(0.045), spot, { p: [x, 0.38 - (x * x + z * z) * 1.6, z] }))
  return merge(ps)
}

// ---------------------------------------------------------------- placement helpers
function nz(x: number, z: number): number {
  return Math.sin(x * 0.11 + 1.3) * Math.sin(z * 0.13 + 0.4) + 0.5 * Math.sin(x * 0.31 - z * 0.27) + 0.3 * Math.sin(z * 0.07 + x * 0.05)
}

const inRectPad = (r: { x: number; z: number; w: number; d: number }, x: number, z: number, pad: number) =>
  Math.abs(x - r.x) <= r.w / 2 + pad && Math.abs(z - r.z) <= r.d / 2 + pad

function onPathStrip(x: number, z: number, m: number): boolean {
  for (const s of SEGS) for (let i = 0; i < s.pts.length - 1; i++) if (segDist(x, z, s.pts[i].x, s.pts[i].z, s.pts[i + 1].x, s.pts[i + 1].z) < s.r + m) return true
  return false
}

export function buildScatter(quality: 'low' | 'high', blockers: Circle[]): THREE.Object3D[] {
  const out: THREE.Object3D[] = []
  const rng = new Rng(4242)
  const dens = quality === 'low' ? 0.55 : 1

  const blocked = (x: number, z: number, m: number) => {
    for (const b of blockers) if ((x - b.x) ** 2 + (z - b.z) ** 2 < (b.r + m) ** 2) return true
    for (const c of ALL_COVERS) if ((x - c.x) ** 2 + (z - c.z) ** 2 < (c.r + m * 0.6 + 0.3) ** 2) return true
    return false
  }
  const nearWater = (x: number, z: number, m: number) => {
    for (const w of ALL_WATER) if (inRectPad(w, x, z, m + 1.2)) return true
    return false
  }
  const nearConn = (x: number, z: number, m: number) => {
    for (const c of CONNECTORS) for (let i = 0; i < c.pts.length - 1; i++) if (segDist(x, z, c.pts[i].x, c.pts[i].z, c.pts[i + 1].x, c.pts[i + 1].z) < c.r + m) return true
    return false
  }
  /** strict: outside everything a keeper can ever walk, with margin */
  const solidClear = (x: number, z: number, m: number) => {
    if (walkable(x, z, ALL_P, 0)) return false
    for (const [dx, dz] of DIRS) if (walkable(x + dx * m, z + dz * m, ALL_P, 0)) return false
    return !nearWater(x, z, m) && !nearConn(x, z, m) && !blocked(x, z, m)
  }
  /** loose: only paths / plaza / yards / forks / nests / water excluded (fields allowed) */
  const lowClear = (x: number, z: number, m: number) => {
    if (Math.hypot(x - PLAZA.x, z - PLAZA.z) < PLAZA.r + m) return false
    for (const y of Object.values(YARDS)) if (inRectPad(y.rect, x, z, m + 0.6)) return false
    for (const b of Object.values(BIOME_LAYOUT)) {
      if (Math.hypot(x - b.fork.x, z - b.fork.z) < b.fork.r + m + 0.4) return false
      if (Math.hypot(x - b.nest.x, z - b.nest.z) < 4.4) return false
    }
    return !onPathStrip(x, z, m + 0.3) && !nearWater(x, z, m) && !blocked(x, z, m)
  }

  // ---- geometry + materials
  const swayMat = (amp: number, side = THREE.FrontSide as THREE.Side, lift = 0.2) => wmat({ sway: amp, side, lift })
  const grassMat = swayMat(0.16, THREE.DoubleSide, 0.28)
  const tuftG = grassTuft('#2c9a45', '#a6f25c', 11)
  const tuftGold = grassTuft('#b3922f', '#ffe27a', 12)
  const reedG = reedClump()
  const fernG = fernClump()
  const oak = new Inst(), pine = new Inst(), willow = new Inst(), shrub = new Inst(), bush = new Inst()
  const rockA = new Inst(), rockB = new Inst(), stump = new Inst(), crystal = new Inst()
  const tuft = new Inst(), tuftD = new Inst(), reed = new Inst(), fern = new Inst()
  const flower = new Inst(), clover = new Inst(), mushR = new Inst(), mushV = new Inst()

  const tint = (base: string, j = 0.12): THREE.Color => {
    const c = new THREE.Color(base)
    const k = 1 + rng.range(-j, j)
    return c.multiplyScalar(k)
  }

  // ---- exact covers
  const placeCover = (c: CoverDef) => {
    const b = biomeAt(c.x, c.z)
    if (c.hides) {
      const area = Math.PI * c.r * c.r
      if (c.kind === 'grass') {
        const n = Math.round(area * 2.6 * dens)
        const into = b === 'bluffs' ? tuftD : tuft
        for (let i = 0; i < n; i++) {
          const a = rng.range(0, 6.28), d = Math.sqrt(rng.next()) * c.r * 1.02
          const edge = 1 - 0.3 * (d / c.r)
          into.add(c.x + Math.cos(a) * d, 0, c.z + Math.sin(a) * d, rng.range(0, 6.28), rng.range(1.05, 1.45) * edge, rng.range(1.05, 1.5) * edge, rng.range(1.0, 1.4), tint('#ffffff', 0.1))
        }
      } else if (c.kind === 'reeds') {
        const n = Math.round(area * 1.1 * dens)
        for (let i = 0; i < n; i++) {
          const a = rng.range(0, 6.28), d = Math.sqrt(rng.next()) * c.r
          const s = rng.range(0.85, 1.25)
          reed.add(c.x + Math.cos(a) * d, 0, c.z + Math.sin(a) * d, rng.range(0, 6.28), s, s * rng.range(0.9, 1.15), s, tint('#ffffff', 0.08))
        }
      } else {
        const n = Math.round(area * 1.0 * dens)
        for (let i = 0; i < n; i++) {
          const a = rng.range(0, 6.28), d = Math.sqrt(rng.next()) * c.r
          const s = rng.range(1.2, 1.8)
          fern.add(c.x + Math.cos(a) * d, 0, c.z + Math.sin(a) * d, rng.range(0, 6.28), s, s, s, tint('#ffffff', 0.1))
        }
      }
      return
    }
    switch (c.kind) {
      case 'rock': {
        const dry = b === 'bluffs'
        ;(dry ? rockB : rockA).add(c.x, -0.15 * c.r, c.z, rng.range(0, 6.28), c.r * 1.02, c.r * 1.05, c.r * 0.98, tint('#ffffff', 0.05))
        break
      }
      case 'tree': {
        const s = c.r / 1.15
        pine.add(c.x, 0, c.z, rng.range(0, 6.28), s, s * rng.range(0.95, 1.1), s, tint('#ffffff', 0.06))
        break
      }
      case 'stump':
        stump.add(c.x, 0, c.z, rng.range(0, 6.28), c.r / 0.95, 1, c.r / 0.95)
        break
      case 'bush':
        bush.add(c.x, 0, c.z, rng.range(0, 6.28), c.r / 0.95, c.r / 0.95, c.r / 0.95, tint('#ffffff', 0.05))
        break
      default:
        break
    }
  }
  for (const c of ALL_COVERS) placeCover(c)

  // ---- decorative scatter on jittered grids
  const grid = (cell: number, fn: (x: number, z: number, n: number, biome: ReturnType<typeof biomeAt>) => void) => {
    const c = cell / Math.sqrt(dens)
    for (let z = Z0; z < Z1; z += c) {
      for (let x = X0; x < X1; x += c) {
        const px = x + rng.range(0, c), pz = z + rng.range(0, c)
        fn(px, pz, nz(px, pz), biomeAt(px, pz))
      }
    }
  }

  // trees & big shapes (strict clearance so canopies never cover the run)
  grid(6.0, (x, z, n, b) => {
    const dMid = Math.hypot(x, z)
    if (b === 'village' || b === 'meadow') {
      if (rng.next() > 0.4 + 0.3 * n) return
      if (!solidClear(x, z, 3.2)) return
      const s = rng.range(0.85, 1.3) * (dMid < 40 ? 0.95 : 1.1)
      oak.add(x, 0, z, rng.range(0, 6.28), s, s * rng.range(0.9, 1.15), s, tint(rng.chance(0.18) ? '#ffc8e8' : '#ffffff', 0.1))
    } else if (b === 'marsh') {
      if (rng.next() > 0.38 + 0.2 * n) return
      if (!solidClear(x, z, 3.4)) return
      const s = rng.range(0.85, 1.3)
      if (rng.chance(0.78)) willow.add(x, 0, z, rng.range(0, 6.28), s, s, s, tint('#ffffff', 0.1))
      else oak.add(x, 0, z, rng.range(0, 6.28), s * 0.9, s * 0.9, s * 0.9, tint('#c8ffe0', 0.1))
    } else if (b === 'woods') {
      if (rng.next() > 0.85) return
      if (!solidClear(x, z, 3.0)) return
      const s = rng.range(0.8, 1.35)
      pine.add(x, 0, z, rng.range(0, 6.28), s, s * rng.range(0.95, 1.25), s, tint(rng.chance(0.2) ? '#e0c8ff' : '#ffffff', 0.1))
    } else {
      if (rng.next() > 0.5) return
      if (!solidClear(x, z, 2.4)) return
      const s = rng.range(1.0, 2.4)
      rockB.add(x, -0.2 * s, z, rng.range(0, 6.28), s * rng.range(0.9, 1.4), s * rng.range(0.9, 1.5), s, tint('#ffffff', 0.1))
    }
  })
  // bluffs shrubs + crystals, woods crystals
  grid(7.0, (x, z, _n, b) => {
    if (b !== 'bluffs' || rng.next() > 0.6) return
    if (!solidClear(x, z, 1.4)) return
    const s = rng.range(0.9, 1.5)
    shrub.add(x, 0, z, rng.range(0, 6.28), s, s, s, tint('#ffffff', 0.1))
  })
  grid(12, (x, z, _n, b) => {
    if ((b !== 'bluffs' && b !== 'woods') || rng.next() > (b === 'bluffs' ? 0.6 : 0.35)) return
    if (!solidClear(x, z, 2.0)) return
    const s = rng.range(0.7, 1.6)
    crystal.add(x, 0, z, rng.range(0, 6.28), s, s, s, new THREE.Color(rng.pick(b === 'bluffs' ? ['#ff6fae', '#ffd23f', '#ff8a5c'] : ['#b57cff', '#6fe8ff', '#ff8fd0'])))
  })
  // bushes, rocks, ferns, mushrooms
  grid(4.6, (x, z, n, b) => {
    if (b === 'bluffs') return
    if (rng.next() > 0.32 + 0.12 * n) return
    if (!solidClear(x, z, 1.1)) return
    const s = rng.range(0.7, 1.4)
    bush.add(x, 0, z, rng.range(0, 6.28), s, s * rng.range(0.85, 1.2), s, tint(b === 'woods' ? '#b8f0d8' : '#ffffff', 0.12))
  })
  grid(6.0, (x, z, _n, b) => {
    if (rng.next() > (b === 'bluffs' ? 0.55 : 0.28)) return
    if (!solidClear(x, z, 0.9)) return
    const s = rng.range(0.3, b === 'bluffs' ? 1.1 : 0.8)
    ;(b === 'bluffs' ? rockB : rockA).add(x, -0.12 * s, z, rng.range(0, 6.28), s * rng.range(1, 1.5), s, s, tint('#ffffff', 0.1))
  })
  grid(3.6, (x, z, n, b) => {
    if (b !== 'woods' || rng.next() > 0.5 + 0.2 * n) return
    if (!solidClear(x, z, 0.8)) return
    const s = rng.range(0.7, 1.2)
    fern.add(x, 0, z, rng.range(0, 6.28), s, s, s, tint('#ffffff', 0.12))
  })
  grid(8, (x, z, _n, b) => {
    const p = b === 'woods' ? 0.5 : b === 'bluffs' ? 0 : 0.14
    if (rng.next() > p || !solidClear(x, z, 0.7)) return
    const k = rng.int(2, 4)
    for (let i = 0; i < k; i++) {
      const s = rng.range(0.7, 1.5)
      const ox = rng.range(-0.5, 0.5), oz = rng.range(-0.5, 0.5)
      ;(b === 'woods' && rng.chance(0.7) ? mushV : mushR).add(x + ox, 0, z + oz, rng.range(0, 6.28), s, s, s)
    }
  })
  // decorative tall-ish grass tufts at the edge of clearings (outside walkable)
  grid(3.4, (x, z, n, b) => {
    if (rng.next() > 0.5 + 0.15 * n || !solidClear(x, z, 0.6)) return
    const s = rng.range(0.5, 0.95)
    ;(b === 'bluffs' ? tuftD : tuft).add(x, 0, z, rng.range(0, 6.28), s, s * rng.range(0.9, 1.4), s, tint('#ffffff', 0.12))
  })
  // reeds along the shores
  for (const w of ALL_WATER) {
    const per = 2 * (w.w + w.d)
    for (let t = 0; t < per; t += 1.0 / dens) {
      let x: number, z: number
      const q = t
      if (q < w.w) { x = w.x - w.w / 2 + q; z = w.z - w.d / 2 }
      else if (q < w.w + w.d) { x = w.x + w.w / 2; z = w.z - w.d / 2 + (q - w.w) }
      else if (q < 2 * w.w + w.d) { x = w.x + w.w / 2 - (q - w.w - w.d); z = w.z + w.d / 2 }
      else { x = w.x - w.w / 2; z = w.z + w.d / 2 - (q - 2 * w.w - w.d) }
      const a = rng.range(0, 6.28), off = rng.range(0.1, 1.3)
      x += Math.cos(a) * off; z += Math.sin(a) * off
      if (rng.next() > 0.5 || onPathStrip(x, z, 1.1) || blocked(x, z, 0.4)) continue
      const s = rng.range(0.55, 0.95)
      reed.add(x, 0, z, rng.range(0, 6.28), s, s * rng.range(0.9, 1.2), s, tint('#ffffff', 0.08))
    }
  }
  // flowers + clovers: allowed in fields too (not on paths / hide patches)
  const pal: Record<string, string[]> = {
    village: ['#ffffff', '#ffe34d', '#ff8fc0', '#ff5a6e', '#b9a6ff', '#ffffff'],
    meadow: ['#ffffff', '#ffe34d', '#ff8fc0', '#ff5a6e', '#b9a6ff', '#ffffff'],
    marsh: ['#ff7ab8', '#ffffff', '#ffb0d8', '#ffe26b'],
    woods: ['#d9b3ff', '#8fd0ff', '#ffffff', '#ff8fd0'],
    bluffs: ['#ff8a5c', '#ffd23f', '#ff6fae'],
  }
  grid(3.2, (x, z, n, b) => {
    const p = b === 'bluffs' ? 0.15 : b === 'woods' ? 0.3 : 0.5 + 0.2 * n
    if (rng.next() > p || !lowClear(x, z, 0.35)) return
    const k = rng.int(2, 4)
    const base = rng.pick(pal[b])
    for (let i = 0; i < k; i++) {
      const s = rng.range(0.7, 1.25)
      flower.add(x + rng.range(-0.55, 0.55), 0, z + rng.range(-0.55, 0.55), rng.range(-0.7, 0.7), s, s * rng.range(0.9, 1.4), s, rng.chance(0.75) ? base : rng.pick(pal[b]))
    }
  })
  grid(4.2, (x, z, _n, b) => {
    if (b === 'bluffs' || b === 'woods' || rng.next() > 0.4 || !lowClear(x, z, 0.4)) return
    const k = rng.int(1, 3)
    for (let i = 0; i < k; i++) {
      const s = rng.range(0.9, 1.7)
      clover.add(x + rng.range(-0.5, 0.5), 0, z + rng.range(-0.5, 0.5), rng.range(0, 6.28), s, s, s, tint('#ffffff', 0.12))
    }
  })

  // ---- build meshes
  const add = (m: THREE.Object3D[]) => { out.push(...m) }
  add(oak.build(oakGeo(), wmat({ sway: 0.07, lift: 0.22 }), 'oaks'))
  add(pine.build(pineGeo(), wmat({ sway: 0.05, lift: 0.26 }), 'pines'))
  add(willow.build(willowGeo(), wmat({ sway: 0.14, side: THREE.DoubleSide, lift: 0.22 }), 'willows'))
  add(shrub.build(bentShrubGeo(), wmat({ sway: 0.08, lift: 0.26 }), 'shrubs'))
  add(bush.build(bushGeo(), wmat({ sway: 0.05, lift: 0.22 }), 'bushes'))
  add(rockA.build(rockGeo(true), wmat({ lift: 0.2 }), 'rocksA'))
  add(rockB.build(rockGeo(false), wmat({ lift: 0.22 }), 'rocksB'))
  add(stump.build(stumpGeo(), wmat({ lift: 0.2 }), 'stumps'))
  add(crystal.build(crystalGeo(), wmat({ lift: 0.55 }), 'crystals'))
  add(tuft.build(tuftG, grassMat, 'grass'))
  add(tuftD.build(tuftGold, grassMat, 'grassDry'))
  add(reed.build(reedG, swayMat(0.1, THREE.DoubleSide, 0.28), 'reeds'))
  add(fern.build(fernG, swayMat(0.1, THREE.DoubleSide, 0.28), 'ferns'))
  add(flower.build(flowerGeo(), swayMat(0.08, THREE.DoubleSide, 0.32), 'flowers'))
  add(clover.build(cloverGeo(), swayMat(0.06, THREE.DoubleSide, 0.28), 'clovers'))
  add(mushR.build(mushroomGeo('#ff4d4d', '#ff8a5c', '#fff6e0'), wmat({ lift: 0.3 }), 'mushrooms'))
  add(mushV.build(mushroomGeo('#a45bff', '#ff8fe0', '#d6fbff'), wmat({ lift: 0.7 }), 'glowshrooms'))
  void ALL_ROUTES
  return out
}

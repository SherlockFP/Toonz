// Hand-built structures: village, cottages, yard fences, bridges, nests, signposts. Everything merges into a few meshes.
import * as THREE from 'three'
import { Rng } from '../core/rng'
import type { OwnerId } from '../data/types'
import { BIOME_LAYOUT, BOARD, PLAZA, YARDS, segDist, type Circle } from '../game/layout'
import { beam, merge, part, wmat, deepen, lighten } from './gfx'

export interface Lamp { x: number; y: number; z: number; on: boolean; group?: string }
export interface Win { x: number; y: number; z: number; ry: number; w: number; h: number }

export interface Built {
  parts: THREE.BufferGeometry[]
  lamps: Lamp[]
  windows: Win[]
  blockers: Circle[]
  windmill: THREE.Group
  /** flags etc. that need DoubleSide */
  flags: THREE.BufferGeometry[]
  /** where Lantern Night hangs its paper lanterns (points along the bunting strings) */
  lanterns: { x: number; y: number; z: number }[]
}

const rngS = new Rng(99)

/** Plaza props the villagers (src/entities/villagers.ts) stand at. */
export const VILLAGE_PROPS = {
  bench: { x: 11.5, z: 1.5 },
  bellPost: { x: -3.6, z: -9.6 },
  crate: { x: -10.5, z: -2.5 },
  table: { x: -17.2, z: -4.2 },
}
const M = new THREE.Matrix4()
const Q = new THREE.Quaternion()
const E = new THREE.Euler()

function place(parts: THREE.BufferGeometry[], x: number, y: number, z: number, ry: number, into: THREE.BufferGeometry[]): void {
  E.set(0, ry, 0)
  Q.setFromEuler(E)
  M.compose(new THREE.Vector3(x, y, z), Q, new THREE.Vector3(1, 1, 1))
  for (const p of parts) {
    p.applyMatrix4(M)
    into.push(p)
  }
}
const toWorld = (lx: number, ly: number, lz: number, x: number, z: number, ry: number) => {
  const c = Math.cos(ry), s = Math.sin(ry)
  return { x: x + lx * c + lz * s, y: ly, z: z - lx * s + lz * c }
}

function tri(a: number[], b: number[], c: number[], col: string, top?: string): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c], 3))
  g.computeVertexNormals()
  const k = new THREE.Color(col)
  const k2 = top ? new THREE.Color(top) : k
  g.setAttribute('color', new THREE.Float32BufferAttribute([k.r, k.g, k.b, k.r, k.g, k.b, k2.r, k2.g, k2.b], 3))
  g.setAttribute('sway', new THREE.Float32BufferAttribute([0, 0, 0], 1))
  return g
}

// ---------------------------------------------------------------- house
interface HouseOpts { w: number; d: number; h: number; wall: string; roof: string; trim?: string; door?: string; chimney?: boolean; doorX?: number }

function houseParts(o: HouseOpts, windows: Win[], x: number, z: number, ry: number): THREE.BufferGeometry[] {
  const { w, d, h } = o
  const trim = o.trim ?? '#fff6e6'
  const ps: THREE.BufferGeometry[] = []
  const base = 0.3
  ps.push(part(new THREE.BoxGeometry(w + 0.3, base, d + 0.3), '#c9b0a8', { p: [0, base / 2, 0], wob: 0.03, seed: 3 }))
  ps.push(part(new THREE.BoxGeometry(w, h, d), o.wall, { p: [0, base + h / 2, 0], wob: 0.04, seed: 5, top: lighten(o.wall, 0.12), y0: base, y1: base + h }))
  const rh = Math.min(w * 0.36, 1.9)
  const wy = base + h
  const ang = Math.atan2(rh, w / 2)
  const slope = Math.hypot(w / 2, rh) + 0.45
  for (const sgn of [-1, 1]) {
    ps.push(part(new THREE.BoxGeometry(slope, 0.2, d + 0.7), o.roof, {
      p: [sgn * (w / 4 + 0.05), wy + rh / 2 + 0.12, 0], r: [0, 0, -sgn * ang], wob: 0.02, seed: 7, top: lighten(o.roof, 0.25), y0: wy, y1: wy + rh,
    }))
    // tile stripes
    for (let i = 0; i < 4; i++) {
      const t = (i + 0.7) / 4.6
      ps.push(part(new THREE.BoxGeometry(0.06, 0.05, d + 0.72), deepen(o.roof, 0.3), {
        p: [sgn * (w / 2 * (1 - t) * 0.98 + 0.05), wy + rh * t + 0.2, 0], r: [0, 0, -sgn * ang],
      }))
    }
  }
  ps.push(part(new THREE.BoxGeometry(0.3, 0.2, d + 0.8), deepen(o.roof, 0.15), { p: [0, wy + rh + 0.2, 0] }))
  for (const sz of [-1, 1]) ps.push(tri([-w / 2, wy, sz * (d / 2 + 0.01)], [w / 2, wy, sz * (d / 2 + 0.01)], [0, wy + rh, sz * (d / 2 + 0.01)], o.wall, lighten(o.wall, 0.1)))
  // gable window
  windows.push({ ...toWorld(0, wy + rh * 0.38, d / 2 + 0.06, x, z, ry), ry, w: 0.5, h: 0.5 })
  ps.push(part(new THREE.BoxGeometry(0.66, 0.66, 0.06), trim, { p: [0, wy + rh * 0.38, d / 2 + 0.02] }))
  if (o.chimney !== false) {
    ps.push(part(new THREE.BoxGeometry(0.6, 1.5, 0.6), '#d98a72', { p: [w * 0.28, wy + rh + 0.3, -d * 0.2], wob: 0.03, top: '#f0b39a', y0: wy, y1: wy + rh + 1.1 }))
    ps.push(part(new THREE.BoxGeometry(0.8, 0.14, 0.8), '#7a5a6a', { p: [w * 0.28, wy + rh + 1.1, -d * 0.2] }))
  }
  // door + step
  const dx = o.doorX ?? 0
  ps.push(part(new THREE.BoxGeometry(1.2, 0.12, 0.7), '#d6c0b8', { p: [dx, 0.06, d / 2 + 0.4], wob: 0.02 }))
  ps.push(part(new THREE.BoxGeometry(1.0, 1.8, 0.08), o.door ?? '#c8553d', { p: [dx, base + 0.9, d / 2 + 0.03], top: lighten(o.door ?? '#c8553d', 0.2), y0: base, y1: base + 1.8 }))
  ps.push(part(new THREE.CylinderGeometry(0.5, 0.5, 0.08, 10, 1, false, 0, Math.PI), o.door ?? '#c8553d', { p: [dx, base + 1.8, d / 2 + 0.03], r: [Math.PI / 2, 0, 0] }))
  ps.push(part(new THREE.SphereGeometry(0.06, 5, 4), '#ffd23f', { p: [dx + 0.3, base + 0.9, d / 2 + 0.1] }))
  ps.push(part(new THREE.BoxGeometry(1.4, 0.1, 0.1), trim, { p: [dx, base + 2.0, d / 2 + 0.05] }))
  // front windows each side of the door (+ flower boxes)
  const wxs = [-(w / 2 - 1.1), w / 2 - 1.1].map((v) => (Math.abs(v - dx) < 1.2 ? (v < dx ? v - 0.6 : v + 0.6) : v))
  for (const wx of wxs) {
    if (Math.abs(wx) > w / 2 - 0.5) continue
    ps.push(part(new THREE.BoxGeometry(0.95, 0.95, 0.07), trim, { p: [wx, base + 1.35, d / 2 + 0.02] }))
    windows.push({ ...toWorld(wx, base + 1.35, d / 2 + 0.06, x, z, ry), ry, w: 0.72, h: 0.72 })
    ps.push(part(new THREE.BoxGeometry(1.1, 0.22, 0.28), '#a8683a', { p: [wx, base + 0.78, d / 2 + 0.17] }))
    for (let i = 0; i < 4; i++) {
      ps.push(part(new THREE.IcosahedronGeometry(0.13, 0), rngS.pick(['#ff5a8a', '#ffd23f', '#ff8a3c', '#ffffff']), { p: [wx - 0.4 + i * 0.27, base + 0.98, d / 2 + 0.17], wob: 0.03, seed: i }))
      ps.push(part(new THREE.IcosahedronGeometry(0.12, 0), '#3fbf5a', { p: [wx - 0.32 + i * 0.27, base + 0.9, d / 2 + 0.2] }))
    }
  }
  // side window
  for (const sx of [-1, 1]) {
    ps.push(part(new THREE.BoxGeometry(0.07, 0.8, 0.8), trim, { p: [sx * (w / 2 + 0.01), base + 1.4, 0] }))
    windows.push({ ...toWorld(sx * (w / 2 + 0.05), base + 1.4, 0, x, z, ry), ry: ry + sx * Math.PI / 2, w: 0.6, h: 0.6 })
  }
  return ps
}

// ---------------------------------------------------------------- fence
function fenceParts(owner: OwnerId, col: string): THREE.BufferGeometry[] {
  const y = YARDS[owner]
  const r = y.rect
  const x0 = r.x - r.w / 2 - 0.3, x1 = r.x + r.w / 2 + 0.3, z0 = r.z - r.d / 2 - 0.3, z1 = r.z + r.d / 2 + 0.3
  const ps: THREE.BufferGeometry[] = []
  // gate crossing: first point along a->b that is inside the rect
  const a = y.entrance.a, b = y.entrance.b
  let gx = b.x, gz = b.z
  for (let t = 0; t <= 1; t += 0.01) {
    const px = a.x + (b.x - a.x) * t, pz = a.z + (b.z - a.z) * t
    if (px >= x0 && px <= x1 && pz >= z0 && pz <= z1) { gx = px; gz = pz; break }
  }
  const gate = y.entrance.r + 0.25
  const edge = (ax: number, az: number, bx: number, bz: number, gateHere: boolean) => {
    const len = Math.hypot(bx - ax, bz - az)
    const n = Math.floor(len / 0.34)
    const ux = (bx - ax) / len, uz = (bz - az) / len
    const ang = Math.atan2(-uz, ux)
    for (let i = 0; i <= n; i++) {
      const px = ax + ux * (i * len) / n, pz = az + uz * (i * len) / n
      if (gateHere && Math.hypot(px - gx, pz - gz) < gate) continue
      const hgt = 0.78 + rngS.range(-0.05, 0.07)
      ps.push(part(new THREE.BoxGeometry(0.15, hgt, 0.06), col, { p: [px, hgt / 2, pz], r: [0, ang, rngS.range(-0.04, 0.04)], top: lighten(col, 0.2), y0: 0, y1: hgt }))
      ps.push(part(new THREE.ConeGeometry(0.1, 0.12, 3), col, { p: [px, hgt + 0.05, pz], r: [0, ang + Math.PI / 2, 0], s: [1, 1, 0.5] }))
    }
    // two rails, split around the gate
    for (const ry of [0.22, 0.55]) {
      const segs = gateHere ? [[0, Math.hypot(gx - ax, gz - az) - gate], [Math.hypot(gx - ax, gz - az) + gate, len]] : [[0, len]]
      for (const [s0, s1] of segs) {
        if (s1 - s0 < 0.2) continue
        ps.push(beam(ax + ux * s0, az + uz * s0, ax + ux * s1, az + uz * s1, ry, 0.07, 0.09, deepen(col, 0.12)))
      }
    }
    // posts every ~3m
    const np = Math.max(1, Math.round(len / 3))
    for (let i = 0; i <= np; i++) {
      const px = ax + ux * (i * len) / np, pz = az + uz * (i * len) / np
      if (gateHere && Math.hypot(px - gx, pz - gz) < gate - 0.05) continue
      ps.push(part(new THREE.BoxGeometry(0.22, 1.0, 0.22), lighten(col, 0.1), { p: [px, 0.5, pz], wob: 0.02 }))
      ps.push(part(new THREE.SphereGeometry(0.15, 6, 4), '#ffd23f', { p: [px, 1.07, pz] }))
    }
  }
  const gateSide = (px: number, pz: number) => (Math.abs(pz - z0) < 0.5 ? 'n' : Math.abs(pz - z1) < 0.5 ? 's' : Math.abs(px - x0) < 0.5 ? 'w' : 'e')
  const side = gateSide(gx, gz)
  edge(x0, z0, x1, z0, side === 'n')
  edge(x1, z0, x1, z1, side === 'e')
  edge(x1, z1, x0, z1, side === 's')
  edge(x0, z1, x0, z0, side === 'w')
  // gate posts: tall with caps and a little hanging flag
  const gl = [gate, -gate]
  const horiz = side === 'n' || side === 's'
  for (const s of gl) {
    const px = horiz ? gx + s : gx, pz = horiz ? gz : gz + s
    ps.push(part(new THREE.BoxGeometry(0.3, 1.5, 0.3), lighten(col, 0.15), { p: [px, 0.75, pz], wob: 0.02 }))
    ps.push(part(new THREE.ConeGeometry(0.28, 0.3, 4), '#ff5a4a', { p: [px, 1.65, pz], r: [0, Math.PI / 4, 0] }))
  }
  return ps
}

// ---------------------------------------------------------------- bridge / deck
function deck(ax: number, az: number, bx: number, bz: number, width: number, o: { y?: number; rails?: boolean; posts?: number; woodA?: string; woodB?: string; stilts?: boolean; plankW?: number }): THREE.BufferGeometry[] {
  const y = o.y ?? 0.12
  const len = Math.hypot(bx - ax, bz - az)
  const ux = (bx - ax) / len, uz = (bz - az) / len
  const nx = -uz, nz = ux
  const ang = Math.atan2(-uz, ux)
  const ps: THREE.BufferGeometry[] = []
  const pw = o.plankW ?? 0.42
  const n = Math.floor(len / (pw + 0.04))
  const A = o.woodA ?? '#d8a468', B = o.woodB ?? '#a8703e'
  // beams under the planks
  for (const s of [-0.38, 0.38]) {
    const ox = nx * width * s, oz = nz * width * s
    ps.push(beam(ax + ox, az + oz, bx + ox, bz + oz, y - 0.14, 0.2, 0.2, '#6f4a3a', { wob: 0.02 }))
  }
  // dark under-slab: the gaps between planks read as shadow instead of flickering
  ps.push(beam(ax, az, bx, bz, y - 0.05, width * 0.92, 0.06, '#4a2f3e'))
  // thick planks, hung slightly over the beams; same yaw and no overlaps (jitter caused z-fighting lines)
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n
    const cx = ax + ux * len * t, cz = az + uz * len * t
    const w = width + 0.14
    const col = i % 3 === 1 ? B : A
    ps.push(part(new THREE.BoxGeometry(pw - 0.03, 0.17, w), col, { p: [cx, y + 0.03, cz], r: [0, ang, 0], top: lighten(col, 0.14), y0: y - 0.05, y1: y + 0.11, wob: 0.01, seed: i }))
  }
  const np = o.posts ?? Math.max(2, Math.round(len / 3.4) + 1)
  for (let i = 0; i < np; i++) {
    const t = np === 1 ? 0.5 : i / (np - 1)
    for (const s of [-1, 1]) {
      const px = ax + ux * len * t + nx * (width / 2 + 0.02) * s
      const pz = az + uz * len * t + nz * (width / 2 + 0.02) * s
      const stilt = o.stilts ? 0.9 : 0
      ps.push(part(new THREE.CylinderGeometry(0.13, 0.15, 1.15 + stilt, 6), '#8a5a3a', { p: [px, 1.1 - (1.15 + stilt) / 2, pz], wob: 0.03, top: '#b0794a', y0: -0.4, y1: 1.1 }))
      ps.push(part(new THREE.SphereGeometry(0.15, 6, 4), '#b88a58', { p: [px, 1.2, pz], s: [1, 0.7, 1] }))
      ps.push(part(new THREE.TorusGeometry(0.15, 0.04, 4, 8), '#e8d9a8', { p: [px, 0.95, pz], r: [Math.PI / 2, 0, 0] }))
    }
  }
  if (o.rails !== false) {
    for (const s of [-1, 1]) {
      for (let i = 0; i < np - 1; i++) {
        const t0 = i / (np - 1), t1 = (i + 1) / (np - 1)
        const p0x = ax + ux * len * t0 + nx * (width / 2 + 0.02) * s, p0z = az + uz * len * t0 + nz * (width / 2 + 0.02) * s
        const p1x = ax + ux * len * t1 + nx * (width / 2 + 0.02) * s, p1z = az + uz * len * t1 + nz * (width / 2 + 0.02) * s
        const segs = 5
        for (let k = 0; k < segs; k++) {
          const u0 = k / segs, u1 = (k + 1) / segs
          const sag = (u: number) => 0.62 - 0.16 * Math.sin(Math.PI * u)
          ps.push(beam(p0x + (p1x - p0x) * u0, p0z + (p1z - p0z) * u0, p0x + (p1x - p0x) * u1, p0z + (p1z - p0z) * u1, (sag(u0) + sag(u1)) / 2 + 0.2, 0.05, 0.05, '#e8d4a0'))
        }
      }
    }
  }
  return ps
}

function logBridge(ax: number, az: number, bx: number, bz: number, width: number, thick: number): THREE.BufferGeometry[] {
  const len = Math.hypot(bx - ax, bz - az)
  const ux = (bx - ax) / len, uz = (bz - az) / len
  const nx = -uz, nz = ux
  const ang = Math.atan2(-uz, ux)
  const ps: THREE.BufferGeometry[] = []
  const n = Math.max(2, Math.round(width / (thick * 1.7)))
  for (let i = 0; i < n; i++) {
    const off = ((i + 0.5) / n - 0.5) * width
    const l = len * rngS.range(0.96, 1.03)
    const cx = (ax + bx) / 2 + nx * off, cz = (az + bz) / 2 + nz * off
    ps.push(part(new THREE.CylinderGeometry(thick, thick * 1.08, l, 8), i % 2 ? '#8c5a3a' : '#a06a44', { p: [cx, 0.1, cz], r: [0, ang, Math.PI / 2], wob: 0.03, seed: i, top: '#b98552', y0: -thick, y1: thick }))
  }
  // rope lashings + supports
  const nl = Math.max(2, Math.round(len / 3.6))
  for (let i = 0; i <= nl; i++) {
    const t = i / nl
    const cx = ax + ux * len * t, cz = az + uz * len * t
    ps.push(part(new THREE.BoxGeometry(0.16, 0.1, width + 0.15), '#e8d4a0', { p: [cx, 0.3, cz], r: [0, ang, 0] }))
    if (i > 0 && i < nl) for (const s of [-1, 1]) ps.push(part(new THREE.CylinderGeometry(0.16, 0.2, 1.0, 6), '#7a5a40', { p: [cx + nx * (width / 2 + 0.25) * s, -0.15, cz + nz * (width / 2 + 0.25) * s], wob: 0.03 }))
  }
  return ps
}

function stones(pts: [number, number][]): THREE.BufferGeometry[] {
  const ps: THREE.BufferGeometry[] = []
  pts.forEach(([x, z], i) => {
    const r = rngS.range(0.55, 0.78)
    // warm slate with a moss cap and a crisp foam ring (the old pale lavender disc read as a blur)
    ps.push(part(new THREE.CylinderGeometry(r * 0.92, r, 0.34, 10), '#8f8a78', { p: [x, 0.15, z], wob: 0.04, seed: i, top: '#c2b894', y0: 0, y1: 0.34, smooth: 1.2 }))
    ps.push(part(new THREE.CylinderGeometry(r * 0.72, r * 0.82, 0.07, 9), '#6fd35a', { p: [x + rngS.range(-0.08, 0.08), 0.33, z + rngS.range(-0.08, 0.08)], wob: 0.03, seed: i + 9, smooth: 1.2 }))
    ps.push(part(new THREE.TorusGeometry(r * 1.08, 0.05, 4, 16), '#f4fdff', { p: [x, 0.07, z], r: [Math.PI / 2, 0, 0] }))
  })
  return ps
}

// ---------------------------------------------------------------- nest
function nestParts(biome: string, x: number, z: number): THREE.BufferGeometry[] {
  const pal: Record<string, string[]> = {
    meadow: ['#e6b455', '#c68a3a', '#f4d98a'],
    marsh: ['#8fcf7a', '#4fa86a', '#d6c27a'],
    woods: ['#8a6a58', '#5a8a58', '#b09070'],
    bluffs: ['#9c8a96', '#c46a4a', '#e6c3a0'],
  }
  const c = pal[biome]
  const ps: THREE.BufferGeometry[] = []
  ps.push(part(new THREE.CylinderGeometry(1.5, 1.6, 0.1, 14), '#f6dc9c', { p: [x, 0.05, z], wob: 0.04, seed: 4 }))
  for (const [R, y, tube, ci] of [[1.5, 0.14, 0.2, 0], [1.62, 0.3, 0.2, 1], [1.68, 0.46, 0.17, 2], [1.58, 0.58, 0.13, 0]] as [number, number, number, number][]) {
    ps.push(part(new THREE.TorusGeometry(R, tube, 5, 22), c[ci], { p: [x, y, z], r: [Math.PI / 2, 0, rngS.range(0, 6)], wob: 0.06, seed: Math.round(R * 10) }))
  }
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * 6.28 + rngS.range(-0.1, 0.1)
    const rr = 1.65
    ps.push(part(new THREE.CylinderGeometry(0.035, 0.05, rngS.range(0.7, 1.1), 4), c[(i + 1) % 3], {
      p: [x + Math.cos(a) * rr, 0.42, z + Math.sin(a) * rr], r: [Math.sin(a) * 1.2 + rngS.range(-0.3, 0.3), 0, -Math.cos(a) * 1.2 + rngS.range(-0.3, 0.3)],
    }))
  }
  // tucked feathers and a clover sprig
  for (let i = 0; i < 5; i++) {
    const a = rngS.range(0, 6.28)
    ps.push(part(new THREE.SphereGeometry(0.13, 5, 4), '#fff6e0', { p: [x + Math.cos(a) * 1.35, 0.62, z + Math.sin(a) * 1.35], s: [0.5, 0.18, 1.6], r: [0, -a, 0] }))
  }
  for (let i = 0; i < 4; i++) {
    const a = rngS.range(0, 6.28)
    ps.push(part(new THREE.CircleGeometry(0.2, 7), '#4fe06a', { p: [x + Math.cos(a) * 1.75, 0.6, z + Math.sin(a) * 1.75], r: [-Math.PI / 2 + 0.3, 0, 0] }))
  }
  return ps
}

// ---------------------------------------------------------------- bunting
function buntingGeo(ax: number, az: number, bx: number, bz: number, y0: number, sag: number, out: THREE.BufferGeometry[], spots?: { x: number; y: number; z: number }[]): void {
  const cols = ['#ff5a6e', '#ffd23f', '#3fd0c9', '#ff8fc0', '#5fa8ff', '#7ed957', '#ff9a3a']
  const len = Math.hypot(bx - ax, bz - az)
  const n = Math.max(3, Math.floor(len / 0.9))
  const at = (t: number): [number, number, number] => [ax + (bx - ax) * t, y0 - sag * Math.sin(Math.PI * t), az + (bz - az) * t]
  const nx = -(bz - az) / len, nz = (bx - ax) / len
  const ls = Math.max(2, Math.round(len / 3.2))
  for (let i = 1; spots && i <= ls; i++) {
    const p = at(i / (ls + 1))
    spots.push({ x: p[0], y: p[1] - 0.05, z: p[2] })
  }
  for (let i = 0; i < n; i++) {
    const p0 = at(i / n), p1 = at((i + 0.85) / n)
    out.push(beam(p0[0], p0[2], p1[0], p1[2], (p0[1] + p1[1]) / 2, 0.03, 0.03, '#6a4a5a'))
    const m = at((i + 0.42) / n)
    const c = cols[i % cols.length]
    const f = 0.32
    const a: number[] = [p0[0], p0[1], p0[2]], b: number[] = [p1[0], p1[1], p1[2]], t: number[] = [m[0] + nx * 0.02, m[1] - 0.5, m[2] + nz * 0.02]
    void f
    const g1 = tri(a, b, t, c, lighten(c, 0.3))
    const g2 = tri(a, t, b, c, lighten(c, 0.3))
    for (const g of [g1, g2]) {
      const sw = g.attributes.sway as THREE.BufferAttribute
      sw.setX(2, 1)
      out.push(g)
    }
  }
}

// ---------------------------------------------------------------- everything
export function buildStructures(): Built {
  const parts: THREE.BufferGeometry[] = []
  const flags: THREE.BufferGeometry[] = []
  const lanterns: { x: number; y: number; z: number }[] = []
  const lamps: Lamp[] = []
  const windows: Win[] = []
  const blockers: Circle[] = []

  // yards: fences + cottages
  const style: Record<OwnerId, { fence: string; wall: string; roof: string; door: string }> = {
    player: { fence: '#fff7e6', wall: '#ffd84a', roof: '#e8433a', door: '#3fb8c9' },
    tansy: { fence: '#ff8a9a', wall: '#7fe3da', roof: '#ff5a7a', door: '#ffd23f' },
    bram: { fence: '#7fb8ff', wall: '#9cc4ff', roof: '#ff9a2e', door: '#2d6cdf' },
    nell: { fence: '#b8f07a', wall: '#ffa8d2', roof: '#5fcf4a', door: '#8f5cd8' },
  }
  for (const owner of Object.keys(YARDS) as OwnerId[]) {
    const y = YARDS[owner]
    const s = style[owner]
    parts.push(...fenceParts(owner, s.fence))
    const r = y.rect
    const dz = (r.z) / (r.d / 2), dx = (r.x) / (r.w / 2)
    let cx = r.x, cz = r.z, ry = Math.PI
    const w = 7, d = 5.2
    if (owner === 'player') { cx = r.x - r.w / 2 - d / 2 - 1.8; cz = r.z + 2; ry = Math.PI / 2 } // west of the yard: south side would hide the play area from the camera
    else if (Math.abs(dz) >= Math.abs(dx)) { cz = r.z + r.d / 2 + d / 2 + 2.6; ry = dz > 0 ? Math.PI : 0; if (dz < 0) cz = r.z - r.d / 2 - d / 2 - 2.6 }
    else { cx = r.x + (dx > 0 ? 1 : -1) * (r.w / 2 + d / 2 + 2.6); ry = dx > 0 ? -Math.PI / 2 : Math.PI / 2 }
    place(houseParts({ w, d, h: 2.6, wall: s.wall, roof: s.roof, door: s.door }, windows, cx, cz, ry), cx, 0, cz, ry, parts)
    blockers.push({ x: cx, z: cz, r: 4.6 })
    // pumpkins / barrel by the porch for a lived-in feel
    const c = Math.cos(ry), sn = Math.sin(ry)
    const lx = 2.4, lz = d / 2 + 0.7
    parts.push(part(new THREE.CylinderGeometry(0.35, 0.3, 0.7, 8), '#a8683a', { p: [cx + lx * c + lz * sn, 0.35, cz - lx * sn + lz * c], wob: 0.03 }))
    parts.push(part(new THREE.SphereGeometry(0.3, 7, 5), '#ff8a2a', { p: [cx - lx * c + lz * sn, 0.25, cz + lx * sn + lz * c], s: [1, 0.8, 1], wob: 0.03 }))
  }

  // village houses around the plaza
  const homes: { x: number; z: number; wall: string; roof: string; w: number; d: number }[] = [
    { x: -22, z: -1.5, wall: '#ffe6c2', roof: '#e8643a', w: 6.4, d: 4.8 },
    { x: -17.5, z: 13, wall: '#d6f5d0', roof: '#3fa8b8', w: 5.8, d: 4.6 },
    { x: 17.5, z: 13.5, wall: '#ffd0e0', roof: '#a85acb', w: 6.0, d: 4.8 },
    { x: 22, z: -1.5, wall: '#fff0a8', roof: '#d94a4a', w: 6.4, d: 4.8 },
  ]
  for (const h of homes) {
    const ry = Math.atan2(PLAZA.x - h.x, PLAZA.z - h.z)
    place(houseParts({ w: h.w, d: h.d, h: 2.5, wall: h.wall, roof: h.roof, door: rngS.pick(['#3fb8c9', '#c8553d', '#7a4ad8']) }, windows, h.x, h.z, ry), h.x, 0, h.z, ry, parts)
    blockers.push({ x: h.x, z: h.z, r: 4.3 })
  }

  // windmill
  const wm = { x: 31, z: 6 }
  const wmParts: THREE.BufferGeometry[] = [
    part(new THREE.CylinderGeometry(1.2, 1.9, 6.2, 8), '#fff0d0', { p: [0, 3.1, 0], wob: 0.05, top: '#fffaf0', y0: 0, y1: 6 }),
    part(new THREE.CylinderGeometry(2.05, 2.15, 0.9, 8), '#c9a89a', { p: [0, 0.45, 0], wob: 0.04 }),
    part(new THREE.ConeGeometry(1.7, 1.9, 8), '#e8523a', { p: [0, 7.1, 0], wob: 0.05, top: '#ff8a5a', y0: 6.2, y1: 8.1 }),
    part(new THREE.BoxGeometry(1.0, 1.7, 0.1), '#7a4ad8', { p: [0, 0.95, 1.85] }),
    part(new THREE.CylinderGeometry(0.5, 0.5, 0.1, 8, 1, false, 0, Math.PI), '#7a4ad8', { p: [0, 1.8, 1.85], r: [Math.PI / 2, 0, 0] }),
    part(new THREE.BoxGeometry(0.8, 0.8, 0.1), '#fff6e6', { p: [0, 4.2, 1.5] }),
  ]
  place(wmParts, wm.x, 0, wm.z, -0.15, parts)
  windows.push({ x: wm.x + 0.3, y: 4.2, z: wm.z + 1.6, ry: -0.15, w: 0.55, h: 0.55 })
  blockers.push({ x: wm.x, z: wm.z, r: 4.6 })
  const windmill = new THREE.Group()
  {
    const bp: THREE.BufferGeometry[] = []
    bp.push(part(new THREE.SphereGeometry(0.4, 8, 6), '#7a4a3a'))
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2
      const ca = Math.cos(a), sa = Math.sin(a)
      const arm = part(new THREE.BoxGeometry(0.16, 5.4, 0.12), '#8a5a3a', { p: [0, 3.0, 0.05] })
      const sail = part(new THREE.BoxGeometry(1.1, 3.6, 0.05), ['#ff5a6e', '#ffd23f', '#3fd0c9', '#ff9a3a'][i], { p: [0.65, 3.4, 0.08], top: '#ffffff', y0: 1.5, y1: 5.2 })
      for (const g of [arm, sail]) {
        const m = new THREE.Matrix4().makeRotationZ(a)
        g.applyMatrix4(m)
        bp.push(g)
      }
      void ca; void sa
    }
    windmill.add(new THREE.Mesh(merge(bp), wmatBlades()))
    const hub = toWorld(0, 5.2, 1.75, wm.x, wm.z, -0.15)
    windmill.position.set(hub.x, hub.y, hub.z)
    windmill.rotation.y = -0.15
    windmill.scale.setScalar(0.78)
  }

  // big plaza-rim tree is a village landmark: oak built in scatter; here a well + bench
  const well = { x: 15.4, z: 6.6 }
  parts.push(part(new THREE.CylinderGeometry(1.15, 1.2, 0.95, 10), '#c9b0a8', { p: [well.x, 0.47, well.z], wob: 0.04, top: '#e6d2c4', y0: 0, y1: 1 }))
  parts.push(part(new THREE.CylinderGeometry(0.88, 0.88, 0.05, 10), '#3fa8e8', { p: [well.x, 0.8, well.z] }))
  for (const s of [-1, 1]) parts.push(part(new THREE.CylinderGeometry(0.09, 0.09, 1.9, 6), '#8a5a3a', { p: [well.x + s * 1.0, 1.75, well.z] }))
  parts.push(beam(well.x - 1.2, well.z, well.x + 1.2, well.z, 2.65, 0.2, 0.14, '#8a5a3a'))
  for (const s of [-1, 1]) parts.push(part(new THREE.BoxGeometry(1.5, 0.12, 1.5), '#e8523a', { p: [well.x + s * 0.62, 2.9, well.z], r: [0, 0, -s * 0.55], top: '#ff8a5a', y0: 2.7, y1: 3.2 }))
  parts.push(part(new THREE.CylinderGeometry(0.2, 0.2, 0.5, 8), '#b0794a', { p: [well.x, 1.7, well.z] }))
  blockers.push({ x: well.x, z: well.z, r: 1.8 })

  // villager props: bench, bell post, lost-and-found crate, dough table
  {
    const bp = VILLAGE_PROPS.bench
    const bench: THREE.BufferGeometry[] = [
      part(new THREE.BoxGeometry(1.9, 0.09, 0.6), '#c98a52', { p: [0, 0.46, 0], wob: 0.02, top: '#e0a870', y0: 0.4, y1: 0.5 }),
      part(new THREE.BoxGeometry(1.9, 0.5, 0.08), '#b87a46', { p: [0, 0.82, -0.3], wob: 0.02 }),
      ...[-0.8, 0.8].flatMap((sx) => [
        part(new THREE.BoxGeometry(0.1, 0.46, 0.5), '#7a4a3a', { p: [sx, 0.23, 0] }),
        part(new THREE.BoxGeometry(0.1, 0.9, 0.1), '#7a4a3a', { p: [sx, 0.45, -0.3] }),
      ]),
    ]
    place(bench, bp.x, 0, bp.z, Math.atan2(PLAZA.x - bp.x, PLAZA.z - bp.z), parts)
    blockers.push({ x: bp.x, z: bp.z, r: 1.0 })

    const bl = VILLAGE_PROPS.bellPost
    parts.push(part(new THREE.CylinderGeometry(0.1, 0.14, 1.55, 6), '#8a5a3a', { p: [bl.x, 0.78, bl.z], wob: 0.03 }))
    parts.push(part(new THREE.BoxGeometry(0.1, 0.1, 0.62), '#8a5a3a', { p: [bl.x, 1.5, bl.z + 0.3] }))
    parts.push(part(new THREE.CylinderGeometry(0.1, 0.24, 0.34, 8), '#e8b53a', { p: [bl.x, 1.12, bl.z + 0.5], top: '#ffe07a', y0: 0.95, y1: 1.3 }))
    parts.push(part(new THREE.SphereGeometry(0.06, 5, 4), '#7a4a3a', { p: [bl.x, 0.93, bl.z + 0.5] }))
    parts.push(part(new THREE.ConeGeometry(0.16, 0.3, 3), '#e8433a', { p: [bl.x + 0.18, 1.62, bl.z], r: [0, 0, -Math.PI / 2], s: [1, 1, 0.3] }))
    blockers.push({ x: bl.x, z: bl.z, r: 0.5 })

    const cr = VILLAGE_PROPS.crate
    parts.push(part(new THREE.BoxGeometry(1.2, 0.72, 0.84), '#b88a54', { p: [cr.x, 0.36, cr.z], wob: 0.03, top: '#d6a870', y0: 0.3, y1: 0.76 }))
    for (const dx of [-0.35, 0.35]) parts.push(part(new THREE.BoxGeometry(0.1, 0.76, 0.88), '#8a5a3a', { p: [cr.x + dx, 0.36, cr.z] }))
    parts.push(part(new THREE.BoxGeometry(0.5, 0.28, 0.1), '#3fb8c9', { p: [cr.x - 0.25, 0.8, cr.z + 0.05], r: [0.3, 0, 0.2], wob: 0.04 })) // a scarf end
    parts.push(part(new THREE.SphereGeometry(0.17, 6, 5), '#e8433a', { p: [cr.x + 0.3, 0.82, cr.z - 0.1], wob: 0.04 })) // a mitten
    parts.push(part(new THREE.CylinderGeometry(0.06, 0.1, 0.62, 5), '#8a5a3a', { p: [cr.x + 0.1, 1.0, cr.z - 0.15], r: [0, 0, -0.35] })) // an umbrella handle
    blockers.push({ x: cr.x, z: cr.z, r: 0.8 })

    const tb = VILLAGE_PROPS.table
    parts.push(part(new THREE.BoxGeometry(1.5, 0.08, 0.8), '#e0b888', { p: [tb.x, 0.72, tb.z], wob: 0.02, top: '#fff0d0', y0: 0.68, y1: 0.76 }))
    for (const [sx, sz] of [[-0.62, -0.3], [0.62, -0.3], [-0.62, 0.3], [0.62, 0.3]]) parts.push(part(new THREE.BoxGeometry(0.1, 0.7, 0.1), '#8a5a3a', { p: [tb.x + sx, 0.35, tb.z + sz] }))
    parts.push(part(new THREE.SphereGeometry(0.28, 7, 5), '#f6e2b8', { p: [tb.x - 0.2, 0.86, tb.z], s: [1.2, 0.6, 1], wob: 0.04 })) // dough
    parts.push(part(new THREE.CylinderGeometry(0.05, 0.05, 0.5, 5), '#c98a52', { p: [tb.x + 0.4, 0.8, tb.z + 0.12], r: [0, 0, Math.PI / 2] })) // rolling pin
    blockers.push({ x: tb.x, z: tb.z, r: 0.8 })
  }

  // village board
  const bd = BOARD
  parts.push(part(new THREE.BoxGeometry(0.22, 2.7, 0.22), '#8a5a3a', { p: [bd.x - 1.55, 1.35, bd.z], wob: 0.03 }))
  parts.push(part(new THREE.BoxGeometry(0.22, 2.7, 0.22), '#8a5a3a', { p: [bd.x + 1.55, 1.35, bd.z], wob: 0.03 }))
  parts.push(part(new THREE.BoxGeometry(3.2, 1.75, 0.14), '#d09860', { p: [bd.x, 1.65, bd.z], wob: 0.02, top: '#e8b878', y0: 0.8, y1: 2.5 }))
  parts.push(part(new THREE.BoxGeometry(3.4, 0.14, 0.2), '#7a4a3a', { p: [bd.x, 0.72, bd.z + 0.02] }))
  parts.push(part(new THREE.BoxGeometry(3.4, 0.14, 0.2), '#7a4a3a', { p: [bd.x, 2.55, bd.z + 0.02] }))
  for (const sgn of [-1, 1]) parts.push(part(new THREE.BoxGeometry(2.1, 0.12, 0.8), '#e8433a', { p: [bd.x + sgn * 0.84, 3.05, bd.z], r: [0, 0, -sgn * 0.42], top: '#ff7a5a', y0: 2.8, y1: 3.4 }))
  const notes = ['#fff6d0', '#ffd0e0', '#d0f5ff', '#e0ffd0', '#fff0a0', '#ffe0c0']
  for (let i = 0; i < 7; i++) {
    const nx = bd.x - 1.2 + (i % 4) * 0.8 + rngS.range(-0.1, 0.1)
    const ny = 1.25 + Math.floor(i / 4) * 0.8 + rngS.range(-0.05, 0.05)
    parts.push(part(new THREE.BoxGeometry(0.58, 0.68, 0.03), notes[i % notes.length], { p: [nx, ny, bd.z + 0.09], r: [0, 0, rngS.range(-0.1, 0.1)] }))
    parts.push(part(new THREE.SphereGeometry(0.05, 4, 3), '#ff4d4d', { p: [nx, ny + 0.27, bd.z + 0.13] }))
  }
  lamps.push({ x: bd.x - 1.55, y: 2.95, z: bd.z + 0.3, on: true }, { x: bd.x + 1.55, y: 2.95, z: bd.z + 0.3, on: true })

  // plaza lamp posts + bunting poles
  const rim = 13.9
  for (const deg of [20, 78, 102, 141, 176, 232, 258, 282, 308, 336]) {
    const a = (deg * Math.PI) / 180
    const x = Math.cos(a) * rim, z = Math.sin(a) * rim
    parts.push(part(new THREE.CylinderGeometry(0.1, 0.14, 2.4, 6), '#4a3a5a', { p: [x, 1.2, z], wob: 0.02 }))
    parts.push(part(new THREE.BoxGeometry(0.34, 0.1, 0.34), '#4a3a5a', { p: [x, 2.45, z] }))
    parts.push(part(new THREE.ConeGeometry(0.28, 0.25, 4), '#4a3a5a', { p: [x, 3.0, z], r: [0, Math.PI / 4, 0] }))
    lamps.push({ x, y: 2.72, z, on: true })
  }
  const poleAngles = [69.5, 110.5, 146.5, 192, 246, 294, 343.5]
  const poles = poleAngles.map((deg) => {
    const a = (deg * Math.PI) / 180
    return { x: Math.cos(a) * 14.6, z: Math.sin(a) * 14.6 }
  })
  poles.forEach((p, i) => {
    parts.push(part(new THREE.CylinderGeometry(0.1, 0.16, 4.4, 6), '#8a5a3a', { p: [p.x, 2.2, p.z], wob: 0.03 }))
    parts.push(part(new THREE.SphereGeometry(0.18, 6, 4), '#ffd23f', { p: [p.x, 4.5, p.z] }))
    const q = poles[(i + 1) % poles.length]
    if (i === 1 || i === 2) return // skip spans over the busiest yard entrances
    buntingGeo(p.x, p.z, q.x, q.z, 4.2, 0.9, flags, lanterns)
  })
  // bunting between the first house and the lamp row on the west
  buntingGeo(poles[3].x, poles[3].z, homes[0].x + 2.5, homes[0].z + 1.6, 4.0, 0.7, flags, lanterns)

  // forks: signposts
  const signAt: [number, number, number, number][] = [[-4.8, -22, 1, 0.4], [16.2, -17.6, 1, -0.5], [-16.2, -17.6, 1, 0.5], [-4.6, -77.4, 1, 0.3]]
  signAt.forEach(([x, z, , rot], i) => {
    parts.push(part(new THREE.CylinderGeometry(0.1, 0.14, 2.4, 6), '#8a5a3a', { p: [x, 1.2, z], wob: 0.03 }))
    const colr = ['#ffd23f', '#3fd0c9', '#ff7a8a'][i % 3]
    parts.push(part(new THREE.BoxGeometry(1.5, 0.4, 0.07), '#d09860', { p: [x + 0.55, 2.0, z], r: [0, rot, 0], wob: 0.02 }))
    parts.push(part(new THREE.ConeGeometry(0.28, 0.5, 3), '#d09860', { p: [x + 1.5, 2.0, z], r: [0, rot, -Math.PI / 2], s: [1, 1, 0.3] }))
    parts.push(part(new THREE.BoxGeometry(1.2, 0.34, 0.07), colr, { p: [x - 0.45, 1.5, z], r: [0, -rot, 0] }))
    parts.push(part(new THREE.SphereGeometry(0.17, 6, 4), '#e8433a', { p: [x, 2.55, z] }))
  })

  // crossings
  const meadow = BIOME_LAYOUT.meadow
  void meadow
  parts.push(...deck(0, -34.2, 0, -41.8, 3.5, { y: 0.14 })) // footbridge
  parts.push(...logBridge(-12, -34.6, -12, -41.4, 2.4, 0.34)) // log, hedge route
  parts.push(...stones([[17.2, -35.4], [18.4, -36.7], [17.1, -37.8], [18.5, -38.9], [17.3, -40.0], [18.2, -41.2]]))
  parts.push(...deck(26, -16.0, 48.4, -23.5, 3.3, { y: 0.14, stilts: true, woodA: '#e0a868', woodB: '#b87a46' })) // boardwalk
  parts.push(...logBridge(-26, -16.0, -48.4, -23.5, 3.0, 0.4)) // log bridge, woods
  // bank steps for each crossing end so planks meet the ground
  for (const [x, z, w] of [[0, -33.7, 3.6], [0, -42.3, 3.6]] as [number, number, number][]) parts.push(part(new THREE.BoxGeometry(w, 0.1, 0.8), '#c99a5a', { p: [x, 0.05, z], wob: 0.02 }))

  // bluffs: cliff outcrop (the step the ladder hangs on)
  const strata = ['#e8845a', '#f7b27a', '#d96a4a', '#ffc896', '#e07a52']
  for (let i = 0; i < 5; i++) {
    const w = 7.2 - i * 0.55 + rngS.range(-0.3, 0.3)
    parts.push(part(new THREE.BoxGeometry(w, 0.62, 2.7), strata[i], { p: [-2 + rngS.range(-0.2, 0.2), 0.31 + i * 0.58, -84.1 + rngS.range(-0.15, 0.15)], wob: 0.16, seed: i + 2, top: lighten(strata[i], 0.18), y0: i * 0.58, y1: i * 0.58 + 0.62 }))
  }
  parts.push(part(new THREE.IcosahedronGeometry(1.2, 0), '#ffb27a', { p: [-4.8, 0.8, -83.4], wob: 0.2, seed: 5 }))
  blockers.push({ x: -2, z: -84, r: 4 })

  // nests
  for (const b of Object.values(BIOME_LAYOUT)) {
    parts.push(...nestParts(b.id, b.nest.x, b.nest.z))
    blockers.push({ x: b.nest.x, z: b.nest.z, r: 3 })
  }

  void segDist
  return { parts, lamps, windows, blockers, windmill, flags, lanterns }
}

let bladeMat: THREE.MeshToonMaterial | null = null
function wmatBlades(): THREE.MeshToonMaterial {
  bladeMat ??= wmat({ lift: 0.25, side: THREE.DoubleSide })
  return bladeMat
}

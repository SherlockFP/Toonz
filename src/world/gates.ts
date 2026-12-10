// Biome gates: closed-state props that pop away (and open-state props that pop in) when a project is funded.
import * as THREE from 'three'
import { Rng } from '../core/rng'
import type { Ctx } from '../game/context'
import type { ProjectId } from '../data/types'
import { beam, deepen, lighten, merge, part, wmat } from './gfx'
import type { Lamp } from './structures'

interface Gate {
  project: ProjectId
  closed: THREE.Object3D
  opened: THREE.Object3D | null
  at: THREE.Vector3
  burst: 'dust' | 'leaves' | 'sparkle'
  isOpen: boolean
  /** 0 = fully closed look, 1 = fully open look */
  t: number
  onOpen?: () => void
  onClose?: () => void
}

export interface Gates {
  /** lantern posts etc. that stay forever */
  staticParts: THREE.BufferGeometry[]
  refresh(): void
  update(dt: number): void
}

const rng = new Rng(31337)

function hedgeRow(cx: number, cz: number, ax: number, az: number, len: number): THREE.BufferGeometry[] {
  const ps: THREE.BufferGeometry[] = []
  const n = Math.max(2, Math.round(len / 0.95))
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n - 0.5
    const x = cx + ax * len * t, z = cz + az * len * t
    ps.push(part(new THREE.IcosahedronGeometry(0.98, 1), '#1f9a4a', { p: [x, 0.8, z], s: [1, 0.95, 1.12], wob: 0.2, seed: i + 1, top: '#7fe65a', y0: 0.1, y1: 1.8, sway: 2 }))
    ps.push(part(new THREE.IcosahedronGeometry(0.72, 1), '#2cae52', { p: [x + rng.range(-0.2, 0.2), 1.45, z + rng.range(-0.2, 0.2)], wob: 0.16, seed: i + 8, top: '#a4f06a', y0: 0.9, y1: 2.1, sway: 2 }))
    for (let k = 0; k < 3; k++) {
      const a = rng.range(0, 6.28)
      ps.push(part(new THREE.SphereGeometry(0.075, 5, 4), '#ff4d6d', { p: [x + Math.cos(a) * 0.95, rng.range(0.6, 1.6), z + Math.sin(a) * 0.95] }))
    }
  }
  return ps
}

function ropeBetween(a: THREE.Vector3, b: THREE.Vector3, sag: number, col: string, thick = 0.05, segs = 6): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = []
  const at = (u: number): [number, number, number] => [a.x + (b.x - a.x) * u, a.y + (b.y - a.y) * u - sag * Math.sin(Math.PI * u), a.z + (b.z - a.z) * u]
  for (let k = 0; k < segs; k++) {
    const p = at(k / segs), q = at((k + 1) / segs)
    const dx = q[0] - p[0], dy = q[1] - p[1], dz = q[2] - p[2]
    const len = Math.hypot(dx, dy, dz)
    const g = part(new THREE.CylinderGeometry(thick, thick, len, 4), col, { p: [0, 0, 0] })
    // orient the cylinder (y axis) along d
    const dir = new THREE.Vector3(dx, dy, dz).normalize()
    const q4 = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir)
    const m = new THREE.Matrix4().compose(new THREE.Vector3((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2), q4, new THREE.Vector3(1, 1, 1))
    g.applyMatrix4(m)
    out.push(g)
  }
  return out
}

export function buildGates(ctx: Ctx, lamps: Lamp[], addMesh: (o: THREE.Object3D) => void): Gates {
  const gates: Gate[] = []
  const staticParts: THREE.BufferGeometry[] = []
  const mk = (parts: THREE.BufferGeometry[], cx: number, cz: number, sway = 0.05, side: THREE.Side = THREE.FrontSide): THREE.Mesh => {
    const g = merge(parts)
    g.translate(-cx, 0, -cz)
    const m = new THREE.Mesh(g, wmat({ sway, lift: 0.22, side }))
    m.position.set(cx, 0, cz)
    return m
  }

  // ---- meadow: hedge gap
  {
    const cx = -5.5, cz = -26.4
    const ax = 0.625, az = -0.78
    staticParts.push(...hedgeRow(cx + ax * 5.1, cz + az * 5.1, ax, az, 3.2), ...hedgeRow(cx - ax * 5.1, cz - az * 5.1, ax, az, 3.2))
    // end posts so the flanks read as a trimmed hedge with an opening
    const closed = mk(hedgeRow(cx, cz, ax, az, 3.8), cx, cz, 0.05)
    gates.push({ project: 'hedgeGap', closed, opened: null, at: new THREE.Vector3(cx, 0, cz), burst: 'leaves', isOpen: false, t: 0 })
  }

  // ---- marsh: broken boardwalk + rope barricade
  {
    const X = 24.5
    const zs = [-21.5, -18.1, -12.7, -5.0, -2.2]
    const ps: THREE.BufferGeometry[] = []
    for (const z of zs) {
      ps.push(part(new THREE.CylinderGeometry(0.2, 0.26, 2.2, 6), '#8a5a3a', { p: [X, 1.1, z], wob: 0.04, top: '#c28a52', y0: 0, y1: 2.2 }))
      ps.push(part(new THREE.SphereGeometry(0.26, 6, 4), '#ff5a4a', { p: [X, 2.3, z] }))
      ps.push(part(new THREE.TorusGeometry(0.24, 0.05, 4, 8), '#e8d4a0', { p: [X, 1.8, z], r: [Math.PI / 2, 0, 0] }))
    }
    for (let i = 0; i < zs.length - 1; i++) ps.push(...ropeBetween(new THREE.Vector3(X, 1.9, zs[i]), new THREE.Vector3(X, 1.9, zs[i + 1]), 0.5, '#f4e2b0', 0.07))
    const plank = (x: number, z: number, y: number, ry: number, rz: number, c: string) =>
      ps.push(part(new THREE.BoxGeometry(1.7 + rng.range(-0.3, 0.3), 0.1, 0.34), c, { p: [x, y, z], r: [0, ry, rz], wob: 0.02, top: lighten(c, 0.12), y0: y - 0.1, y1: y + 0.1 }))
    const cols = ['#b98a5a', '#a67a4a', '#d4a574', '#8f6a45']
    for (let i = 0; i < 12; i++) plank(X - 0.5 + rng.range(-0.7, 0.7), -15.5 + rng.range(-1.3, 1.3), 0.08 + i * 0.045, rng.range(0, 3.14), rng.range(-0.25, 0.25), rng.pick(cols))
    for (let i = 0; i < 5; i++) plank(X - 0.4 + rng.range(-0.6, 0.6), -8.6 + rng.range(-1.0, 1.0), 0.08 + i * 0.05, rng.range(0, 3.14), rng.range(-0.2, 0.2), rng.pick(cols))
    // tilted, splintered stub that used to be the boardwalk
    for (let i = 0; i < 4; i++) ps.push(part(new THREE.BoxGeometry(0.4, 0.1, 2.6 - i * 0.5), '#c99358', { p: [X - 1.2 - i * 0.5, 0.18 + i * 0.03, -15.6 + i * 0.25], r: [0, 0.05 * i, 0.15], wob: 0.03 }))
    // hanging sign
    ps.push(part(new THREE.BoxGeometry(1.9, 0.95, 0.08), '#fff0c8', { p: [X, 1.15, -12.7], r: [0, Math.PI / 2, 0], wob: 0.01 }))
    ps.push(part(new THREE.BoxGeometry(1.5, 0.12, 0.1), '#e8433a', { p: [X + 0.02, 1.2, -12.7], r: [0, Math.PI / 2, 0.0] }))
    ps.push(part(new THREE.BoxGeometry(1.0, 0.12, 0.1), '#e8433a', { p: [X + 0.02, 1.0, -12.7], r: [0, Math.PI / 2, 0.5] }))
    ps.push(part(new THREE.BoxGeometry(1.0, 0.12, 0.1), '#e8433a', { p: [X + 0.02, 1.0, -12.7], r: [0, Math.PI / 2, -0.5] }))
    const closed = mk(ps, X, -12)
    gates.push({ project: 'boardwalk', closed, opened: null, at: new THREE.Vector3(X, 0.5, -12), burst: 'dust', isOpen: false, t: 0 })
  }

  // ---- woods: unlit lantern posts + vines
  {
    const F = { x: -20, z: -14 }
    const angs = [158, 170, 222.5, 292, 305]
    const posts = angs.map((d) => {
      const a = (d * Math.PI) / 180
      return new THREE.Vector3(F.x + Math.cos(a) * 5.6, 0, F.z + Math.sin(a) * 5.6)
    })
    for (const p of posts) {
      staticParts.push(part(new THREE.CylinderGeometry(0.12, 0.17, 2.6, 6), '#5a4a6a', { p: [p.x, 1.3, p.z], wob: 0.03 }))
      staticParts.push(part(new THREE.CylinderGeometry(0.08, 0.1, 0.3, 6), '#3a2f4a', { p: [p.x, 2.7, p.z] }))
      staticParts.push(part(new THREE.ConeGeometry(0.3, 0.28, 4), '#3a2f4a', { p: [p.x, 3.3, p.z], r: [0, Math.PI / 4, 0] }))
      lamps.push({ x: p.x, y: 2.95, z: p.z, on: false, group: 'woods' })
    }
    const ps: THREE.BufferGeometry[] = []
    for (let i = 0; i < posts.length - 1; i++) {
      const a = posts[i].clone().setY(2.5), b = posts[i + 1].clone().setY(2.5)
      const gap = a.distanceTo(b)
      if (gap < 2) continue
      ps.push(...ropeBetween(a, b, 0.7, '#2f7a4a', 0.07, 8))
      ps.push(...ropeBetween(a.clone().setY(1.6), b.clone().setY(1.6), 0.45, '#3f9a58', 0.06, 8))
      const n = Math.round(gap * 2.2)
      for (let k = 1; k < n; k++) {
        const u = k / n
        const x = a.x + (b.x - a.x) * u, z = a.z + (b.z - a.z) * u
        const hang = rng.range(0.5, 1.4)
        const y = 2.5 - 0.7 * Math.sin(Math.PI * u)
        ps.push(part(new THREE.CylinderGeometry(0.025, 0.02, hang, 4), '#2f7a4a', { p: [x, y - hang / 2, z], sway: 2.6 }))
        ps.push(part(new THREE.IcosahedronGeometry(0.17, 0), rng.pick(['#4fc86a', '#7fe08a', '#b57cff']), { p: [x, y - hang, z], wob: 0.04, seed: k, sway: 2.6 }))
      }
    }
    const cx = F.x - 4, cz = F.z - 4
    const closed = mk(ps, cx, cz, 0.08, THREE.DoubleSide)
    const g: Gate = { project: 'lanterns', closed, opened: null, at: new THREE.Vector3(cx, 1.5, cz), burst: 'sparkle', isOpen: false, t: 0 }
    g.onOpen = () => lamps.filter((l) => l.group === 'woods').forEach((l) => (l.on = true))
    g.onClose = () => lamps.filter((l) => l.group === 'woods').forEach((l) => (l.on = false))
    gates.push(g)
  }

  // ---- bluffs: bare cliff walls close both starts; the ladder appears on the outcrop
  {
    const strata = ['#e8845a', '#f7b27a', '#d96a4a', '#ffc896', '#e07a52']
    const wall = (cx: number, cz: number, ang: number, len: number) => {
      const ps: THREE.BufferGeometry[] = []
      for (let i = 0; i < 6; i++) {
        ps.push(part(new THREE.BoxGeometry(len - i * 0.4, 0.74, 2.4), deepen(strata[(i + 2) % 5], 0.25), { p: [cx, 0.37 + i * 0.7, cz], r: [0, ang, 0], wob: 0.16, seed: i + 11, top: strata[(i + 2) % 5], y0: i * 0.7, y1: i * 0.7 + 0.74 }))
      }
      ps.push(part(new THREE.IcosahedronGeometry(0.9, 0), '#ffb27a', { p: [cx + 0.6, 3.1, cz], wob: 0.18, seed: 3 }))
      return ps
    }
    const ps = [...wall(-9.7, -83.0, 1.18, 5.6), ...wall(4.9, -83.4, -0.846, 6.2)]
    const cx = -2.4, cz = -83.2
    const closed = mk(ps, cx, cz, 0)
    // rope ladder
    const lp: THREE.BufferGeometry[] = []
    const lx = -2.2, lz = -82.6
    for (const s of [-0.45, 0.45]) lp.push(part(new THREE.CylinderGeometry(0.045, 0.045, 3.3, 5), '#e8d4a0', { p: [lx + s, 1.6, lz], sway: 3 }))
    for (let i = 0; i < 9; i++) lp.push(part(new THREE.BoxGeometry(1.0, 0.07, 0.09), '#a06a44', { p: [lx, 0.3 + i * 0.33, lz], wob: 0.01, sway: 3 }))
    lp.push(part(new THREE.BoxGeometry(1.5, 0.14, 0.2), '#7a4a3a', { p: [lx, 3.35, lz - 0.15] }))
    lp.push(part(new THREE.SphereGeometry(0.1, 5, 4), '#ffd23f', { p: [lx - 0.45, 3.3, lz + 0.05] }), part(new THREE.SphereGeometry(0.1, 5, 4), '#ffd23f', { p: [lx + 0.45, 3.3, lz + 0.05] }))
    const opened = mk(lp, lx, lz, 0.04)
    opened.visible = false
    gates.push({ project: 'ladder', closed, opened, at: new THREE.Vector3(cx, 1.2, cz), burst: 'dust', isOpen: false, t: 0 })
  }

  // ---- meadow nest landmark: tall pole + bright flag + ring of flowers and stones, so the nest reads as "the goal"
  {
    const nx = 0, nz = -64
    const px = nx + 2.6
    staticParts.push(part(new THREE.CylinderGeometry(0.09, 0.14, 7.2, 6), '#8a5a3a', { p: [px, 3.6, nz], wob: 0.03, top: '#c28a52', y0: 0, y1: 7 }))
    staticParts.push(part(new THREE.SphereGeometry(0.2, 6, 5), '#ffd23f', { p: [px, 7.3, nz] }))
    const fl: THREE.BufferGeometry[] = []
    for (let i = 0; i < 4; i++) {
      fl.push(part(new THREE.BoxGeometry(0.55, 0.9, 0.04), i % 2 ? '#ffd23f' : '#ff3d7f', { p: [px + 0.3 + i * 0.5, 6.5 - i * 0.05, nz], sway: 7 }))
    }
    addMesh(mk(fl, px, nz, 0.35, THREE.DoubleSide))
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * 6.283 + rng.range(-0.08, 0.08), r = 3.5 + rng.range(-0.15, 0.25)
      const x = nx + Math.cos(a) * r, z = nz + Math.sin(a) * r
      if (i % 3 === 2) staticParts.push(part(new THREE.IcosahedronGeometry(0.22, 0), '#b8b0c8', { p: [x, 0.14, z], wob: 0.06, seed: i }))
      else {
        staticParts.push(part(new THREE.CylinderGeometry(0.02, 0.025, 0.4, 4), '#3fae52', { p: [x, 0.2, z], sway: 0.4 }))
        staticParts.push(part(new THREE.SphereGeometry(0.14, 5, 4), ['#ff5a8a', '#ffd23f', '#ffffff'][i % 3], { p: [x, 0.42, z], sway: 0.4 }))
      }
    }
  }

  // ---- meadow north edge: low post-and-rail fence arcing along the field rim, open only at the bluffs fork
  {
    const fx = 0, fz = -62, R = 16.2
    const pt = (deg: number): [number, number] => [fx + R * Math.sin((deg * Math.PI) / 180), fz - R * Math.cos((deg * Math.PI) / 180)]
    const post = (x: number, z: number) => part(new THREE.CylinderGeometry(0.07, 0.09, 1.15, 5), '#a8743f', { p: [x, 0.57, z], wob: 0.03 })
    for (const sgn of [-1, 1]) {
      for (let d = 17; d < 84; d += 6) {
        const [ax, az] = pt(sgn * d), [bx, bz] = pt(sgn * (d + 6))
        staticParts.push(post(ax, az), beam(ax, az, bx, bz, 0.95, 0.07, 0.12, '#d9a566'), beam(ax, az, bx, bz, 0.55, 0.07, 0.12, '#c48e52'))
        if ((d - 17) % 12 === 0) staticParts.push(part(new THREE.IcosahedronGeometry(0.55, 1), '#2cae52', { p: [(ax + bx) / 2, 0.4, (az + bz) / 2 - 0.5], s: [1.3, 0.8, 1], wob: 0.14, seed: d, top: '#8be85a', y0: 0, y1: 0.9, sway: 2 }))
      }
      const [ex, ez] = pt(sgn * 83)
      staticParts.push(post(ex, ez))
    }
  }

  // ---- closed-gate rope barrier with a ladder sign: bluffs (gone once the ladder is funded)
  {
    const z = -80.6, xa = -5.2, xb = 3.4, mid = (xa + xb) / 2
    const ps: THREE.BufferGeometry[] = []
    for (const x of [xa, xb, mid]) {
      ps.push(part(new THREE.CylinderGeometry(0.1, 0.14, x === mid ? 3.3 : 1.5, 6), '#8a5a3a', { p: [x, x === mid ? 1.65 : 0.75, z], wob: 0.03, top: '#c28a52', y0: 0, y1: 2 }))
      if (x !== mid) ps.push(part(new THREE.SphereGeometry(0.2, 6, 4), '#ff5a4a', { p: [x, 1.55, z] }))
    }
    for (const y of [1.25, 0.7]) {
      ps.push(...ropeBetween(new THREE.Vector3(xa, y, z), new THREE.Vector3(mid, y, z), 0.25, '#f4e2b0', 0.1))
      ps.push(...ropeBetween(new THREE.Vector3(mid, y, z), new THREE.Vector3(xb, y, z), 0.25, '#f4e2b0', 0.1))
    }
    // sign board with a painted ladder
    ps.push(part(new THREE.BoxGeometry(2.0, 1.5, 0.1), '#fff0c8', { p: [mid, 2.3, z + 0.02], wob: 0.01 }))
    ps.push(part(new THREE.BoxGeometry(2.1, 0.12, 0.14), '#e8433a', { p: [mid, 3.05, z + 0.02] }), part(new THREE.BoxGeometry(2.1, 0.12, 0.14), '#e8433a', { p: [mid, 1.55, z + 0.02] }))
    for (const s of [-0.38, 0.38]) ps.push(part(new THREE.BoxGeometry(0.12, 1.2, 0.06), '#7a4a3a', { p: [mid + s, 2.3, z + 0.09] }))
    for (let i = 0; i < 4; i++) ps.push(part(new THREE.BoxGeometry(0.76, 0.09, 0.06), '#a06a44', { p: [mid, 1.85 + i * 0.3, z + 0.09] }))
    gates.push({ project: 'ladder', closed: mk(ps, mid, z, 0.02), opened: null, at: new THREE.Vector3(mid, 1, z), burst: 'dust', isOpen: false, t: 0 })
  }

  for (const g of gates) {
    addMesh(g.closed)
    if (g.opened) addMesh(g.opened)
  }

  const apply = (g: Gate) => {
    const s = g.t
    // closed: pops up slightly then shrinks to nothing; opened: grows in
    const k = s < 0.25 ? 1 + s * 0.6 : Math.max(0, 1.15 * (1 - (s - 0.25) / 0.75))
    g.closed.visible = s < 1
    g.closed.scale.setScalar(Math.max(0.001, k))
    if (g.opened) {
      g.opened.visible = s > 0.4
      const o = Math.min(1, Math.max(0, (s - 0.4) / 0.6))
      g.opened.scale.set(1, 0.2 + 0.8 * o, 1)
      g.opened.scale.setScalar(Math.max(0.001, 0.4 + 0.6 * o))
    }
  }

  const refresh = () => {
    for (const g of gates) {
      const want = ctx.state.projects.includes(g.project)
      if (want && !g.isOpen) {
        g.isOpen = true
        ctx.fx.burst(g.burst, g.at, 18)
        ctx.fx.burst('sparkle', g.at, 10)
        g.onOpen?.()
      } else if (!want && g.isOpen) {
        g.isOpen = false
        g.onClose?.()
      }
    }
  }
  // initial state without poof
  for (const g of gates) {
    if (ctx.state.projects.includes(g.project)) {
      g.isOpen = true
      g.t = 1
      g.onOpen?.()
    }
    apply(g)
  }

  void beam; void deepen
  return {
    staticParts,
    refresh,
    update(dt) {
      for (const g of gates) {
        const goal = g.isOpen ? 1 : 0
        if (g.t !== goal) {
          g.t = goal > g.t ? Math.min(goal, g.t + dt / 0.6) : Math.max(goal, g.t - dt / 0.6)
          apply(g)
        }
      }
    },
  }
}

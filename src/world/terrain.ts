// Ground: a soft painted canvas texture (biome blends, patches, baked contact shadows) plus ONE crisp vector-flat mesh
// for everything with an edge (paths, plaza, forks, nests, lawns, banks). Sharp at any zoom, no feathering.
import { CONNECTORS } from '../game/layout'
import * as THREE from 'three'
import { Rng } from '../core/rng'
import type { BiomeId } from '../data/types'
import {
  ALL_COVERS, ALL_ROUTES, ALL_WATER, BIOME_LAYOUT, PLAZA, YARDS, biomeAt,
  type Pt,
} from '../game/layout'
import type { Ctx } from '../game/context'
import { deepen, wmat } from './gfx'

export const X0 = -118
export const X1 = 118
export const Z0 = -178
export const Z1 = 78

export interface PathSeg { pts: Pt[]; r: number }

/** Decorative links from the plaza to each biome fork (the layout has no walkable strip there). */
export { CONNECTORS }

/** Per-biome ground + path palette: each biome gets its own ground hue and a path that contrasts with it. */
export const PALETTE: Record<BiomeId | 'village', { ground: string; ground2: string; sand: string; edge: string; straw: string }> = {
  village: { ground: '#84e064', ground2: '#b6f07a', sand: '#fbeabb', edge: '#e2b57e', straw: '#f0d890' },
  meadow: { ground: '#6fd65a', ground2: '#a6eb6a', sand: '#fae8b4', edge: '#e0b378', straw: '#f0d890' },
  marsh: { ground: '#27bfa0', ground2: '#6fe0c4', sand: '#f7efc9', edge: '#cdb98a', straw: '#e9e3a8' },
  woods: { ground: '#3a5cc0', ground2: '#6f86ea', sand: '#f4a85c', edge: '#b9692f', straw: '#e08a4a' },
  bluffs: { ground: '#cf6a48', ground2: '#e98e66', sand: '#fff1d6', edge: '#dfb98f', straw: '#ffe0b0' },
}

export function allPathSegs(): PathSeg[] {
  const out: PathSeg[] = [...CONNECTORS]
  for (const r of ALL_ROUTES) out.push({ pts: r.points, r: r.r })
  for (const y of Object.values(YARDS)) out.push({ pts: [y.entrance.a, y.entrance.b], r: y.entrance.r })
  return out
}

const rgba = (c: string, a: number) => {
  const [r, g, b] = srgbHex(c)
  return `rgba(${r},${g},${b},${a})`
}
// THREE.Color converts to linear; convert back to sRGB bytes for canvas
const srgbHex = (c: string) => {
  const k = new THREE.Color(c)
  const o = { r: 0, g: 0, b: 0 }
  k.getRGB(o, THREE.SRGBColorSpace)
  return [Math.round(o.r * 255), Math.round(o.g * 255), Math.round(o.b * 255)]
}

export interface Shadow { x: number; z: number; r: number }

/** Flat, coloured, camera-facing-up triangles painted in submission order (no depth write): crisp 2D vector art on the ground. */
class Flat {
  pos: number[] = []
  col: number[] = []
  private k = new THREE.Color()
  private c(hexCol: string) { return this.k.set(hexCol) }
  /** one triangle, wound so it faces up whatever order the caller used */
  private tri(a: number[], b: number[], c: number[], k: THREE.Color): void {
    const up = (b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1])
    for (const q of up >= 0 ? [a, b, c] : [a, c, b]) {
      this.pos.push(q[0], 0, q[1])
      this.col.push(k.r, k.g, k.b)
    }
  }
  poly(pts: [number, number][], color: string): void {
    const k = this.c(color)
    for (let i = 1; i < pts.length - 1; i++) this.tri(pts[0], pts[i], pts[i + 1], k)
  }
  disc(x: number, z: number, r: number, color: string, seg = 56): void {
    this.poly(Array.from({ length: seg }, (_, i) => [x + Math.cos((i / seg) * 6.2832) * r, z + Math.sin((i / seg) * 6.2832) * r] as [number, number]), color)
  }
  ring(x: number, z: number, r0: number, r1: number, color: string, seg = 72, a0 = 0, a1 = 6.2832): void {
    const k = this.c(color)
    for (let i = 0; i < seg; i++) {
      const u = a0 + ((a1 - a0) * i) / seg, v = a0 + ((a1 - a0) * (i + 1)) / seg
      const A = [x + Math.cos(u) * r0, z + Math.sin(u) * r0], B = [x + Math.cos(u) * r1, z + Math.sin(u) * r1]
      const C = [x + Math.cos(v) * r1, z + Math.sin(v) * r1], D = [x + Math.cos(v) * r0, z + Math.sin(v) * r0]
      this.tri(A, B, C, k)
      this.tri(A, C, D, k)
    }
  }
  ellipse(x: number, z: number, rx: number, rz: number, rot: number, color: string): void {
    const c = Math.cos(rot), s = Math.sin(rot)
    this.poly(Array.from({ length: 20 }, (_, i) => {
      const a = (i / 20) * 6.2832
      const px = Math.cos(a) * rx, pz = Math.sin(a) * rz
      return [x + px * c - pz * s, z + px * s + pz * c] as [number, number]
    }), color)
  }
  /** convex rounded rectangle (fan) */
  rrect(x: number, z: number, w: number, d: number, rad: number, color: string): void {
    const r = Math.min(rad, w / 2, d / 2)
    const pts: [number, number][] = []
    const corners: [number, number, number][] = [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]]
    for (const [sx, sz, q] of corners) {
      for (let i = 0; i <= 6; i++) {
        const a = (q * Math.PI) / 2 + (i / 6) * (Math.PI / 2)
        pts.push([x + sx * (w / 2 - r) + Math.cos(a) * r, z + sz * (d / 2 - r) + Math.sin(a) * r])
      }
    }
    this.poly(pts, color)
  }
  /** constant-width ribbon with mitred joins and flat (butt) ends: no rounded caps */
  ribbon(pts: Pt[], half: number, color: string): void {
    const n = pts.length
    if (n < 2) return
    const segN: [number, number][] = []
    for (let i = 0; i < n - 1; i++) {
      const dx = pts[i + 1].x - pts[i].x, dz = pts[i + 1].z - pts[i].z
      const l = Math.hypot(dx, dz) || 1
      segN.push([-dz / l, dx / l])
    }
    const L: [number, number][] = [], R: [number, number][] = []
    for (let i = 0; i < n; i++) {
      const a = segN[Math.max(0, i - 1)], b = segN[Math.min(n - 2, i)]
      let nx = a[0] + b[0], nz = a[1] + b[1]
      const nl = Math.hypot(nx, nz) || 1
      nx /= nl; nz /= nl
      const m = half / Math.max(0.5, nx * b[0] + nz * b[1])
      L.push([pts[i].x + nx * m, pts[i].z + nz * m])
      R.push([pts[i].x - nx * m, pts[i].z - nz * m])
    }
    for (let i = 0; i < n - 1; i++) {
      this.poly([L[i], L[i + 1], R[i + 1], R[i]], color)
    }
  }
  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry()
    const n = this.pos.length / 3
    const nm = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) nm[i * 3 + 1] = 1
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3))
    g.setAttribute('normal', new THREE.BufferAttribute(nm, 3))
    g.setAttribute('sway', new THREE.BufferAttribute(new Float32Array(n), 1))
    return g
  }
}

export interface TerrainView {
  mesh: THREE.Object3D
  /** wet 0..1: shower darkening + cool tint; night 0..1: deep indigo-teal tint (keeps ground and paths saturated, never grey) */
  setGrade(wet: number, night: number): void
}

const WET = new THREE.Color('#a8bcf0')
/** wet sand goes darker and richer, not grey */
const WET_PATH = new THREE.Color('#ffc890')
const NIGHT = new THREE.Color('#4a4ee0')

export function buildTerrain(ctx: Ctx, shadows: Shadow[] = []): TerrainView {
  const S = ctx.quality === 'low' ? 3 : 5
  const W = Math.round((X1 - X0) * S)
  const H = Math.round((Z1 - Z0) * S)
  const cv = document.createElement('canvas')
  cv.width = W
  cv.height = H
  const g = cv.getContext('2d')!
  const rng = new Rng(20260)
  const rr = (a: number, b: number) => rng.range(a, b)

  // ---- 1. biome colour field: small canvas, blurred by sampling, upscaled with smoothing
  const CELL = 1.5
  const gw = Math.ceil((X1 - X0) / CELL)
  const gh = Math.ceil((Z1 - Z0) / CELL)
  const small = document.createElement('canvas')
  small.width = gw
  small.height = gh
  const sg = small.getContext('2d')!
  const img = sg.createImageData(gw, gh)
  const base: Record<string, number[]> = {}
  for (const k of Object.keys(PALETTE) as (BiomeId | 'village')[]) base[k] = srgbHex(PALETTE[k].ground)
  const K = 5
  const R = 5
  for (let j = 0; j < gh; j++) {
    for (let i = 0; i < gw; i++) {
      const cx = X0 + (i + 0.5) * CELL
      const cz = Z0 + (j + 0.5) * CELL
      let r = 0, gg = 0, b = 0
      for (let a = 0; a < K; a++) {
        for (let c = 0; c < K; c++) {
          const col = base[biomeAt(cx + ((a - (K - 1) / 2) / K) * 2 * R, cz + ((c - (K - 1) / 2) / K) * 2 * R)]
          r += col[0]; gg += col[1]; b += col[2]
        }
      }
      const o = (j * gw + i) * 4
      img.data[o] = r / (K * K)
      img.data[o + 1] = gg / (K * K)
      img.data[o + 2] = b / (K * K)
      img.data[o + 3] = 255
    }
  }
  sg.putImageData(img, 0, 0)
  g.imageSmoothingEnabled = true
  g.imageSmoothingQuality = 'high'
  g.drawImage(small, 0, 0, W, H)

  g.setTransform(S, 0, 0, S, -X0 * S, -Z0 * S) // draw in metres from here on

  const dot = (x: number, z: number, rx: number, rz: number, rot: number, fill: string, alpha = 1) => {
    g.globalAlpha = alpha
    g.fillStyle = fill
    g.beginPath()
    g.ellipse(x, z, rx, rz, rot, 0, Math.PI * 2)
    g.fill()
    g.globalAlpha = 1
  }
  const bAt = (x: number, z: number) => biomeAt(x, z)

  // ---- 2. very soft large-scale two-tone variation (no small noise)
  const nBlot = Math.round(((X1 - X0) * (Z1 - Z0)) / 400)
  for (let i = 0; i < nBlot; i++) {
    const x = rr(X0, X1), z = rr(Z0, Z1)
    const d = PALETTE[bAt(x, z)]
    dot(x, z, rr(9, 18), rr(7, 13), rr(0, 3.14), i % 2 ? d.ground2 : deepen(d.ground, 0.1), 0.2)
  }
  // bluffs strata: broad warm bands
  for (let i = 0; i < 70; i++) {
    const z = rr(-178, -78)
    const x = rr(X0, X1)
    g.globalAlpha = rr(0.14, 0.26)
    g.fillStyle = rng.pick(['#f08a5a', '#b9503a', '#f7b087', '#d9684a'])
    g.beginPath()
    g.ellipse(x, z, rr(6, 18), rr(0.5, 1.3), rr(-0.15, 0.15), 0, Math.PI * 2)
    g.fill()
    g.globalAlpha = 1
  }

  // ---- 3. hiding patches: richer, deeper green so cover reads on the ground too
  for (const c of ALL_COVERS) {
    if (!c.hides) continue
    const b = bAt(c.x, c.z)
    const grad = g.createRadialGradient(c.x, c.z, c.r * 0.4, c.x, c.z, c.r * 1.5)
    const col = c.kind === 'reeds' ? '#1fa88a' : c.kind === 'ferns' ? '#2a8a6f' : b === 'bluffs' ? '#c8a040' : '#3fb84a'
    grad.addColorStop(0, col)
    grad.addColorStop(1, rgba(col, 0))
    g.globalAlpha = 0.8
    g.fillStyle = grad
    g.beginPath()
    g.arc(c.x, c.z, c.r * 1.5, 0, Math.PI * 2)
    g.fill()
    g.globalAlpha = 1
  }

  // ---- 4. baked contact shadow under every prop (violet, so shade stays colourful)
  for (const s of shadows) {
    const gr = g.createRadialGradient(s.x + 0.25, s.z + 0.3, s.r * 0.15, s.x + 0.25, s.z + 0.3, s.r)
    gr.addColorStop(0, 'rgba(48,24,96,0.42)')
    gr.addColorStop(0.6, 'rgba(48,24,96,0.22)')
    gr.addColorStop(1, 'rgba(48,24,96,0)')
    g.fillStyle = gr
    g.beginPath()
    g.arc(s.x + 0.25, s.z + 0.3, s.r, 0, Math.PI * 2)
    g.fill()
  }
  g.setTransform(1, 0, 0, 1, 0, 0)

  const tex = new THREE.CanvasTexture(cv)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = Math.min(4, ctx.renderer.capabilities.getMaxAnisotropy())
  tex.generateMipmaps = true
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.magFilter = THREE.LinearFilter
  const mat = wmat({ map: tex, lift: 0.08 })
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(X1 - X0, Z1 - Z0), mat)
  ground.rotation.x = -Math.PI / 2
  ground.position.set((X0 + X1) / 2, 0, (Z0 + Z1) / 2)
  ground.name = 'ground'
  ground.renderOrder = -10

  // ================= vector layer: edges -> fills -> details, painted in this order =================
  const f = new Flat()
  const P = PLAZA
  const village = PALETTE.village

  // water banks: dark rim + pale sand strip (the water shader adds the foam line)
  for (const w of ALL_WATER) {
    f.rrect(w.x, w.z, w.w + 3.4, w.d + 3.4, 2.6, '#ecdc9c')
    f.rrect(w.x, w.z, w.w + 1.5, w.d + 1.5, 2.1, '#8a6a4a')
  }
  // lily-pad pond beside the marsh nest (signature scatter)
  {
    const px = 71, pz = -33
    f.disc(px, pz, 2.5, '#1f8f9a', 40)
    f.disc(px, pz, 2.2, '#35c4cc', 40)
    f.ring(px, pz, 1.2, 1.35, '#8fe8e8', 20, 0.4, 2.2)
    for (const [dx, dz, r, rot] of [[-0.9, 0.5, 0.6, 0.5], [0.8, -0.6, 0.5, 2.2], [0.5, 0.9, 0.45, 4.0], [-0.4, -0.9, 0.4, 5.3]] as const) {
      f.poly([[px + dx, pz + dz], ...Array.from({ length: 14 }, (_, i) => {
        const a = rot + 0.4 + (i / 13) * (6.2832 - 0.8)
        return [px + dx + Math.cos(a) * r, pz + dz + Math.sin(a) * r] as [number, number]
      })], '#4bd878')
      f.disc(px + dx + 0.04, pz + dz, r * 0.25, '#ff8fc0', 8)
    }
  }

  // path edges (slightly darker line, hard edged) ...
  const segs: { pts: Pt[]; r: number; pal: (typeof PALETTE)['village'] }[] = [
    ...CONNECTORS.map((c) => ({ pts: c.pts, r: c.r, pal: village })),
    ...ALL_ROUTES.map((r) => ({ pts: r.points, r: r.r, pal: PALETTE[r.biome] })),
    ...Object.values(YARDS).map((y) => ({ pts: [y.entrance.a, y.entrance.b], r: y.entrance.r, pal: village })),
  ]
  for (const sgm of segs) f.ribbon(sgm.pts, sgm.r + 0.22, sgm.pal.edge)
  f.disc(P.x, P.z, P.r + 0.45, '#c4835a', 96)
  for (const b of Object.values(BIOME_LAYOUT)) {
    f.disc(b.fork.x, b.fork.z, b.fork.r + 0.25, PALETTE[b.id].edge, 40)
    f.disc(b.nest.x, b.nest.z, 3.45, PALETTE[b.id].edge, 40)
  }
  // ... then fills
  for (const sgm of segs) f.ribbon(sgm.pts, sgm.r, sgm.pal.sand)
  f.disc(P.x, P.z, P.r, village.sand, 96)
  for (const b of Object.values(BIOME_LAYOUT)) {
    f.disc(b.fork.x, b.fork.z, b.fork.r, PALETTE[b.id].sand, 40)
    f.disc(b.nest.x, b.nest.z, 3.05, PALETTE[b.id].straw, 40)
  }

  // yard lawns: plain flat green with a crisp border line
  for (const y of Object.values(YARDS)) {
    const r = y.rect
    f.rrect(r.x, r.z, r.w + 1.1, r.d + 1.1, 1.2, '#6fcf4f')
    f.rrect(r.x, r.z, r.w + 0.8, r.d + 0.8, 1, '#98ee6a')
    f.disc(y.mat.x, y.mat.z, y.mat.r + 1.1, '#f1d58f', 32)
  }

  // plaza: 2-tone cobble ring, inner line, medallion
  const NC = 72
  for (let i = 0; i < NC; i++) {
    const a0 = (i / NC) * 6.2832, a1 = ((i + 1) / NC) * 6.2832
    f.ring(P.x, P.z, P.r - 3.3, P.r - 1.1, i % 2 ? '#fff3d6' : '#f4d8a2', 1, a0, a1)
  }
  f.ring(P.x, P.z, P.r - 1.2, P.r - 0.95, '#e0a878', 96)
  f.ring(P.x, P.z, P.r - 3.45, P.r - 3.2, '#e0a878', 96)
  f.ring(P.x, P.z, P.r - 5.6, P.r - 5.3, '#efc9a2', 96)
  const med = (rad: number, col: string) => f.disc(P.x, P.z, rad, col, 48)
  med(3.7, '#d9784a'); med(3.3, '#fff2d2'); med(2.75, '#3fc2b0'); med(2.4, '#fff2d2')
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2
    f.ellipse(P.x + Math.cos(a) * 1.25, P.z + Math.sin(a) * 1.25, 0.95, 0.38, a, i % 2 ? '#ffd23f' : '#ff7a8a')
  }
  med(0.55, '#ffd23f')

  const flatMat = wmat({ lift: 0.08, flat: true })
  const flatMesh = new THREE.Mesh(f.geometry(), flatMat)
  flatMesh.position.y = 0.004
  flatMesh.name = 'flatArt'
  flatMesh.renderOrder = -9
  flatMesh.frustumCulled = false

  const root = new THREE.Group()
  root.add(ground, flatMesh)

  const tint = new THREE.Color()
  return {
    mesh: root,
    setGrade(wet, night) {
      tint.set('#ffffff').lerp(WET, wet * 0.5).multiplyScalar(1 - wet * 0.14).lerp(NIGHT, night * 0.68).multiplyScalar(1 - night * 0.22)
      mat.color.copy(tint)
      flatMat.color.set('#ffffff').lerp(WET_PATH, wet * 0.7).multiplyScalar(1 - wet * 0.1).lerp(NIGHT, night * 0.68).multiplyScalar(1 - night * 0.22)
    },
  }
}

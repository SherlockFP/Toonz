// Ground: one painted canvas texture (biome blends, paths, cobbled plaza, lawns, shores) on a single plane.
import { CONNECTORS } from '../game/layout'
import * as THREE from 'three'
import { Rng } from '../core/rng'
import { BIOME_DEFS } from '../data/creatures'
import type { BiomeId } from '../data/types'
import {
  ALL_COVERS, ALL_ROUTES, ALL_WATER, BIOME_LAYOUT, PLAZA, YARDS, biomeAt,
  type Pt,
} from '../game/layout'
import type { Ctx } from '../game/context'
import { mixHex, deepen, lighten, wmat } from './gfx'

export const X0 = -118
export const X1 = 118
export const Z0 = -178
export const Z1 = 78

export interface PathSeg { pts: Pt[]; r: number }

/** Decorative links from the plaza to each biome fork (the layout has no walkable strip there). */
export { CONNECTORS }

const PATH_COL: Record<BiomeId | 'village', { sand: string; edge: string }> = {
  village: { sand: '#fbeabb', edge: '#e8c08a' },
  meadow: { sand: '#fae8b4', edge: '#e6bb80' },
  marsh: { sand: '#efcfa2', edge: '#c88f6c' },
  woods: { sand: '#e0b07d', edge: '#a86f55' },
  bluffs: { sand: '#fff2d6', edge: '#d0704c' },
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
const hex = (c: string) => {
  const k = new THREE.Color(c)
  return [Math.round(k.r * 255), Math.round(k.g * 255), Math.round(k.b * 255)]
}
// THREE.Color converts to linear; convert back to sRGB bytes for canvas
const srgbHex = (c: string) => {
  const k = new THREE.Color(c)
  const o = { r: 0, g: 0, b: 0 }
  k.getRGB(o, THREE.SRGBColorSpace)
  return [Math.round(o.r * 255), Math.round(o.g * 255), Math.round(o.b * 255)]
}
void hex

export function buildTerrain(ctx: Ctx): { mesh: THREE.Mesh; update(): void } {
  const S = ctx.quality === 'low' ? 6 : 9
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
  const base: Record<string, number[]> = {
    village: srgbHex(mixHex(BIOME_DEFS.meadow.ground, '#9af26a', 0.45)),
    meadow: srgbHex(BIOME_DEFS.meadow.ground),
    marsh: srgbHex(BIOME_DEFS.marsh.ground),
    woods: srgbHex(BIOME_DEFS.woods.ground),
    bluffs: srgbHex(BIOME_DEFS.bluffs.ground),
  }
  const K = 5
  const R = 6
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
  const def = (b: BiomeId | 'village') => BIOME_DEFS[b === 'village' ? 'meadow' : b]

  // ---- 2. painterly blotches: light + deep patches per biome so grass never reads as flat fill
  const nBlot = Math.round(((X1 - X0) * (Z1 - Z0)) / 30)
  for (let i = 0; i < nBlot; i++) {
    const x = rr(X0, X1), z = rr(Z0, Z1)
    const b = bAt(x, z)
    const d = def(b)
    const k = rng.next()
    const col = k < 0.45 ? d.ground2 : k < 0.8 ? deepen(d.ground, 0.18) : lighten(d.ground, 0.3)
    dot(x, z, rr(1.6, 5), rr(1.4, 3.8), rr(0, 3.14), col, rr(0.18, 0.4))
  }
  // biome flavour
  for (let i = 0; i < 700; i++) {
    const x = rr(-40, 40), z = rr(-76, -24)
    dot(x, z, rr(0.6, 1.6), rr(0.5, 1.2), rr(0, 3), '#ffe46b', 0.22) // buttery clover patches
  }
  for (let i = 0; i < 380; i++) {
    const x = rr(X0, X1), z = rr(-120, -6)
    if (bAt(x, z) !== 'marsh') continue
    dot(x, z, rr(0.8, 2.4), rr(0.6, 1.6), rr(0, 3), rng.chance(0.5) ? '#2fb59a' : '#b9a36a', 0.3)
  }
  for (let i = 0; i < 520; i++) {
    const x = rr(X0, X1), z = rr(-120, -6)
    if (bAt(x, z) !== 'woods') continue
    dot(x, z, rr(0.4, 1.1), rr(0.3, 0.8), rr(0, 3), rng.pick(['#b57cff', '#ff8fd0', '#2b8a5e', '#e6c15a']), 0.35) // leaf litter
  }
  // bluffs strata: broad warm bands
  for (let i = 0; i < 70; i++) {
    const z = rr(-178, -78)
    const x = rr(X0, X1)
    g.globalAlpha = rr(0.12, 0.25)
    g.fillStyle = rng.pick(['#ff9b57', '#ffcf8a', '#e66f4a', '#ffe0b0'])
    g.beginPath()
    g.ellipse(x, z, rr(6, 18), rr(0.5, 1.3), rr(-0.15, 0.15), 0, Math.PI * 2)
    g.fill()
    g.globalAlpha = 1
  }

  // ---- 3. grass tick marks
  const nTicks = Math.round(((X1 - X0) * (Z1 - Z0)) * 0.55)
  g.lineCap = 'round'
  g.lineWidth = 0.075
  for (let i = 0; i < nTicks; i++) {
    const x = rr(X0, X1), z = rr(Z0, Z1)
    const d = def(bAt(x, z))
    g.strokeStyle = rng.chance(0.5) ? lighten(d.ground2, 0.25) : deepen(d.ground, 0.3)
    g.globalAlpha = 0.55
    const h = rr(0.12, 0.28)
    const lean = rr(-0.1, 0.1)
    g.beginPath()
    g.moveTo(x, z)
    g.lineTo(x + lean, z - h)
    g.moveTo(x + 0.1, z + 0.02)
    g.lineTo(x + 0.1 - lean * 0.6, z - h * 0.8)
    g.stroke()
  }
  g.globalAlpha = 1
  // tiny painted flowers
  for (let i = 0; i < 4200; i++) {
    const x = rr(X0, X1), z = rr(Z0, Z1)
    const b = bAt(x, z)
    if (b === 'bluffs' && rng.chance(0.7)) continue
    const pal = b === 'woods' ? ['#d9b3ff', '#8fd0ff', '#ffffff'] : b === 'bluffs' ? ['#ff8a5c', '#ffd23f'] : ['#ffffff', '#ffe34d', '#ff8fc0', '#ffffff', '#b9a6ff']
    dot(x, z, 0.07, 0.07, 0, rng.pick(pal), 0.95)
  }

  // ---- 4. water shores (wet sand rim; the water mesh sits on top)
  for (const w of ALL_WATER) {
    const rim = (pad: number, col: string, a: number) => {
      g.globalAlpha = a
      g.fillStyle = col
      g.beginPath()
      g.roundRect(w.x - w.w / 2 - pad, w.z - w.d / 2 - pad, w.w + pad * 2, w.d + pad * 2, Math.min(2 + pad, w.d / 2 + pad))
      g.fill()
      g.globalAlpha = 1
    }
    rim(2.4, '#d8c27a', 0.35)
    rim(1.7, '#ecd994', 0.9)
    rim(1.15, '#c9a96a', 1)
    rim(0.5, '#8a6f5a', 1)
    for (let i = 0; i < 160; i++) {
      const a = rng.next() * Math.PI * 2
      dot(w.x + Math.cos(a) * (w.w / 2 + 1.3), w.z + Math.sin(a) * (w.d / 2 + 1.3), rr(0.06, 0.18), rr(0.05, 0.12), 0, rng.pick(['#a6a1b8', '#fff1c9', '#8c7f9e']), 0.9)
    }
  }

  // ---- 5. hiding patches: richer, deeper green so cover reads on the ground too
  for (const c of ALL_COVERS) {
    if (!c.hides) continue
    const b = bAt(c.x, c.z)
    const grad = g.createRadialGradient(c.x, c.z, c.r * 0.4, c.x, c.z, c.r * 1.5)
    const col = c.kind === 'reeds' ? '#2da784' : c.kind === 'ferns' ? '#2a7d57' : b === 'bluffs' ? '#9ec04a' : '#3fb84a'
    grad.addColorStop(0, col)
    grad.addColorStop(1, rgba(col, 0))
    g.globalAlpha = 0.85
    g.fillStyle = grad
    g.beginPath()
    g.arc(c.x, c.z, c.r * 1.5, 0, Math.PI * 2)
    g.fill()
    g.globalAlpha = 1
  }

  // ---- 6. paths
  const strokePath = (pts: Pt[], r: number, col: { sand: string; edge: string }) => {
    const draw = (w: number, style: string, a: number) => {
      g.globalAlpha = a
      g.strokeStyle = style
      g.lineWidth = w
      g.lineJoin = 'round'
      g.lineCap = 'round'
      g.beginPath()
      pts.forEach((p, i) => (i ? g.lineTo(p.x, p.z) : g.moveTo(p.x, p.z)))
      g.stroke()
      g.globalAlpha = 1
    }
    draw(r * 2 + 1.6, col.edge, 0.22)
    draw(r * 2 + 0.9, col.edge, 0.4)
    draw(r * 2 + 0.34, col.edge, 1)
    draw(r * 2 - 0.1, col.sand, 1)
    draw(r * 1.1, lighten(col.sand, 0.4), 0.35)
    // pebbles along the edges + worn speckles
    for (let s = 0; s < pts.length - 1; s++) {
      const a = pts[s], b = pts[s + 1]
      const len = Math.hypot(b.x - a.x, b.z - a.z)
      const nx = -(b.z - a.z) / len, nz = (b.x - a.x) / len
      const n = Math.round(len * 2.2)
      for (let i = 0; i < n; i++) {
        const t = rng.next()
        const side = rng.chance(0.5) ? 1 : -1
        const off = side * (r - 0.1 + rr(-0.15, 0.55))
        const px = a.x + (b.x - a.x) * t + nx * off
        const pz = a.z + (b.z - a.z) * t + nz * off
        dot(px, pz, rr(0.06, 0.17), rr(0.05, 0.12), rr(0, 3), rng.pick(['#b7a98e', '#fff0cf', '#9b8a86', '#e8b98a', '#c2b39b']), 1)
      }
      for (let i = 0; i < len * r * 3; i++) {
        const t = rng.next()
        const off = rr(-r, r) * 0.9
        dot(a.x + (b.x - a.x) * t + nx * off, a.z + (b.z - a.z) * t + nz * off, 0.05, 0.04, 0, rng.chance(0.5) ? deepen(col.sand, 0.12) : lighten(col.sand, 0.35), 0.7)
      }
    }
  }
  for (const c of CONNECTORS) strokePath(c.pts, c.r, PATH_COL.village)
  for (const r of ALL_ROUTES) strokePath(r.points, r.r, PATH_COL[r.biome])
  for (const y of Object.values(YARDS)) strokePath([y.entrance.a, y.entrance.b], y.entrance.r, PATH_COL.village)

  // forks: round sandy checkpoints
  for (const b of Object.values(BIOME_LAYOUT)) {
    const col = PATH_COL[b.id]
    dot(b.fork.x, b.fork.z, b.fork.r + 0.7, b.fork.r + 0.7, 0, col.edge, 0.3)
    dot(b.fork.x, b.fork.z, b.fork.r + 0.2, b.fork.r + 0.2, 0, col.edge, 0.8)
    dot(b.fork.x, b.fork.z, b.fork.r - 0.15, b.fork.r - 0.15, 0, col.sand, 1)
    for (let i = 0; i < 30; i++) {
      const a = rng.next() * 6.28, d = rr(0.4, b.fork.r - 0.3)
      dot(b.fork.x + Math.cos(a) * d, b.fork.z + Math.sin(a) * d, 0.06, 0.05, 0, lighten(col.sand, 0.4), 0.8)
    }
  }

  // ---- 7. nest fields: trampled lighter ring + straw clearing around each nest
  for (const b of Object.values(BIOME_LAYOUT)) {
    const f = b.field
    for (let k = 0; k < 6; k++) dot(f.x, f.z, f.r * (0.5 + k * 0.085), f.r * (0.5 + k * 0.085), 0, lighten(BIOME_DEFS[b.id].ground2, 0.25), 0.07)
    dot(b.nest.x, b.nest.z, 3.6, 3.6, 0, '#d9b86e', 0.25)
    dot(b.nest.x, b.nest.z, 3.1, 3.1, 0, '#f0d890', 0.75)
    for (let i = 0; i < 90; i++) {
      const a = rng.next() * 6.28, d = rr(0.3, 3.4)
      dot(b.nest.x + Math.cos(a) * d, b.nest.z + Math.sin(a) * d, rr(0.1, 0.22), 0.025, rr(0, 3), rng.pick(['#c28f3d', '#fff0b0', '#e3b25b']), 0.8)
    }
  }

  // ---- 8. yard lawns (mown stripes)
  for (const y of Object.values(YARDS)) {
    const r = y.rect
    g.fillStyle = '#a2f272'
    g.globalAlpha = 0.95
    g.beginPath()
    g.roundRect(r.x - r.w / 2 - 0.4, r.z - r.d / 2 - 0.4, r.w + 0.8, r.d + 0.8, 1)
    g.fill()
    g.globalAlpha = 1
    g.fillStyle = '#8be860'
    for (let x = -r.w / 2; x < r.w / 2; x += 2.4) g.fillRect(r.x + x, r.z - r.d / 2, 1.2, r.d)
    g.strokeStyle = '#6fcf4f'
    g.lineWidth = 0.35
    g.beginPath()
    g.roundRect(r.x - r.w / 2 - 0.4, r.z - r.d / 2 - 0.4, r.w + 0.8, r.d + 0.8, 1)
    g.stroke()
    // dirt skirt where the path enters
    dot(y.mat.x, y.mat.z, y.mat.r + 1.1, y.mat.r + 1.1, 0, '#f1d58f', 0.85)
  }

  // ---- 9. plaza cobbles
  const P = PLAZA
  dot(P.x, P.z, P.r + 0.7, P.r + 0.7, 0, '#c58a5c', 0.5)
  dot(P.x, P.z, P.r + 0.25, P.r + 0.25, 0, '#b5764f', 1)
  dot(P.x, P.z, P.r, P.r, 0, '#d9c4b4', 1)
  const cobbles = ['#f6e8d0', '#fbf0dc', '#f0dcc0', '#e6dcd6', '#fdf3e4', '#f2d6bc', '#dfd6e6']
  const ring = ['#e89a74', '#f0aa86', '#dc8a64', '#f4b896']
  for (let rad = 0.55; rad < P.r - 0.2; rad += 0.64) {
    const n = Math.floor((Math.PI * 2 * rad) / 0.7)
    const outer = rad > P.r - 1.6
    for (let i = 0; i < n; i++) {
      const a = ((i + rng.next() * 0.3) / n) * Math.PI * 2 + rad
      const rad2 = rad + rr(-0.05, 0.05)
      dot(P.x + Math.cos(a) * rad2, P.z + Math.sin(a) * rad2, 0.37, 0.31, a + Math.PI / 2, outer ? rng.pick(ring) : rng.pick(cobbles), 1)
    }
  }
  // centre medallion
  const med = (rad: number, col: string) => dot(P.x, P.z, rad, rad, 0, col, 1)
  med(3.6, '#e08a5c'); med(3.25, '#fff2d2'); med(2.7, '#4fc9b8'); med(2.35, '#fff2d2')
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2
    dot(P.x + Math.cos(a) * 1.25, P.z + Math.sin(a) * 1.25, 0.95, 0.38, a, i % 2 ? '#ffd23f' : '#ff7a8a', 1)
  }
  med(0.55, '#ffd23f')
  // grass nibbling the plaza rim
  g.lineWidth = 0.09
  for (let i = 0; i < 260; i++) {
    const a = rng.next() * 6.28
    const x = P.x + Math.cos(a) * (P.r + 0.1), z = P.z + Math.sin(a) * (P.r + 0.1)
    g.strokeStyle = '#4fbf48'
    g.beginPath()
    g.moveTo(x, z)
    g.lineTo(x + Math.cos(a) * 0.3, z + Math.sin(a) * 0.3 - 0.1)
    g.stroke()
  }

  g.setTransform(1, 0, 0, 1, 0, 0)

  const tex = new THREE.CanvasTexture(cv)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = Math.min(4, ctx.renderer.capabilities.getMaxAnisotropy())
  tex.generateMipmaps = true
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.magFilter = THREE.LinearFilter
  const mat = wmat({ map: tex, lift: 0.08 })
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(X1 - X0, Z1 - Z0), mat)
  mesh.rotation.x = -Math.PI / 2
  mesh.position.set((X0 + X1) / 2, 0, (Z0 + Z1) / 2)
  mesh.name = 'ground'
  mesh.renderOrder = -10
  return { mesh, update() {} }
}

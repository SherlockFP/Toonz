// Tiny geometry builder: primitives with baked vertex colours + matching outline hulls, merged into one mesh per pivot.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { gradientMap } from '../../render/toon'

export type V3 = readonly [number, number, number]
export type Kind = 'sph' | 'sphLo' | 'sphHi' | 'sphLoHi' | 'hullSph' | 'hullSphHi' | 'cone' | 'cyl' | 'oct' | 'box' | 'fan'

const unit = new Map<string, THREE.BufferGeometry>()
function strip(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const n = g.index ? g.toNonIndexed() : g
  n.deleteAttribute('uv')
  return n
}
function unitGeo(kind: Kind, taper = 1): THREE.BufferGeometry {
  const key = kind + taper
  let g = unit.get(key)
  if (g) return g
  switch (kind) {
    case 'sph': g = new THREE.SphereGeometry(1, 9, 6); break
    case 'sphHi': g = new THREE.SphereGeometry(1, 12, 8); break
    case 'sphLoHi': g = new THREE.SphereGeometry(1, 8, 6); break
    case 'hullSphHi': g = new THREE.SphereGeometry(1, 9, 6); break
    case 'hullSph': g = new THREE.SphereGeometry(1, 7, 5); break
    case 'sphLo': g = new THREE.SphereGeometry(1, 6, 4); break
    case 'cone': g = new THREE.ConeGeometry(1, 2, 6, 1); break
    case 'cyl': g = new THREE.CylinderGeometry(taper, 1, 2, 6, 1); break
    case 'oct': g = new THREE.OctahedronGeometry(1, 0); break
    case 'box': g = new THREE.BoxGeometry(2, 2, 2); break
    case 'fan': {
      // half disc in the xy plane (y >= 0), thin along z
      const h = new THREE.CylinderGeometry(1, 1, 2, 9, 1, false, Math.PI / 2, Math.PI)
      h.rotateX(Math.PI / 2)
      g = h
      break
    }
  }
  g = strip(g)
  unit.set(key, g)
  return g
}

const tmpM = new THREE.Matrix4()
const tmpQ = new THREE.Quaternion()
const tmpE = new THREE.Euler()
const tmpP = new THREE.Vector3()
const tmpS = new THREE.Vector3()
const shadeC = new THREE.Color()
const inkC = new THREE.Color(0x2b1d3a)

function flipWinding(g: THREE.BufferGeometry) {
  for (const a of [g.attributes.position, g.attributes.normal] as THREE.BufferAttribute[]) {
    for (let i = 0; i < a.count; i += 3) {
      const x = a.getX(i + 1), y = a.getY(i + 1), z = a.getZ(i + 1)
      a.setXYZ(i + 1, a.getX(i + 2), a.getY(i + 2), a.getZ(i + 2))
      a.setXYZ(i + 2, x, y, z)
    }
  }
}

export interface AddOpts {
  /** outline hull (default true) */
  ol?: boolean
  /** bottom darkening 0..1 (default .32) */
  ao?: number
  taper?: number
  /** override outline thickness for this prim */
  t?: number
}

export class B {
  geos: THREE.BufferGeometry[] = []
  hulls: THREE.BufferGeometry[] = []
  ox: number
  oy: number
  oz: number
  thick: number
  /** spheres whose largest radius is below this (local units) use the low-poly sphere; 0 = off */
  lodR: number
  /** smoother spheres (big characters seen up close) */
  hi = false
  constructor(ox = 0, oy = 0, oz = 0, thick = 0.05, lodR = 0) {
    this.ox = ox; this.oy = oy; this.oz = oz; this.thick = thick; this.lodR = lodR
  }

  add(kind: Kind, color: THREE.ColorRepresentation, p: V3, s: V3, r: V3 = [0, 0, 0], o: AddOpts = {}): this {
    if (kind === 'sph' && Math.max(s[0], s[1], s[2]) < this.lodR) kind = 'sphLo'
    const big = kind === 'sph'
    if (this.hi) { if (kind === 'sph') kind = 'sphHi'; else if (kind === 'sphLo') kind = 'sphLoHi' }
    const u = unitGeo(kind, o.taper ?? 1)
    const g = u.clone()
    const base = new THREE.Color(color)
    shadeC.copy(base).offsetHSL(0.035, 0.1, -0.2)
    const pos = g.attributes.position as THREE.BufferAttribute
    const col = new Float32Array(pos.count * 3)
    const ao = o.ao ?? 0.32
    const c = new THREE.Color()
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i)
      const t = kind === 'fan' ? 1 - y * 0.5 : 1 - THREE.MathUtils.clamp(y * 0.5 + 0.5, 0, 1)
      c.copy(base).lerp(shadeC, ao * Math.pow(t, 1.3))
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3))
    tmpQ.setFromEuler(tmpE.set(r[0], r[1], r[2]))
    tmpP.set(p[0] - this.ox, p[1] - this.oy, p[2] - this.oz)
    g.applyMatrix4(tmpM.compose(tmpP, tmpQ, tmpS.set(s[0], s[1], s[2])))
    this.geos.push(g)
    if (o.ol !== false) {
      // hull: cheaper unit shape (spheres inflated to stay circumscribed), inverted winding so it bakes into the same mesh
      const h = (big ? unitGeo(this.hi ? 'hullSphHi' : 'hullSph') : u).clone()
      const k = big ? (this.hi ? 1.05 : 1.07) : kind === 'sphLo' ? 1.12 : kind === 'sphLoHi' ? 1.08 : 1
      const t = o.t ?? this.thick
      h.applyMatrix4(tmpM.compose(tmpP, tmpQ, tmpS.set(s[0] * k + t, s[1] * k + t, s[2] * k + t)))
      flipWinding(h)
      const n = h.attributes.position.count
      const hc = new Float32Array(n * 3)
      for (let i = 0; i < n; i++) { hc[i * 3] = inkC.r; hc[i * 3 + 1] = inkC.g; hc[i * 3 + 2] = inkC.b }
      h.setAttribute('color', new THREE.BufferAttribute(hc, 3))
      this.hulls.push(h)
    }
    return this
  }

  sph(color: THREE.ColorRepresentation, p: V3, s: V3, o?: AddOpts, r?: V3) { return this.add('sph', color, p, s, r, o) }
  lo(color: THREE.ColorRepresentation, p: V3, s: V3, o?: AddOpts, r?: V3) { return this.add('sphLo', color, p, s, r, o) }
  cone(color: THREE.ColorRepresentation, p: V3, s: V3, r?: V3, o?: AddOpts) { return this.add('cone', color, p, s, r, o) }
  box(color: THREE.ColorRepresentation, p: V3, s: V3, r?: V3, o?: AddOpts) { return this.add('box', color, p, s, r, o) }
  oct(color: THREE.ColorRepresentation, p: V3, s: V3, r?: V3, o?: AddOpts) { return this.add('oct', color, p, s, r, o) }

  /** tapered rod from a (radius r0) to b (radius r1) */
  tube(color: THREE.ColorRepresentation, a: V3, b: V3, r0: number, r1: number, o: AddOpts & { caps?: boolean } = {}): this {
    const dir = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2])
    const len = dir.length()
    dir.normalize()
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir)
    const e = new THREE.Euler().setFromQuaternion(q)
    const mid: V3 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]
    this.add('cyl', color, mid, [r0, len / 2, r0], [e.x, e.y, e.z], { ...o, taper: r1 / r0 })
    if (o.caps) this.add('sphLo', color, b, [r1, r1, r1], undefined, o)
    return this
  }

  /** merge into one mesh; a truthy `outline` bakes the ink hull into the same geometry (one draw call). Returns null when empty. */
  build(mat: THREE.Material, outline: unknown): THREE.Mesh | null {
    if (!this.geos.length) return null
    const mesh = new THREE.Mesh(mergeGeometries(outline ? [...this.geos, ...this.hulls] : this.geos, false), mat)
    mesh.userData.noOutline = true
    return mesh
  }
}

/** Lets a lit toon shader draw vertices flat (like MeshBasicMaterial) where attribute `aU` is 1, so unlit parts can share one skinned draw call. */
export function flatHook(sh: { vertexShader: string; fragmentShader: string }): void {
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nattribute float aU;\nvarying float vU;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\n vU = aU;')
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying float vU;')
    .replace('#include <opaque_fragment>', 'outgoingLight = mix(outgoingLight, diffuseColor.rgb, vU);\n#include <opaque_fragment>')
}

const vcCache = new Map<string, THREE.MeshToonMaterial>()
/** Toon material reading vertex colours; `glow` adds a self-lit share of the colour so shadows stay colourful. `flat` enables the aU unlit flag. */
export function vcMat(glow = 0.17, warm = 0, flat = false): THREE.MeshToonMaterial {
  const key = `${glow}:${warm}:${flat}`
  let m = vcCache.get(key)
  if (m) return m
  m = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: gradientMap() })
  if (warm) m.emissive = new THREE.Color(warm)
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * ${glow.toFixed(3)};`)
    if (flat) flatHook(sh)
  }
  m.customProgramCacheKey = () => 'vc' + key
  vcCache.set(key, m)
  return m
}

const unlitCache = new Map<string, THREE.MeshBasicMaterial>()
export function vcUnlit(): THREE.MeshBasicMaterial {
  let m = unlitCache.get('u')
  if (!m) { m = new THREE.MeshBasicMaterial({ vertexColors: true }); unlitCache.set('u', m) }
  return m
}

export const OUTLINE_COLOR = 0x2b1d3a
let hull: THREE.MeshBasicMaterial | null = null
export function hullMat(): THREE.MeshBasicMaterial {
  hull ??= new THREE.MeshBasicMaterial({ color: OUTLINE_COLOR, side: THREE.BackSide })
  return hull
}

export function mix(a: THREE.ColorRepresentation, b: THREE.ColorRepresentation, t: number): THREE.Color {
  return new THREE.Color(a).lerp(new THREE.Color(b), t)
}
export function shade(a: THREE.ColorRepresentation, l: number, h = 0): THREE.Color {
  return new THREE.Color(a).offsetHSL(h, 0, l)
}

/** Seeded rng (mulberry32) so a given creature always looks the same. */
export function rng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

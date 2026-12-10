// Shared world graphics helpers: vertex-coloured geometry parts, wind-swaying toon material, instancing.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { gradientMap, wobble } from '../render/toon'

/** Shared uniforms: game time for wind, global grade values updated by the sky module. */
export const U = { time: { value: 0 }, /** extra own-colour glow, raised at night so surfaces keep their hue instead of going grey */ lift: { value: 0 } }

export const clamp01 = (v: number) => Math.max(0, Math.min(1, v))
export const smooth = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / (b - a))
  return t * t * (3 - 2 * t)
}

// ---------------------------------------------------------------- colour helpers (sRGB hex strings)
export function mixHex(a: string, b: string, t: number): string {
  const ca = new THREE.Color(a)
  ca.lerp(new THREE.Color(b), t)
  return '#' + ca.getHexString()
}
/** darken towards a violet so shadows stay colourful */
export const deepen = (hex: string, k = 0.25) => mixHex(hex, '#4b2f8a', k)
/** lighten towards warm cream */
export const lighten = (hex: string, k = 0.25) => mixHex(hex, '#fff3b0', k)

// ---------------------------------------------------------------- parts
export interface PartOpts {
  p?: [number, number, number]
  r?: [number, number, number]
  s?: number | [number, number, number]
  wob?: number
  seed?: number
  /** top colour: vertex colour gradient from `color` (y0) to `top` (y1) in final y */
  top?: THREE.ColorRepresentation
  y0?: number
  y1?: number
  /** height (m) at which wind sway reaches 1 (0 = rigid) */
  sway?: number
}

const _q = new THREE.Quaternion()
const _e = new THREE.Euler()
const _m = new THREE.Matrix4()
const _c1 = new THREE.Color()
const _c2 = new THREE.Color()

/** Clone a primitive into a non-indexed, vertex-coloured, optionally wobbled chunk ready to merge. */
export function part(geo: THREE.BufferGeometry, color: THREE.ColorRepresentation, o: PartOpts = {}): THREE.BufferGeometry {
  let g = geo.index ? geo.toNonIndexed() : geo.clone()
  g.deleteAttribute('uv')
  const s = o.s === undefined ? [1, 1, 1] : typeof o.s === 'number' ? [o.s, o.s, o.s] : o.s
  _e.set(o.r?.[0] ?? 0, o.r?.[1] ?? 0, o.r?.[2] ?? 0)
  _q.setFromEuler(_e)
  _m.compose(new THREE.Vector3(...(o.p ?? [0, 0, 0])), _q, new THREE.Vector3(s[0], s[1], s[2]))
  g.applyMatrix4(_m)
  if (o.wob) g = wobble(g, o.wob, o.seed ?? 1)
  const pos = g.attributes.position as THREE.BufferAttribute
  const n = pos.count
  const cols = new Float32Array(n * 3)
  const sw = new Float32Array(n)
  _c1.set(color)
  const hasTop = o.top !== undefined
  if (hasTop) _c2.set(o.top!)
  const y0 = o.y0 ?? 0
  const y1 = o.y1 ?? 1
  for (let i = 0; i < n; i++) {
    const y = pos.getY(i)
    if (hasTop) {
      const t = clamp01((y - y0) / (y1 - y0))
      cols[i * 3] = _c1.r + (_c2.r - _c1.r) * t
      cols[i * 3 + 1] = _c1.g + (_c2.g - _c1.g) * t
      cols[i * 3 + 2] = _c1.b + (_c2.b - _c1.b) * t
    } else {
      cols[i * 3] = _c1.r
      cols[i * 3 + 1] = _c1.g
      cols[i * 3 + 2] = _c1.b
    }
    sw[i] = o.sway ? Math.pow(clamp01(y / o.sway), 1.6) : 0
  }
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3))
  g.setAttribute('sway', new THREE.BufferAttribute(sw, 1))
  return g
}

export function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const g = mergeGeometries(parts, false)
  if (!g) throw new Error('merge failed')
  parts.forEach((p) => p.dispose())
  return g
}

/** Paint vertex colours by face normal (e.g. moss on top of rocks). Mutates. */
export function paintByNormal(g: THREE.BufferGeometry, fn: (ny: number, y: number, base: THREE.Color) => THREE.Color | null): void {
  const n = g.attributes.normal as THREE.BufferAttribute
  const p = g.attributes.position as THREE.BufferAttribute
  const c = g.attributes.color as THREE.BufferAttribute
  const base = new THREE.Color()
  for (let i = 0; i < c.count; i++) {
    base.setRGB(c.getX(i), c.getY(i), c.getZ(i))
    const out = fn(n.getY(i), p.getY(i), base)
    if (out) c.setXYZ(i, out.r, out.g, out.b)
  }
}

// ---------------------------------------------------------------- materials
const matCache = new Map<string, THREE.MeshToonMaterial>()

export interface WMatOpts {
  sway?: number
  lift?: number
  map?: THREE.Texture
  side?: THREE.Side
  transparent?: boolean
  opacity?: number
  /** geometry is baked in world space (see Baker): wind phase from vertex position, amplitude lives in the `sway` attribute */
  baked?: boolean
}

/** Toon material with vertex colours, colourful ambient lift (no grey shadows) and optional wind sway. */
export function wmat(o: WMatOpts = {}): THREE.MeshToonMaterial {
  const key = `${o.sway ?? 0}|${o.lift ?? 0.2}|${o.map?.uuid ?? ''}|${o.side ?? 0}|${o.opacity ?? 1}|${o.baked ? 'b' : ''}`
  let m = matCache.get(key)
  if (m) return m
  m = new THREE.MeshToonMaterial({
    color: 0xffffff,
    gradientMap: gradientMap(),
    vertexColors: !o.map,
    map: o.map ?? null,
    side: o.side ?? THREE.FrontSide,
    transparent: o.transparent ?? (o.opacity !== undefined && o.opacity < 1),
    opacity: o.opacity ?? 1,
  })
  const amp = o.sway ?? 0
  const lift = o.lift ?? 0.2
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = U.time
    sh.uniforms.uAmp = { value: amp }
    sh.uniforms.uLift = { value: lift }
    sh.uniforms.uLiftG = U.lift
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float sway;\nuniform float uTime;\nuniform float uAmp;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec2 wp = vec2(instanceMatrix[3].x, instanceMatrix[3].z);
        #else
          vec2 wp = ${o.baked ? 'position.xz' : 'vec2(modelMatrix[3].x, modelMatrix[3].z)'};
        #endif
        float ph = uTime * 1.8 + wp.x * 0.31 + wp.y * 0.27;
        float sw = sway * uAmp;
        transformed.x += (sin(ph) + 0.5 * sin(ph * 2.3 + 1.7)) * sw;
        transformed.z += cos(ph * 0.9) * sw * 0.6;`,
      )
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uLift;\nuniform float uLiftG;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * (uLift + uLiftG);')
  }
  m.customProgramCacheKey = () => (o.baked ? 'wmb' : 'wm')
  matCache.set(key, m)
  return m
}

// ---------------------------------------------------------------- instancing
const _pos = new THREE.Vector3()
const _scl = new THREE.Vector3()
const _quat = new THREE.Quaternion()
const _eul = new THREE.Euler()

export class Inst {
  private m: THREE.Matrix4[] = []
  private c: THREE.Color[] = []
  private pos: [number, number][] = []
  get count() { return this.m.length }
  private cell: number
  constructor(cell = 80) { this.cell = cell }
  add(x: number, y: number, z: number, ry = 0, sx = 1, sy = sx, sz = sx, color: THREE.ColorRepresentation = 0xffffff, tilt = 0, tiltZ = 0): void {
    _pos.set(x, y, z)
    _eul.set(tilt, ry, tiltZ, 'YXZ')
    _quat.setFromEuler(_eul)
    _scl.set(sx, sy, sz)
    this.m.push(new THREE.Matrix4().compose(_pos, _quat, _scl))
    this.c.push(new THREE.Color(color))
    this.pos.push([x, z])
  }
  each(fn: (m: THREE.Matrix4, c: THREE.Color, x: number, z: number) => void): void {
    this.m.forEach((m, i) => fn(m, this.c[i], this.pos[i][0], this.pos[i][1]))
  }
  /** One InstancedMesh per cell so frustum culling can skip far plants. */
  build(geo: THREE.BufferGeometry, mat: THREE.Material, name: string): THREE.InstancedMesh[] {
    const chunks = new Map<string, number[]>()
    this.pos.forEach(([x, z], i) => {
      const k = `${Math.floor(x / this.cell)},${Math.floor(z / this.cell)}`
      let l = chunks.get(k)
      if (!l) chunks.set(k, (l = []))
      l.push(i)
    })
    const out: THREE.InstancedMesh[] = []
    for (const [k, ids] of chunks) {
      const im = new THREE.InstancedMesh(geo, mat, ids.length)
      ids.forEach((src, i) => {
        im.setMatrixAt(i, this.m[src])
        im.setColorAt(i, this.c[src])
      })
      im.instanceMatrix.needsUpdate = true
      im.frustumCulled = false // chunk culling is done by makeChunkCuller (bounding spheres are too fat for a flat world)
      im.userData.cell = k
      im.userData.size = this.cell
      im.name = `${name}@${k}`
      out.push(im)
    }
    return out
  }
}

const _nm = new THREE.Matrix3()
const _v = new THREE.Vector3()

/** Bakes instances into one static world-space mesh per grid cell: far fewer draw calls than per-type InstancedMesh chunks. */
export class Baker {
  private cells = new Map<string, { geo: THREE.BufferGeometry; amp: number; m: THREE.Matrix4; c: THREE.Color }[]>()
  private cell: number
  constructor(cell = 32) { this.cell = cell }
  add(inst: Inst, geo: THREE.BufferGeometry, amp = 0): void {
    inst.each((m, c, x, z) => {
      const k = `${Math.floor(x / this.cell)},${Math.floor(z / this.cell)}`
      let l = this.cells.get(k)
      if (!l) this.cells.set(k, (l = []))
      l.push({ geo, amp, m, c })
    })
  }
  build(mat: THREE.Material, name: string): THREE.Mesh[] {
    const out: THREE.Mesh[] = []
    for (const [k, list] of this.cells) {
      let n = 0
      for (const e of list) n += e.geo.attributes.position.count
      const P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 3), S = new Float32Array(n)
      let o = 0
      for (const e of list) {
        const gp = e.geo.attributes.position, gn = e.geo.attributes.normal, gc = e.geo.attributes.color, gs = e.geo.attributes.sway
        _nm.getNormalMatrix(e.m)
        for (let i = 0; i < gp.count; i++, o++) {
          _v.fromBufferAttribute(gp, i).applyMatrix4(e.m)
          P[o * 3] = _v.x; P[o * 3 + 1] = _v.y; P[o * 3 + 2] = _v.z
          _v.fromBufferAttribute(gn, i).applyMatrix3(_nm).normalize()
          N[o * 3] = _v.x; N[o * 3 + 1] = _v.y; N[o * 3 + 2] = _v.z
          C[o * 3] = gc.getX(i) * e.c.r; C[o * 3 + 1] = gc.getY(i) * e.c.g; C[o * 3 + 2] = gc.getZ(i) * e.c.b
          S[o] = gs.getX(i) * e.amp
        }
      }
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.BufferAttribute(P, 3))
      g.setAttribute('normal', new THREE.BufferAttribute(N, 3))
      g.setAttribute('color', new THREE.BufferAttribute(C, 3))
      g.setAttribute('sway', new THREE.BufferAttribute(S, 1))
      const mesh = new THREE.Mesh(g, mat)
      mesh.name = `${name}@${k}`
      out.push(mesh)
    }
    return out
  }
}

/** Per-frame visibility for chunked instanced meshes using tight AABBs (ground-level boxes). */
export function makeChunkCuller(meshes: THREE.Object3D[]): (camera: THREE.Camera) => void {
  const cells = new Map<string, { box: THREE.Box3; list: THREE.Object3D[] }>()
  for (const m of meshes) {
    const cell = m.userData.cell as string | undefined
    if (!cell) continue
    const sz = m.userData.size as number
    const k = `${sz}:${cell}`
    let c = cells.get(k)
    if (!c) {
      const [cx, cz] = cell.split(',').map(Number)
      c = { box: new THREE.Box3(new THREE.Vector3(cx * sz - 5, -1, cz * sz - 5), new THREE.Vector3((cx + 1) * sz + 5, 11, (cz + 1) * sz + 5)), list: [] }
      cells.set(k, c)
    }
    c.list.push(m)
  }
  const fr = new THREE.Frustum()
  const pv = new THREE.Matrix4()
  return (camera) => {
    pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    fr.setFromProjectionMatrix(pv)
    for (const c of cells.values()) {
      const v = fr.intersectsBox(c.box)
      for (const o of c.list) o.visible = v
    }
  }
}

// ---------------------------------------------------------------- misc geometry
/** Soft round blob texture for glows / cloud shadows. */
export function radialTexture(size = 64, inner = 0, color = '255,255,255'): THREE.CanvasTexture {
  const cv = document.createElement('canvas')
  cv.width = cv.height = size
  const g = cv.getContext('2d')!
  const gr = g.createRadialGradient(size / 2, size / 2, size * 0.5 * inner, size / 2, size / 2, size / 2)
  gr.addColorStop(0, `rgba(${color},1)`)
  gr.addColorStop(1, `rgba(${color},0)`)
  g.fillStyle = gr
  g.fillRect(0, 0, size, size)
  const t = new THREE.CanvasTexture(cv)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/** A tube-ish plank/beam helper: box from a to b (xz plane, at height y), given width and thickness. */
export function beam(ax: number, az: number, bx: number, bz: number, y: number, w: number, h: number, color: THREE.ColorRepresentation, o: PartOpts = {}): THREE.BufferGeometry {
  const dx = bx - ax
  const dz = bz - az
  const len = Math.hypot(dx, dz)
  const ang = Math.atan2(-dz, dx)
  return part(new THREE.BoxGeometry(len, h, w), color, { p: [(ax + bx) / 2, y, (az + bz) / 2], r: [0, ang, 0], ...o })
}

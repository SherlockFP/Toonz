// Static yard dressing: textures, merged prop meshes, instanced pens. Behaviour lives in yardView.ts.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { Pt } from '../game/layout'
import { gradientMap, toon, wobble } from '../render/toon'

export function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  draw(c.getContext('2d')!)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return t
}

const INK = '#2b1d3a'

/** Bright woven doormat: concentric bands with weave ticks and a fringe. */
export function matTexture(word: string): THREE.CanvasTexture {
  return canvasTex(256, 256, (g) => {
    const bands: [number, string][] = [[126, INK], [120, '#ff5d73'], [96, '#ffd23f'], [78, '#fff4dc'], [58, '#2ec4b6'], [34, '#ff5d73'], [16, '#ffd23f']]
    for (const [r, c] of bands) {
      g.fillStyle = c
      g.beginPath()
      g.arc(128, 128, r, 0, Math.PI * 2)
      g.fill()
    }
    g.strokeStyle = 'rgba(43,29,58,0.28)'
    g.lineWidth = 3
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2
      g.beginPath()
      g.moveTo(128 + Math.cos(a) * 99, 128 + Math.sin(a) * 99)
      g.lineTo(128 + Math.cos(a) * 118, 128 + Math.sin(a) * 118)
      g.stroke()
    }
    g.fillStyle = INK
    g.font = 'bold 30px sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(word, 128, 130)
  })
}

/** Bright pink dashed "for sale" outline: circle (pen) or rounded box (incubator). The price pill is a separate sprite. */
export function dashedTexture(kind: 'circle' | 'box'): THREE.CanvasTexture {
  return canvasTex(256, 256, (g) => {
    const path = () => {
      g.beginPath()
      if (kind === 'circle') g.arc(128, 128, 112, 0, Math.PI * 2)
      else g.roundRect(14, 40, 228, 176, 34)
    }
    g.fillStyle = 'rgba(255,79,163,0.1)'
    path()
    g.fill()
    g.lineCap = 'round'
    g.setLineDash([26, 18])
    g.lineWidth = 17
    g.strokeStyle = 'rgba(255,255,255,0.9)'
    path()
    g.stroke()
    g.lineWidth = 10
    g.strokeStyle = '#ff3d97'
    path()
    g.stroke()
  })
}

/** Ground progress ring under an incubator: p 0..1, green when ready. */
export function drawGroundRing(c: HTMLCanvasElement, p: number, ready: boolean): void {
  const g = c.getContext('2d')!
  g.clearRect(0, 0, 128, 128)
  g.lineCap = 'round'
  g.lineWidth = 11
  g.strokeStyle = 'rgba(43,29,58,0.35)'
  g.beginPath()
  g.arc(64, 64, 54, 0, Math.PI * 2)
  g.stroke()
  g.lineWidth = 8
  g.strokeStyle = ready ? '#5cf08a' : p > 0.7 ? '#ff7a2f' : '#ffc233'
  g.beginPath()
  g.arc(64, 64, 54, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0.02, ready ? 1 : p))
  g.stroke()
}

/** Player-yard pen spots: two columns either side of a clear centre lane (mat -> spawn -> bird bath), rows 3.2 apart. */
export const PLAYER_PENS: Pt[] = [24.5, 27.7, 30.9].flatMap((z) => [-2.4, 2.4, -4.8, 4.8].map((x) => ({ x, z })))
export const PEN_R = 1.1

export function haloTexture(): THREE.CanvasTexture {
  return canvasTex(64, 64, (g) => {
    const r = g.createRadialGradient(32, 32, 0, 32, 32, 32)
    r.addColorStop(0, 'rgba(255,240,170,1)')
    r.addColorStop(0.35, 'rgba(255,200,90,0.45)')
    r.addColorStop(1, 'rgba(255,180,60,0)')
    g.fillStyle = r
    g.fillRect(0, 0, 64, 64)
  })
}

/** Break a sign line at the space nearest its middle so both halves fit the board. */
export function twoLines(text: string): string {
  let cut = -1
  for (let i = 0; i < text.length; i++) if (text[i] === ' ' && (cut < 0 || Math.abs(i - text.length / 2) < Math.abs(cut - text.length / 2))) cut = i
  return cut < 0 ? text : `${text.slice(0, cut)}\n${text.slice(cut + 1)}`
}

export function signTexture(text: string): THREE.CanvasTexture {
  const lines = text.split('\n')
  return canvasTex(256, 128, (g) => {
    g.fillStyle = INK
    g.beginPath()
    g.roundRect(2, 8, 252, 112, 18)
    g.fill()
    g.fillStyle = '#ffd9a0'
    g.beginPath()
    g.roundRect(8, 14, 240, 100, 14)
    g.fill()
    g.fillStyle = '#6b3a1f'
    g.font = 'bold 36px sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    lines.forEach((l, i) => g.fillText(l, 128, 64 + (i - (lines.length - 1) / 2) * 40))
  })
}

// vertex-coloured toon material so a whole prop is one draw call
let vcMat: THREE.MeshToonMaterial | null = null
function vertexToon(): THREE.MeshToonMaterial {
  vcMat ??= new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: gradientMap(), emissive: new THREE.Color('#7a4a5a').multiplyScalar(0.14) })
  return vcMat
}

export interface Part {
  geo: THREE.BufferGeometry
  color: string
  p?: [number, number, number]
  r?: [number, number, number]
  s?: [number, number, number]
}

export function mergeParts(parts: Part[]): THREE.Mesh {
  const e = new THREE.Euler()
  const q = new THREE.Quaternion()
  const geos = parts.map((pt) => {
    const g = pt.geo.index ? pt.geo.toNonIndexed() : pt.geo.clone()
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(...(pt.p ?? [0, 0, 0])),
      q.setFromEuler(e.set(...(pt.r ?? [0, 0, 0]))),
      new THREE.Vector3(...(pt.s ?? [1, 1, 1])),
    )
    g.applyMatrix4(m)
    const c = new THREE.Color(pt.color)
    const n = g.attributes.position.count
    const arr = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3))
    return g
  })
  return new THREE.Mesh(mergeGeometries(geos)!, vertexToon())
}

/** Warm nest-box with straw and a hanging lamp. Local origin = ground centre. Bulb sits at BULB. */
export const BULB = new THREE.Vector3(-0.12, 1.28, -0.38)
export function buildNestBox(): THREE.Mesh {
  return mergeParts([
    { geo: wobble(new THREE.BoxGeometry(1.5, 0.36, 1.15), 0.04, 3), color: '#e08a47', p: [0, 0.18, 0] },
    { geo: wobble(new THREE.BoxGeometry(1.62, 0.09, 1.27), 0.03, 5), color: '#ffb866', p: [0, 0.4, 0] },
    { geo: new THREE.TorusGeometry(0.46, 0.17, 6, 14), color: '#ffd166', p: [0, 0.5, 0], r: [Math.PI / 2, 0, 0], s: [1.1, 1, 1] },
    { geo: new THREE.TorusGeometry(0.3, 0.12, 6, 12), color: '#f7b733', p: [0, 0.55, 0], r: [Math.PI / 2, 0, 0] },
    { geo: new THREE.CylinderGeometry(0.045, 0.055, 1.25, 6), color: '#7a4a2a', p: [-0.66, 0.95, -0.38] },
    { geo: new THREE.CylinderGeometry(0.035, 0.035, 0.6, 6), color: '#7a4a2a', p: [-0.36, 1.56, -0.38], r: [0, 0, Math.PI / 2] },
    { geo: new THREE.CylinderGeometry(0.08, 0.34, 0.26, 8), color: '#ff5d73', p: [-0.12, 1.5, -0.38] },
  ])
}

const POSTS = 8
const GATE = 0.62 // half-angle of the front opening (rad)

/** Bedding per biome colours a pen so its occupant reads at a glance: rim, pad, bits colour, bit shape [sx, sy, sz]. */
const BEDDING: Record<string, { rim: string; pad: string; bits: string; shape: [number, number, number] }> = {
  meadow: { rim: '#2fa857', pad: '#5fe07f', bits: '#e8ff8a', shape: [1.7, 0.45, 1.7] }, // clover
  marsh: { rim: '#2f9a98', pad: '#5fd6c9', bits: '#f3ffb0', shape: [0.5, 1.9, 0.5] }, // reeds
  woods: { rim: '#8a4a28', pad: '#e08a55', bits: '#7a3a1a', shape: [0.45, 1.1, 0.45] }, // pine needles
  bluffs: { rim: '#e0b45e', pad: '#ffe29a', bits: '#b8a07a', shape: [1.1, 0.35, 1.1] }, // sand + pebbles
  none: { rim: '#d2a964', pad: '#f2dda0', bits: '#e6b84a', shape: [1, 1, 1] },
}

/** All pen pads across every yard: 8 instanced draws total. Per spot state: 0 off, 1 built, 2 for-sale outline. */
export class PenSet {
  readonly group = new THREE.Group()
  private spots: Pt[]
  private state: number[]
  private biome: string[]
  private dirty = true
  private pad2: THREE.InstancedMesh
  private pad: THREE.InstancedMesh
  private post: THREE.InstancedMesh
  private rail: THREE.InstancedMesh
  private bowl: THREE.InstancedMesh
  private water: THREE.InstancedMesh
  private straw: THREE.InstancedMesh
  private dashed: THREE.InstancedMesh
  private jitter: number[][]

  constructor(spots: Pt[]) {
    this.spots = spots
    this.state = spots.map(() => 0)
    this.biome = spots.map(() => 'none')
    const n = spots.length
    const mk = (geo: THREE.BufferGeometry, mat: THREE.Material, count: number) => {
      const m = new THREE.InstancedMesh(geo, mat, count)
      m.frustumCulled = false
      m.count = 0
      this.group.add(m)
      return m
    }
    this.pad2 = mk(new THREE.CylinderGeometry(PEN_R + 0.2, PEN_R + 0.26, 0.05, 20), toon('#ffffff'), n)
    this.pad = mk(new THREE.CylinderGeometry(PEN_R - 0.06, PEN_R - 0.04, 0.07, 20), toon('#ffffff'), n)
    this.post = mk(wobble(new THREE.BoxGeometry(0.09, 0.3, 0.09), 0.02, 7), toon('#c99a68'), n * POSTS)
    const arc = Math.PI * 2 - GATE * 2
    const railGeo = new THREE.TorusGeometry(PEN_R + 0.1, 0.03, 5, 28, arc)
    railGeo.rotateX(-Math.PI / 2)
    railGeo.rotateY(GATE - Math.PI / 2) // gap centred on +z (towards the camera)
    this.rail = mk(railGeo, toon('#e3c08f'), n)
    this.bowl = mk(new THREE.CylinderGeometry(0.2, 0.14, 0.12, 10), toon('#d9a05a'), n)
    this.water = mk(new THREE.CircleGeometry(0.16, 10).rotateX(-Math.PI / 2), toon('#57b8ff'), n)
    this.straw = mk(new THREE.ConeGeometry(0.1, 0.2, 5), toon('#ffffff'), n * 8)
    const dash = new THREE.MeshBasicMaterial({ map: dashedTexture('circle'), transparent: true, depthWrite: false })
    this.dashed = mk(new THREE.PlaneGeometry(2.9, 2.9).rotateX(-Math.PI / 2), dash, n)
    this.jitter = spots.map(() => Array.from({ length: 12 }, () => Math.random()))
  }

  set(i: number, s: number, biome = 'none'): void {
    if (this.state[i] === s && this.biome[i] === biome) return
    this.state[i] = s
    this.biome[i] = biome
    this.dirty = true
  }

  flush(): void {
    if (!this.dirty) return
    this.dirty = false
    const m = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    const e = new THREE.Euler()
    const one = new THREE.Vector3(1, 1, 1)
    const sc = new THREE.Vector3()
    const col = new THREE.Color()
    const put = (mesh: THREE.InstancedMesh, x: number, y: number, z: number, ry = 0, rz = 0, s?: THREE.Vector3, color?: string) => {
      m.compose(new THREE.Vector3(x, y, z), q.setFromEuler(e.set(0, ry, rz)), s ?? one)
      if (color) mesh.setColorAt(mesh.count, col.set(color))
      mesh.setMatrixAt(mesh.count++, m)
    }
    const all = [this.pad2, this.pad, this.post, this.rail, this.bowl, this.water, this.straw, this.dashed]
    for (const mesh of all) mesh.count = 0
    this.spots.forEach((sp, i) => {
      const st = this.state[i]
      if (st === 2) { put(this.dashed, sp.x, 0.04, sp.z); return }
      if (st !== 1) return
      const j = this.jitter[i]
      const b = BEDDING[this.biome[i]] ?? BEDDING.none
      put(this.pad2, sp.x, 0.025, sp.z, 0, 0, undefined, b.rim)
      put(this.pad, sp.x, 0.05, sp.z, 0, 0, undefined, b.pad)
      put(this.rail, sp.x, 0.22, sp.z)
      for (let k = 0; k < POSTS; k++) {
        const a = (k / POSTS) * Math.PI * 2 + 0.2
        const x = Math.sin(a)
        const z = Math.cos(a)
        if (Math.abs(Math.atan2(x, z)) < GATE + 0.12) continue
        put(this.post, sp.x + x * (PEN_R + 0.1), 0.15, sp.z + z * (PEN_R + 0.1), a, (j[k] - 0.5) * 0.12)
      }
      put(this.bowl, sp.x - 0.58, 0.1, sp.z - 0.56)
      put(this.water, sp.x - 0.58, 0.165, sp.z - 0.56)
      for (let k = 0; k < 8; k++) {
        const a = j[k] * Math.PI * 2
        const r = 0.2 + j[(k + 4) % 12] * 0.6
        const v = 0.8 + j[(k + 2) % 12] * 0.5
        sc.set(b.shape[0] * v, b.shape[1] * v, b.shape[2] * v)
        put(this.straw, sp.x + Math.cos(a) * r, 0.09 + 0.1 * b.shape[1] * v, sp.z + Math.sin(a) * r, a, (j[(k + 8) % 12] - 0.5) * 0.6, sc, b.bits)
      }
    })
    for (const mesh of all) mesh.instanceMatrix.needsUpdate = true
    for (const mesh of [this.pad2, this.pad, this.straw]) if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  }
}

/** Cosy dressing for the empty parts of the player yard: veg patch (SW), washing line (NW), bench (NE). One merged draw call. */
export function buildYardDecor(): THREE.Mesh {
  const parts: Part[] = []
  const box = (w: number, h: number, d: number, color: string, x: number, y: number, z: number, ry = 0) =>
    parts.push({ geo: new THREE.BoxGeometry(w, h, d), color, p: [x, y, z], r: [0, ry, 0] })
  // vegetable patch: two raised beds, cabbages + carrots
  for (const [bz, crop] of [[34.1, 0], [35.4, 1]] as const) {
    box(3.1, 0.22, 1.0, '#b9743c', -7.2, 0.11, bz)
    box(2.85, 0.24, 0.78, '#5b3d2a', -7.2, 0.12, bz)
    for (let k = 0; k < 5; k++) {
      const x = -8.3 + k * 0.55
      if (crop === 0) parts.push({ geo: new THREE.SphereGeometry(0.21, 7, 5), color: k % 2 ? '#7ccf4a' : '#4fb56a', p: [x, 0.38, bz], s: [1, 0.85, 1] })
      else {
        parts.push({ geo: new THREE.ConeGeometry(0.11, 0.3, 5), color: '#4fb56a', p: [x, 0.42, bz] })
        parts.push({ geo: new THREE.ConeGeometry(0.06, 0.2, 5), color: '#ff8a2a', p: [x, 0.3, bz + 0.12], r: [Math.PI, 0, 0] })
      }
    }
  }
  // washing line
  for (const x of [-9.3, -4.7]) parts.push({ geo: new THREE.CylinderGeometry(0.05, 0.06, 1.7, 6), color: '#8a5a32', p: [x, 0.85, 21.7] })
  parts.push({ geo: new THREE.CylinderGeometry(0.014, 0.014, 4.6, 4), color: '#fff7e6', p: [-7, 1.6, 21.7], r: [0, 0, Math.PI / 2] })
  ;['#ff5d73', '#ffd23f', '#2ec4b6', '#fff4dc', '#9b6bff'].forEach((c, i) => box(0.42, 0.5 - (i % 2) * 0.12, 0.03, c, -8.6 + i * 0.95, 1.33 - (i % 2) * 0.06, 21.7))
  // bench
  box(1.7, 0.1, 0.5, '#d98a4e', 6.8, 0.5, 21.9)
  box(1.7, 0.4, 0.07, '#d98a4e', 6.8, 0.82, 21.66)
  for (const x of [6.1, 7.5]) box(0.1, 0.46, 0.4, '#8a5a32', x, 0.23, 21.9)
  // stepping stones: mat -> spawn -> bird bath down the clear centre lane
  for (let k = 0; k < 8; k++) {
    const z = 23.7 + k * 1.2
    const x = Math.sin(k * 1.7) * 0.28
    const rot = k * 0.9
    parts.push({ geo: new THREE.CylinderGeometry(0.5, 0.54, 0.05, 9), color: '#bfa985', p: [x, 0.025, z + 0.03], s: [1.2, 1, 0.95], r: [0, rot, 0] })
    parts.push({ geo: new THREE.CylinderGeometry(0.43, 0.46, 0.06, 9), color: k % 2 ? '#f3e9d6' : '#e9dcc2', p: [x, 0.05, z], s: [1.2, 1, 0.95], r: [0, rot, 0] })
  }
  // bird bath at the end of the lane
  parts.push({ geo: new THREE.CylinderGeometry(0.16, 0.26, 0.75, 8), color: '#cfc7d8', p: [0, 0.375, 33.6] })
  parts.push({ geo: new THREE.CylinderGeometry(0.62, 0.3, 0.22, 10), color: '#e6e0f0', p: [0, 0.82, 33.6] })
  parts.push({ geo: new THREE.CylinderGeometry(0.5, 0.5, 0.06, 10), color: '#6cc8ff', p: [0, 0.94, 33.6] })
  parts.push({ geo: new THREE.SphereGeometry(0.15, 7, 5), color: '#ff7a59', p: [0.2, 1.08, 33.55], s: [1.2, 1, 1] })
  parts.push({ geo: new THREE.SphereGeometry(0.1, 7, 5), color: '#ff7a59', p: [0.36, 1.2, 33.55] })
  parts.push({ geo: new THREE.ConeGeometry(0.04, 0.12, 4), color: '#ffd23f', p: [0.47, 1.19, 33.55], r: [0, 0, -Math.PI / 2] })
  parts.push({ geo: new THREE.BoxGeometry(0.22, 0.04, 0.1), color: '#e0563a', p: [0.0, 1.1, 33.55], r: [0, 0, 0.35] })
  // flower patches: flanking the mat and in the east corner
  let seed = 11
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const heads = ['#ff5d9e', '#ffd23f', '#ffffff', '#b07bff', '#ff8a3d']
  for (const [cx, cz, n] of [[-3.7, 21.7, 9], [3.7, 21.9, 9], [8.0, 33.4, 12], [-3.9, 33.9, 7]] as const) {
    for (let k = 0; k < n; k++) {
      const x = cx + (rnd() - 0.5) * 2.0
      const z = cz + (rnd() - 0.5) * 1.3
      const h = 0.26 + rnd() * 0.16
      parts.push({ geo: new THREE.CylinderGeometry(0.018, 0.022, h, 4), color: '#3fae5a', p: [x, h / 2, z] })
      parts.push({ geo: new THREE.SphereGeometry(0.1 + rnd() * 0.04, 6, 4), color: heads[(k + Math.floor(cx)) % heads.length], p: [x, h + 0.04, z], s: [1, 0.75, 1] })
      parts.push({ geo: new THREE.ConeGeometry(0.09, 0.14, 4), color: '#4fb56a', p: [x + 0.06, 0.07, z + 0.04] })
    }
  }
  return mergeParts(parts)
}

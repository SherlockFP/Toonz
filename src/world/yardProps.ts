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
export function matTexture(): THREE.CanvasTexture {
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
    g.fillText('HOME', 128, 130)
  })
}

/** Dashed "not yours yet" outline: circle (pen) or rounded box with a label (incubator). */
export function dashedTexture(kind: 'circle' | 'box', label = ''): THREE.CanvasTexture {
  return canvasTex(256, 256, (g) => {
    g.strokeStyle = 'rgba(255,255,255,0.85)'
    g.fillStyle = 'rgba(255,255,255,0.14)'
    g.lineWidth = 7
    g.setLineDash([22, 16])
    g.lineCap = 'round'
    g.beginPath()
    if (kind === 'circle') g.arc(128, 128, 112, 0, Math.PI * 2)
    else g.roundRect(14, 40, 228, 176, 34)
    g.fill()
    g.stroke()
    if (label) {
      g.setLineDash([])
      g.fillStyle = 'rgba(255,255,255,0.95)'
      g.font = 'bold 34px sans-serif'
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillText(label, 128, 128)
    }
  })
}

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

const POSTS = 9
const GATE = 0.62 // half-angle of the front opening (rad)

/** All pen pads across every yard: 8 instanced draws total. Per spot state: 0 off, 1 built, 2 locked outline. */
export class PenSet {
  readonly group = new THREE.Group()
  private spots: Pt[]
  private state: number[]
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
    const n = spots.length
    const mk = (geo: THREE.BufferGeometry, mat: THREE.Material, count: number) => {
      const m = new THREE.InstancedMesh(geo, mat, count)
      m.frustumCulled = false
      m.count = 0
      this.group.add(m)
      return m
    }
    this.pad2 = mk(new THREE.CylinderGeometry(1.42, 1.5, 0.06, 20), toon('#c98f4e'), n)
    this.pad = mk(new THREE.CylinderGeometry(1.28, 1.3, 0.09, 20), toon('#f6d77e'), n)
    this.post = mk(wobble(new THREE.BoxGeometry(0.12, 0.46, 0.12), 0.03, 7), toon('#b9743c'), n * POSTS)
    const arc = Math.PI * 2 - GATE * 2
    const railGeo = new THREE.TorusGeometry(1.5, 0.05, 5, 28, arc)
    railGeo.rotateX(-Math.PI / 2)
    railGeo.rotateY(GATE - Math.PI / 2) // gap centred on +z (towards the camera)
    this.rail = mk(railGeo, toon('#d98a4e'), n)
    this.bowl = mk(new THREE.CylinderGeometry(0.24, 0.17, 0.15, 10), toon('#e2603c'), n)
    this.water = mk(new THREE.CircleGeometry(0.19, 10).rotateX(-Math.PI / 2), toon('#57b8ff'), n)
    this.straw = mk(new THREE.ConeGeometry(0.13, 0.26, 5), toon('#e9b43f'), n * 4)
    const dash = new THREE.MeshBasicMaterial({ map: dashedTexture('circle'), transparent: true, depthWrite: false })
    this.dashed = mk(new THREE.PlaneGeometry(3.1, 3.1).rotateX(-Math.PI / 2), dash, n)
    this.jitter = spots.map(() => Array.from({ length: 12 }, () => Math.random()))
  }

  set(i: number, s: number): void {
    if (this.state[i] === s) return
    this.state[i] = s
    this.dirty = true
  }

  flush(): void {
    if (!this.dirty) return
    this.dirty = false
    const m = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    const e = new THREE.Euler()
    const one = new THREE.Vector3(1, 1, 1)
    const put = (mesh: THREE.InstancedMesh, x: number, y: number, z: number, ry = 0, rz = 0, sc = 1) => {
      m.compose(new THREE.Vector3(x, y, z), q.setFromEuler(e.set(0, ry, rz)), sc === 1 ? one : new THREE.Vector3(sc, sc, sc))
      mesh.setMatrixAt(mesh.count++, m)
    }
    for (const mesh of [this.pad2, this.pad, this.post, this.rail, this.bowl, this.water, this.straw, this.dashed]) mesh.count = 0
    this.spots.forEach((sp, i) => {
      const st = this.state[i]
      if (st === 2) { put(this.dashed, sp.x, 0.04, sp.z); return }
      if (st !== 1) return
      const j = this.jitter[i]
      put(this.pad2, sp.x, 0.03, sp.z)
      put(this.pad, sp.x, 0.07, sp.z)
      put(this.rail, sp.x, 0.34, sp.z)
      for (let k = 0; k < POSTS; k++) {
        const a = (k / POSTS) * Math.PI * 2 + 0.2
        const x = Math.sin(a)
        const z = Math.cos(a)
        if (Math.abs(Math.atan2(x, z)) < GATE + 0.12) continue
        put(this.post, sp.x + x * 1.5, 0.23, sp.z + z * 1.5, a, (j[k] - 0.5) * 0.14)
      }
      put(this.bowl, sp.x - 0.75, 0.16, sp.z - 0.72)
      put(this.water, sp.x - 0.75, 0.245, sp.z - 0.72)
      for (let k = 0; k < 4; k++) {
        const a = j[k] * Math.PI * 2
        const r = 0.35 + j[k + 4] * 0.65
        put(this.straw, sp.x + Math.cos(a) * r * 0.9, 0.2, sp.z + Math.sin(a) * r * 0.9, a, (j[k + 8] - 0.5) * 0.9)
      }
    })
    for (const mesh of [this.pad2, this.pad, this.post, this.rail, this.bowl, this.water, this.straw, this.dashed]) mesh.instanceMatrix.needsUpdate = true
  }
}

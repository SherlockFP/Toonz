// Rarity looks for creatures: gold / star-speckle body materials and one billboard "shimmer" mesh (halo + drifting stars).
import * as THREE from 'three'
import { gradientMap } from '../../render/toon'
import { flatHook } from './build'

/** shared clock for the body shaders (set by every rare creature's update) */
const clock = { value: 0 }
export const tickRarityClock = () => { clock.value = performance.now() * 0.001 }

const cache = new Map<string, THREE.MeshToonMaterial>()
export type RareKind = 'golden' | 'starry' | 'prism'

/** prism: view-angle hue shift (fresnel) plus a slow drift; unlit verts (eyes, outline hull) are left alone */
const PRISM_GLSL = `
      vec3 vd = normalize(vViewPosition);
      float fr = 1.0 - abs(dot(normal, vd));
      float hue = fract(fr * 0.9 + vOP.y * 0.7 + uTime * 0.05);
      vec3 rb = clamp(abs(mod(hue * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
      diffuseColor.rgb *= mix(vec3(1.0), 0.55 + 0.6 * rb, 0.65 * (1.0 - vU));
      totalEmissiveRadiance += (diffuseColor.rgb * 0.3 + rb * pow(fr, 2.0) * 0.55) * (1.0 - vU);
      `

/** Vertex-coloured toon material with a metallic sheen (golden), twinkling object-space star dots (starry) or an iridescent hue shift (prism). */
export function rareBodyMat(kind: RareKind): THREE.MeshToonMaterial {
  let m = cache.get(kind)
  if (m) return m
  m = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: gradientMap() })
  const gold = kind === 'golden'
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = clock
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vOP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vOP = position;')
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vOP;\nuniform float uTime;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      ${gold ? `
      totalEmissiveRadiance += diffuseColor.rgb * vec3(0.55, 0.4, 0.05);
      float up = clamp(normal.y * 0.5 + 0.5, 0.0, 1.0);
      totalEmissiveRadiance += vec3(1.0, 0.82, 0.25) * pow(up, 3.0) * 0.45;
      float sheen = pow(max(dot(normal, normalize(vec3(0.45, 0.6, 0.65))), 0.0), 5.0);
      float sweep = smoothstep(0.82, 1.0, sin(vOP.y * 9.0 + vOP.x * 5.0 - uTime * 2.4));
      totalEmissiveRadiance += vec3(1.0, 0.96, 0.7) * (sheen * 0.8 + sweep * 0.5);
      ` : kind === 'prism' ? PRISM_GLSL : `
      totalEmissiveRadiance += diffuseColor.rgb * 0.35;
      vec3 q = vOP * 11.0;
      vec3 id = floor(q);
      float h = fract(sin(dot(id, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
      float d = length(fract(q) - 0.5);
      float tw = 0.45 + 0.55 * sin(uTime * 3.0 + h * 40.0);
      float star = step(0.74, h) * smoothstep(0.34, 0.06, d) * tw;
      totalEmissiveRadiance += vec3(1.0, 0.93, 0.55) * star * 2.2;
      `}`)
    flatHook(sh)
  }
  m.customProgramCacheKey = () => 'rare' + kind
  cache.set(kind, m)
  return m
}

const VERT = /* glsl */ `
attribute vec3 aC;
attribute vec2 aK;
attribute vec4 aI;
attribute vec3 aCol;
varying vec2 vK;
varying vec4 vI;
varying vec3 vCol;
void main() {
  vec4 mv = modelViewMatrix * vec4(aC, 1.0);
  float c = cos(aI.w), s = sin(aI.w);
  mv.xy += vec2(aK.x * c - aK.y * s, aK.x * s + aK.y * c) * aI.x;
  gl_Position = projectionMatrix * mv;
  vK = aK; vI = aI; vCol = aCol;
}`
const FRAG = /* glsl */ `
varying vec2 vK;
varying vec4 vI;
varying vec3 vCol;
void main() {
  float d = length(vK);
  float a;
  if (vI.z < 0.5) {
    // halo: soft disc with a faint brighter rim
    a = smoothstep(1.0, 0.35, d) * 0.5 + smoothstep(0.95, 0.75, d) * smoothstep(0.55, 0.8, d) * 0.35;
  } else {
    // four-point star
    vec2 p = abs(vK);
    a = clamp(smoothstep(1.0, 0.55, sqrt(p.x) + sqrt(p.y)) + smoothstep(0.45, 0.0, d) * 0.6, 0.0, 1.0);
  }
  if (a < 0.02) discard;
  gl_FragColor = vec4(vCol * a * vI.y, a * vI.y);
}`

export interface Shimmer {
  mesh: THREE.Mesh | null
  /** t seconds; pooled shimmers also read the creature's current world matrix */
  update(t: number): void
  /** frees a pooled slot */
  dispose(): void
}

const STARS = 7
const QUADS = STARS + 1
const corner = [[-1, -1], [1, -1], [1, 1], [-1, 1]]

/** vertex buffers for `nq` billboard quads (one shimmer = a halo quad plus STARS star quads) */
function shimmerBuffers(nq: number) {
  const C = new Float32Array(nq * 4 * 3)
  const I = new Float32Array(nq * 4 * 4)
  const K = new Float32Array(nq * 4 * 2)
  const col = new Float32Array(nq * 4 * 3)
  const idx: number[] = []
  for (let q = 0; q < nq; q++) {
    for (let v = 0; v < 4; v++) { K[(q * 4 + v) * 2] = corner[v][0]; K[(q * 4 + v) * 2 + 1] = corner[v][1] }
    idx.push(q * 4, q * 4 + 1, q * 4 + 2, q * 4, q * 4 + 2, q * 4 + 3)
  }
  const geo = new THREE.BufferGeometry()
  const aC = new THREE.BufferAttribute(C, 3).setUsage(THREE.DynamicDrawUsage)
  const aI = new THREE.BufferAttribute(I, 4).setUsage(THREE.DynamicDrawUsage)
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(nq * 4 * 3), 3))
  geo.setAttribute('aC', aC)
  geo.setAttribute('aK', new THREE.BufferAttribute(K, 2))
  geo.setAttribute('aI', aI)
  const aCol = new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage)
  geo.setAttribute('aCol', aCol)
  geo.setIndex(idx)
  const mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })
  const mesh = new THREE.Mesh(geo, mat)
  mesh.frustumCulled = false
  mesh.renderOrder = 6
  mesh.userData.noOutline = true
  return { mesh, C, I, col, aC, aI, aCol }
}

type Buffers = ReturnType<typeof shimmerBuffers>

/** colours of the quads q0..q0+QUADS-1 (halo first) */
function paintShimmer(b: Buffers, q0: number, kind: RareKind): void {
  const gold = kind === 'golden'
  const colH = new THREE.Color(gold ? '#ffcf3a' : kind === 'prism' ? '#ff9be8' : '#7d6bff')
  const colS = new THREE.Color(gold ? '#fff4b0' : '#fff2a6')
  const rainbow = new THREE.Color()
  for (let q = 0; q < QUADS; q++) {
    const cc = q === 0 ? colH : kind === 'prism' ? rainbow.setHSL((q - 1) / STARS, 0.9, 0.7) : colS
    for (let v = 0; v < 4; v++) { const o = (q0 + q) * 4 + v; b.col[o * 3] = cc.r; b.col[o * 3 + 1] = cc.g; b.col[o * 3 + 2] = cc.b }
  }
  b.aCol.needsUpdate = true
}

/** writes quad q0+q; (x, y, z) already in the buffer's space */
function putQuad(b: Buffers, q: number, x: number, y: number, z: number, sz: number, alpha: number, kindF: number, rot: number): void {
  for (let v = 0; v < 4; v++) {
    const o = q * 4 + v
    b.C[o * 3] = x; b.C[o * 3 + 1] = y; b.C[o * 3 + 2] = z
    b.I[o * 4] = sz; b.I[o * 4 + 1] = alpha; b.I[o * 4 + 2] = kindF; b.I[o * 4 + 3] = rot
  }
}

/** one frame of a shimmer: pulsing halo + STARS twinkling stars (golden drift upward, starry orbit), in root-local metres */
function shimmerFrame(
  gold: boolean, size: number, ctr: readonly [number, number, number], rad: readonly [number, number, number],
  ph: number[], reach: number, t: number, set: (q: number, x: number, y: number, z: number, sz: number, alpha: number, kindF: number, rot: number) => void,
): void {
  const pulse = 0.5 + 0.5 * Math.sin(t * (gold ? 3.2 : 1.8))
  // halo is centred on the body; sized in view space (world metres) so scale by the creature size
  set(0, ctr[0], ctr[1], ctr[2], (reach * (gold ? 2.5 : 2.2) + pulse * 0.12) * size, (gold ? 0.55 : 0.4) + pulse * 0.3, 0, 0)
  for (let i = 0; i < STARS; i++) {
    let x: number, y: number, z: number, life: number
    if (gold) {
      // drift up from the shoulders and fade
      const u = (t * 0.32 + i / STARS) % 1
      const a = ph[i] + t * 0.4
      x = ctr[0] + Math.cos(a) * reach * 1.1 * (0.5 + 0.5 * Math.sin(ph[i] * 3))
      z = ctr[2] + Math.sin(a) * reach * 0.9
      y = ctr[1] - rad[1] * 0.2 + u * rad[1] * 2.6
      life = Math.sin(Math.PI * u)
    } else {
      // orbit in a tilted ring around the body
      const a = t * (0.9 + (i % 3) * 0.25) + ph[i] * 2
      const rr = reach * (1.25 + 0.25 * Math.sin(ph[i] * 5))
      x = ctr[0] + Math.cos(a) * rr
      z = ctr[2] + Math.sin(a) * rr * 0.8
      y = ctr[1] + Math.sin(a * 0.5 + ph[i]) * rad[1] * 0.7 + rad[1] * 0.5
      life = 0.6 + 0.4 * Math.sin(t * 4 + ph[i] * 6)
    }
    set(1 + i, x, y, z, (0.12 + 0.05 * (i % 3)) * size * (0.4 + life), 0.4 + life * 0.8, 1, t * 1.5 + i)
  }
}

const PHASES = Array.from({ length: STARS }, (_, i) => i * 2.399 + 0.7)
const reachOf = (rad: readonly [number, number, number]) => Math.max(rad[0], rad[2], rad[1] * 0.8)

/** one draw call for one creature: a pulsing halo quad plus STARS twinkling stars, drawn in the creature's own root. */
export function createShimmer(kind: RareKind, size: number, ctr: readonly [number, number, number], rad: readonly [number, number, number]): Shimmer {
  const gold = kind === 'golden'
  const b = shimmerBuffers(QUADS)
  paintShimmer(b, 0, kind)
  const reach = reachOf(rad)
  const set = (q: number, x: number, y: number, z: number, sz: number, alpha: number, kindF: number, rot: number) => putQuad(b, q, x, y, z, sz, alpha, kindF, rot)
  return {
    mesh: b.mesh,
    update(t) {
      shimmerFrame(gold, size, ctr, rad, PHASES, reach, t, set)
      b.aC.needsUpdate = true
      b.aI.needsUpdate = true
    },
    dispose() {
      b.mesh.geometry.dispose()
      ;(b.mesh.material as THREE.Material).dispose()
    },
  }
}

/** One draw call for every pooled rare creature in a yard. Stars are written in world space from each creature's root matrix. */
export class ShimmerPool {
  readonly mesh: THREE.Mesh
  private b: Buffers
  private free: number[]

  constructor(cap = 32) {
    this.b = shimmerBuffers(QUADS * cap)
    this.mesh = this.b.mesh
    this.free = Array.from({ length: cap }, (_, i) => cap - 1 - i)
  }

  /** null when the pool is full (caller falls back to createShimmer) */
  acquire(kind: RareKind, size: number, ctr: readonly [number, number, number], rad: readonly [number, number, number], root: THREE.Object3D): Shimmer | null {
    const slot = this.free.pop()
    if (slot === undefined) return null
    const b = this.b
    const gold = kind === 'golden'
    const q0 = slot * QUADS
    paintShimmer(b, q0, kind)
    const reach = reachOf(rad)
    const v = new THREE.Vector3()
    const set = (q: number, x: number, y: number, z: number, sz: number, alpha: number, kindF: number, rot: number) => {
      v.set(x, y, z).applyMatrix4(root.matrixWorld)
      putQuad(b, q0 + q, v.x, v.y, v.z, sz, alpha, kindF, rot)
    }
    let live = true
    return {
      mesh: null,
      update: (t) => {
        if (!live) return
        root.updateWorldMatrix(true, false)
        shimmerFrame(gold, size, ctr, rad, PHASES, reach, t, set)
        b.aC.needsUpdate = true
        b.aI.needsUpdate = true
      },
      dispose: () => {
        if (!live) return
        live = false
        for (let q = 0; q < QUADS; q++) putQuad(b, q0 + q, 0, 0, 0, 0, 0, 0, 0)
        b.aC.needsUpdate = true
        b.aI.needsUpdate = true
        this.free.push(slot)
      },
    }
  }
}

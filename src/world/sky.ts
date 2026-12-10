// Sky dome, lighting, day-phase colour grade, fog per biome, cloud shadows, rain, puddles and ambient life.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { Rng } from '../core/rng'
import { BIOME_DEFS } from '../data/creatures'
import type { DayPhase } from '../data/types'
import type { Ctx } from '../game/context'
import { PLAZA, biomeAt } from '../game/layout'
import { BASE } from '../data/economy'
import { U, radialTexture, smooth } from './gfx'
import { X0, X1 } from './terrain'

interface Grade {
  top: string
  horizon: string
  hemiSky: string
  hemiGround: string
  sun: string
  hemiI: number
  sunI: number
  sunPos: [number, number, number]
  fogMul: number
  night: number
  rain: number
  fogNear: number
  fogFar: number
  /** water brightness multiplier */
  bright: number
  /** rim light colour + strength on the player and props */
  rim: string
  rimI: number
  /** vignette strength */
  vig: number
  /** wet-ground amount */
  wet: number
}

const GRADES: Record<DayPhase, Grade> = {
  day: { top: '#3d9bff', horizon: '#bfe9ff', hemiSky: '#cfe8ff', hemiGround: '#9a82e8', sun: '#fff0c8', hemiI: 1.45, sunI: 2.1, sunPos: [-8, 16, 10], fogMul: 1, night: 0, rain: 0, fogNear: 42, fogFar: 115, bright: 1, rim: '#ffe2a8', rimI: 0.35, vig: 0.2, wet: 0 },
  dawn: { top: '#7f9bff', horizon: '#ffc0a8', hemiSky: '#ffd9e0', hemiGround: '#a98ae8', sun: '#ffb890', hemiI: 1.6, sunI: 2.0, sunPos: [-14, 8, 8], fogMul: 0.95, night: 0.25, rain: 0, fogNear: 34, fogFar: 100, bright: 1, rim: '#ffb070', rimI: 0.9, vig: 0.26, wet: 0 },
  shower: { top: '#2f4f98', horizon: '#6f92d0', hemiSky: '#a8c4ff', hemiGround: '#6a60d8', sun: '#ffe2b8', hemiI: 1.5, sunI: 0.8, sunPos: [-6, 14, 8], fogMul: 0.78, night: 0.1, rain: 1, fogNear: 20, fogFar: 66, bright: 0.8, rim: '#9fd0ff', rimI: 0.6, vig: 0.34, wet: 1 },
  dusk: { top: '#4a2fa8', horizon: '#ff7a3e', hemiSky: '#ffb090', hemiGround: '#8a40d0', sun: '#ff7a30', hemiI: 1.4, sunI: 2.1, sunPos: [12, 7, 8], fogMul: 0.9, night: 0.45, rain: 0, fogNear: 34, fogFar: 100, bright: 0.95, rim: '#ff8a38', rimI: 1.5, vig: 0.34, wet: 0 },
  night: { top: '#050a2c', horizon: '#18247a', hemiSky: '#5568ff', hemiGround: '#3a18a0', sun: '#8a7cff', hemiI: 0.6, sunI: 0.4, sunPos: [-6, 14, 8], fogMul: 0.2, night: 1, rain: 0, fogNear: 26, fogFar: 85, bright: 0.8, rim: '#7fa0ff', rimI: 1.2, vig: 0.5, wet: 0 },
}

const DOME_V = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_Position.z = gl_Position.w;
}`
const DOME_F = /* glsl */ `
uniform vec3 uTop; uniform vec3 uHorizon; uniform vec3 uSunDir; uniform vec3 uSun; uniform float uNight;
varying vec3 vDir;
float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
void main() {
  float h = clamp(vDir.y, 0.0, 1.0);
  vec3 col = mix(uHorizon, uTop, pow(h, 0.6));
  float s = max(dot(normalize(vDir), normalize(uSunDir)), 0.0);
  col += uSun * (pow(s, 40.0) * 0.5 + pow(s, 600.0) * 1.5);
  vec3 g = floor(vDir * 90.0);
  float st = step(0.9965, hash(g)) * uNight * smoothstep(0.05, 0.4, h);
  col += vec3(1.0, 0.95, 0.8) * st;
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`

const RAIN_V = /* glsl */ `
uniform vec3 uCam; uniform vec2 uFwd; uniform float uTime; uniform float uRain;
attribute vec4 aSeed; attribute vec2 aCorner;
varying vec2 vQ; varying float vA;
void main() {
  // layer 0 = close to the lens (long, bright, fast), 1 = mid, 2 = far (short, dim)
  float layer = floor(aSeed.w + 0.5);
  float box = layer < 0.5 ? 15.0 : layer < 1.5 ? 32.0 : 58.0;
  float hgt = 24.0;
  float speed = (layer < 0.5 ? 34.0 : layer < 1.5 ? 27.0 : 22.0) + fract(aSeed.x * 17.0) * 5.0;
  float y = mod(aSeed.y * hgt - uTime * speed, hgt);
  vec2 xz = uCam.xz + uFwd * box * 0.42 + (aSeed.xz - 0.5) * box;
  // drops drift a little with the wind
  vec3 p = vec3(xz.x + y * 0.14, y, xz.y);
  float len = layer < 0.5 ? 1.9 : layer < 1.5 ? 1.25 : 0.9;
  float wid = layer < 0.5 ? 0.055 : layer < 1.5 ? 0.04 : 0.035;
  vec3 dir = normalize(vec3(0.14, 1.0, 0.0));
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  p += dir * len * (aCorner.y * 0.5 + 0.5) + right * wid * aCorner.x;
  vQ = aCorner;
  vA = uRain * (layer < 0.5 ? 0.85 : layer < 1.5 ? 0.7 : 0.5) * smoothstep(0.0, 1.2, y);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`
const RAIN_F = /* glsl */ `
varying vec2 vQ; varying float vA;
void main() {
  float across = 1.0 - abs(vQ.x);
  float along = smoothstep(-1.0, -0.2, vQ.y) * (1.0 - smoothstep(0.55, 1.0, vQ.y) * 0.7);
  gl_FragColor = vec4(0.86, 0.95, 1.0, vA * across * (0.35 + 0.65 * along));
}`

const SPL_V = /* glsl */ `
uniform vec3 uCam; uniform vec2 uFwd; uniform float uTime; uniform float uRain; uniform float uScale;
attribute vec3 aSeed;
varying float vP; varying float vA;
void main() {
  float t = uTime * 1.7 + aSeed.z * 9.0;
  vP = fract(t);
  float id = floor(t) * 7.31 + aSeed.x * 53.0;
  vec2 j = fract(vec2(sin(id * 12.9898), sin(id * 78.233)) * 43758.5453);
  vec2 xz = uCam.xz + uFwd * 8.0 + (aSeed.xy + (j - 0.5) * 0.25 - 0.5) * 36.0;
  vec4 mv = viewMatrix * vec4(xz.x, 0.06, xz.y, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = max(2.0, (0.25 + vP * 0.95) * uScale / -mv.z);
  vA = uRain * (1.0 - vP);
}`
const SPL_F = /* glsl */ `
varying float vP; varying float vA;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float ring = smoothstep(0.62, 0.82, d) * (1.0 - smoothstep(0.82, 1.0, d));
  gl_FragColor = vec4(0.9, 0.97, 1.0, ring * vA * 0.75);
}`

const PUD_V = /* glsl */ `
varying vec2 vUv; varying float vPh;
void main() {
  vUv = uv;
  vPh = instanceMatrix[3].x * 3.1 + instanceMatrix[3].z * 1.7;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0);
}`
const PUD_F = /* glsl */ `
uniform float uRain; uniform float uTime; uniform vec3 uSky;
varying vec2 vUv; varying float vPh;
void main() {
  float d = length(vUv - 0.5) * 2.0;
  float body = 1.0 - smoothstep(0.86, 0.94, d);
  // 2 ripple rings that expand and fade out
  float r1 = fract(uTime * 0.7 + vPh), r2 = fract(uTime * 0.7 + vPh + 0.5);
  float ring = (1.0 - smoothstep(0.0, 0.07, abs(d - r1 * 0.9))) * (1.0 - r1) + (1.0 - smoothstep(0.0, 0.07, abs(d - r2 * 0.9))) * (1.0 - r2);
  vec3 col = mix(vec3(0.25, 0.42, 0.8), uSky, 0.45 + 0.25 * (1.0 - d)) + vec3(ring * 0.55);
  gl_FragColor = vec4(col, body * uRain * 0.8);
  #include <colorspace_fragment>
}`

const BOW_V = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
}`
const BOW_F = /* glsl */ `
uniform float uA;
varying vec2 vUv;
void main() {
  // uv.y runs across the band: 7 stripes, red outside
  float k = clamp(vUv.y, 0.0, 0.999) * 7.0;
  int i = int(floor(k));
  vec3 c = i == 0 ? vec3(0.95, 0.25, 0.3) : i == 1 ? vec3(1.0, 0.55, 0.2) : i == 2 ? vec3(1.0, 0.86, 0.25) : i == 3 ? vec3(0.4, 0.85, 0.35) : i == 4 ? vec3(0.25, 0.72, 0.95) : i == 5 ? vec3(0.35, 0.4, 0.95) : vec3(0.65, 0.4, 0.9);
  float fade = smoothstep(0.0, 0.12, vUv.x) * smoothstep(1.0, 0.88, vUv.x);
  gl_FragColor = vec4(c, uA * fade * 0.6);
  #include <colorspace_fragment>
}`

/** Full-screen grade: vignette + paper/felt grain (drawn last, in clip space). */
const GRADE_V = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`
const GRADE_F = /* glsl */ `
uniform float uVig; uniform float uGrain; uniform vec3 uVigCol; uniform vec2 uRes;
varying vec2 vUv;
float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
}
void main() {
  vec2 q = (vUv - 0.5) * vec2(uRes.x / uRes.y, 1.0);
  float v = smoothstep(0.42, 1.05, length(q)) * uVig;
  // felt: fine speckle + woven fibres + a slow mottling
  vec2 px = gl_FragCoord.xy / max(1.0, uRes.y / 390.0);
  float sp = h21(floor(px * 0.9)) - 0.5;
  float fib = (vn(px * vec2(0.55, 0.06)) + vn(px * vec2(0.06, 0.55))) - 1.0;
  float mot = vn(px * 0.018) - 0.5;
  float g = sp * 0.55 + fib * 0.5 + mot * 0.6;
  float ga = abs(g) * uGrain;
  vec3 gc = g > 0.0 ? vec3(1.0, 0.97, 0.9) : vec3(0.18, 0.1, 0.3);
  float a = v + ga * (1.0 - v);
  vec3 c = (uVigCol * v + gc * ga * (1.0 - v)) / max(a, 0.0001);
  gl_FragColor = vec4(c, a);
  #include <colorspace_fragment>
}`

const PTS_V = /* glsl */ `
uniform float uTime; uniform float uNight; uniform float uScale;
attribute vec2 aHome; attribute float aKind; attribute float aSeed;
varying vec4 vCol;
void main() {
  float t = uTime; float s = aSeed;
  vec3 p; float size; vec3 c; float a;
  if (aKind < 0.5) { // pollen / petals
    p = vec3(aHome.x + sin(t * 0.25 + s * 30.0) * 3.5 + mod(t * 0.3 + s * 40.0, 6.0) - 3.0, 0.9 + sin(t * 0.6 + s * 11.0) * 0.6 + 0.6, aHome.y + cos(t * 0.21 + s * 17.0) * 3.0);
    size = 0.12; float k = fract(s * 7.0);
    c = k < 0.33 ? vec3(1.0, 0.72, 0.85) : k < 0.66 ? vec3(1.0, 0.89, 0.42) : vec3(1.0);
    a = 0.9 * (1.0 - uNight * 0.8);
  } else if (aKind < 1.5) { // dragonflies
    float k = sin(t * 0.7 + s * 20.0);
    p = vec3(aHome.x + sin(t * 1.1 + s * 40.0) * 5.0 + k * 2.0, 1.1 + sin(t * 2.3 + s * 7.0) * 0.35, aHome.y + cos(t * 0.8 + s * 23.0) * 5.0);
    size = 0.17; c = fract(s * 5.0) < 0.5 ? vec3(0.3, 0.95, 1.0) : vec3(0.7, 1.0, 0.45);
    a = 1.0 * (1.0 - uNight);
  } else if (aKind < 2.5) { // fireflies
    p = vec3(aHome.x + sin(t * 0.3 + s * 30.0) * 2.5, 0.8 + sin(t * 0.5 + s * 9.0) * 0.6 + 0.6, aHome.y + cos(t * 0.27 + s * 21.0) * 2.5);
    size = 0.26; c = vec3(0.92, 1.0, 0.45);
    a = uNight * pow(sin(t * 1.6 + s * 50.0) * 0.5 + 0.5, 2.0);
  } else { // dust motes
    p = vec3(aHome.x + mod(t * 0.9 + s * 60.0, 14.0) - 7.0, 0.5 + sin(t * 0.4 + s * 13.0) * 0.5 + 0.5, aHome.y + sin(t * 0.3 + s * 5.0) * 2.0);
    size = 0.09; c = vec3(1.0, 0.86, 0.62);
    a = 0.7 * (1.0 - uNight * 0.6);
  }
  vec4 mv = viewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = max(2.0, size * uScale / -mv.z);
  vCol = vec4(c, a);
}`
const PTS_F = /* glsl */ `
varying vec4 vCol;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.12, d);
  gl_FragColor = vec4(vCol.rgb, vCol.a * a);
}`

export interface Sky {
  /** smoothed 0..1 wet-ground amount */
  wet: number
  /** smoothed 0..1 night amount (for lamps / windows) */
  night: number
  rain: number
  waterSky: THREE.Color
  waterBright: number
  update(dt: number): void
}

const lerpN = (a: number, b: number, k: number) => a + (b - a) * k

export function buildSky(ctx: Ctx, root: THREE.Group): Sky {
  const { scene, camera } = ctx
  const hemi = new THREE.HemisphereLight('#d8f2ff', '#8a7ae0', 1.9)
  const sun = new THREE.DirectionalLight('#fff1c4', 2.1)
  sun.position.set(-8, 16, 10)
  scene.add(hemi, sun)

  const fog = new THREE.Fog('#bfe9ff', 42, 115)
  scene.fog = fog
  scene.background = new THREE.Color('#bfe9ff')

  // dome
  const domeU = {
    uTop: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() }, uSunDir: { value: new THREE.Vector3(-8, 16, 10) },
    uSun: { value: new THREE.Color() }, uNight: { value: 0 },
  }
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(200, 24, 12),
    new THREE.ShaderMaterial({ uniforms: domeU, vertexShader: DOME_V, fragmentShader: DOME_F, side: THREE.BackSide, depthWrite: false, fog: false }),
  )
  dome.renderOrder = -100
  dome.frustumCulled = false
  root.add(dome)

  // cloud shadows
  const shadowTex = radialTexture(64, 0.2)
  const shadowMat = new THREE.MeshBasicMaterial({ map: shadowTex, color: '#3a2f8a', transparent: true, opacity: 0.18, depthWrite: false, fog: false })
  const nShadow = 9
  const shadows = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), shadowMat, nShadow)
  shadows.frustumCulled = false
  shadows.renderOrder = 1
  const rng = new Rng(2025)
  const cs = Array.from({ length: nShadow }, () => ({
    x: rng.range(X0, X1), z: rng.range(-130, 30), sx: rng.range(18, 34), sz: rng.range(12, 22), v: rng.range(1.2, 2.2),
  }))
  root.add(shadows)

  // rain: camera-facing streak quads in three depth layers (parallax), splash rings and puddles
  const nLayer = ctx.quality === 'low' ? [110, 230, 330] : [220, 480, 700]
  const nRain = nLayer[0] + nLayer[1] + nLayer[2]
  const rg = new THREE.BufferGeometry()
  const seed = new Float32Array(nRain * 4 * 4)
  const corner = new Float32Array(nRain * 4 * 2)
  const idx: number[] = []
  let di = 0
  nLayer.forEach((cnt, layer) => {
    for (let i = 0; i < cnt; i++, di++) {
      const a = rng.next(), b = rng.next(), c = rng.next()
      for (let k = 0; k < 4; k++) {
        seed.set([a, b, c, layer], (di * 4 + k) * 4)
        corner.set([k % 2 ? 1 : -1, k < 2 ? -1 : 1], (di * 4 + k) * 2)
      }
      idx.push(di * 4, di * 4 + 1, di * 4 + 2, di * 4 + 1, di * 4 + 3, di * 4 + 2)
    }
  })
  rg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(nRain * 12), 3))
  rg.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4))
  rg.setAttribute('aCorner', new THREE.BufferAttribute(corner, 2))
  rg.setIndex(idx)
  const rainU = { uCam: { value: new THREE.Vector3() }, uFwd: { value: new THREE.Vector2(0, -1) }, uTime: U.time, uRain: { value: 0 } }
  const rain = new THREE.Mesh(rg, new THREE.ShaderMaterial({ uniforms: rainU, vertexShader: RAIN_V, fragmentShader: RAIN_F, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide }))
  rain.frustumCulled = false
  rain.visible = false
  rain.renderOrder = 10
  root.add(rain)

  const nSpl = ctx.quality === 'low' ? 70 : 150
  const sg = new THREE.BufferGeometry()
  const sSeed = new Float32Array(nSpl * 3)
  for (let i = 0; i < sSeed.length; i++) sSeed[i] = rng.next()
  sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(nSpl * 3), 3))
  sg.setAttribute('aSeed', new THREE.BufferAttribute(sSeed, 3))
  const splU = { uCam: rainU.uCam, uFwd: rainU.uFwd, uTime: U.time, uRain: rainU.uRain, uScale: { value: 600 } }
  const splash = new THREE.Points(sg, new THREE.ShaderMaterial({ uniforms: splU, vertexShader: SPL_V, fragmentShader: SPL_F, transparent: true, depthWrite: false, fog: false }))
  splash.frustumCulled = false
  splash.visible = false
  splash.renderOrder = 9
  root.add(splash)

  // puddles on the plaza and the first stretch of each path (wet sheen + ripples)
  const pudSpots: [number, number, number][] = []
  for (let i = 0; i < 26; i++) {
    const a = rng.range(0, 6.28), r = Math.sqrt(rng.next()) * (PLAZA.r - 2)
    pudSpots.push([Math.cos(a) * r, Math.sin(a) * r, rng.range(0.9, 1.9)])
  }
  for (const [x, z] of [[0, -18], [0.8, -30], [16, -12], [-16, -12], [0, -46], [14, -34], [-6, -27], [0, -75], [0, -90], [30, -9], [-30, -9], [44, -16], [-44, -18]]) pudSpots.push([x + rng.range(-1, 1), z + rng.range(-1, 1), rng.range(0.9, 1.6)])
  const pudU = { uRain: { value: 0 }, uTime: U.time, uSky: { value: new THREE.Color('#cfe8ff') } }
  const puddles = new THREE.InstancedMesh(
    new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({ uniforms: pudU, vertexShader: PUD_V, fragmentShader: PUD_F, transparent: true, depthWrite: false }),
    pudSpots.length,
  )
  const pm = new THREE.Matrix4()
  pudSpots.forEach(([x, z, s], i) => {
    pm.compose(new THREE.Vector3(x, 0.05, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), i), new THREE.Vector3(s * 1.5, 1, s))
    puddles.setMatrixAt(i, pm)
  })
  puddles.frustumCulled = false
  puddles.visible = false
  puddles.renderOrder = 3
  root.add(puddles)

  // rainbow arches over the forks and the plaza gate: they fade in as a shower clears
  const bowU = { uA: { value: 0 } }
  const bowSpots: [number, number, number][] = [[0, -22, 5.5], [20, -14, 5], [-20, -14, 5], [0, -9, 8]]
  const bowGeos = bowSpots.map(([x, z, r]) => {
    const g = new THREE.RingGeometry(r, r + 1.3, 40, 1, 0, Math.PI)
    // RingGeometry uv: u around the arc, v across -> remap so uv.x = along, uv.y = across (red outside)
    const uv = g.attributes.uv as THREE.BufferAttribute
    const pos = g.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < uv.count; i++) {
      const rad = Math.hypot(pos.getX(i), pos.getY(i))
      uv.setXY(i, Math.atan2(pos.getY(i), pos.getX(i)) / Math.PI, 1 - (rad - r) / 1.3)
    }
    g.translate(x, 0, z)
    return g
  })
  const bow = new THREE.Mesh(mergeGeometries(bowGeos, false)!, new THREE.ShaderMaterial({ uniforms: bowU, vertexShader: BOW_V, fragmentShader: BOW_F, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide }))
  bow.frustumCulled = false
  bow.visible = false
  bow.renderOrder = 7
  root.add(bow)

  // grade overlay: vignette + felt grain
  const gradeU = { uVig: { value: 0.2 }, uGrain: { value: 0.1 }, uVigCol: { value: new THREE.Color('#3a1f6a') }, uRes: { value: new THREE.Vector2(844, 390) } }
  const gradeMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({ uniforms: gradeU, vertexShader: GRADE_V, fragmentShader: GRADE_F, transparent: true, depthTest: false, depthWrite: false, fog: false }),
  )
  gradeMesh.frustumCulled = false
  gradeMesh.renderOrder = 999
  root.add(gradeMesh)

  // warm key, cool fill, and a coloured rim light that swells at dawn / dusk / night
  const rim = new THREE.DirectionalLight('#ffe2a8', 0.35)
  scene.add(rim, rim.target)

  // ambient life (one Points draw)
  const kinds: { kind: number; n: number; x: [number, number]; z: [number, number] }[] = [
    { kind: 0, n: 170, x: [-45, 45], z: [-76, -26] },
    { kind: 0, n: 50, x: [-28, 28], z: [-12, 20] },
    { kind: 1, n: 46, x: [26, 88], z: [-45, -2] },
    { kind: 2, n: 150, x: [-88, -24], z: [-48, -4] },
    { kind: 2, n: 70, x: [-30, 30], z: [-26, 14] },
    { kind: 2, n: 60, x: [-30, 30], z: [-76, -44] },
    { kind: 3, n: 110, x: [-35, 35], z: [-140, -82] },
  ]
  const q = ctx.quality === 'low' ? 0.5 : 1
  const total = Math.round(kinds.reduce((s, k) => s + k.n * q, 0))
  const home = new Float32Array(total * 2), kind = new Float32Array(total), sd = new Float32Array(total)
  let ci = 0
  for (const k of kinds) {
    for (let i = 0; i < Math.round(k.n * q); i++, ci++) {
      home[ci * 2] = rng.range(k.x[0], k.x[1])
      home[ci * 2 + 1] = rng.range(k.z[0], k.z[1])
      kind[ci] = k.kind
      sd[ci] = rng.next()
    }
  }
  const pg = new THREE.BufferGeometry()
  pg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(total * 3), 3))
  pg.setAttribute('aHome', new THREE.BufferAttribute(home, 2))
  pg.setAttribute('aKind', new THREE.BufferAttribute(kind, 1))
  pg.setAttribute('aSeed', new THREE.BufferAttribute(sd, 1))
  const ptsU = { uTime: U.time, uNight: { value: 0 }, uScale: { value: 600 } }
  const pts = new THREE.Points(pg, new THREE.ShaderMaterial({ uniforms: ptsU, vertexShader: PTS_V, fragmentShader: PTS_F, transparent: true, depthWrite: false, fog: false }))
  pts.frustumCulled = false
  pts.renderOrder = 8
  root.add(pts)

  // ---------------- state
  const cur = {
    top: new THREE.Color(), horizon: new THREE.Color(), hemiSky: new THREE.Color(), hemiGround: new THREE.Color(), sun: new THREE.Color(),
    fogBiome: new THREE.Color(BIOME_DEFS.meadow.fog), sunPos: new THREE.Vector3(-8, 16, 10),
    hemiI: 1.9, sunI: 2.1, fogMul: 1, night: 0, rain: 0, fogNear: 42, fogFar: 115, bright: 1,
    rim: new THREE.Color('#ffe2a8'), rimI: 0.35, vig: 0.2, wet: 0, bow: 0,
  }
  const tmpA = new THREE.Color()
  const tmpB = new THREE.Color()
  const tmpV = new THREE.Vector3()
  let first = true
  const size = new THREE.Vector2()

  const sky: Sky = {
    wet: 0, night: 0, rain: 0, waterSky: new THREE.Color('#bfe9ff'), waterBright: 1,
    update(dt) {
      const g = GRADES[ctx.day.phase]
      const k = first ? 1 : 1 - Math.exp(-dt * 1.1)
      first = false
      cur.top.lerp(tmpA.set(g.top), k)
      cur.horizon.lerp(tmpA.set(g.horizon), k)
      cur.hemiSky.lerp(tmpA.set(g.hemiSky), k)
      cur.hemiGround.lerp(tmpA.set(g.hemiGround), k)
      cur.sun.lerp(tmpA.set(g.sun), k)
      cur.sunPos.lerp(tmpV.set(g.sunPos[0], g.sunPos[1], g.sunPos[2]), k)
      cur.hemiI = lerpN(cur.hemiI, g.hemiI, k)
      cur.sunI = lerpN(cur.sunI, g.sunI, k)
      cur.fogMul = lerpN(cur.fogMul, g.fogMul, k)
      cur.night = lerpN(cur.night, g.night, k)
      cur.rain = lerpN(cur.rain, g.rain, 1 - Math.exp(-dt * 0.9))
      cur.fogNear = lerpN(cur.fogNear, g.fogNear, k)
      cur.fogFar = lerpN(cur.fogFar, g.fogFar, k)
      cur.bright = lerpN(cur.bright, g.bright, k)
      cur.rim.lerp(tmpA.set(g.rim), k)
      cur.rimI = lerpN(cur.rimI, g.rimI, k)
      cur.vig = lerpN(cur.vig, g.vig, k)
      cur.wet = lerpN(cur.wet, g.wet, 1 - Math.exp(-dt * 0.6))
      // the shower clears: rainbow rises through its last third and lingers into dusk
      const phaseLeft = ctx.day.secondsLeft / (0.14 * BASE.dayLengthSeconds)
      const bowGoal = ctx.day.phase === 'shower' ? smooth(0.45, 0.15, phaseLeft) : ctx.day.phase === 'dusk' ? 0.8 * smooth(0.6, 0.95, phaseLeft) : 0
      cur.bow = lerpN(cur.bow, bowGoal, 1 - Math.exp(-dt * 0.8))

      const p = ctx.player.pos
      const b = biomeAt(p.x, p.z)
      cur.fogBiome.lerp(tmpA.set(BIOME_DEFS[b === 'village' ? 'meadow' : b].fog), 1 - Math.exp(-dt * 1.4))

      hemi.color.copy(cur.hemiSky)
      hemi.groundColor.copy(cur.hemiGround)
      hemi.intensity = cur.hemiI
      sun.color.copy(cur.sun)
      sun.intensity = cur.sunI
      sun.position.copy(cur.sunPos).add(p)
      sun.target.position.copy(p)
      sun.target.updateMatrixWorld()

      tmpB.copy(cur.fogBiome).multiplyScalar(cur.fogMul)
      tmpA.copy(cur.horizon).lerp(tmpB, 0.5)
      fog.color.copy(tmpA)
      fog.near = cur.fogNear
      fog.far = cur.fogFar
      ;(scene.background as THREE.Color).copy(tmpA)

      domeU.uTop.value.copy(cur.top)
      domeU.uHorizon.value.copy(tmpA)
      domeU.uSun.value.copy(cur.sun).multiplyScalar(0.5)
      domeU.uSunDir.value.copy(cur.sunPos)
      domeU.uNight.value = cur.night
      dome.position.copy(camera.position)

      // cloud shadows drift east
      const op = (1 - cur.night * 0.9) * (0.18 + 0.12 * cur.rain)
      shadowMat.opacity = op
      shadows.visible = op > 0.01
      for (let i = 0; i < nShadow; i++) {
        const c = cs[i]
        c.x += c.v * dt
        if (c.x > X1 + 30) c.x = X0 - 30
        pm.compose(new THREE.Vector3(c.x, 0.07, c.z), new THREE.Quaternion(), new THREE.Vector3(c.sx, 1, c.sz))
        shadows.setMatrixAt(i, pm)
      }
      shadows.instanceMatrix.needsUpdate = true

      // rim light sits behind-and-beside the keeper so silhouettes catch the phase colour
      rim.color.copy(cur.rim)
      rim.intensity = cur.rimI
      rim.position.set(p.x + 7, p.y + 5, p.z - 9)
      rim.target.position.copy(p)
      rim.target.updateMatrixWorld()
      U.rimCol.value.copy(cur.rim)

      rain.visible = cur.rain > 0.02
      splash.visible = rain.visible
      rainU.uRain.value = cur.rain
      rainU.uCam.value.copy(camera.position)
      const fwdLen = Math.hypot(p.x - camera.position.x, p.z - camera.position.z) || 1
      rainU.uFwd.value.set((p.x - camera.position.x) / fwdLen, (p.z - camera.position.z) / fwdLen)
      puddles.visible = cur.rain > 0.02 || pudU.uRain.value > 0.02
      pudU.uRain.value = Math.min(1, cur.rain * 1.4)
      pudU.uSky.value.copy(cur.horizon)
      bowU.uA.value = cur.bow
      bow.visible = cur.bow > 0.01
      gradeU.uVig.value = cur.vig
      gradeU.uGrain.value = 0.065
      gradeU.uVigCol.value.copy(cur.top).lerp(tmpB.set('#2a1650'), 0.6)

      ctx.renderer.getDrawingBufferSize(size)
      gradeU.uRes.value.copy(size)
      splU.uScale.value = size.y / (2 * Math.tan((camera.fov * Math.PI) / 360))
      ptsU.uScale.value = size.y / (2 * Math.tan((camera.fov * Math.PI) / 360))
      ptsU.uNight.value = cur.night

      U.lift.value = cur.night * 0.12 + cur.rain * 0.05
      sky.night = cur.night
      sky.rain = cur.rain
      sky.wet = cur.wet
      sky.waterSky.copy(cur.horizon)
      sky.waterBright = cur.bright
    },
  }
  scene.add(sun.target)
  return sky
}

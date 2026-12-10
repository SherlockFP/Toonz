// Sky dome, lighting, day-phase colour grade, fog per biome, cloud shadows, rain, puddles and ambient life.
import * as THREE from 'three'
import { Rng } from '../core/rng'
import { BIOME_DEFS } from '../data/creatures'
import type { DayPhase } from '../data/types'
import type { Ctx } from '../game/context'
import { PLAZA, biomeAt } from '../game/layout'
import { U, radialTexture } from './gfx'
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
}

const GRADES: Record<DayPhase, Grade> = {
  day: { top: '#3d9bff', horizon: '#bfe9ff', hemiSky: '#d8f2ff', hemiGround: '#8a7ae0', sun: '#fff6dc', hemiI: 1.6, sunI: 1.9, sunPos: [-8, 16, 10], fogMul: 1, night: 0, rain: 0, fogNear: 42, fogFar: 115, bright: 1 },
  dawn: { top: '#7f9bff', horizon: '#ffc0a8', hemiSky: '#ffe3d8', hemiGround: '#a98ae8', sun: '#ffb890', hemiI: 1.75, sunI: 1.9, sunPos: [-14, 8, 8], fogMul: 0.95, night: 0.25, rain: 0, fogNear: 34, fogFar: 100, bright: 1 },
  shower: { top: '#5d7fa8', horizon: '#9fb8cc', hemiSky: '#c4d8ea', hemiGround: '#6a78b8', sun: '#d8e8f8', hemiI: 1.75, sunI: 0.9, sunPos: [-6, 14, 8], fogMul: 0.8, night: 0.08, rain: 1, fogNear: 26, fogFar: 80, bright: 0.85 },
  dusk: { top: '#6a4ac0', horizon: '#ff9458', hemiSky: '#ffcfa8', hemiGround: '#9a5ad0', sun: '#ff8a45', hemiI: 1.6, sunI: 1.9, sunPos: [12, 7, 8], fogMul: 0.9, night: 0.4, rain: 0, fogNear: 34, fogFar: 100, bright: 0.95 },
  night: { top: '#101a52', horizon: '#26388a', hemiSky: '#7a8cff', hemiGround: '#4a2f9a', sun: '#a99cff', hemiI: 1.3, sunI: 0.8, sunPos: [-6, 14, 8], fogMul: 0.22, night: 1, rain: 0, fogNear: 30, fogFar: 95, bright: 0.85 },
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
uniform vec3 uCenter; uniform float uTime; uniform float uRain;
attribute vec3 aSeed; attribute float aEnd;
varying float vA;
void main() {
  float speed = 20.0 + fract(aSeed.x * 17.0) * 8.0;
  float y = mod(aSeed.y * 26.0 - uTime * speed, 26.0);
  vec3 p = uCenter + vec3((aSeed.x - 0.5) * 56.0, y, (aSeed.z - 0.5) * 46.0);
  p += aEnd * vec3(0.45, 1.5, 0.15);
  vA = uRain * (0.75 - 0.4 * aEnd) * smoothstep(0.0, 1.5, y);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`
const RAIN_F = /* glsl */ `
varying float vA;
void main() { gl_FragColor = vec4(0.82, 0.92, 1.0, vA * 0.7); }`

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
  float a = (1.0 - smoothstep(0.72, 1.0, d)) * uRain;
  float ring = smoothstep(0.78, 1.0, sin(d * 16.0 - uTime * 5.0 + vPh)) * (1.0 - d);
  vec3 col = mix(uSky, vec3(1.0), 0.35 + ring * 0.6);
  gl_FragColor = vec4(col, a * (0.55 + 0.3 * ring));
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

  // rain
  const nRain = ctx.quality === 'low' ? 350 : 650
  const rg = new THREE.BufferGeometry()
  const seed = new Float32Array(nRain * 2 * 3)
  const end = new Float32Array(nRain * 2)
  for (let i = 0; i < nRain; i++) {
    const a = rng.next(), b = rng.next(), c = rng.next()
    seed.set([a, b, c, a, b, c], i * 6)
    end[i * 2] = 0
    end[i * 2 + 1] = 1
  }
  rg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(nRain * 6), 3))
  rg.setAttribute('aSeed', new THREE.BufferAttribute(seed, 3))
  rg.setAttribute('aEnd', new THREE.BufferAttribute(end, 1))
  const rainU = { uCenter: { value: new THREE.Vector3() }, uTime: U.time, uRain: { value: 0 } }
  const rain = new THREE.LineSegments(rg, new THREE.ShaderMaterial({ uniforms: rainU, vertexShader: RAIN_V, fragmentShader: RAIN_F, transparent: true, depthWrite: false, fog: false }))
  rain.frustumCulled = false
  rain.visible = false
  rain.renderOrder = 10
  root.add(rain)

  // puddles on the plaza and the first stretch of each path
  const pudSpots: [number, number, number][] = []
  for (let i = 0; i < 18; i++) {
    const a = rng.range(0, 6.28), r = Math.sqrt(rng.next()) * (PLAZA.r - 2)
    pudSpots.push([Math.cos(a) * r, Math.sin(a) * r, rng.range(0.8, 1.6)])
  }
  for (const [x, z] of [[0, -18], [0.8, -30], [16, -12], [-16, -12], [0, -46], [14, -34], [-6, -27], [0, -75]]) pudSpots.push([x + rng.range(-1, 1), z + rng.range(-1, 1), rng.range(0.8, 1.4)])
  const pudU = { uRain: { value: 0 }, uTime: U.time, uSky: { value: new THREE.Color('#cfe8ff') } }
  const puddles = new THREE.InstancedMesh(
    new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({ uniforms: pudU, vertexShader: PUD_V, fragmentShader: PUD_F, transparent: true, depthWrite: false }),
    pudSpots.length,
  )
  const pm = new THREE.Matrix4()
  pudSpots.forEach(([x, z, s], i) => {
    pm.compose(new THREE.Vector3(x, 0.05, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), i), new THREE.Vector3(s * 1.4, 1, s))
    puddles.setMatrixAt(i, pm)
  })
  puddles.frustumCulled = false
  puddles.visible = false
  puddles.renderOrder = 3
  root.add(puddles)

  // ambient life (one Points draw)
  const kinds: { kind: number; n: number; x: [number, number]; z: [number, number] }[] = [
    { kind: 0, n: 170, x: [-45, 45], z: [-76, -26] },
    { kind: 0, n: 50, x: [-28, 28], z: [-12, 20] },
    { kind: 1, n: 46, x: [26, 88], z: [-45, -2] },
    { kind: 2, n: 150, x: [-88, -24], z: [-48, -4] },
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
  }
  const tmpA = new THREE.Color()
  const tmpB = new THREE.Color()
  const tmpV = new THREE.Vector3()
  let first = true
  const size = new THREE.Vector2()

  const sky: Sky = {
    night: 0, rain: 0, waterSky: new THREE.Color('#bfe9ff'), waterBright: 1,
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

      rain.visible = cur.rain > 0.02
      rainU.uRain.value = cur.rain
      rainU.uCenter.value.set(p.x, 0, p.z - 4)
      puddles.visible = cur.rain > 0.02 || pudU.uRain.value > 0.02
      pudU.uRain.value = Math.min(1, cur.rain * 1.4)
      pudU.uSky.value.copy(cur.horizon)

      ctx.renderer.getDrawingBufferSize(size)
      ptsU.uScale.value = size.y / (2 * Math.tan((camera.fov * Math.PI) / 360))
      ptsU.uNight.value = cur.night

      U.lift.value = cur.night * 0.17
      sky.night = cur.night
      sky.rain = cur.rain
      sky.waterSky.copy(cur.horizon)
      sky.waterBright = cur.bright
    },
  }
  scene.add(sun.target)
  return sky
}

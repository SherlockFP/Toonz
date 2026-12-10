// Stylised water: one merged mesh for every pond, rounded-rect shore, scrolling crests, sparkles, foam rim.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { Rng } from '../core/rng'
import { ALL_ROUTES, BIOME_LAYOUT, segDist, type Rect } from '../game/layout'
import { Inst, part, merge, wmat } from './gfx'

export const WATER_Y = 0.04
const MARGIN = 1.2

const VERT = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
attribute vec2 aSize;
attribute vec3 aShallow;
attribute vec3 aDeep;
varying vec2 vLocal;
varying vec2 vSize;
varying vec3 vShallow;
varying vec3 vDeep;
varying vec2 vW;
void main() {
  vSize = aSize;
  vShallow = aShallow;
  vDeep = aDeep;
  vLocal = (uv - 0.5) * (aSize + vec2(${(MARGIN * 2).toFixed(1)}));
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vW = wp.xz;
  vec4 mvPosition = viewMatrix * wp;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`

const FRAG = /* glsl */ `
#include <common>
#include <fog_pars_fragment>
uniform float uTime;
uniform float uNight;
uniform vec3 uSky;
uniform float uBright;
varying vec2 vLocal;
varying vec2 vSize;
varying vec3 vShallow;
varying vec3 vDeep;
varying vec2 vW;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main() {
  vec2 hs = vSize * 0.5 + 0.3;
  float rad = min(1.8, hs.y * 0.95);
  vec2 q = abs(vLocal) - (hs - rad);
  float sdf = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - rad;
  float d = -sdf;
  float alpha = smoothstep(0.0, 0.22, d);
  if (alpha < 0.01) discard;
  float depth = smoothstep(0.1, 2.6, d);
  vec3 col = mix(vShallow, vDeep, depth);
  float t = uTime;
  float h = sin(vW.x * 1.9 + t * 1.2 + sin(vW.y * 1.3 + t * 0.8) * 1.6) + sin(vW.y * 2.5 - t * 1.0 + sin(vW.x * 1.7 - t * 0.6) * 1.4);
  float crest = smoothstep(1.35, 1.85, h);
  col = mix(col, uSky * 1.1 + vec3(0.2), crest * 0.5);
  col += (h * 0.03);
  vec2 cell = floor(vW * 2.6);
  float rnd = hash(cell);
  float sp = pow(max(0.0, sin(t * 2.4 + rnd * 40.0)), 12.0) * step(0.78, rnd) * smoothstep(0.34, 0.0, length(fract(vW * 2.6) - 0.5));
  col += vec3(1.0, 0.98, 0.85) * sp * 1.6;
  float foamW = 0.35 + 0.12 * sin(t * 1.6 + vW.x * 2.5 + vW.y * 2.0);
  float foam = 1.0 - smoothstep(foamW * 0.55, foamW, d);
  foam *= 0.55 + 0.45 * smoothstep(-0.2, 0.6, sin(vW.x * 5.0 + vW.y * 4.0 + t * 1.5));
  col = mix(col, vec3(0.96, 1.0, 1.0), foam * 0.9);
  col *= uBright;
  col = mix(col, col * vec3(0.55, 0.65, 1.1), uNight * 0.6);
  gl_FragColor = vec4(col, alpha * 0.96);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`

const TINTS: Record<string, [string, string]> = {
  meadow: ['#6fe8e8', '#2f9be8'],
  marsh: ['#6fe8b8', '#27a8a0'],
  woods: ['#7fb8ff', '#4a58d8'],
}

export interface WaterView {
  mesh: THREE.Mesh
  pads: THREE.Object3D[]
  setGrade(night: number, bright: number, sky: THREE.Color): void
  update(): void
}

export function buildWater(timeU: { value: number }): WaterView {
  const rects: { r: Rect; biome: string }[] = []
  for (const b of Object.values(BIOME_LAYOUT)) for (const r of b.water) rects.push({ r, biome: b.id })
  const geos: THREE.BufferGeometry[] = []
  for (const { r, biome } of rects) {
    const g = new THREE.PlaneGeometry(r.w + MARGIN * 2, r.d + MARGIN * 2)
    g.rotateX(-Math.PI / 2)
    g.translate(r.x, WATER_Y, r.z)
    const n = g.attributes.position.count
    const size = new Float32Array(n * 2)
    const sh = new Float32Array(n * 3)
    const dp = new Float32Array(n * 3)
    const [a, b] = TINTS[biome]
    const ca = new THREE.Color(a), cb = new THREE.Color(b)
    for (let i = 0; i < n; i++) {
      size.set([r.w, r.d], i * 2)
      sh.set([ca.r, ca.g, ca.b], i * 3)
      dp.set([cb.r, cb.g, cb.b], i * 3)
    }
    g.setAttribute('aSize', new THREE.BufferAttribute(size, 2))
    g.setAttribute('aShallow', new THREE.BufferAttribute(sh, 3))
    g.setAttribute('aDeep', new THREE.BufferAttribute(dp, 3))
    geos.push(g)
  }
  const merged = mergeWater(geos)
  const uniforms = THREE.UniformsUtils.merge([
    THREE.UniformsLib.fog,
    { uTime: timeU, uNight: { value: 0 }, uSky: { value: new THREE.Color('#bfe9ff') }, uBright: { value: 1 } },
  ])
  const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, fog: true })
  const mesh = new THREE.Mesh(merged, mat)
  mesh.name = 'water'
  mesh.renderOrder = 2

  // lily pads + flowers
  const rng = new Rng(777)
  const padI = new Inst()
  const flowerI = new Inst()
  const padCols = ['#3fcf6a', '#5fe07a', '#2fb86a', '#7fe08a']
  for (const { r, biome } of rects) {
    const count = Math.round(r.w * r.d * (biome === 'marsh' ? 0.2 : biome === 'woods' ? 0.12 : 0.15))
    for (let i = 0; i < count; i++) {
      const x = r.x + rng.range(-r.w / 2 + 1, r.w / 2 - 1)
      const z = r.z + rng.range(-r.d / 2 + 1, r.d / 2 - 1)
      let near = false
      for (const rt of ALL_ROUTES) for (let k = 0; k < rt.points.length - 1; k++) {
        if (segDist(x, z, rt.points[k].x, rt.points[k].z, rt.points[k + 1].x, rt.points[k + 1].z) < rt.r + 1.1) near = true
      }
      if (near) continue
      const s = rng.range(0.35, 0.7)
      padI.add(x, WATER_Y + 0.025, z, rng.range(0, 6.28), s, 1, s, rng.pick(padCols))
      if (rng.chance(biome === 'marsh' ? 0.4 : 0.2)) {
        flowerI.add(x + rng.range(-0.1, 0.1), WATER_Y + 0.04, z + rng.range(-0.1, 0.1), 0, 1, 1, 1, rng.pick(['#ff7ab8', '#ffffff', '#ffb0d8', '#ffe26b']))
      }
    }
  }
  const padGeo = part(new THREE.CircleGeometry(1, 10, 0.4, Math.PI * 2 - 0.8), '#ffffff', { r: [-Math.PI / 2, 0, 0] })
  const flowerGeo = merge([
    part(new THREE.ConeGeometry(0.22, 0.3, 6), '#ffffff', { p: [0, 0.15, 0], wob: 0.02 }),
    part(new THREE.SphereGeometry(0.07, 5, 4), '#ffd23f', { p: [0, 0.3, 0] }),
  ])
  const pads: THREE.Object3D[] = []
  pads.push(...padI.build(padGeo, wmat({ side: THREE.DoubleSide, lift: 0.3 }), 'lilypads'), ...flowerI.build(flowerGeo, wmat({ lift: 0.3 }), 'lilyflowers'))

  return {
    mesh,
    pads,
    setGrade(night, bright, sky) {
      uniforms.uNight.value = night
      uniforms.uBright.value = bright
      uniforms.uSky.value.copy(sky)
    },
    update() {},
  }
}

function mergeWater(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const g = mergeGeometries(geos, false)
  if (!g) throw new Error('water merge failed')
  return g
}

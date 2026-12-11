// Procedural eggs: lathe shell + cached canvas pattern texture, mutation looks, rarity shimmer band.
import * as THREE from 'three'
import type { EggData, MutationId } from '../data/types'
import { CREATURE_BY_ID } from '../data/creatures'
import { QUIRK } from '../systems/home'
import { B, hullMat, mix, rng, vcMat } from './parts/build'
import { prismCalm } from '../render/prism'

/** a prism egg looks plain until its hatch ceremony: the surprise is the point */
export const shellMutation = (m: MutationId, reveal: boolean): MutationId => (m === 'prism' && !reveal ? 'plain' : m)

const H = 0.55
const RMAX = 0.2
const SEGS = 26

/** shell radius at height fraction h (0 base .. 1 tip): wider at the base like a hen's egg */
function radiusAt(h: number): number {
  const u = 2 * h - 1
  return RMAX * Math.sqrt(Math.max(0, 1 - u * u)) * (1 - 0.17 * u)
}

let geo: THREE.LatheGeometry | null = null
function shellGeo(): THREE.LatheGeometry {
  if (geo) return geo
  const pts: THREE.Vector2[] = []
  for (let i = 0; i <= SEGS; i++) {
    const t = i / SEGS
    const h = (1 - Math.cos(Math.PI * t)) / 2
    pts.push(new THREE.Vector2(Math.max(0.0001, radiusAt(h)), h * H - H / 2))
  }
  geo = new THREE.LatheGeometry(pts, 20)
  return geo
}

const texCache = new Map<string, THREE.CanvasTexture>()
const W = 256
const HT = 128

function texture(pattern: string, c0: string, c1: string, mut: MutationId, rare: boolean): THREE.CanvasTexture {
  const key = `${pattern}|${c0}|${c1}|${mut}|${rare}`
  const hit = texCache.get(key)
  if (hit) return hit
  const cv = document.createElement('canvas')
  cv.width = W
  cv.height = HT
  const g = cv.getContext('2d')!
  const R = rng(pattern.length * 977 + c1.charCodeAt(2) * 31 + c1.charCodeAt(4))
  const gold = mut === 'golden'
  const prism = mut === 'prism'
  const base = gold ? '#ffe27a' : prism ? '#f7f1ff' : c0
  const ink = gold ? '#ff9d00' : prism ? '#e6d8ff' : c1
  g.fillStyle = base
  g.fillRect(0, 0, W, HT)
  // soft vertical glaze: lighter on top, slightly tinted at the base
  const grad = g.createLinearGradient(0, 0, 0, HT)
  grad.addColorStop(0, 'rgba(255,255,255,0.22)')
  grad.addColorStop(0.5, 'rgba(255,255,255,0)')
  grad.addColorStop(1, 'rgba(120,60,20,0.14)')
  g.fillStyle = grad
  g.fillRect(0, 0, W, HT)
  g.fillStyle = ink
  g.strokeStyle = ink
  const wrap = (x: number, fn: (x: number) => void) => { fn(x); if (x < 40) fn(x + W); if (x > W - 40) fn(x - W) }
  switch (pattern) {
    case 'spots':
      for (let i = 0; i < 26; i++) {
        const r = 4 + R() * 13
        wrap(R() * W, (x) => { g.beginPath(); g.arc(x, 10 + R() * (HT - 20) * 0 + (i * 37 % (HT - 20)), r, 0, 7); g.fill() })
      }
      break
    case 'stripes':
      for (let i = 0; i < 8; i++) {
        const x0 = (i / 8) * W
        g.beginPath()
        g.moveTo(x0, 0)
        for (let y = 0; y <= HT; y += 8) g.lineTo(x0 + 7 + Math.sin(y * 0.09 + i) * 4, y)
        for (let y = HT; y >= 0; y -= 8) g.lineTo(x0 - 7 + Math.sin(y * 0.09 + i) * 4, y)
        g.fill()
      }
      break
    case 'rings':
      for (const y of [0.3, 0.52, 0.74]) {
        g.fillRect(0, y * HT - 7, W, 14)
      }
      g.fillStyle = base
      for (let i = 0; i < 24; i++) g.fillRect(R() * W, 0, 3, HT)
      break
    case 'leaves':
      for (let i = 0; i < 20; i++) {
        const y = 12 + (i * 53 % (HT - 24))
        wrap(R() * W, (x) => {
          g.save()
          g.translate(x, y)
          g.rotate(R() * 6.28)
          g.beginPath()
          g.ellipse(0, 0, 14, 6, 0, 0, 7)
          g.fill()
          g.globalAlpha = 0.55
          g.fillStyle = base
          g.fillRect(-12, -0.8, 24, 1.6)
          g.restore()
          g.fillStyle = ink
          g.globalAlpha = 1
        })
      }
      break
    case 'speckle':
      for (let i = 0; i < 260; i++) {
        const r = 1.2 + R() * 3.2
        wrap(R() * W, (x) => { g.beginPath(); g.arc(x, R() * HT, r, 0, 7); g.fill() })
      }
      break
    case 'zigzag':
      for (const y of [0.34, 0.62]) {
        g.beginPath()
        g.lineWidth = 9
        g.lineJoin = 'round'
        for (let x = 0; x <= W; x += 16) g.lineTo(x, y * HT + ((x / 16) % 2 ? 12 : -12))
        g.stroke()
      }
      break
  }
  if (mut === 'mossy') {
    for (let i = 0; i < 40; i++) {
      g.fillStyle = R() > 0.5 ? '#5fae3a' : '#82d14c'
      wrap(R() * W, (x) => { g.beginPath(); g.arc(x, HT * (0.72 + R() * 0.28), 5 + R() * 9, 0, 7); g.fill() })
    }
  } else if (mut === 'starry') {
    g.globalAlpha = 0.34
    g.fillStyle = '#6a4fd0'
    g.fillRect(0, 0, W, HT)
    g.globalAlpha = 1
    g.fillStyle = '#fff2a6'
    for (let i = 0; i < 20; i++) {
      const s = 3 + R() * 5
      wrap(R() * W, (x) => {
        const y = 8 + R() * (HT - 16)
        g.beginPath()
        for (let k = 0; k < 8; k++) { const rr = k % 2 ? s * 0.35 : s; const a = (k / 8) * 6.283; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr) }
        g.fill()
      })
    }
  } else if (mut === 'dewy') {
    const dg = g.createLinearGradient(0, 0, 0, HT)
    dg.addColorStop(0, 'rgba(150,230,255,0.45)')
    dg.addColorStop(1, 'rgba(80,170,255,0.2)')
    g.fillStyle = dg
    g.fillRect(0, 0, W, HT)
  } else if (gold) {
    g.fillStyle = 'rgba(255,255,230,0.5)'
    for (let i = 0; i < 6; i++) g.fillRect((i / 6) * W + 8, 0, 10, HT)
  }
  if (rare) {
    // diagonal shimmer band
    const sg = g.createLinearGradient(0, 0, W * 0.5, HT)
    sg.addColorStop(0, 'rgba(255,255,255,0)')
    sg.addColorStop(0.45, 'rgba(255,255,255,0)')
    sg.addColorStop(0.5, 'rgba(255,248,200,0.75)')
    sg.addColorStop(0.55, 'rgba(255,255,255,0)')
    sg.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = sg
    g.fillRect(0, 0, W, HT)
    g.save()
    g.translate(W * 0.5, 0)
    g.fillStyle = sg
    g.fillRect(0, 0, W, HT)
    g.restore()
  }
  const tex = new THREE.CanvasTexture(cv)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.anisotropy = 2
  texCache.set(key, tex)
  return tex
}

const matCache = new Map<string, THREE.MeshToonMaterial>()
/** shared clock for the epic shimmer band, set per frame from the shell's onBeforeRender */
const epicT = { value: 0 }
/** prism band clock: stands still with reduce motion */
const prismT = { value: 0 }
function shellMat(tex: THREE.CanvasTexture, key: string, mut: MutationId, epic = false, shiny = false): THREE.MeshToonMaterial {
  let m = matCache.get(key)
  if (m) return m
  const gold = mut === 'golden'
  m = new THREE.MeshToonMaterial({ map: tex, emissiveMap: tex, emissive: new THREE.Color(gold ? 0x8a6400 : mut === 'starry' ? 0x2a2060 : 0x262626), gradientMap: toonRamp() })
  if (epic) {
    m.emissive.set(0x4a3470)
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uT = epicT
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vP = position;')
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;\nuniform float uT;')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
 float sw = vP.y * 2.2 + vP.x * 1.3 + vP.z * 0.9 - (fract(uT * 0.4) * 2.6 - 1.3);
 totalEmissiveRadiance += vec3(1.0, 0.92, 0.7) * exp(-sw * sw * 26.0) * 0.85 + vec3(0.7, 0.5, 1.0) * 0.08 * (0.5 + 0.5 * sin(uT * 2.0 + vP.y * 12.0));`)
    }
    m.customProgramCacheKey = () => 'epicEgg'
  }
  if (shiny) {
    // metallic glint: a sharp silver-white band sweeps the shell every ~1.5 s, with a faint cool sheen between sweeps
    m.emissive.set(0x3a3d46)
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uT = epicT
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
varying vec3 vP;`).replace('#include <begin_vertex>', `#include <begin_vertex>
 vP = position;`)
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vP;
uniform float uT;`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
 float sw = vP.y * 2.4 + vP.x * 1.6 - (fract(uT * 0.7) * 3.4 - 1.5);
 totalEmissiveRadiance += vec3(0.95, 0.98, 1.0) * exp(-sw * sw * 60.0) * 1.1 + vec3(0.5, 0.6, 0.8) * 0.1;`)
    }
    m.customProgramCacheKey = () => 'shinyEgg'
  }
  if (mut === 'prism') {
    // slow rainbow bands climbing the shell; outranks epic / shiny looks (it is rarer than both)
    m.emissive.set(0x302838)
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uT = prismT
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vP = position;')
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;\nuniform float uT;')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
 float hue = fract(vP.y * 2.8 - uT * 0.05);
 vec3 rb = clamp(abs(mod(hue * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
 float band = 0.5 + 0.5 * sin(vP.y * 22.0 - uT * 0.7);
 totalEmissiveRadiance += rb * (0.22 + 0.38 * band);`)
    }
    m.customProgramCacheKey = () => 'prismEgg'
  }
  matCache.set(key, m)
  return m
}
let ramp: THREE.DataTexture | null = null
function toonRamp(): THREE.DataTexture {
  if (ramp) return ramp
  const d = new Uint8Array([120, 120, 120, 255, 205, 205, 205, 255, 255, 255, 255, 255])
  ramp = new THREE.DataTexture(d, 3, 1, THREE.RGBAFormat)
  ramp.minFilter = ramp.magFilter = THREE.NearestFilter
  ramp.generateMipmaps = false
  ramp.needsUpdate = true
  return ramp
}

const decoCache = new Map<string, THREE.Mesh>()
// heavy egg: dark iron band round the middle and a tall additive glow column (one shared geometry + material each; the column rides the carrier, so a heavy runner is seen from far)
let heavyBits: { band: THREE.TorusGeometry; bandMat: THREE.MeshBasicMaterial; col: THREE.CylinderGeometry; colMat: THREE.MeshBasicMaterial } | null = null
const heavyParts = () => (heavyBits ??= {
  band: new THREE.TorusGeometry(RMAX, 0.024, 6, 24),
  bandMat: new THREE.MeshBasicMaterial({ color: '#3b3342' }),
  col: new THREE.CylinderGeometry(0.07, 0.11, 9, 8, 1, true),
  colMat: new THREE.MeshBasicMaterial({ color: '#ffb347', transparent: true, opacity: 0.34, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
})
let glint: THREE.MeshBasicMaterial | null = null
const glintMat = () => (glint ??= new THREE.MeshBasicMaterial({ vertexColors: true }))

/** Egg mesh ~0.55 m tall at scale 1, origin at its base. Shell pattern/colours from the creature def, look by mutation (prism only with `reveal`). */
export function buildEgg(egg: EggData, scale = 1, reveal = false): THREE.Group {
  const mut = shellMutation(egg.mutation, reveal)
  const epic = egg.rarity === 'epic'
  const shiny = egg.quirk === 'shiny'
  const heavy = egg.quirk === 'heavy'
  if (epic) scale *= 1.1 // epic eggs stand out in the nest
  if (heavy) scale *= QUIRK.heavy.scale
  const def = CREATURE_BY_ID[egg.creatureId]
  const g = new THREE.Group()
  const [c0, c1] = def ? def.eggColors : (['#fff6e0', '#ff9a3c'] as [string, string])
  const pattern = def ? def.eggPattern : 'spots'
  const rare = egg.rarity === 'rare'
  const tex = texture(pattern, c0, c1, mut, rare)
  const key = `${pattern}|${c0}|${c1}|${mut}|${rare}|${epic}|${shiny}`
  const shell = new THREE.Mesh(shellGeo(), shellMat(tex, key, mut, epic, shiny))
  if (epic || shiny) shell.onBeforeRender = () => { epicT.value = performance.now() / 1000 }
  if (mut === 'prism') shell.onBeforeRender = () => { if (!prismCalm.on) prismT.value = performance.now() / 1000 }
  shell.scale.setScalar(scale)
  shell.position.y = (H / 2) * scale
  const hull = new THREE.Mesh(shellGeo(), hullMat())
  hull.scale.setScalar(1 + 0.024 / RMAX)
  hull.userData.isOutline = true
  hull.userData.noOutline = true
  shell.add(hull)
  shell.userData.noOutline = true
  g.add(shell)
  if (heavy) {
    const p = heavyParts()
    const band = new THREE.Mesh(p.band, p.bandMat)
    band.rotation.x = Math.PI / 2
    band.scale.setScalar(scale)
    band.position.y = H * 0.5 * scale
    band.userData.noOutline = true
    const col = new THREE.Mesh(p.col, p.colMat)
    col.position.y = 4.5 + H * 0.5 * scale
    col.userData.noOutline = true
    col.renderOrder = 2
    g.add(band, col)
  }

  // 3D bits: dew drops, moss tufts, golden glints (the merged mesh is cached: eggs come and go, geometry must not leak)
  const decoKey = `${mut}|${egg.creatureId.length}|${scale}`
  let deco = decoCache.get(decoKey)
  if (!deco && mut !== 'plain') {
    const R = rng(egg.creatureId.length * 131 + 7)
    const b = new B(0, 0, 0, 0)
    const at = (h: number, a: number, off = 1.0): [number, number, number] => [Math.cos(a) * radiusAt(h) * off * scale, h * H * scale, Math.sin(a) * radiusAt(h) * off * scale]
    if (mut === 'dewy') {
      for (let i = 0; i < 7; i++) {
        const h = 0.25 + R() * 0.6
        const a = R() * 6.28
        const p = at(h, a, 0.97)
        const r = (0.02 + R() * 0.018) * scale
        b.sph('#d6f6ff', p, [r, r * 1.25, r], { ol: false, ao: 0 })
        b.sph('#ffffff', [p[0] + Math.cos(a) * 0.01 * scale, p[1] + r * 0.4, p[2] + Math.sin(a) * 0.01 * scale], [r * 0.3, r * 0.3, r * 0.3], { ol: false, ao: 0 })
      }
    } else if (mut === 'mossy') {
      for (let i = 0; i < 6; i++) {
        const h = 0.04 + R() * 0.3
        const a = R() * 6.28
        const p = at(h, a, 0.95)
        const r = (0.04 + R() * 0.035) * scale
        b.sph(R() > 0.5 ? '#5fae3a' : '#86d44e', p, [r, r * 0.8, r], { ol: false, ao: 0.2 })
      }
    } else if (mut === 'starry' || mut === 'golden') {
      const c = mut === 'golden' ? '#fff3a0' : '#fff2a6'
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * 6.28 + 0.5
        const h = 0.35 + 0.2 * i
        const p = at(h, a, 1.12)
        const r = 0.035 * scale
        b.oct(c, p, [r, r * 1.5, r * 0.4], [0, -a, 0.2], { ol: false, ao: 0 })
        b.oct(c, p, [r * 1.5, r * 0.5, r * 0.4], [0, -a, 0.2], { ol: false, ao: 0 })
      }
    }
    const built = b.build(mut === 'starry' || mut === 'golden' ? glintMat() : vcMat(0.2), null)
    if (built) { decoCache.set(decoKey, built); deco = built }
  }
  if (deco) g.add(deco.clone())
  void mix
  return g
}

/** Pale backface shell a little larger than the egg's ink hull: gives a carried egg a soft white rim. Centred on the egg body. */
let rimMat: THREE.MeshBasicMaterial | null = null
export function eggRim(scale = 1): THREE.Mesh {
  rimMat ??= new THREE.MeshBasicMaterial({ color: '#fff4d8', side: THREE.BackSide })
  const m = new THREE.Mesh(shellGeo(), rimMat)
  m.scale.setScalar(scale * (1 + 0.075 / RMAX))
  m.position.y = (H / 2) * scale
  m.userData.noOutline = true
  return m
}

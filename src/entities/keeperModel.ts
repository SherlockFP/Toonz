// Chibi toon keeper kid (player + rivals). Authored facing +Z, wrapped in a flipped group so root faces -Z (north).
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { OwnerId } from '../data/types'
import { blobShadow, gradientMap } from '../render/toon'
import { eggRim } from './eggModel'
import { B, flatHook, shade, type V3 } from './parts/build'

export interface KeeperStyle { skin: string; hair: string; hat: string; hatKind: 'beanie' | 'straw' | 'cap' | 'bow' | 'top' | 'kerchief' | 'none'; shirt: string; pants: string; scarf?: string }
export const KEEPER_STYLES: Record<OwnerId, KeeperStyle> = {
  player: { skin: '#ffc9a3', hair: '#6b3b1f', hat: '#ffc928', hatKind: 'beanie', shirt: '#fff1d6', pants: '#8e44ec', scarf: '#19c7d6' },
  tansy: { skin: '#f6c49a', hair: '#ff8a3d', hat: '#ff3d6b', hatKind: 'bow', shirt: '#2fd6cc', pants: '#2d6cdf', scarf: '#ff3d6b' },
  bram: { skin: '#c98b5e', hair: '#2d1b12', hat: '#2f7bff', hatKind: 'cap', shirt: '#ffd23f', pants: '#7a5a3f' },
  nell: { skin: '#ffe0c7', hair: '#f5f0e1', hat: '#8fe05a', hatKind: 'straw', shirt: '#ee3aa6', pants: '#5a46c8' },
}
/** The five plaza villagers (src/entities/villagers.ts). */
export const VILLAGER_STYLES: Record<'hollis' | 'wren' | 'pim' | 'dottie' | 'marlow', KeeperStyle> = {
  hollis: { skin: '#e8b48c', hair: '#f2eee4', hat: '#7a5a3a', hatKind: 'cap', shirt: '#6fa86a', pants: '#8a6a4a' },
  wren: { skin: '#c98b5e', hair: '#2b3a55', hat: '#2b3a55', hatKind: 'none', shirt: '#4a78c9', pants: '#2f4a7a', scarf: '#3fd0c9' },
  pim: { skin: '#f6c49a', hair: '#b8b4c4', hat: '#3b2a5a', hatKind: 'top', shirt: '#a83a4a', pants: '#3b2a5a', scarf: '#ffd23f' },
  dottie: { skin: '#ffd2ae', hair: '#8a4a2a', hat: '#fff6e6', hatKind: 'kerchief', shirt: '#ffd9a8', pants: '#c9784a' },
  marlow: { skin: '#9a6a48', hair: '#a8aec4', hat: '#a8aec4', hatKind: 'none', shirt: '#b06ad8', pants: '#5a4a7a' },
}
export type KeeperTell = 'whittle' | 'polish' | 'knead' | 'sky' | 'rummage'
export interface KeeperAnimState { speed: number; running: boolean; carrying: boolean; stunned: boolean; hidden: boolean }
export interface KeeperRig {
  root: THREE.Group
  update(dt: number, s: KeeperAnimState): void
  /** parent an egg mesh into the arms (null clears) */
  setCarried(egg: THREE.Object3D | null): void
  emote(kind: 'happy' | 'shock' | 'whistle' | 'wave' | 'dizzy' | 'flop'): void
  /** idle tell loop for standing-around villagers (null stops it); 'whittle' also sits the keeper down */
  setTell(kind: KeeperTell | null): void
  /** Migration rank: 0 none, 1 leaf laurel, 2 silver, 3+ gold with a tiny star per extra season (cap 5); worn with any hat */
  setRank(n: number): void
  /** free the rig's geometry (materials and the egg-rim shell are shared); detaches any carried egg first */
  dispose(): void
}

const INK = '#2b1d3a'
const BOOT = '#7a4a2a'
const lerp = THREE.MathUtils.lerp
const clamp = THREE.MathUtils.clamp

let kMat: THREE.MeshToonMaterial | null = null
/** Vertex-colour toon material with a pale fresnel rim light (skipped on the dark ink hulls) so the kid pops from any ground; aU=1 parts draw unlit. */
function keeperMat(): THREE.MeshToonMaterial {
  if (kMat) return kMat
  kMat = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: gradientMap() })
  kMat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      totalEmissiveRadiance += diffuseColor.rgb * 0.18;
      float fr = pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 2.2);
      totalEmissiveRadiance += vec3(1.0, 0.95, 0.8) * fr * 0.7 * step(0.12, dot(diffuseColor.rgb, vec3(0.333)));`)
    flatHook(sh)
  }
  kMat.customProgramCacheKey = () => 'keeper'
  return kMat
}

export function buildKeeper(style: KeeperStyle): KeeperRig {
  const T = 0.05
  const skin = new THREE.Color(style.skin)
  const hair = new THREE.Color(style.hair)
  const hat = new THREE.Color(style.hat)
  const shirt = new THREE.Color(style.shirt)
  const pants = new THREE.Color(style.pants)
  const mat = keeperMat()

  const root = new THREE.Group()
  const flip = new THREE.Group()
  flip.rotation.y = Math.PI
  root.add(flip)
  root.scale.setScalar(1.18)
  root.add(blobShadow(0.5))
  // every moving part is a bone of one skeleton, so the whole kid (ink hulls baked in) is a single skinned draw call
  const bones: THREE.Bone[] = []
  const parts: THREE.BufferGeometry[] = []
  /** a part's geometry moved to bind-pose (flip) space, bound fully to `bone`; aU=1 draws it unlit */
  const bindTo = (b: B, bone: THREE.Bone, off: V3, ol: boolean, unlit = false): THREE.BufferGeometry[] => {
    const bi = bones.indexOf(bone)
    return (ol ? [...b.geos, ...b.hulls] : b.geos).map((g) => {
      g.translate(off[0], off[1], off[2])
      const n = g.attributes.position.count
      const idx = new Uint16Array(n * 4)
      const w = new Float32Array(n * 4)
      for (let i = 0; i < n; i++) { idx[i * 4] = bi; w[i * 4] = 1 }
      g.setAttribute('skinIndex', new THREE.BufferAttribute(idx, 4))
      g.setAttribute('skinWeight', new THREE.BufferAttribute(w, 4))
      g.setAttribute('aU', new THREE.BufferAttribute(new Float32Array(n).fill(unlit ? 1 : 0), 1))
      return g
    })
  }
  const hips = new THREE.Bone()
  bones.push(hips)
  flip.add(hips)

  /** build part `fn` around pivot `p` and bind it to a new bone at p inside `parent` (whose pivot is `po`) */
  const mk = (parent: THREE.Object3D, p: V3, fn: (b: B) => void, po: V3 = [0, 0, 0], ol = true, unlit = false): THREE.Bone => {
    const b = new B(p[0], p[1], p[2], T)
    fn(b)
    const g = new THREE.Bone()
    g.position.set(p[0] - po[0], p[1] - po[1], p[2] - po[2])
    parent.add(g)
    bones.push(g)
    parts.push(...bindTo(b, g, p, ol, unlit))
    return g
  }

  // ---- legs (pivot at hips of the *root*, so they swing under the body)
  const legs = [-1, 1].map((s) => mk(flip, [s * 0.13, 0.4, 0], (b) => {
    b.tube(pants, [s * 0.13, 0.4, 0], [s * 0.13, 0.14, 0.01], 0.1, 0.09)
    b.sph(BOOT, [s * 0.13, 0.08, 0.05], [0.115, 0.085, 0.16])
    b.sph('#5a3319', [s * 0.13, 0.03, 0.05], [0.12, 0.03, 0.165], { ol: false })
    b.sph('#ead9b8', [s * 0.13, 0.14, 0.01], [0.105, 0.04, 0.105], { ol: false })
  }))

  // ---- torso
  mk(hips, [0, 0.5, 0], (b) => {
    b.sph(pants, [0, 0.46, 0], [0.29, 0.2, 0.25])
    b.sph(shirt, [0, 0.69, 0], [0.27, 0.22, 0.23])
    // dungaree bib + straps
    b.box(pants, [0, 0.62, 0.2], [0.15, 0.14, 0.04], undefined, { ao: 0.2 })
    b.sph(pants, [0, 0.62, 0.22], [0.17, 0.15, 0.03], { ol: false, ao: 0.2 })
    for (const s of [-1, 1]) b.tube(pants, [s * 0.11, 0.7, 0.2], [s * 0.15, 0.86, 0.04], 0.028, 0.028, { ol: false })
    b.sph(shade(pants, 0.2), [-0.08, 0.6, 0.255], [0.04, 0.04, 0.012], { ol: false, ao: 0 })
    for (const s of [-1, 1]) b.sph('#ffd23f', [s * 0.11, 0.71, 0.22], [0.022, 0.022, 0.015], { ol: false, ao: 0 })
    if (style.scarf) {
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2
        b.sph(i % 2 ? shade(style.scarf, 0.1) : style.scarf, [Math.sin(a) * 0.2, 0.86, Math.cos(a) * 0.17], [0.09, 0.075, 0.09], { ao: 0.2 })
      }
    }
  })
  // scarf tail flutter
  const scarfTail = style.scarf ? mk(hips, [0.1, 0.86, -0.17], (b) => {
    for (let i = 0; i < 3; i++) b.box(i % 2 ? shade(style.scarf!, 0.12) : style.scarf!, [0.1 + i * 0.012, 0.76 - i * 0.2, -0.2 - i * 0.02], [0.095 - i * 0.012, 0.12, 0.026], [0, 0, 0.05], { ao: 0.15 })
  }) : null

  // ---- head
  const headP: V3 = [0, 0.92, 0]
  const head = mk(hips, headP, (b) => {
    b.sph(skin, [0, 1.06, 0], [0.34, 0.31, 0.32])
    for (const s of [-1, 1]) b.sph(skin, [s * 0.335, 1.04, -0.02], [0.05, 0.07, 0.04], { ol: false })
    b.sph(shade(skin, -0.06, 0.01), [0, 1.0, 0.32], [0.045, 0.04, 0.04], { ol: false, ao: 0 })
    for (const s of [-1, 1]) b.sph('#ff8aa0', [s * 0.2, 0.96, 0.28], [0.07, 0.045, 0.03], { ol: false, ao: 0 })
    // hair back + side locks
    b.sph(hair, [0, 1.1, -0.1], [0.355, 0.3, 0.27])
    for (const s of [-1, 1]) b.sph(hair, [s * 0.3, 1.0, -0.05], [0.1, 0.14, 0.14])
    // fringe
    b.sph(hair, [0, 1.3, 0.14], [0.27, 0.07, 0.17], { ol: false })
    if (style.hatKind === 'beanie') {
      b.sph(hat, [0, 1.25, -0.02], [0.375, 0.28, 0.375], { ao: 0.3 })
      b.add('cyl', shade(hat, -0.07), [0, 1.14, -0.02], [0.385, 0.06, 0.385], undefined, { ao: 0.1 })
      for (let i = 0; i < 6; i++) b.box(shade(hat, -0.05), [Math.sin(i) * 0.33, 1.3 + 0.03 * (i % 2), Math.cos(i) * 0.33 - 0.02], [0.012, 0.16, 0.012], [0, i, 0], { ol: false, ao: 0 })
      b.sph(shade(hat, 0.1), [0, 1.55, -0.02], [0.12, 0.12, 0.12])
    } else if (style.hatKind === 'straw') {
      b.add('cyl', shade(hat, 0.05, -0.04), [0, 1.2, 0], [0.62, 0.025, 0.62], undefined, { ao: 0.1, taper: 0.96 })
      b.sph(shade(hat, 0.05, -0.04), [0, 1.27, 0], [0.33, 0.2, 0.33], { ao: 0.25 })
      b.add('cyl', '#e0359b', [0, 1.26, 0], [0.335, 0.045, 0.335], undefined, { ol: false, ao: 0 })
      b.sph('#fff', [0.28, 1.3, 0.1], [0.06, 0.06, 0.06], { ol: false })
      for (const s of [-1, 1]) b.sph(hair, [s * 0.34, 0.93, 0], [0.1, 0.17, 0.12])
    } else if (style.hatKind === 'cap') {
      b.sph(hat, [0, 1.24, -0.02], [0.365, 0.26, 0.365], { ao: 0.3 })
      b.sph(shade(hat, 0.1), [0, 1.5, -0.02], [0.05, 0.04, 0.05], { ol: false })
      b.sph(shade(hat, -0.12), [0, 1.17, 0.36], [0.24, 0.035, 0.22], undefined, [0.12, 0, 0])
      b.sph('#fff1d6', [0, 1.3, 0.34], [0.07, 0.07, 0.02], { ol: false, ao: 0 })
    } else if (style.hatKind === 'top') {
      b.add('cyl', shade(hat, -0.05), [0, 1.27, -0.02], [0.46, 0.025, 0.46], undefined, { ao: 0.1 })
      b.add('cyl', hat, [0, 1.47, -0.02], [0.28, 0.2, 0.28], undefined, { ao: 0.25 })
      b.add('cyl', '#ffd23f', [0, 1.34, -0.02], [0.285, 0.04, 0.285], undefined, { ol: false, ao: 0 })
    } else if (style.hatKind === 'kerchief') {
      b.sph(hat, [0, 1.28, -0.02], [0.38, 0.2, 0.38], { ao: 0.25 })
      b.sph(shade(hat, -0.04), [0, 1.44, -0.02], [0.3, 0.17, 0.3], { ao: 0.2 })
      b.sph(shade(hat, -0.12), [0, 1.2, 0.33], [0.3, 0.035, 0.08], { ol: false, ao: 0 })
    } else if (style.hatKind === 'none') {
      // bare head: hair dome + a bun
      b.sph(hair, [0, 1.25, -0.02], [0.36, 0.22, 0.36], { ao: 0.3 })
      b.sph(hair, [0, 1.17, 0.12], [0.3, 0.1, 0.2], { ol: false })
      b.sph(shade(hair, 0.06), [0, 1.42, -0.2], [0.13, 0.12, 0.13], { ao: 0.2 })
    } else {
      // bow: hair dome + big ribbon
      b.sph(hair, [0, 1.25, -0.02], [0.36, 0.22, 0.36], { ao: 0.3 })
      b.sph(hair, [0, 1.17, 0.12], [0.3, 0.1, 0.2], { ol: false })
      for (const s of [-1, 1]) {
        b.sph(hat, [0.22 + s * 0.13, 1.4, 0.0], [0.15, 0.1, 0.05], { ao: 0.2 }, [0, 0, s * 0.5])
      }
      b.sph(shade(hat, -0.1), [0.22, 1.4, 0.0], [0.06, 0.06, 0.06])
      for (const i of [0, 1]) b.sph(hair, [-0.3, 0.98 - i * 0.12, -0.08], [0.07, 0.09, 0.07], { ao: 0.2 })
    }
  })
  head.position.set(headP[0], headP[1], headP[2])
  // the player's long braids hang from the back of the head and swing with the walk
  const braids = style.hatKind === 'beanie' ? [-1, 1].map((s) => mk(head, [s * 0.27, 1.0, -0.14], (b) => {
    for (let i = 0; i < 6; i++) b.sph(i % 2 ? shade(hair, 0.06) : hair, [s * 0.27 + s * i * 0.004, 1.0 - i * 0.1, -0.14 - i * 0.03], [0.075 - i * 0.007, 0.08, 0.075 - i * 0.007], { ao: 0.2 })
    b.sph('#ff5a7a', [s * 0.27, 1.0 - 6 * 0.1, -0.14 - 6 * 0.03], [0.06, 0.05, 0.06])
  }, headP)) : []
  // re-parent offsets: mk placed group at pivot - po; mesh coords are relative to pivot already

  const eyes = mk(head, [0, 1.04, 0.3], (b) => {
    for (const s of [-1, 1]) {
      b.sph('#ffffff', [s * 0.125, 1.04, 0.3], [0.085, 0.105, 0.045], { ol: false, ao: 0 })
      b.sph('#3a2216', [s * 0.12, 1.04, 0.335], [0.062, 0.08, 0.03], { ol: false, ao: 0 })
      b.sph('#ffffff', [s * 0.12 + 0.025, 1.08, 0.355], [0.022, 0.025, 0.012], { ol: false, ao: 0 })
    }
  }, headP, false)
  const mouth = mk(head, [0, 0.93, 0.31], (b) => {
    b.sph(INK, [0, 0.93, 0.31], [0.055, 0.022, 0.02], { ol: false, ao: 0 })
  }, headP, false)

  // ---- arms
  const arms = [-1, 1].map((s) => mk(hips, [s * 0.32, 0.8, 0], (b) => {
    b.tube(shirt, [s * 0.32, 0.8, 0], [s * 0.37, 0.56, 0.02], 0.08, 0.072)
    b.sph(shade(shirt, -0.05), [s * 0.37, 0.58, 0.02], [0.082, 0.04, 0.082], { ol: false })
    b.sph(skin, [s * 0.38, 0.5, 0.03], [0.075, 0.075, 0.075])
  }))

  // big egg hugged at the belly (its base is its origin), tipped toward the camera, with a soft pale rim;
  // kept low so a keeper running toward the camera still shows the face over it
  const carry = new THREE.Group()
  carry.position.set(0, 0.42, 0.55)
  carry.scale.setScalar(1.35)
  carry.rotation.x = -0.2
  const rim = eggRim(1.1)
  rim.visible = false
  carry.add(rim)
  hips.add(carry)
  const dizzy = mk(head, [0, 1.62, 0], (b) => {
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2
      b.oct('#ffe14d', [Math.sin(a) * 0.32, 1.62, Math.cos(a) * 0.32], [0.07, 0.1, 0.025], [0, a, 0.3], { ol: false, ao: 0 })
      b.oct('#ffe14d', [Math.sin(a) * 0.32, 1.62, Math.cos(a) * 0.32], [0.1, 0.035, 0.025], [0, a, 0.3], { ol: false, ao: 0 })
    }
  }, headP, false, true)

  const baseGeo = mergeGeometries(parts, false)
  const body = new THREE.SkinnedMesh(baseGeo, mat)
  body.userData.noOutline = true
  flip.add(body)
  root.updateMatrixWorld(true)
  body.bind(new THREE.Skeleton(bones))
  const fitBounds = () => {
    body.geometry.computeBoundingSphere()
    body.boundingSphere = body.geometry.boundingSphere!.clone()
    body.boundingSphere.radius *= 1.4 // room for hops, flops and waving arms
  }
  fitBounds()

  // the laurel is merged into the skinned body (bound to the head) so a rank costs no extra draw call
  const setRank = (n: number) => {
    if (body.geometry !== baseGeo) { body.geometry.dispose(); body.geometry = baseGeo; fitBounds() }
    if (n < 1) return
    const col = n === 1 ? '#5fd04a' : n === 2 ? '#e8eef8' : '#ff9f0a'
    const straw = style.hatKind === 'straw' // the wide brim would hide a low wreath: sit it on the crown
    const y = straw ? 1.32 : 1.2
    const R = straw ? 0.38 : 0.43
    const stars = n >= 4 ? Math.min(5, n - 3) : 0
    const b = new B(0, y, 0, T)
    const N = 12
    for (let i = 0; i < N; i++) {
      const a = 0.55 + (i / (N - 1)) * (Math.PI * 2 - 1.1) // open at the front
      b.oct(i % 2 ? shade(col, n >= 3 ? 0.35 : -0.12) : col, [Math.sin(a) * R, y + (i % 2) * 0.025, Math.cos(a) * R], [0.15, 0.04, 0.095], [0, a, i % 2 ? 0.7 : -0.7], { ao: 0.1 })
    }
    b.sph(shade(col, 0.08), [0, y, -R], [0.05, 0.05, 0.05])
    for (let k = 0; k < stars; k++) {
      const t = (k - (stars - 1) / 2) * 0.2
      b.oct('#fff3a0', [Math.sin(t) * (R + 0.02), y + 0.04, Math.cos(t) * (R + 0.02)], [0.04, 0.04, 0.02], [0, t, 0], { ol: false, ao: 0 })
    }
    body.geometry = mergeGeometries([baseGeo, ...bindTo(b, head, [0, y, 0], true)], false)
    fitBounds()
  }

  let carried: THREE.Object3D | null = null
  let t = Math.random() * 10
  let ph = 0
  let am = 0
  let crouch = 0
  let carryK = 0
  let nextBlink = 1.5
  let blinkT = 0
  let em: { kind: string; t: number; dur: number } | null = null
  let tell: KeeperTell | null = null
  let lastTell: KeeperTell | null = null // keeps the pose while the tell blends out
  let tellK = 0

  const update = (dt: number, s: KeeperAnimState) => {
    t += dt
    const k = 1 - Math.exp(-dt * 10)
    const moving = s.speed > 0.3 && !s.stunned
    am += ((moving ? 1 : 0) - am) * (1 - Math.exp(-dt * 9))
    const sneak = moving && !s.running && s.speed < 2.7
    const fast = s.running || s.speed > 5
    if (moving || am > 0.05) ph += dt * (fast ? 15.5 : sneak ? 7.5 : 11)
    crouch += ((s.hidden ? 1 : 0) - crouch) * k
    carryK += ((s.carrying ? 1 : 0) - carryK) * k
    const swing = (fast ? 1.0 : sneak ? 0.38 : 0.62) * am
    const sw = Math.sin(ph)

    // emote channels
    let flop = 0, eY = 0, eSq = 0, armUp = 0, armOut = 0, eyeW = 1, mouthO = 0, hTilt = 0, hPitch = 0, bPitch = 0, wave = 0, armBack = 0
    let dz = s.stunned
    if (em) {
      em.t += dt
      const p = em.t / em.dur
      if (p >= 1) em = null
      else {
        const env = Math.sin(Math.PI * p)
        switch (em.kind) {
          case 'happy': eY = Math.sin(Math.PI * Math.min(1, p * 1.1)) * 0.42; eSq = p < 0.12 ? -0.14 * (1 - p / 0.12) : 0.08 * env; armUp = env; mouthO = 0.6 * env; break
          case 'shock': eSq = 0.12 * env; armOut = env; eyeW = 1 + 0.45 * env; mouthO = 1 * env; bPitch = -0.12 * env; eY = 0.1 * env; break
          case 'whistle': mouthO = 0.8 * (Math.sin(p * 30) > -0.4 ? 1 : 0.4) * Math.min(1, env * 3); hTilt = 0.25 * env; armBack = 0.7 * env; hPitch = -0.12 * env; break
          case 'wave': wave = env; mouthO = 0.4 * env; hTilt = 0.1 * env; break
          case 'dizzy': dz = true; break
          case 'flop': flop = p < 0.3 ? Math.sin((p / 0.3) * Math.PI * 0.5) : 1 - Math.max(0, (p - 0.75) / 0.25); dz = p > 0.35; break // topple sideways, lie a beat, then the dizzy sway
        }
      }
    }

    // base pose
    const bob = Math.abs(sw) * (fast ? 0.07 : sneak ? 0.015 : 0.04) * am
    const breathe = Math.sin(t * 2.4) * 0.014
    const crY = -crouch * 0.24 - (sneak ? 0.07 * am : 0)
    hips.position.set(0, bob + crY + eY - flop * 0.3, 0)
    hips.rotation.set((fast ? 0.12 : sneak ? 0.16 : 0.05) * am + bPitch + crouch * 0.22 + carryK * -0.12 * am, 0, (dz ? Math.sin(t * 7) * 0.1 : -sw * 0.04 * am) + flop * 1.35)
    const sy = 1 + breathe + eSq - crouch * 0.12 + (fast ? Math.cos(ph * 2) * 0.03 * am : 0)
    hips.scale.set(1 / Math.sqrt(Math.max(0.5, sy)), sy, 1 / Math.sqrt(Math.max(0.5, sy)))

    // legs swing under the body (not under hips squash)
    const lk = 1 - crouch * 0.4
    legs[0].rotation.x = sw * swing * (sneak ? 0.7 : 1)
    legs[1].rotation.x = -sw * swing * (sneak ? 0.7 : 1)
    for (const l of legs) {
      l.scale.set(1, lk, 1)
      l.position.y = 0.4
    }
    legs[0].position.y = 0.4 + (crouch * -0.06) + Math.max(0, -sw) * 0.05 * am * (fast ? 1.5 : 1) + (sneak ? 0.03 * am : 0)
    legs[1].position.y = 0.4 + (crouch * -0.06) + Math.max(0, sw) * 0.05 * am * (fast ? 1.5 : 1) + (sneak ? 0.03 * am : 0)

    // arms
    const aSw = (fast ? 0.95 : sneak ? 0.25 : 0.5) * am
    const hold = carryK
    const aX0 = -sw * aSw * (1 - hold)
    const aX1 = sw * aSw * (1 - hold)
    arms[0].rotation.set(lerp(aX0, -1.4, hold) + armUp * -2.6 + armBack * 0.6, 0, lerp(0.06, 0.42, hold) + armOut * -1.1 * 1 + armUp * -0.2 + (dz ? 0.3 : 0))
    arms[1].rotation.set(lerp(aX1, -1.4, hold) + armUp * -2.6 + armBack * 0.6 + (wave > 0 ? -0.2 * wave : 0), 0, lerp(-0.06, -0.42, hold) + armOut * 1.1 + armUp * 0.2 - wave * (2.3 + Math.sin(t * 13) * 0.3) + (dz ? -0.3 : 0))
    if (wave > 0) arms[1].rotation.x = -0.1 * wave
    // long toon arms reach round the big egg
    for (const a of arms) a.scale.y = 1 + 0.45 * hold

    // head
    const hz = (dz ? Math.sin(t * 6) * 0.28 : 0) + hTilt + Math.sin(t * 1.1) * 0.02
    head.rotation.set(hPitch + (sneak ? 0.1 * am : 0) + (dz ? Math.sin(t * 5 + 1) * 0.12 : 0) - bPitch * 0.5, dz ? Math.sin(t * 3) * 0.3 : Math.sin(t * 0.7) * 0.06 * (1 - am), hz)
    head.position.y = headP[1] + (fast ? Math.cos(ph * 2) * 0.012 * am : 0)
    // villager idle tell: blends on top of the idle pose
    tellK += ((tell && !em && !dz ? 1 : 0) - tellK) * k
    const tk = tell ?? lastTell
    if (tellK > 0.01 && tk) {
      let aL = 0, aR = 0, zL = 0.06, zR = -0.06, hx = 0, hy = 0, lean = 0
      const w = tellK
      const sw2 = Math.sin(t * 6)
      switch (tk) {
        case 'whittle': aL = -0.95; zL = 0.3; aR = -0.85 + Math.sin(t * 10) * 0.18; zR = -0.35; hx = 0.3; break
        case 'polish': aL = -0.9; zL = 0.35; aR = -1.0 + Math.sin(t * 5) * 0.2; zR = -0.4 + Math.cos(t * 5) * 0.2; hx = 0.12; break
        case 'knead': aL = -1.0 + sw2 * 0.3; zL = 0.3; aR = -1.0 - sw2 * 0.3; zR = -0.3; lean = 0.16; hx = 0.2; break
        case 'sky': aR = -2.7; zR = -0.15; hx = -0.4; hy = Math.sin(t * 0.8) * 0.5; break
        case 'rummage': aL = -0.9 + Math.sin(t * 7) * 0.35; zL = 0.25; aR = -0.9 - Math.sin(t * 7) * 0.35; zR = -0.25; lean = 0.45; hx = 0.1; break
      }
      arms[0].rotation.x = lerp(arms[0].rotation.x, aL, w)
      arms[1].rotation.x = lerp(arms[1].rotation.x, aR, w)
      arms[0].rotation.z = lerp(arms[0].rotation.z, zL, w)
      arms[1].rotation.z = lerp(arms[1].rotation.z, zR, w)
      head.rotation.x = lerp(head.rotation.x, hx, w)
      head.rotation.y += hy * w
      hips.rotation.x += lean * w
      if (tk === 'whittle') { // sit: pelvis down, legs out in front
        hips.position.y -= 0.3 * w
        for (const l of legs) { l.rotation.x = lerp(l.rotation.x, -1.3, w); l.position.y -= 0.3 * w }
      }
    }
    // blink
    nextBlink -= dt
    if (nextBlink <= 0) { blinkT = 0.15; nextBlink = 1.6 + Math.random() * 3.2 }
    let bl = 0
    if (blinkT > 0) { blinkT -= dt; bl = Math.sin(Math.PI * clamp(1 - blinkT / 0.15, 0, 1)) }
    eyes.scale.set(eyeW, eyeW * (dz ? 0.55 : 1 - bl * 0.92), 1)
    mouth.scale.set(1 - mouthO * 0.35, 1 + mouthO * 2.8, 1)
    dizzy.scale.setScalar(dz ? 1 : 0)
    if (dz) dizzy.rotation.y = t * 5
    if (scarfTail) { scarfTail.rotation.x = 0.1 + 0.55 * am + Math.sin(t * 9) * 0.1 * am; scarfTail.rotation.z = Math.sin(ph * 0.5) * 0.15 * am }
    for (let i = 0; i < braids.length; i++) { braids[i].rotation.x = 0.12 + (-0.35 + sw * 0.6 * (i ? -1 : 1) * 0.5 + Math.abs(sw) * 0.3) * am + Math.sin(t * 2 + i) * 0.03; braids[i].rotation.z = (i ? -1 : 1) * (0.06 + Math.sin(ph * 0.5) * 0.25 * am) }
    // the egg bobs a little with each step
    carry.position.y = 0.42 + Math.abs(sw) * 0.06 * am
    carry.rotation.z = sw * 0.07 * am
    carry.scale.setScalar(1.35 * (1 + Math.sin(t * 3) * 0.01))
  }

  root.userData.keeperRig = { setRank }
  update(0.016, { speed: 0, running: false, carrying: false, stunned: false, hidden: false })
  return {
    root,
    update,
    setCarried(egg) {
      if (carried) carried.removeFromParent()
      carried = egg
      rim.visible = !!egg
      if (egg) { egg.position.set(0, 0, 0); egg.rotation.set(0, 0, 0); carry.add(egg) }
    },
    setRank,
    setTell(kind) {
      tell = kind
      if (kind) lastTell = kind
    },
    emote(kind) {
      const dur = { happy: 0.75, shock: 0.9, whistle: 1.2, wave: 1.5, dizzy: 1.6, flop: 0.55 }[kind]
      em = { kind, t: 0, dur }
    },
    dispose() {
      this.setCarried(null)
      setRank(0)
      root.traverse((o) => { if (o !== rim && (o as THREE.Mesh).isMesh) (o as THREE.Mesh).geometry.dispose() })
      body.skeleton.dispose()
    },
  }
}

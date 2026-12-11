// Procedural toon creatures: one recipe (CreatureLook) -> merged vertex-coloured meshes + a tiny animation rig.
// Models are authored facing +Z and wrapped in a flipped group so the root faces -Z (north) at rotation.y = 0.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { CreatureLook, CreaturePart, MutationId } from '../data/types'
import { blobShadow } from '../render/toon'
import { B, mix, rng, shade, vcMat, type AddOpts, type V3 } from './parts/build'
import { createShimmer, rareBodyMat, tickRarityClock, type Shimmer, type ShimmerPool } from './parts/rarity'

export type Mood = 'idle' | 'happy' | 'alert' | 'sleep' | 'chase' | 'search' | 'confused' | 'eat'
export interface CreatureRig {
  root: THREE.Group
  /** approximate height of the model in root-local metres (scale already applied by root.scale) */
  height: number
  /** speed = planar m/s (drives gait), call every frame */
  update(dt: number, speed: number): void
  setMood(m: Mood): void
  /** one-shot idle flourish matching CreatureDef.idle */
  flourish(kind: string): void
  /** turn the head by this yaw from the body (radians, clamped to +-1), eased; 0 looks straight ahead */
  look(yaw: number): void
  /** frees the skeleton texture and any pooled shimmer slot; call when the creature is removed for good */
  dispose(): void
}

type ParentName = 'body' | 'head' | 'tail'
interface Pend { name: string; pivot: V3; parent: ParentName; b: B; unlit: boolean }
interface Lay { bc: V3; br: V3; hc: V3; hr: V3; L: number; floatH: number; top: number }

const IDLE_TRICKS = ['tilt', 'sniff', 'tidy', 'lean', 'hop']
const INK = '#2b1d3a'
const EYE_DARK = '#33202a'
const CREAM = '#fffaf0'
const UP = new THREE.Vector3(0, 1, 0)

const lerp = THREE.MathUtils.lerp
const clamp = THREE.MathUtils.clamp

function palette(c: CreatureLook['colors'], mut: MutationId) {
  let main = new THREE.Color(c.main)
  let belly = new THREE.Color(c.belly)
  let accent = new THREE.Color(c.accent)
  if (mut === 'dewy') { main = mix(main, '#6fd2ff', 0.3); belly = mix(belly, '#e4faff', 0.4); accent = mix(accent, '#6fd2ff', 0.15) }
  else if (mut === 'mossy') { main = mix(main, '#62b83e', 0.24); accent = mix(accent, '#3f8f2c', 0.2) }
  else if (mut === 'starry') { main = mix(main, '#2c1c85', 0.86); belly = mix(belly, '#6f5de0', 0.7); accent = mix(accent, '#ffe680', 0.55) }
  else if (mut === 'golden') { main = new THREE.Color('#ffb400'); belly = new THREE.Color('#fff3a8'); accent = new THREE.Color('#ff7a00') }
  // pearly base: the prism body shader paints the colours on top
  else if (mut === 'prism') { main = mix(main, '#f4ecff', 0.7); belly = mix(belly, '#ffffff', 0.6); accent = mix(accent, '#ffb8ec', 0.4) }
  return { main, belly, accent }
}

/**
 * `shadow: false` skips the built-in blob shadow (the yard draws its own instanced ones);
 * `shimmers` lets rare creatures share one draw call for their halo + stars.
 */
export function buildCreature(look: CreatureLook, opts: { mutation?: MutationId; outline?: boolean; seed?: number; shadow?: boolean; shimmers?: ShimmerPool } = {}): CreatureRig {
  const mut = opts.mutation ?? 'plain'
  const R = rng((opts.seed ?? 1) * 7919 + 13)
  const size = look.size
  const guardian = size >= 2.5
  const T = (guardian ? 0.08 : 0.045) / size // outline thickness in unit space (world ~6 / 10 cm)
  const pal = palette(look.colors, mut)
  const M = pal.main
  const Bl = pal.belly
  const A = pal.accent
  const D = shade(M, -0.1)
  const has = (p: CreaturePart) => !!look.extras?.includes(p)

  const root = new THREE.Group()
  const flip = new THREE.Group()
  flip.rotation.y = Math.PI
  // every animated part is a bone of one skeleton, so the whole creature is a single skinned draw call
  const bones: THREE.Bone[] = []
  const mkBone = (parent: THREE.Object3D, x: number, y: number, z: number) => {
    const b = new THREE.Bone()
    b.position.set(x, y, z)
    parent.add(b)
    bones.push(b)
    return b
  }
  const mover = mkBone(flip, 0, 0, 0)
  root.add(flip)
  // small creatures are drawn a bit larger so they fill their pens and read at the 52deg camera
  const gscale = guardian ? 1 : 1.25
  root.scale.setScalar(size * gscale)

  const LOD = 0.1 / size
  const mkB = (x: number, y: number, z: number): B => { const b = new B(x, y, z, T, LOD); b.hi = guardian; return b }
  const bb = mkB(0, 0, 0)
  const pend: Pend[] = []
  const part = (name: string, pivot: V3, parent: ParentName, unlit = false): B => {
    const b = mkB(pivot[0], pivot[1], pivot[2])
    pend.push({ name, pivot, parent, b, unlit })
    return b
  }
  const legs: B[] = [part('legA', [0, 0, 0], 'body'), part('legB', [0, 0, 0], 'body')]
  let hp: V3 = [0, 0, 0]
  let hb: B = mkB(0, 0, 0)
  const setHead = (p: V3) => { hp = p; hb = mkB(p[0], p[1], p[2]) }

  // ---------- helpers
  const patch = (b: B, c: THREE.ColorRepresentation, ctr: V3, rad: V3, dir: V3, sz: number, thick = sz * 0.4, o: AddOpts = {}) => {
    const d = new THREE.Vector3(dir[0], dir[1], dir[2]).normalize()
    const p: V3 = [ctr[0] + rad[0] * d.x * 0.96, ctr[1] + rad[1] * d.y * 0.96, ctr[2] + rad[2] * d.z * 0.96]
    const n = new THREE.Vector3(d.x / rad[0], d.y / rad[1], d.z / rad[2]).normalize()
    const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, n))
    b.add('sphLo', c, p, [sz, thick, sz], [e.x, e.y, e.z], { ol: false, ao: 0, ...o })
  }
  /** deterministic directions over the upper hemisphere (y from minY..1) */
  const scatter = (n: number, minY: number): V3[] => {
    const out: V3[] = []
    for (let i = 0; i < n; i++) {
      const y = minY + (1 - minY) * ((i + 0.5) / n)
      const az = i * 2.399963 + R() * 0.5
      const s = Math.sqrt(1 - y * y)
      out.push([s * Math.cos(az), y, s * Math.sin(az)])
    }
    return out
  }
  const spots = (b: B, c: THREE.ColorRepresentation, ctr: V3, rad: V3, n: number, sz: number, minY = 0.1) => {
    for (const d of scatter(n, minY)) patch(b, c, ctr, rad, d, sz * (0.8 + R() * 0.4))
  }
  const wool = (c: V3, r: V3, n: number, rad: number, minY = -0.15, col: THREE.Color = M) => {
    for (let i = 0; i < n; i++) {
      const y = minY + (1 - minY) * ((i + 0.5) / n)
      const az = i * 2.399963
      const s = Math.sqrt(1 - y * y)
      const k = 0.9
      const p: V3 = [c[0] + r[0] * s * Math.cos(az) * k, c[1] + r[1] * y * k, c[2] + r[2] * s * Math.sin(az) * k]
      const rr = rad * (0.85 + R() * 0.3)
      bb.add('sphLo', mix(col, '#ffffff', R() * 0.16), p, [rr, rr * 0.92, rr], [R() * 3, R() * 3, 0], { ao: 0.28, t: T * 0.8, ol: i % 2 === 0 })
    }
  }
  const chain = (b: B, col: THREE.Color, pts: V3[], r0: number, r1: number, tip?: THREE.Color) => {
    const n = pts.length
    pts.forEach((p, i) => {
      const t = i / Math.max(1, n - 1)
      const r = lerp(r0, r1, t)
      b.add('sphLo', tip ? mix(col, tip, t * t) : col, p, [r, r, r * 1.08])
    })
  }
  const clover = (b: B, c: V3, s: number, col: THREE.ColorRepresentation, plane: 'flat' | 'up' = 'flat') => {
    for (let i = 0; i < 3; i++) {
      const a = Math.PI / 2 + i * ((Math.PI * 2) / 3)
      const off: V3 = plane === 'flat'
        ? [c[0] + Math.cos(a) * s * 0.6, c[1], c[2] + Math.sin(a) * s * 0.6]
        : [c[0] + Math.cos(a) * s * 0.6, c[1] + Math.sin(a) * s * 0.6, c[2]]
      b.add('sphLo', i === 0 ? shade(new THREE.Color(col), 0.04) : col, off, plane === 'flat' ? [s * 0.62, s * 0.22, s * 0.62] : [s * 0.62, s * 0.62, s * 0.22], undefined, { ao: 0.2, t: T * 0.7 })
    }
  }
  const leg = (g: 0 | 1, hip: V3, foot: V3, r0: number, r1: number, c: THREE.ColorRepresentation, fc?: THREE.ColorRepresentation, fr = 0.07, fl = 1.4) => {
    legs[g].tube(c, hip, foot, r0, r1)
    legs[g].sph(fc ?? c, [foot[0], foot[1] + fr * 0.55, foot[2] + fr * 0.35 * fl], [fr, fr * 0.6, fr * fl])
  }

  type EyeStyle = NonNullable<CreatureLook['eyes']>
  const eyeStyle: EyeStyle = look.eyes ?? 'dot'
  const irisCol = has('lilyHat') ? '#ffd23f' : has('featherTufts') ? '#ffb81c' : EYE_DARK
  /** eyes pair centred at ctr (absolute), x spread ex, radius r */
  const eyes = (ctr: V3, ex: number, r: number, lidCol?: THREE.Color, tilt = 0) => {
    const e = part('eyes', ctr, 'head')
    const w = eyeStyle === 'dot' ? 0.62 : 1
    for (const s of [-1, 1]) {
      const x = ctr[0] + s * ex
      const rot: V3 = [0, s * tilt, 0]
      if (eyeStyle === 'dot') {
        e.add('sph', EYE_DARK, [x, ctr[1], ctr[2]], [r * w, r * 0.82, r * 0.5], rot, { ol: false, ao: 0 })
        e.add('sphLo', '#ffffff', [x + r * 0.2, ctr[1] + r * 0.28, ctr[2] + r * 0.32], [r * 0.2, r * 0.2, r * 0.15], undefined, { ol: false, ao: 0 })
      } else {
        const lidded = eyeStyle === 'sleepy'
        e.add('sph', irisCol === EYE_DARK ? CREAM : irisCol, [x, ctr[1], ctr[2]], [r, r * 1.04, r * 0.62], rot, { ol: false, ao: 0.08 })
        e.add('sph', EYE_DARK, [x + s * r * 0.02, ctr[1] - r * 0.02, ctr[2] + r * 0.16], [r * (irisCol === EYE_DARK ? 0.82 : 0.56), r * (irisCol === EYE_DARK ? 0.88 : 0.74), r * 0.5], rot, { ol: false, ao: 0 })
        e.add('sphLo', '#ffffff', [x + r * 0.3, ctr[1] + r * 0.32, ctr[2] + r * 0.46], [r * 0.26, r * 0.26, r * 0.18], undefined, { ol: false, ao: 0 })
        e.add('sphLo', '#ffffff', [x - r * 0.28, ctr[1] - r * 0.3, ctr[2] + r * 0.46], [r * 0.11, r * 0.11, r * 0.1], undefined, { ol: false, ao: 0 })
        if (lidded) {
          // heavy slanted lid: grumpy / sleepy
          e.add('sph', lidCol ?? M, [x, ctr[1] + r * (guardian ? 0.8 : 0.62), ctr[2] + r * 0.1], [r * 1.1, r * (guardian ? 0.34 : 0.5), r * 0.72], [0, 0, -s * 0.3], { ol: false, ao: 0 })
        }
      }
    }
    return e
  }
  const ears = (type: CreatureLook['ears'], hc: V3, hr: V3, col: THREE.Color, inner: THREE.ColorRepresentation) => {
    if (!type || type === 'none') return
    const pv: V3 = [hc[0], hc[1] + hr[1] * 0.8, hc[2] - hr[2] * 0.1]
    const e = part('ears', pv, 'head')
    for (const s of [-1, 1]) {
      const x = hc[0] + s * hr[0] * 0.62
      if (type === 'round') {
        e.sph(col, [x, hc[1] + hr[1] * 0.98, hc[2] - hr[2] * 0.1], [0.12, 0.15, 0.06], undefined, [0, 0, -s * 0.22])
        e.sph(inner, [x, hc[1] + hr[1] * 0.98, hc[2] - hr[2] * 0.1 + 0.03], [0.07, 0.09, 0.03], { ol: false, ao: 0 }, [0, 0, -s * 0.22])
      } else if (type === 'pointy') {
        e.cone(col, [x * 1.15, hc[1] + hr[1] * 1.05, hc[2] - hr[2] * 0.1], [0.09, 0.2, 0.05], [0, 0, -s * 0.5])
        e.cone(inner, [x * 1.15, hc[1] + hr[1] * 1.0, hc[2] - hr[2] * 0.1 + 0.03], [0.05, 0.13, 0.02], [0, 0, -s * 0.5], { ol: false, ao: 0 })
      } else if (type === 'floppy') {
        e.sph(col, [hc[0] + s * hr[0] * 1.1, hc[1] + hr[1] * 0.25, hc[2] - hr[2] * 0.1], [0.19, 0.08, 0.11], undefined, [0, 0, s * 0.55])
      }
    }
  }
  const beak = (p: V3, s: number, col: THREE.ColorRepresentation, down = 1.7) => {
    hb.cone(col, p, [0.075 * s, 0.11 * s, 0.065 * s], [down, 0, 0])
    hb.cone(shade(new THREE.Color(col), -0.1), [p[0], p[1] - 0.045 * s, p[2] - 0.01], [0.06 * s, 0.07 * s, 0.05 * s], [down + 0.2, 0, 0])
  }
  const smile = (p: V3, w: number, flat = false) => {
    hb.add('sphLo', INK, p, [w, flat ? 0.014 : 0.02, 0.02], [0, 0, 0], { ol: false, ao: 0 })
  }

  // =================================================================== archetypes
  let lay: Lay
  const epic = has('dewWings') || has('raindropQuills') || has('lanternTail') || has('starSpots')
  const archKey: string = epic ? 'epic' :
    has('buttonShell') ? 'beetle' : has('cloverAntlers') ? 'deer' : has('petalWings') ? 'moth' : has('spiralTail') ? 'squirrel'
      : has('bowlBill') ? 'wader' : has('diamondWings') ? 'finch' : has('featherTufts') ? 'owl' : has('lilyHat') || has('throatPouch') ? 'frog'
        : has('sail') || has('stonePads') ? 'lizard' : has('wool') && has('beak') ? 'hen' : has('wool') || has('fanHorns') || has('curlHorns') ? 'sheep'
          : look.ears === 'tassel' ? 'rabbit' : 'blob'

  const earInner = shade(mix(A, '#ff9ab8', 0.5), 0.05)

  switch (archKey) {
    case 'epic': {
      // epic creatures: shared friendly quadruped body (look.body picks the proportions), plus one signature part
      const long = look.body === 'long'
      const by = long ? 0.6 : 0.52
      const br: V3 = long ? [0.36, 0.36, 0.6] : look.body === 'bean' ? [0.38, 0.35, 0.5] : [0.44, 0.4, 0.44]
      const hz = br[2] * 0.72
      const hc: V3 = [0, by + 0.14, hz + 0.1]
      const hr: V3 = [0.27, 0.25, 0.27]
      lay = { bc: [0, by, 0], br, hc, hr, L: 0.2, floatH: 0, top: by + 0.7 }
      bb.sph(M, lay.bc, br)
      bb.sph(Bl, [0, by - 0.07, br[2] * 0.2], [br[0] * 0.78, br[1] * 0.8, br[2] * 0.8], { ol: false })
      setHead([0, by + 0.05, hz])
      hb.sph(M, hc, hr)
      hb.sph(Bl, [0, hc[1] - 0.07, hc[2] + hr[2] * 0.78], [0.14, 0.1, 0.1], { ol: false })
      hb.sph(INK, [0, hc[1] - 0.02, hc[2] + hr[2] * 1.02], [0.035, 0.028, 0.02], { ol: false })
      eyes([0, hc[1] + 0.06, hc[2] + hr[2] * 0.8], 0.13, 0.1)
      smile([0, hc[1] - 0.12, hc[2] + hr[2] * 0.92], 0.06)
      ears(look.ears, hc, hr, M, earInner)
      for (const [z, g] of [[br[2] * 0.55, 0], [-br[2] * 0.55, 1]] as const) for (const s of [-1, 1]) {
        leg(((g + (s > 0 ? 1 : 0)) % 2) as 0 | 1, [s * br[0] * 0.55, by - 0.15, z], [s * br[0] * 0.58, 0, z + 0.02], 0.07, 0.06, M, Bl, 0.07, 1.2)
      }
      if (has('lanternTail')) {
        // bushy tail rising from the rump; the bulb is a child bone so it sways with it
        const tp: V3 = [0, by + 0.05, -br[2] * 0.9]
        const tl = part('tail', tp, 'body')
        const pts: V3[] = [[0, by + 0.02, -br[2] - 0.1], [0, by + 0.12, -br[2] - 0.3], [0, by + 0.3, -br[2] - 0.45], [0, by + 0.5, -br[2] - 0.5]]
        chain(tl, M, pts, 0.1, 0.17, A)
        const bp: V3 = [0, by + 0.7, -br[2] - 0.5]
        const lamp = part('lamp', bp, 'tail', true)
        lamp.sph('#ffd23f', bp, [0.18, 0.2, 0.18], { ao: 0, t: T * 0.7 })
        lamp.sph('#fff6c8', [bp[0], bp[1] + 0.01, bp[2] + 0.03], [0.1, 0.12, 0.1], { ol: false, ao: 0 })
      } else {
        part('tail', [0, by, -br[2]], 'body').sph(Bl, [0, by + 0.05, -br[2] - 0.1], [0.12, 0.12, 0.14])
      }
      if (has('dewWings')) {
        // pale glassy wings (unlit so they read as light) with droplet beads along the rim
        const wg = part('wings', [0, by + 0.22, -0.05], 'body', true)
        for (const s of [-1, 1]) {
          wg.sph('#bfe9ff', [s * 0.5, by + 0.38, -0.1], [0.42, 0.36, 0.04], { ao: 0, t: T * 0.7 }, [0, s * 0.5, s * 0.4])
          wg.sph('#d9f4ff', [s * 0.4, by + 0.1, -0.26], [0.26, 0.22, 0.035], { ao: 0, t: T * 0.7 }, [0, s * 0.5, s * 0.2])
          wg.sph('#ffffff', [s * 0.5, by + 0.46, -0.06], [0.22, 0.1, 0.02], { ol: false, ao: 0 }, [0, s * 0.5, s * 0.4 + 0.3])
          for (const [x, y, z] of [[0.86, 0.5, 0.02], [0.74, 0.7, -0.05], [0.46, 0.76, -0.1], [0.6, 0.16, -0.3]] as const) {
            wg.sph('#4fc3ff', [s * x, by + y - 0.1, z], [0.055, 0.07, 0.055], { ao: 0, t: T * 0.6 })
            wg.sph('#ffffff', [s * x - s * 0.015, by + y - 0.07, z + 0.03], [0.02, 0.02, 0.015], { ol: false, ao: 0 })
          }
        }
        if (has('wool')) wool(lay.bc, br, 12, 0.12, 0.3, mix(Bl, '#ffffff', 0.3))
      }
      if (has('raindropQuills')) {
        // rows of teardrops (round base, pointed tip) over the back
        const qp = part('quills', [0, by + 0.2, 0], 'body')
        const qc = [shade(M, 0.12), mix(M, '#ffffff', 0.5)]
        for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) {
          const a = (c - 1) * 0.62
          const z = br[2] * (0.5 - r * 0.38)
          const q = qc[(r + c) % 2]
          const px = br[0] * Math.sin(a) * 0.95
          const py = by + br[1] * Math.cos(a) * 0.92
          qp.sph(q, [px, py, z], [0.075, 0.085, 0.075], { ao: 0.15, t: T * 0.7 })
          qp.cone(q, [px + Math.sin(a) * 0.12, py + Math.cos(a) * 0.12, z - 0.03], [0.05, 0.1, 0.05], [-0.3, 0, -a], { ao: 0.1, t: T * 0.7 })
        }
        patch(bb, A, lay.bc, br, [0, 0.9, -0.2], 0.16, 0.05)
      }
      if (has('starSpots')) {
        const sp = part('stars', [0, by, 0], 'body', true)
        const star = (b: B, p: V3, n: V3, sz: number, c: string) => {
          const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(n[0], n[1], n[2]).normalize()))
          b.add('oct', c, p, [sz, sz, sz * 0.3], [e.x, e.y, e.z], { ol: false, ao: 0 })
          if (sz > 0.045) b.add('oct', c, p, [sz * 1.7, sz * 0.4, sz * 0.3], [e.x, e.y, e.z], { ol: false, ao: 0 })
        }
        for (const d of scatter(16, -0.2)) {
          const p: V3 = [br[0] * d[0] * 1.02, by + br[1] * d[1] * 1.02, br[2] * d[2] * 1.02]
          star(sp, p, [d[0] / br[0], d[1] / br[1], d[2] / br[2]], 0.025 + R() * 0.03, R() > 0.7 ? '#ffffff' : '#ffe680')
        }
        for (const d of scatter(4, 0.2)) {
          const p: V3 = [hc[0] + hr[0] * d[0] * 1.0, hc[1] + hr[1] * d[1] * 1.0, hc[2] + hr[2] * Math.min(d[2], 0.2) * 1.0]
          star(hb, p, d, 0.03, '#ffe680')
        }
      }
      if (has('curlHorns')) {
        for (const s of [-1, 1]) for (let i = 0; i < 7; i++) {
          const a = i * 0.6
          const r = 0.055 - i * 0.005
          hb.sph('#ffe066', [s * (0.16 + 0.12 * Math.sin(a)), hc[1] + 0.2 + 0.1 * (1 - Math.cos(a)) - i * 0.005, hc[2] - 0.08], [r, r, r], { ao: 0.2, t: T * 0.8 })
        }
      }
      break
    }
    case 'beetle': {
      lay = { bc: [0, 0.38, 0], br: [0.5, 0.27, 0.45], hc: [0, 0.35, 0.5], hr: [0.27, 0.23, 0.25], L: 0.16, floatH: 0, top: 0.8 }
      bb.sph(D, lay.bc, lay.br)
      bb.sph(Bl, [0, 0.3, 0.05], [0.42, 0.2, 0.38], { ol: false })
      setHead([0, 0.3, 0.36])
      hb.sph(M, lay.hc, lay.hr)
      hb.sph(Bl, [0, 0.29, 0.62], [0.12, 0.09, 0.08], { ol: false })
      eyes([0, 0.39, 0.64], 0.15, 0.115)
      smile([0, 0.27, 0.74], 0.07)
      // shell: chocolate button
      const sc: V3 = [0, 0.46, -0.06]
      const sr: V3 = [0.54, 0.3, 0.5]
      bb.sph(A, sc, sr, { ao: 0.4 })
      bb.sph(shade(A, 0.08), [0, 0.43, -0.06], [0.56, 0.1, 0.52], { ol: false, ao: 0.1 })
      for (const [x, z] of [[-1, 1], [1, 1], [-1, -1], [1, -1]] as const) patch(bb, '#3a2212', sc, sr, [x * 0.3, 0.9, 0.04 + z * 0.3], 0.075, 0.035)
      // antennae
      const an = part('ant', [0, 0.5, 0.58], 'head')
      for (const s of [-1, 1]) {
        an.tube(A, [s * 0.1, 0.5, 0.56], [s * 0.18, 0.7, 0.62], 0.03, 0.025)
        an.tube(A, [s * 0.18, 0.7, 0.62], [s * 0.3, 0.8, 0.78], 0.025, 0.02)
        an.sph(shade(A, 0.06), [s * 0.3, 0.8, 0.8], [0.045, 0.045, 0.045])
      }
      const zs = [0.24, 0, -0.26]
      zs.forEach((z, i) => {
        for (const s of [-1, 1]) {
          const g = ((i + (s > 0 ? 1 : 0)) % 2) as 0 | 1
          leg(g, [s * 0.36, 0.3, z], [s * 0.34, 0.2, z], 0.04, 0.035, A)
          leg(g, [s * 0.34, 0.2, z], [s * 0.56, 0.0, z + 0.04], 0.035, 0.03, A, shade(A, -0.1), 0.04, 1.2)
        }
      })
      break
    }
    case 'rabbit': {
      lay = { bc: [0, 0.44, 0], br: [0.33, 0.33, 0.46], hc: [0, 0.66, 0.4], hr: [0.28, 0.26, 0.27], L: 0.17, floatH: 0, top: 1.45 }
      bb.sph(M, lay.bc, lay.br)
      bb.sph(Bl, [0, 0.36, 0.14], [0.26, 0.24, 0.34], { ol: false })
      for (const s of [-1, 1]) bb.sph(D, [s * 0.27, 0.34, -0.14], [0.15, 0.2, 0.26])
      const tl = part('tail', [0, 0.4, -0.44], 'body')
      tl.sph(Bl, [0, 0.42, -0.55], [0.15, 0.15, 0.15])
      setHead([0, 0.56, 0.28])
      hb.sph(M, lay.hc, lay.hr)
      hb.sph(Bl, [0, 0.6, 0.6], [0.15, 0.11, 0.12], { ol: false })
      for (const s of [-1, 1]) hb.sph(Bl, [s * 0.15, 0.58, 0.5], [0.12, 0.1, 0.1], { ol: false })
      hb.sph('#ff7a9c', [0, 0.65, 0.7], [0.045, 0.035, 0.03], { ol: false })
      eyes([0, 0.72, 0.62], 0.16, 0.115)
      smile([0, 0.55, 0.69], 0.06)
      const e = part('ears', [0, 0.86, 0.3], 'head')
      for (const s of [-1, 1]) {
        e.sph(M, [s * 0.17, 1.2, 0.27], [0.09, 0.36, 0.05], undefined, [-0.12, 0, -s * 0.14])
        e.sph(earInner, [s * 0.17, 1.18, 0.3], [0.055, 0.29, 0.03], { ol: false, ao: 0 }, [-0.12, 0, -s * 0.14])
        // tassel
        e.cone(A, [s * 0.24, 1.5, 0.22], [0.09, 0.12, 0.09], [Math.PI, 0, 0])
        e.sph(shade(A, 0.1), [s * 0.24, 1.58, 0.22], [0.05, 0.05, 0.05])
        for (const dx of [-0.04, 0.04]) e.cone(A, [s * 0.24 + dx, 1.42, 0.22], [0.03, 0.07, 0.03], [Math.PI, 0, 0], { ol: false })
      }
      for (const s of [-1, 1]) {
        leg(0, [s * 0.16, 0.3, 0.28], [s * 0.17, 0, 0.3], 0.07, 0.06, M, Bl, 0.075)
        leg(1, [s * 0.27, 0.28, -0.12], [s * 0.27, 0, 0.08], 0.1, 0.07, D, Bl, 0.1, 1.9)
      }
      break
    }
    case 'deer': {
      lay = { bc: [0, 0.78, 0], br: [0.27, 0.26, 0.5], hc: [0, 1.2, 0.68], hr: [0.16, 0.15, 0.22], L: 0.5, floatH: 0, top: 1.7 }
      bb.sph(M, lay.bc, lay.br)
      bb.sph(Bl, [0, 0.7, 0.05], [0.22, 0.2, 0.4], { ol: false })
      spots(bb, Bl, lay.bc, lay.br, 9, 0.065, 0.15)
      bb.tube(M, [0, 0.82, 0.34], [0, 1.14, 0.56], 0.13, 0.1, { caps: true })
      bb.cone(Bl, [0, 0.95, -0.52], [0.07, 0.12, 0.07], [-2.2, 0, 0])
      setHead([0, 1.1, 0.5])
      hb.sph(M, lay.hc, lay.hr)
      hb.sph(Bl, [0, 1.15, 0.86], [0.09, 0.08, 0.11], { ol: false })
      hb.sph(INK, [0, 1.18, 0.96], [0.04, 0.035, 0.03], { ol: false })
      eyes([0, 1.25, 0.8], 0.12, 0.085)
      ears('pointy', [0, 1.2, 0.68], [0.28, 0.15, 0.22], M, earInner)
      // clover antlers
      for (const s of [-1, 1]) {
        hb.tube('#4f9e3a', [s * 0.06, 1.3, 0.64], [s * 0.13, 1.5, 0.6], 0.028, 0.024)
        hb.tube('#4f9e3a', [s * 0.13, 1.5, 0.6], [s * 0.18, 1.68, 0.56], 0.024, 0.02)
        clover(hb, [s * 0.2, 1.74, 0.54], 0.2, '#3fbf4a')
        hb.tube('#4f9e3a', [s * 0.12, 1.46, 0.6], [s * 0.2, 1.56, 0.66], 0.02, 0.016)
      }
      for (const [z, g] of [[0.3, 0], [-0.3, 1]] as const) {
        for (const s of [-1, 1]) {
          const gg = ((g + (s > 0 ? 1 : 0)) % 2) as 0 | 1
          leg(gg, [s * 0.16, 0.72, z], [s * 0.17, 0.05, z + 0.02], 0.05, 0.036, M, '#6b3a22', 0.055, 1.1)
        }
      }
      break
    }
    case 'frog': {
      const big = guardian
      lay = { bc: [0, 0.46, -0.04], br: [0.52, 0.43, 0.5], hc: [0, 0.68, 0.3], hr: [0.42, 0.27, 0.36], L: 0.2, floatH: 0, top: 1.1 }
      bb.sph(M, lay.bc, lay.br)
      bb.sph(Bl, [0, 0.34, 0.2], [0.38, 0.28, 0.34], { ol: false })
      spots(bb, mix(M, INK, 0.3), lay.bc, lay.br, big ? 10 : 7, 0.07, 0.25)
      const pouch = part('pouch', [0, 0.4, 0.6], 'body')
      pouch.sph(Bl, [0, 0.4, 0.62], big ? [0.3, 0.26, 0.24] : [0.34, 0.3, 0.3], { ao: 0.22 })
      setHead([0, 0.58, 0.1])
      hb.sph(M, lay.hc, lay.hr)
      for (const s of [-1, 1]) hb.sph(M, [s * 0.25, 0.85, 0.38], [0.14, 0.11, 0.14])
      eyes([0, 0.92, 0.42], 0.25, 0.13, M, 0.2)
      hb.sph(INK, [-0.06, 0.75, 0.66], [0.016, 0.016, 0.01], { ol: false })
      hb.sph(INK, [0.06, 0.75, 0.66], [0.016, 0.016, 0.01], { ol: false })
      smile([0, 0.6, 0.66], 0.3, big)
      if (has('lilyHat')) {
        hb.add('cyl', '#4fc04a', [0, 0.95, -0.14], [0.5, 0.04, 0.42], [-0.28, 0, 0.04], { taper: 0.96, ao: 0.2 })
        hb.sph('#6fd85a', [0, 1.01, -0.14], [0.2, 0.08, 0.18], { ao: 0.2 }, [-0.28, 0, 0.04])
        for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283; hb.cone('#ff6fae', [Math.sin(a) * 0.09, 1.17, -0.14 + Math.cos(a) * 0.09], [0.05, 0.1, 0.03], [Math.cos(a) * 0.7, 0, -Math.sin(a) * 0.7], { ol: false }) }
        hb.sph('#ffd23f', [0, 1.1, -0.14], [0.05, 0.05, 0.05], { ol: false })
        for (const s of [-1, 1]) for (let i = 0; i < 4; i++) bb.sph(i % 2 ? '#7fb82a' : '#9acd32', [s * (0.3 + i * 0.05), 0.82 - i * 0.04, -0.05 - i * 0.07], [0.13, 0.11, 0.13], { ao: 0.2, t: T * 0.8 })
      }
      for (const s of [-1, 1]) {
        leg(0, [s * 0.3, 0.4, 0.34], [s * 0.34, 0, 0.5], 0.08, 0.065, M, M, 0.09, 1.5)
        for (const dx of [-1, 0, 1]) legs[0].sph(M, [s * 0.34 + dx * 0.07 + s * 0.02, 0.03, 0.64], [0.035, 0.03, 0.06], { ol: false })
        legs[1].sph(D, [s * 0.46, 0.27, -0.14], [0.17, 0.24, 0.3])
        legs[1].sph(M, [s * 0.46, 0.04, 0.14], [0.15, 0.05, 0.22])
        for (const dx of [-1, 0, 1]) legs[1].sph(M, [s * 0.46 + dx * 0.07, 0.03, 0.34], [0.035, 0.03, 0.06], { ol: false })
      }
      break
    }
    case 'wader': {
      lay = { bc: [0, 1.0, -0.05], br: [0.38, 0.36, 0.46], hc: [0, 1.56, 0.48], hr: [0.19, 0.18, 0.21], L: 0.66, floatH: 0, top: 1.9 }
      bb.sph(M, lay.bc, lay.br, { ao: 0.3 }, [-0.35, 0, 0])
      bb.sph(Bl, [0, 0.93, 0.16], [0.3, 0.28, 0.32], { ol: false }, [-0.35, 0, 0])
      for (const s of [-1, 1]) {
        bb.sph(D, [s * 0.34, 1.02, -0.1], [0.1, 0.27, 0.4], undefined, [-0.35, 0, -s * 0.12])
        bb.sph(shade(M, 0.08), [s * 0.37, 0.9, -0.22], [0.07, 0.17, 0.3], undefined, [-0.35, 0, -s * 0.12])
      }
      for (let i = -1; i <= 1; i++) bb.cone(D, [i * 0.1, 0.92, -0.58], [0.075, 0.28, 0.04], [-1.9, i * 0.25, 0], { ao: 0.2 })
      bb.tube(M, [0, 1.14, 0.3], [0, 1.44, 0.44], 0.12, 0.085, { caps: true })
      bb.tube(Bl, [0, 1.1, 0.4], [0, 1.4, 0.5], 0.06, 0.05, { ol: false })
      setHead([0, 1.45, 0.4])
      hb.sph(M, lay.hc, lay.hr)
      for (let i = -1; i <= 1; i++) hb.cone(D, [i * 0.07, 1.66, 0.3], [0.05, 0.16, 0.03], [-1.0 - Math.abs(i) * 0.1, 0, -i * 0.3])
      eyes([0, 1.6, 0.64], 0.14, 0.095)
      // yellow bowl bill
      hb.add('cyl', '#ffcc33', [0, 1.5, 0.76], [0.1, 0.07, 0.1], [0.2, 0, 0], { taper: 1.45 })
      hb.sph('#c45a1a', [0, 1.57, 0.77], [0.115, 0.02, 0.115], { ol: false, ao: 0 }, [0.2, 0, 0])
      for (const s of [-1, 1]) {
        const g = s > 0 ? 0 : 1
        legs[g].tube('#7d6a8f', [s * 0.12, 0.7, 0], [s * 0.13, 0.08, 0.02], 0.035, 0.03)
        legs[g].sph('#7d6a8f', [s * 0.13, 0.03, 0.1], [0.1, 0.03, 0.17])
      }
      break
    }
    case 'lizard': {
      const rare = has('sail')
      lay = { bc: [0, 0.28, 0], br: [0.26, 0.22, 0.55], hc: [0, 0.29, 0.66], hr: [0.2, 0.16, 0.3], L: 0.14, floatH: 0, top: rare ? 0.85 : 0.5 }
      bb.sph(M, lay.bc, lay.br)
      bb.sph(Bl, [0, 0.2, 0.08], [0.2, 0.15, 0.5], { ol: false })
      spots(bb, Bl, lay.bc, lay.br, 7, 0.06, 0.45)
      setHead([0, 0.26, 0.48])
      hb.sph(M, lay.hc, lay.hr)
      hb.sph(Bl, [0, 0.2, 0.78], [0.12, 0.07, 0.17], { ol: false })
      for (const s of [-1, 1]) hb.sph(M, [s * 0.12, 0.42, 0.6], [0.09, 0.08, 0.09])
      eyes([0, 0.49, 0.64], 0.13, 0.1, M, 0.2)
      smile([0, 0.21, 0.94], 0.08)
      const tl = part('tail', [0, 0.24, -0.5], 'body')
      const pts: V3[] = []
      for (let i = 0; i < 9; i++) { const t = i / 8; pts.push([0, 0.22 + (rare ? 0.12 : 0.5) * t * t, -0.5 - t * (rare ? 0.9 : 0.8)]) }
      chain(tl, M, pts, 0.2, 0.05, rare ? Bl : A)
      spots(tl, Bl, [0, 0.24, -0.8], [0.18, 0.18, 0.2], 3, 0.05, 0.5)
      if (has('sail')) {
        const sl = part('sail', [0, 0.42, 0], 'body', true)
        const fan = (r: number, th: number, c: THREE.ColorRepresentation, y = 0.42) => sl.add('fan', c, [0, y, -0.02], [r, r, th], [0, Math.PI / 2, 0], { ol: false, ao: 0 })
        sl.add('fan', INK, [0, 0.41, -0.02], [0.58, 0.58, 0.06], [0, Math.PI / 2, 0], { ol: false, ao: 0 })
        fan(0.55, 0.05, '#ff5a1a')
        fan(0.44, 0.06, '#ff9a1a')
        fan(0.3, 0.07, '#ffd633')
        fan(0.16, 0.08, '#fff3a0')
        for (let k = 1; k <= 5; k++) {
          const a = (k * Math.PI) / 6
          sl.add('box', '#c43a10', [0, 0.42 + Math.sin(a) * 0.3, -0.02 + Math.cos(a) * 0.3], [0.09, 0.26, 0.012], [Math.PI / 2 - a, 0, 0], { ol: false, ao: 0 })
        }
      }
      const pads = has('stonePads')
      const zs = [0.32, -0.3]
      zs.forEach((z, i) => {
        for (const s of [-1, 1]) {
          const g = ((i + (s > 0 ? 1 : 0)) % 2) as 0 | 1
          leg(g, [s * 0.2, 0.2, z], [s * 0.4, 0.14, z], 0.06, 0.045, M)
          leg(g, [s * 0.4, 0.14, z], [s * 0.44, 0.02, z + 0.08], 0.045, 0.04, M, pads ? '#8d99ae' : M, pads ? 0.12 : 0.07, 1.2)
          if (pads) {
            legs[g].sph('#a3adc2', [s * 0.5, 0.05, z + 0.1], [0.06, 0.05, 0.06])
            legs[g].sph('#7a869c', [s * 0.38, 0.05, z + 0.17], [0.05, 0.04, 0.05])
          } else {
            for (const dx of [-1, 0, 1]) legs[g].sph(M, [s * 0.44 + dx * 0.045, 0.02, z + 0.2], [0.025, 0.025, 0.045], { ol: false })
          }
        }
      })
      break
    }
    case 'squirrel': {
      lay = { bc: [0, 0.42, 0], br: [0.31, 0.33, 0.38], hc: [0, 0.62, 0.34], hr: [0.27, 0.25, 0.26], L: 0.15, floatH: 0, top: 1.0 }
      bb.sph(M, lay.bc, lay.br)
      bb.sph(Bl, [0, 0.36, 0.17], [0.22, 0.24, 0.26], { ol: false })
      for (const s of [-1, 1]) bb.sph(D, [s * 0.24, 0.32, -0.12], [0.14, 0.18, 0.22])
      setHead([0, 0.5, 0.22])
      hb.sph(M, lay.hc, lay.hr)
      hb.sph(Bl, [0, 0.56, 0.56], [0.14, 0.1, 0.1], { ol: false })
      for (const s of [-1, 1]) hb.sph(Bl, [s * 0.15, 0.56, 0.46], [0.11, 0.09, 0.09], { ol: false })
      hb.sph(INK, [0, 0.62, 0.65], [0.045, 0.035, 0.03], { ol: false })
      eyes([0, 0.68, 0.58], 0.14, 0.11)
      smile([0, 0.5, 0.63], 0.06)
      ears('round', lay.hc, lay.hr, D, Bl)
      const tl = part('tail', [0, 0.4, -0.34], 'body')
      const pts: V3[] = []
      for (let i = 0; i < 11; i++) {
        const a = -2.0 + i * 0.62
        const Rr = 0.5 - i * 0.032
        pts.push([0, 0.78 + Rr * Math.sin(a) * 0.95, -0.55 + Rr * Math.cos(a) * 0.9])
      }
      chain(tl, M, pts, 0.15, 0.13, mix(M, '#ffc78a', 0.8))
      for (const s of [-1, 1]) leg(0, [s * 0.17, 0.3, 0.2], [s * 0.19, 0, 0.26], 0.06, 0.055, M, Bl, 0.07)
      for (const s of [-1, 1]) leg(1, [s * 0.22, 0.28, -0.1], [s * 0.23, 0, 0.0], 0.08, 0.06, D, Bl, 0.08, 1.6)
      break
    }
    case 'owl': {
      const hush = guardian
      lay = { bc: [0, 0.72, 0], br: [0.42, 0.56, 0.4], hc: [0, 1.02, 0.06], hr: [0.4, 0.3, 0.34], L: 0.14, floatH: 0, top: 1.5 }
      bb.sph(M, lay.bc, lay.br)
      bb.sph(Bl, [0, 0.62, 0.18], [0.31, 0.4, 0.28], { ol: false })
      for (let r = 0; r < 3; r++) for (let c = -1; c <= 1; c++) {
        const y = 0.8 - r * 0.16
        bb.sph(mix(Bl, M, 0.4), [c * 0.15 + (r % 2) * 0.07, y, 0.4 - r * 0.02], [0.075, 0.05, 0.03], { ol: false, ao: 0 }, [0.3, 0, 0])
      }
      for (const s of [-1, 1]) {
        bb.sph(D, [s * 0.4, 0.7, -0.02], [0.1, 0.4, 0.3], undefined, [0, 0, -s * 0.1])
        bb.cone(shade(D, 0.06), [s * 0.4, 0.34, -0.06], [0.085, 0.1, 0.06], [Math.PI, 0, 0], { ol: false })
      }
      bb.sph(D, [0, 0.3, -0.34], [0.16, 0.08, 0.22], undefined, [-0.4, 0, 0])
      setHead([0, 0.92, 0])
      hb.sph(M, lay.hc, lay.hr)
      for (const s of [-1, 1]) {
        hb.sph(hush ? '#f3e8ff' : Bl, [s * 0.16, 1.03, 0.3], [0.16, 0.17, 0.05], { ol: false, ao: 0.1 })
        hb.cone(D, [s * 0.25, 1.3, 0.0], [0.08, 0.22, 0.06], [-0.1, 0, -s * 0.45])
      }
      eyes([0, 1.05, 0.34], 0.16, 0.115)
      beak([0, 0.95, 0.4], 1, A)
      for (const s of [-1, 1]) {
        legs[s > 0 ? 0 : 1].tube(A, [s * 0.14, 0.22, 0.05], [s * 0.14, 0.04, 0.08], 0.05, 0.045)
        for (const dx of [-1, 0, 1]) legs[s > 0 ? 0 : 1].sph(A, [s * 0.14 + dx * 0.05, 0.03, 0.16], [0.025, 0.025, 0.07], { ol: false })
      }
      if (has('needleCape')) {
        // fir-needle cape over the shoulders, tied with rope
        const cape = '#2fa84f'
        for (let i = 0; i < 13; i++) {
          const a = -2.1 + (i / 12) * 4.2
          const row = i % 2
          const sx = Math.sin(a)
          const cz = -Math.cos(a)
          bb.tube(row ? '#3fcf5e' : cape, [sx * 0.43, 0.98 - row * 0.05, cz * 0.4 + 0.02], [sx * 0.52, 0.42 - row * 0.1, cz * 0.46 + 0.02], 0.075, 0.012, { ao: 0.2 })
        }
        for (let i = 0; i < 7; i++) {
          const a = -1.3 + (i / 6) * 2.6
          bb.tube('#38c458', [Math.sin(a) * 0.36, 1.02, -Math.cos(a) * 0.34], [Math.sin(a) * 0.42, 0.66, -Math.cos(a) * 0.42], 0.07, 0.012, { ao: 0.2 })
        }
        bb.sph('#b07a3a', [0, 0.93, 0.36], [0.05, 0.045, 0.04], { ol: false })
      }
      break
    }
    case 'moth': {
      lay = { bc: [0, 0.56, 0], br: [0.3, 0.33, 0.4], hc: [0, 0.68, 0.42], hr: [0.22, 0.2, 0.21], L: 0, floatH: 0.3, top: 1.2 }
      bb.sph(M, lay.bc, lay.br)
      bb.sph(Bl, [0, 0.55, 0.2], [0.27, 0.27, 0.25], { ao: 0.2 })
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2
        bb.cone(Bl, [Math.cos(a) * 0.2, 0.55 + Math.sin(a) * 0.2, 0.3], [0.06, 0.1, 0.06], [Math.PI / 2, 0, a - Math.PI / 2], { ol: false })
      }
      bb.sph(D, [0, 0.5, -0.4], [0.18, 0.18, 0.28])
      setHead([0, 0.62, 0.3])
      hb.sph(M, lay.hc, lay.hr)
      eyes([0, 0.7, 0.58], 0.12, 0.105)
      const an = part('ant', [0, 0.84, 0.46], 'head')
      for (const s of [-1, 1]) {
        an.tube(D, [s * 0.07, 0.82, 0.48], [s * 0.18, 1.02, 0.56], 0.025, 0.02)
        an.tube(D, [s * 0.18, 1.02, 0.56], [s * 0.3, 1.14, 0.7], 0.02, 0.015)
        for (let k = 0; k < 4; k++) an.cone(A, [s * (0.18 + k * 0.03) + s * 0.04, 1.02 + k * 0.03, 0.56 + k * 0.035], [0.03, 0.08, 0.015], [0, 0, -s * 1.1], { ol: false })
      }
      const w = part('wings', [0, 0.66, -0.1], 'body')
      for (const s of [-1, 1]) {
        w.sph(M, [s * 0.56, 0.84, -0.1], [0.5, 0.5, 0.045], { ao: 0.1 }, [0, s * 0.55, s * 0.3])
        w.sph(shade(M, 0.12), [s * 0.4, 0.46, -0.28], [0.3, 0.3, 0.04], { ao: 0.1 }, [0, s * 0.55, s * 0.2])
        w.sph(A, [s * 0.66, 0.92, -0.04], [0.14, 0.2, 0.02], { ol: false, ao: 0 }, [0, s * 0.55, s * 0.3 + 0.3])
        w.sph(A, [s * 0.42, 0.5, -0.24], [0.1, 0.12, 0.02], { ol: false, ao: 0 }, [0, s * 0.55, s * 0.3])
      }
      break
    }
    case 'finch': {
      lay = { bc: [0, 0.84, 0], br: [0.36, 0.42, 0.4], hc: [0, 1.22, 0.16], hr: [0.26, 0.24, 0.26], L: 0.32, floatH: 0, top: 1.65 }
      bb.sph(M, lay.bc, lay.br, undefined, [-0.2, 0, 0])
      bb.sph(Bl, [0, 0.8, 0.2], [0.28, 0.34, 0.26], { ol: false }, [-0.2, 0, 0])
      bb.sph(M, [0, 0.62, -0.5], [0.14, 0.12, 0.46], { ao: 0.2 }, [-0.45, 0, 0])
      bb.sph(shade(M, -0.1), [0, 0.5, -0.8], [0.1, 0.08, 0.2], undefined, [-0.45, 0, 0])
      const wg = part('wings', [0, 0.85, -0.05], 'body')
      for (const s of [-1, 1]) {
        wg.sph(M, [s * 0.38, 0.8, -0.14], [0.07, 0.34, 0.46], undefined, [-0.35, 0, -s * 0.1])
        for (const [yy, zz] of [[0.9, -0.0], [0.76, -0.2], [0.9, -0.32], [0.62, -0.1], [0.74, -0.42]] as const) {
          wg.oct(Bl, [s * 0.45, yy, zz], [0.02, 0.075, 0.065], [-0.35, 0, -s * 0.1], { ol: false, ao: 0 })
        }
      }
      setHead([0, 1.1, 0.08])
      hb.sph(M, lay.hc, lay.hr)
      hb.sph(Bl, [0, 1.12, 0.3], [0.16, 0.13, 0.1], { ol: false })
      for (let i = 0; i < 4; i++) hb.cone(i % 2 ? shade(M, 0.08) : D, [0, 1.46 - i * 0.02, 0.02 - i * 0.06], [0.07, 0.24, 0.04], [-0.6 - i * 0.3, 0, (i - 1.5) * 0.12])
      eyes([0, 1.27, 0.34], 0.14, 0.105)
      beak([0, 1.18, 0.42], 1, '#ffc01f')
      for (const s of [-1, 1]) {
        const g = s > 0 ? 0 : 1
        legs[g].tube('#ffb81c', [s * 0.1, 0.55, 0], [s * 0.12, 0.04, 0.04], 0.04, 0.03)
        for (const dx of [-1, 0, 1]) legs[g].sph('#ffb81c', [s * 0.12 + dx * 0.05, 0.03, 0.14], [0.025, 0.025, 0.08], { ol: false })
      }
      break
    }
    case 'sheep': {
      const ram = has('curlHorns')
      // ram (guardian): head raised and enlarged so the face clears the wool when seen from above
      const hy = ram ? 0.16 : 0
      const hz = ram ? 0.06 : 0
      lay = { bc: [0, 0.66, 0], br: [0.5, 0.42, 0.52], hc: [0, 0.7 + hy, 0.62 + hz], hr: ram ? [0.3, 0.28, 0.31] : [0.24, 0.23, 0.27], L: 0.28, floatH: 0, top: 1.4 }
      bb.sph(D, lay.bc, lay.br)
      wool(lay.bc, lay.br, guardian ? 38 : 26, 0.2, -0.2, M)
      setHead([0, 0.62 + hy, 0.45 + hz])
      hb.sph(Bl, lay.hc, lay.hr)
      hb.sph(mix(Bl, '#ffb0b8', 0.5), [0, 0.64 + hy, 0.86 + hz + (ram ? 0.1 : 0)], [0.1, 0.08, 0.07].map((v) => v * (ram ? 1.3 : 1)) as unknown as V3, { ol: false })
      hb.sph(INK, [0, 0.68 + hy, 0.92 + hz + (ram ? 0.14 : 0)], [0.035, 0.03, 0.02], { ol: false })
      eyes([0, 0.76 + hy + (ram ? 0.04 : 0), 0.8 + hz + (ram ? 0.1 : 0)], ram ? 0.15 : 0.13, ram ? 0.135 : 0.085, Bl)
      if (ram) { hb.add('box', INK, [-0.15, 1.0, 1.0], [0.13, 0.016, 0.016], [0, 0, 0.3], { ol: false }); hb.add('box', INK, [0.15, 1.0, 1.0], [0.13, 0.016, 0.016], [0, 0, -0.3], { ol: false }) }
      else smile([0, 0.58, 0.88], 0.06)
      ears('floppy', lay.hc, lay.hr, Bl, earInner)
      for (let i = 0; i < 3; i++) hb.add('sphLo', mix(M, '#ffffff', 0.15), [(i - 1) * 0.12, 0.93 + hy, 0.52 + hz], [0.13, 0.11, 0.13], [0, 0, 0], { ao: 0.2, t: T * 0.8 })
      if (has('fanHorns')) {
        for (const s of [-1, 1]) {
          const hh = '#ffc83d'
          hb.add('fan', hh, [s * 0.2, 0.84, 0.5], [0.34, 0.34, 0.05], [0, 0, -s * 0.75], { ao: 0.12 })
        }
      }
      if (ram) {
        for (const s of [-1, 1]) {
          const hornC = '#ffc233'
          for (let i = 0; i < 12; i++) {
            const a = 0.15 + i * 0.3
            const Rr = 0.42 - i * 0.022
            const r = 0.12 - i * 0.0055
            hb.add('sphLo', mix(hornC, '#ffe27a', i / 14), [s * (0.2 + 0.18 * Math.sin(i * 0.22) + i * 0.02), 0.82 + hy + Math.sin(a) * Rr * 0.8, 0.46 + hz - Math.cos(a) * Rr * 0.9 + 0.2], [r, r, r * 1.05], undefined, { ao: 0.25, t: T * 0.9 })
          }
        }
      }
      if (has('scarf')) {
        const sc1 = '#ff7a1a'
        const sc2 = '#ffc233'
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2
          bb.sph(i % 2 ? sc2 : sc1, [Math.sin(a) * 0.3, 0.62, 0.5 + Math.cos(a) * 0.24 - 0.02], [0.14, 0.12, 0.14], { ao: 0.2 })
        }
        for (let i = 0; i < 5; i++) bb.box(i % 2 ? sc2 : sc1, [0.2, 0.52 - i * 0.1, 0.78], [0.075, 0.055, 0.03], [0, 0, 0.1], { ao: 0.15 })
        for (let i = 0; i < 4; i++) bb.box(sc1, [0.14 + i * 0.045, 0.2, 0.8], [0.012, 0.045, 0.012], undefined, { ol: false })
      }
      for (const [z, g] of [[0.3, 0], [-0.3, 1]] as const) for (const s of [-1, 1]) {
        const gg = ((g + (s > 0 ? 1 : 0)) % 2) as 0 | 1
        leg(gg, [s * 0.24, 0.4, z], [s * 0.25, 0.05, z + 0.02], 0.07, 0.055, Bl, '#6b4a3a', 0.07, 1.2)
      }
      const tl = part('tail', [0, 0.6, -0.5], 'body')
      tl.sph(mix(M, '#ffffff', 0.2), [0, 0.6, -0.62], [0.16, 0.16, 0.16])
      break
    }
    case 'hen': {
      // Mother Clover: cream wool ball, head perched high and forward so the camera above sees the face
      const W = mix(M, '#fff0d2', 0.85)
      const WD = shade(W, -0.1)
      const face = mix(W, '#ffffff', 0.45)
      lay = { bc: [0, 0.72, -0.05], br: [0.56, 0.56, 0.5], hc: [0, 1.04, 0.52], hr: [0.4, 0.35, 0.34], L: 0.16, floatH: 0, top: 1.9 }
      bb.sph(WD, lay.bc, lay.br)
      wool(lay.bc, lay.br, 40, 0.21, -0.25, W)
      setHead([0, 0.95, 0.4])
      hb.sph(face, lay.hc, lay.hr)
      for (let i = 0; i < 3; i++) hb.add('sphLo', W, [(i - 1) * 0.2, 1.3, 0.28], [0.13, 0.11, 0.13], [0, 0, 0], { ao: 0.2, t: T * 0.8 })
      eyes([0, 1.1, 0.8], 0.19, 0.14, shade(W, -0.04))
      beak([0, 0.95, 0.9], 1.75, '#ff9a1f', 1.55)
      for (const s of [-1, 1]) hb.sph('#ff8fa6', [s * 0.3, 0.97, 0.72], [0.13, 0.12, 0.05], { ol: false, ao: 0 })
      // comb (visible from above) + wattle
      for (let i = 0; i < 4; i++) hb.sph('#ee4a3a', [0, 1.37 + (i === 1 || i === 2 ? 0.05 : 0), 0.7 - i * 0.14], [0.09, 0.1 + (i === 1 || i === 2 ? 0.04 : 0), 0.1])
      hb.sph('#ee4a3a', [0, 0.74, 0.82], [0.065, 0.13, 0.055])
      if (has('cloverSprig')) {
        hb.tube('#4f9e3a', [0.12, 1.32, 0.4], [0.3, 1.7, 0.36], 0.03, 0.025)
        clover(hb, [0.32, 1.78, 0.36], 0.3, '#3fbf4a')
      }
      for (const s of [-1, 1]) {
        bb.sph(W, [s * 0.58, 0.74, -0.04], [0.11, 0.38, 0.4], undefined, [0, 0, -s * 0.08])
        for (let i = 0; i < 3; i++) bb.cone(W, [s * 0.6, 0.42, 0.1 - i * 0.18], [0.08, 0.14, 0.05], [Math.PI, 0, 0], { ao: 0.2 })
      }
      for (const s of [-1, 1]) {
        legs[s > 0 ? 0 : 1].tube('#ff9a1f', [s * 0.17, 0.22, 0.05], [s * 0.17, 0.04, 0.08], 0.05, 0.045)
        for (const dx of [-1, 0, 1]) legs[s > 0 ? 0 : 1].sph('#ff9a1f', [s * 0.17 + dx * 0.07, 0.03, 0.2], [0.035, 0.03, 0.1], { ol: false })
      }
      break
    }
    default: {
      lay = { bc: [0, 0.5, 0], br: [0.45, 0.4, 0.45], hc: [0, 0.62, 0.38], hr: [0.28, 0.25, 0.26], L: 0.2, floatH: 0, top: 1.0 }
      bb.sph(M, lay.bc, lay.br)
      setHead([0, 0.55, 0.3])
      hb.sph(M, lay.hc, lay.hr)
      eyes([0, 0.68, 0.58], 0.13, 0.1)
      for (const s of [-1, 1]) leg(0, [s * 0.2, 0.3, 0.1], [s * 0.2, 0, 0.1], 0.07, 0.06, D)
      break
    }
  }

  // body-less detail shared by several archetypes
  if (has('stonePads') === false && has('tail') && archKey !== 'rabbit' && archKey !== 'lizard' && archKey !== 'sheep') {
    const tl = part('tail', [0, lay.bc[1], -lay.br[2]], 'body')
    tl.sph(D, [0, lay.bc[1] + 0.05, -lay.br[2] - 0.1], [0.1, 0.1, 0.2])
  }
  if (has('buttonShell')) { /* handled in beetle */ }

  // =================================================================== mutations
  const glint = part('glint', [0, 0, 0], 'body', true)
  let hasGlint = false
  const decoBodies = [{ b: bb, c: lay.bc, r: lay.br }, { b: hb, c: lay.hc, r: lay.hr }]
  if (mut === 'dewy') {
    for (const d of decoBodies) for (const dir of scatter(d === decoBodies[0] ? 7 : 3, 0.2)) {
      const p = new THREE.Vector3(dir[0], dir[1], dir[2])
      patch(d.b, '#dff8ff', d.c, d.r.map((v) => v * 1.0) as unknown as V3, [p.x, p.y, p.z], 0.055 + R() * 0.03, 0.05, { ao: 0, ol: true, t: T * 0.5 })
      patch(d.b, '#ffffff', d.c, d.r, [p.x + 0.06, p.y + 0.1, p.z + 0.06], 0.022, 0.02)
    }
    hasGlint = true
  } else if (mut === 'mossy') {
    for (const d of decoBodies) for (const dir of scatter(d === decoBodies[0] ? 7 : 2, 0.45)) {
      const sz = 0.11 + R() * 0.07
      patch(d.b, R() > 0.5 ? '#5fae3a' : '#7fcf4a', d.c, d.r, dir, sz, sz * 0.55, { ao: 0.2 })
      patch(d.b, '#4f9a2e', d.c, d.r, [dir[0] + 0.15, dir[1] + 0.05, dir[2]], sz * 0.55, sz * 0.4, { ao: 0.2 })
    }
  } else if (mut === 'starry') {
    for (const d of decoBodies) for (const dir of scatter(d === decoBodies[0] ? 8 : 3, 0.0)) {
      const n = new THREE.Vector3(dir[0], dir[1], dir[2]).normalize()
      const p: V3 = [d.c[0] + d.r[0] * n.x * 1.0, d.c[1] + d.r[1] * n.y * 1.0, d.c[2] + d.r[2] * n.z * 1.0]
      const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), n))
      d.b.add('oct', '#fff2a6', p, [0.04 + R() * 0.03, 0.04 + R() * 0.03, 0.012], [e.x, e.y, e.z + R() * 3], { ol: false, ao: 0 })
    }
    hasGlint = true
  } else if (mut === 'golden' || mut === 'prism') {
    hasGlint = true
  }
  if (hasGlint) {
    const gc = mut === 'golden' ? '#fff6b0' : mut === 'starry' ? '#fff2a6' : '#ffffff'
    const top = lay.top
    for (const [x, y, z] of [[0.35, top * 0.62, 0.15], [-0.32, top * 0.78, -0.1], [0.05, top * 0.95, 0.3]] as const) {
      glint.add('oct', gc, [x * lay.br[0] * 2, y, z * lay.br[2] * 2], [0.07, 0.1, 0.02], [0, 0, 0], { ol: false, ao: 0 })
      glint.add('oct', gc, [x * lay.br[0] * 2, y, z * lay.br[2] * 2], [0.1, 0.035, 0.02], [0, 0, 0], { ol: false, ao: 0 })
    }
  }

  // =================================================================== assemble
  const rare = mut === 'golden' || mut === 'starry' || mut === 'prism'
  const bodyMat = rare ? rareBodyMat(mut) : vcMat(0.17, 0, true)
  let shimmer: Shimmer | null = null
  if (rare) {
    shimmer = opts.shimmers?.acquire(mut, size * gscale, lay.bc, lay.br, root) ?? createShimmer(mut, size * gscale, lay.bc, lay.br)
    if (shimmer.mesh) root.add(shimmer.mesh)
  }
  const outline = opts.outline !== false
  // draw-call budget: fold the least visible animated parts into their parent until it fits
  const live = pend.filter((p) => p.b.geos.length && (p.name !== 'glint' || hasGlint))
  const cap = guardian ? 12 : 6
  let calls = 2 + live.length
  const keepAnim = has('lanternTail') ? 'tail' : has('dewWings') ? 'wings' : ''
  for (const name of ['tail', 'ears', 'ant', 'pouch', 'sail', 'wings']) {
    if (calls <= cap) break
    if (name === keepAnim) continue
    const f = live.find((p) => p.name === name)
    if (!f) continue
    const dst = f.parent === 'head' ? hb : bb
    const o: V3 = f.parent === 'head' ? [f.pivot[0] - hp[0], f.pivot[1] - hp[1], f.pivot[2] - hp[2]] : f.pivot
    for (const g of f.b.geos) dst.geos.push(g.translate(o[0], o[1], o[2]))
    for (const g of f.b.hulls) dst.hulls.push(g.translate(o[0], o[1], o[2]))
    f.b.geos = []
    live.splice(live.indexOf(f), 1)
    calls--
  }
  const skinGeos: THREE.BufferGeometry[] = []
  /** adds a part's geometry to the one skinned mesh: moved to bind-pose model space and bound fully to its bone */
  const skin = (b: B, bone: THREE.Bone, off: V3, unlit: boolean) => {
    for (const g of outline ? [...b.geos, ...b.hulls] : b.geos) {
      g.translate(off[0], off[1], off[2])
      const n = g.attributes.position.count
      const idx = new Uint16Array(n * 4)
      const w = new Float32Array(n * 4)
      const u = new Float32Array(n).fill(unlit ? 1 : 0)
      const bi = bones.indexOf(bone)
      for (let i = 0; i < n; i++) { idx[i * 4] = bi; w[i * 4] = 1 }
      g.setAttribute('skinIndex', new THREE.BufferAttribute(idx, 4))
      g.setAttribute('skinWeight', new THREE.BufferAttribute(w, 4))
      g.setAttribute('aU', new THREE.BufferAttribute(u, 1))
      skinGeos.push(g)
    }
  }
  skin(bb, mover, [0, 0, 0], false)
  const headG = mkBone(mover, hp[0], hp[1], hp[2])
  skin(hb, headG, hp, false)
  const P: Record<string, THREE.Bone> = {}
  for (const p of pend) {
    if (p.name === 'glint' && !hasGlint) continue
    if (!p.b.geos.length) continue
    const tp = p.parent === 'tail' ? pend.find((q) => q.name === 'tail') : undefined
    const g = tp && P.tail ? mkBone(P.tail, p.pivot[0] - tp.pivot[0], p.pivot[1] - tp.pivot[1], p.pivot[2] - tp.pivot[2])
      : p.parent === 'head' ? mkBone(headG, p.pivot[0] - hp[0], p.pivot[1] - hp[1], p.pivot[2] - hp[2]) : mkBone(mover, p.pivot[0], p.pivot[1], p.pivot[2])
    skin(p.b, g, p.pivot, p.unlit)
    P[p.name] = g
  }
  const skinned = new THREE.SkinnedMesh(mergeGeometries(skinGeos, false)!, bodyMat)
  skinned.userData.noOutline = true
  skinned.geometry.computeBoundingSphere()
  skinned.boundingSphere = skinned.geometry.boundingSphere!.clone()
  skinned.boundingSphere.radius *= 1.4 // room for hops, stretch and tail swing
  flip.add(skinned)
  root.updateMatrixWorld(true)
  skinned.bind(new THREE.Skeleton(bones))
  if (opts.shadow !== false) root.add(blobShadow(0.62))

  // =================================================================== rig
  const legA = P.legA
  const legB = P.legB
  const eyesG = P.eyes
  const earsG = P.ears
  const tailG = P.tail
  const wingsG = P.wings
  const pouchG = P.pouch
  const sailG = P.sail
  const antG = P.ant
  const glintG = P.glint
  const lampG = P.lamp
  const quillsG = P.quills
  const starsG = P.stars
  const dewFlutter = has('dewWings')
  const gait = look.gait
  const faceUp = guardian ? -0.26 : 0 // guardians tip their faces up a little so the high camera reads them
  const baseEyeY = eyesG ? eyesG.scale.y : 1

  let mood: Mood = 'idle'
  const st = { crouch: 0, lean: 0, hy: 0, hp: 0, hr: 0, ear: 0, wide: 1, open: 1, slow: 0 }
  const tg = { ...st }
  let t = R() * 10
  let ph = 0
  let am = 0
  let blinkT = 0
  let nextBlink = 1 + R() * 3
  let prevY = 0
  let vy = 0
  let fl: { kind: string; t: number } | null = null
  const FL_DUR = 1.9
  let idleIn = 2 + R() * 6
  let lookT = 0
  let lookV = 0

  const setMood = (m: Mood) => {
    mood = m
    tg.crouch = 0; tg.lean = 0; tg.hy = 0; tg.hp = 0; tg.hr = 0; tg.ear = 0; tg.wide = 1; tg.open = 1; tg.slow = 0
    if (m === 'alert') { tg.ear = 1; tg.wide = 1.25; tg.hp = -0.18 }
    else if (m === 'sleep') { tg.crouch = 1; tg.open = 0.08; tg.hp = 0.4; tg.slow = 1; tg.ear = -0.7 }
    else if (m === 'chase') { tg.lean = 0.3; tg.wide = 1.12; tg.hp = 0.08 }
    else if (m === 'happy') { tg.ear = 0.6; tg.wide = 1.08 }
  }

  const update = (dt: number, speed: number) => {
    t += dt
    if (shimmer) { tickRarityClock(); shimmer.update(t) }
    // idle trick every few seconds so pens keep moving
    if (!guardian && mood === 'idle' && !fl && speed < 0.2 && (idleIn -= dt) <= 0) { fl = { kind: IDLE_TRICKS[(R() * IDLE_TRICKS.length) | 0], t: 0 }; idleIn = 4 + R() * 5 }
    const k = 1 - Math.exp(-dt * 9)
    st.crouch += (tg.crouch - st.crouch) * k
    st.lean += (tg.lean - st.lean) * k
    st.hy += (tg.hy - st.hy) * k
    st.hp += (tg.hp - st.hp) * k
    st.hr += (tg.hr - st.hr) * k
    st.ear += (tg.ear - st.ear) * k
    st.wide += (tg.wide - st.wide) * k
    st.open += (tg.open - st.open) * k
    st.slow += (tg.slow - st.slow) * k
    lookV += (lookT - lookV) * (1 - Math.exp(-dt * 5))

    const moving = speed > 0.2 && mood !== 'sleep'
    am += ((moving ? Math.min(1, speed / 4.5) : 0) - am) * (1 - Math.exp(-dt * 8))
    const chase = mood === 'chase' ? 1.25 : 1
    if (moving || am > 0.04) {
      const rate = gait === 'hop' ? 2 * Math.PI * (1.7 + speed * 0.28) : gait === 'waddle' ? 4.5 + speed * 2.1 : gait === 'scoot' ? 8 + speed * 2.6 : gait === 'trot' ? 6 + speed * 1.7 : 4
      ph += dt * rate * chase
    }

    // flourish channels (additive)
    const f = { hp: 0, hy: 0, hr: 0, by: 0, bz: 0, pitch: 0, roll: 0, crouch: 0, tap: 0, pouch: 0, tailW: 0, wing: 0, glow: 0, ear: 0 }
    if (fl) {
      fl.t += dt
      const p = fl.t / FL_DUR
      if (p >= 1) fl = null
      else {
        const env = Math.sin(Math.PI * p)
        switch (fl.kind) {
          case 'tidy': f.hp = 0.45 * env; f.bz = Math.sin(p * 20) * 0.07 * env; break
          case 'pat': f.tap = Math.max(0, Math.sin(p * Math.PI * 4)) * 0.16; f.crouch = 0.25 * env; f.hp = 0.25 * env; break
          case 'sniff': f.hp = 0.5 * env + Math.sin(p * 46) * 0.05 * env; f.pitch = 0.12 * env; break
          case 'croak': f.pouch = Math.max(0, Math.sin(p * Math.PI * 3)); f.hp = -0.22 * env; f.by = Math.max(0, Math.sin(p * Math.PI * 3)) * 0.05; break
          case 'rinse': f.hp = 0.75 * env; f.hy = Math.sin(p * 34) * 0.3 * env; break
          case 'glow': f.glow = env; f.hp = -0.1 * env; break
          case 'warm': f.crouch = 0.6 * env; f.roll = Math.sin(p * 26) * 0.035 * env; break
          case 'lean': f.roll = 0.32 * env; f.hr = 0.2 * env; f.hp = -0.12 * env; break
          case 'practice': f.by = Math.abs(Math.sin(p * Math.PI * 3)) * 0.2 * (p < 0.75 ? 1 : 0); f.pitch = -0.1 * env; f.wing = p > 0.75 ? Math.sin((p - 0.75) * Math.PI * 4) : 0; break
          case 'blanket': f.tailW = env; f.crouch = 0.5 * env; f.hp = 0.2 * env; break
          case 'tilt': f.hr = 0.6 * env; f.hp = -0.1 * env; break
          case 'fold': f.wing = env; f.hp = 0.35 * env; f.ear = -1 * env; break
          default: f.by = Math.abs(Math.sin(p * Math.PI * 2)) * 0.12; break
        }
      }
    }

    // gait
    let yo = 0
    let pitchG = 0
    let rollG = 0
    let yawG = 0
    let sy = 1
    let lAy = 0, lAz = 0, lBy = 0, lBz = 0
    const sw = Math.sin(ph)
    if (gait === 'hop') {
      const u = ((ph / (2 * Math.PI)) % 1 + 1) % 1
      yo = 0.3 * am * 4 * u * (1 - u)
      sy = 1 + am * (u < 0.12 ? -0.14 * (1 - u / 0.12) : 0.1 * Math.sin(Math.PI * u))
      pitchG = am * (u - 0.5) * -0.35
      const air = am * Math.min(1, yo * 6)
      lAy = air * 0.1; lBy = air * 0.06
      lAz = air * 0.07; lBz = -air * 0.07
    } else if (gait === 'waddle') {
      rollG = sw * 0.13 * am
      yo = Math.abs(sw) * 0.05 * am
      yawG = Math.cos(ph) * 0.05 * am
      lAy = Math.max(0, sw) * 0.1 * am; lBy = Math.max(0, -sw) * 0.1 * am
      lAz = Math.cos(ph) * 0.05 * am; lBz = -Math.cos(ph) * 0.05 * am
    } else if (gait === 'float') {
      pitchG = am * 0.22
    } else if (gait === 'scoot') {
      yawG = Math.sin(ph * 0.5) * 0.09 * am
      yo = Math.abs(Math.sin(ph)) * 0.015 * am
      sy = 1 + Math.sin(ph * 2) * 0.03 * am
      lAz = sw * 0.09 * am; lBz = -sw * 0.09 * am
      lAy = Math.max(0, Math.cos(ph)) * 0.04 * am; lBy = Math.max(0, -Math.cos(ph)) * 0.04 * am
    } else {
      yo = Math.abs(sw) * 0.04 * am
      pitchG = Math.sin(ph * 2) * 0.03 * am
      lAz = sw * 0.12 * am; lBz = -sw * 0.12 * am
      lAy = Math.max(0, Math.cos(ph)) * 0.09 * am; lBy = Math.max(0, -Math.cos(ph)) * 0.09 * am
    }

    // moods that oscillate
    let hpM = 0
    let hyM = 0
    let hrM = 0
    let byM = 0
    let syM = 0
    if (mood === 'happy') { const b = Math.abs(Math.sin(t * 8)); byM = b * 0.18; syM = (0.5 - b) * 0.08; hrM = Math.sin(t * 8) * 0.12 }
    else if (mood === 'search') { hyM = Math.sin(t * 1.7) * 0.95; hpM = -0.05 }
    else if (mood === 'confused') { hrM = 0.3 + Math.sin(t * 3.2) * 0.22; hyM = Math.sin(t * 2.1) * 0.3 }
    else if (mood === 'eat') { hpM = 0.1 + Math.pow(Math.abs(Math.sin(t * 6.5)), 0.6) * 0.75 }

    // breathing + blink
    const breathe = Math.sin(t * (mood === 'sleep' ? 1.3 : 2.5)) * (mood === 'sleep' ? 0.035 : 0.018)
    nextBlink -= dt
    if (nextBlink <= 0) { blinkT = 0.16; nextBlink = 1.8 + R() * 3.5 }
    let blink = 0
    if (blinkT > 0) { blinkT -= dt; blink = Math.sin(Math.PI * clamp(1 - blinkT / 0.16, 0, 1)) }

    const crouch = clamp(st.crouch + f.crouch, 0, 1)
    const floatY = lay.floatH * (1 - crouch) + (gait === 'float' ? Math.sin(t * 2.3) * 0.07 * (1 - crouch) : 0)
    const bodyY = floatY + yo + byM + f.by - crouch * Math.max(lay.L * 0.8, 0.12) * (gait === 'float' ? 0.6 : 1)
    vy = (bodyY - prevY) / Math.max(dt, 1e-4)
    prevY = bodyY
    mover.position.set(0, bodyY, f.bz)
    mover.rotation.set(pitchG + st.lean + f.pitch, yawG, rollG + f.roll)
    const bs = 1 + breathe
    mover.scale.set(1 / Math.sqrt(sy * bs + syM) , sy * bs + syM, 1 / Math.sqrt(sy * bs + syM))

    const legSq = 1 - crouch * 0.88
    if (legA) { legA.position.set(0, lAy + f.tap, lAz); legA.scale.set(1, legSq, 1) }
    if (legB) { legB.position.set(0, lBy, lBz); legB.scale.set(1, legSq, 1) }

    headG.rotation.set(faceUp + st.hp + f.hp + hpM + Math.sin(t * 1.3) * 0.025, st.hy + f.hy + hyM + lookV, st.hr + f.hr + hrM)
    if (eyesG) {
      const w = st.wide
      eyesG.scale.set(w, baseEyeY * w * clamp(st.open * (1 - blink * 0.92), 0.06, 1.3), w)
    }
    if (earsG) {
      const up = clamp(st.ear + f.ear, -1, 1)
      earsG.rotation.x = clamp(-vy * 0.05, -0.4, 0.4) + (up < 0 ? -up * 0.5 : -up * 0.1) + Math.sin(t * 1.9) * 0.03
      earsG.rotation.z = Math.sin(t * 2.3 + 1) * 0.035
      earsG.scale.y = 1 + (up > 0 ? up * 0.25 : up * 0.15)
    }
    if (tailG) {
      tailG.rotation.y = Math.sin(t * 3.1 + ph * 0.5) * (0.12 + am * 0.3) * (1 - f.tailW)
      tailG.rotation.x = -clamp(vy * 0.03, -0.3, 0.3) - f.tailW * 0.3
      const tw = 1 + f.tailW * 0.2
      tailG.scale.set(tw, tw, tw)
      if (f.tailW > 0) tailG.rotation.z = f.tailW * 0.6
      else tailG.rotation.z = 0
    }
    if (wingsG) {
      let wk = 1
      if (gait === 'float') wk = crouch > 0.5 ? 0.3 : 0.55 + 0.45 * Math.sin(t * (9 + am * 4))
      else if (gait === 'hop') wk = 1 + clamp(vy * 0.05, 0, 0.35) + f.wing * 0.4
      wk = wk * (1 - f.wing * (gait === 'float' ? 0.7 : 0))
      if (dewFlutter) wk = (0.72 + 0.28 * Math.sin(t * (moving ? 22 : 11))) * (1 - f.wing * 0.3)
      wingsG.scale.x = Math.max(0.12, wk)
      wingsG.rotation.z = gait === 'float' ? 0 : 0
    }
    if (pouchG) { const pp = 1 + Math.sin(t * 2.1) * 0.025 + f.pouch * 0.55; pouchG.scale.set(pp, pp, pp) }
    if (sailG) { const gs = 1 + f.glow * 0.18 + Math.sin(t * 2.4) * 0.025; sailG.scale.set(1, gs, gs) }
    if (antG) { antG.rotation.z = Math.sin(t * 4.1) * 0.12; antG.rotation.x = Math.sin(t * 3.3) * 0.08 }
    if (lampG) { const lp = 1 + Math.sin(t * 2.6) * 0.12 + f.glow * 0.3; lampG.scale.set(lp, lp, lp) }
    if (quillsG) { quillsG.rotation.z = Math.sin(t * 5.2) * 0.035; quillsG.rotation.x = Math.sin(t * 3.7) * 0.03 - clamp(vy * 0.03, -0.2, 0.2); quillsG.scale.y = 1 + Math.sin(t * 7) * 0.025 }
    if (starsG) { const ts = 1 + Math.sin(t * 3.1) * 0.12; starsG.scale.set(ts, ts, ts) }
    if (glintG) {
      const gsc = 0.65 + 0.45 * Math.sin(t * 3.2)
      glintG.scale.set(gsc, gsc, gsc)
      glintG.rotation.y = t * 1.5
      glintG.position.y = Math.sin(t * 1.7) * 0.03
    }
  }

  setMood('idle')
  update(0.016, 0)
  return {
    root,
    height: lay.top * size * gscale,
    update,
    setMood,
    flourish(kind: string) { fl = { kind, t: 0 } },
    look(yaw: number) { lookT = clamp(yaw, -1, 1) },
    dispose() {
      shimmer?.dispose()
      skinned.skeleton.dispose()
      skinned.geometry.dispose()
    },
  }
}

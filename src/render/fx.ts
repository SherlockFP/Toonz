// Pooled billboard particle bursts. One instanced quad mesh per FxKind, CPU-simulated, drawn only while alive.
import * as THREE from 'three'
import type { Fx, FxKind } from '../game/context'

interface Cfg {
  pool: number
  count: number
  life: [number, number]
  size: [number, number]
  /** size multiplier at end of life */
  end: number
  /** horizontal launch speed */
  speed: [number, number]
  up: [number, number]
  grav: number
  drag: number
  spin: number
  /** sideways sway amplitude (m/s) */
  sway: number
  flutter: boolean
  ring: boolean
  add: boolean
  cols: string[]
  radius: number
  tex: (g: CanvasRenderingContext2D) => void
}

const S = 64
function shape(g: CanvasRenderingContext2D, path: (g: CanvasRenderingContext2D) => void, fill = '#ffffff', edge = '#9a9a9a') {
  g.beginPath()
  path(g)
  g.lineJoin = 'round'
  g.lineWidth = 6
  g.strokeStyle = edge
  g.stroke()
  g.fillStyle = fill
  g.fill()
}
const star = (n: number, ro: number, ri: number) => (g: CanvasRenderingContext2D) => {
  for (let i = 0; i < n * 2; i++) {
    const a = (i / (n * 2)) * Math.PI * 2 - Math.PI / 2
    const r = i % 2 ? ri : ro
    g.lineTo(S / 2 + Math.cos(a) * r, S / 2 + Math.sin(a) * r)
  }
  g.closePath()
}
const soft = (g: CanvasRenderingContext2D, a: number) => {
  const gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2)
  gr.addColorStop(0, `rgba(255,255,255,${a})`)
  gr.addColorStop(0.6, `rgba(255,255,255,${a * 0.55})`)
  gr.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = gr
  g.fillRect(0, 0, S, S)
}

const CFG: Record<FxKind, Cfg> = {
  dust: { pool: 96, count: 5, life: [0.4, 0.75], size: [0.35, 0.6], end: 2, speed: [0.8, 2.2], up: [0.3, 0.9], grav: -0.4, drag: 3, spin: 1, sway: 0, flutter: false, ring: true, add: false, cols: ['#f6ecd2', '#ecd9b0'], radius: 0.2, tex: (g) => soft(g, 0.95) },
  hearts: { pool: 32, count: 4, life: [1.1, 1.6], size: [0.34, 0.46], end: 0.85, speed: [0.1, 0.5], up: [1.5, 2.2], grav: 0, drag: 0.5, spin: 0.5, sway: 0.7, flutter: false, ring: false, add: false, cols: ['#ff4d85', '#ff7aa8', '#ff94b8'], radius: 0.3,
    tex: (g) => shape(g, (c) => { c.moveTo(32, 54); c.bezierCurveTo(2, 34, 6, 8, 24, 10); c.bezierCurveTo(30, 11, 32, 16, 32, 19); c.bezierCurveTo(32, 16, 34, 11, 40, 10); c.bezierCurveTo(58, 8, 62, 34, 32, 54) }) },
  coins: { pool: 48, count: 6, life: [0.9, 1.2], size: [0.28, 0.34], end: 1, speed: [0.5, 1.8], up: [4, 6], grav: 13, drag: 0.2, spin: 0, sway: 0, flutter: true, ring: false, add: false, cols: ['#ffd23f', '#ffc21a', '#ffe36e'], radius: 0.15,
    tex: (g) => { shape(g, (c) => c.arc(32, 32, 24, 0, 7)); g.strokeStyle = '#b8b8b8'; g.lineWidth = 4; g.beginPath(); g.arc(32, 32, 15, 0, 7); g.stroke(); g.fillStyle = '#b8b8b8'; g.fillRect(29, 24, 6, 16) } },
  sparkle: { pool: 96, count: 8, life: [0.5, 0.95], size: [0.25, 0.45], end: 0.1, speed: [0.4, 1.7], up: [0.3, 1.6], grav: 0, drag: 1.5, spin: 3, sway: 0, flutter: false, ring: false, add: true, cols: ['#fff3a0', '#ffffff', '#a8f0ff', '#ffc8f0'], radius: 0.25,
    tex: (g) => { soft(g, 0.5); g.fillStyle = '#fff'; g.beginPath(); star(4, 30, 5)(g); g.fill() } },
  feathers: { pool: 48, count: 7, life: [1.2, 1.9], size: [0.3, 0.42], end: 0.9, speed: [1, 3], up: [1.5, 3], grav: 1.8, drag: 1.4, spin: 3, sway: 1.2, flutter: true, ring: false, add: false, cols: ['#ffffff', '#fff1d6', '#ffe0b0', '#ffd0d8'], radius: 0.3,
    tex: (g) => { shape(g, (c) => { c.moveTo(32, 4); c.quadraticCurveTo(58, 20, 36, 58); c.quadraticCurveTo(30, 60, 28, 58); c.quadraticCurveTo(6, 20, 32, 4) }); g.strokeStyle = '#b0b0b0'; g.lineWidth = 3; g.beginPath(); g.moveTo(32, 12); g.lineTo(32, 62); g.stroke() } },
  splash: { pool: 96, count: 8, life: [0.45, 0.8], size: [0.2, 0.32], end: 0.5, speed: [0.6, 2.2], up: [3, 5], grav: 14, drag: 0.3, spin: 0, sway: 0, flutter: false, ring: false, add: false, cols: ['#7fd8ff', '#b4ecff', '#e4f9ff'], radius: 0.2,
    tex: (g) => shape(g, (c) => { c.moveTo(32, 4); c.bezierCurveTo(44, 24, 54, 34, 50, 46); c.bezierCurveTo(46, 58, 18, 58, 14, 46); c.bezierCurveTo(10, 34, 20, 24, 32, 4) }, '#ffffff', '#a0a0a0') },
  confetti: { pool: 140, count: 24, life: [1.3, 2.1], size: [0.16, 0.26], end: 1, speed: [1.5, 5], up: [4, 8], grav: 8, drag: 1.4, spin: 9, sway: 0.8, flutter: true, ring: false, add: false, cols: ['#ff4d85', '#ffd23f', '#3fd0ff', '#7ed957', '#b57cff', '#ff8a3d'], radius: 0.3,
    tex: (g) => shape(g, (c) => c.rect(14, 18, 36, 28), '#ffffff', '#b0b0b0') },
  zzz: { pool: 14, count: 1, life: [2.2, 3], size: [0.2, 0.42], end: 2.4, speed: [0.05, 0.2], up: [0.55, 0.85], grav: 0, drag: 0.2, spin: 0.2, sway: 0.4, flutter: false, ring: false, add: false, cols: ['#9fb4ff', '#c4d2ff'], radius: 0.1,
    tex: (g) => { g.font = 'bold 56px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 8; g.strokeStyle = '#9a9a9a'; g.lineJoin = 'round'; g.strokeText('Z', 32, 34); g.fillStyle = '#fff'; g.fillText('Z', 32, 34) } },
  leaves: { pool: 64, count: 6, life: [1.3, 1.9], size: [0.26, 0.36], end: 0.9, speed: [1, 3], up: [2.5, 4.5], grav: 4.5, drag: 1.1, spin: 4, sway: 1.5, flutter: true, ring: false, add: false, cols: ['#5fcf4a', '#8fe05a', '#3fae3a', '#c4f070'], radius: 0.3,
    tex: (g) => { shape(g, (c) => { c.moveTo(8, 56); c.quadraticCurveTo(10, 10, 56, 8); c.quadraticCurveTo(54, 52, 8, 56) }); g.strokeStyle = '#b0b0b0'; g.lineWidth = 3; g.beginPath(); g.moveTo(10, 54); g.lineTo(46, 18); g.stroke() } },
  stars: { pool: 48, count: 6, life: [0.8, 1.1], size: [0.3, 0.48], end: 0.3, speed: [1, 3.5], up: [2, 4.5], grav: 4, drag: 1, spin: 4, sway: 0, flutter: false, ring: false, add: false, cols: ['#ffe14d', '#fff7c2', '#ffb02e'], radius: 0.2,
    tex: (g) => shape(g, star(5, 28, 13), '#ffffff', '#a0a0a0') },
}

const VERT = /* glsl */ `
attribute vec3 iPos;
attribute vec4 iData;
attribute vec3 iCol;
varying vec2 vUv;
varying vec4 vCol;
void main() {
  vec4 mv = modelViewMatrix * vec4(iPos, 1.0);
  float c = cos(iData.y);
  float s = sin(iData.y);
  vec2 q = vec2(position.x * iData.w, position.y);
  mv.xy += vec2(q.x * c - q.y * s, q.x * s + q.y * c) * iData.x;
  gl_Position = projectionMatrix * mv;
  vUv = uv;
  vCol = vec4(iCol, iData.z);
}`
const FRAG = /* glsl */ `
uniform sampler2D map;
varying vec2 vUv;
varying vec4 vCol;
void main() {
  vec4 t = texture2D(map, vUv);
  float a = t.a * vCol.a;
  if (a < 0.02) discard;
  gl_FragColor = vec4(t.rgb * vCol.rgb, a);
  #include <colorspace_fragment>
}`

interface Pool {
  cfg: Cfg
  mesh: THREE.Mesh
  geo: THREE.InstancedBufferGeometry
  pos: Float32Array
  data: Float32Array
  col: Float32Array
  vel: Float32Array
  age: Float32Array
  life: Float32Array
  size: Float32Array
  rot: Float32Array
  spin: Float32Array
  ph: Float32Array
  cols: THREE.Color[]
  cursor: number
  live: number
}

const easeBack = (x: number) => 1 + 2.7 * Math.pow(x - 1, 3) + 1.7 * Math.pow(x - 1, 2)

export function createFx(scene: THREE.Scene): Fx {
  const pools = new Map<FxKind, Pool>()
  const base = new THREE.PlaneGeometry(1, 1)
  for (const kind of Object.keys(CFG) as FxKind[]) {
    const cfg = CFG[kind]
    const cv = document.createElement('canvas')
    cv.width = cv.height = S
    cfg.tex(cv.getContext('2d')!)
    const tex = new THREE.CanvasTexture(cv)
    tex.colorSpace = THREE.SRGBColorSpace
    const mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: tex } },
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      blending: cfg.add ? THREE.AdditiveBlending : THREE.NormalBlending,
    })
    const n = cfg.pool
    const geo = new THREE.InstancedBufferGeometry()
    geo.index = base.index
    geo.setAttribute('position', base.attributes.position)
    geo.setAttribute('uv', base.attributes.uv)
    const pos = new Float32Array(n * 3)
    const data = new Float32Array(n * 4)
    const col = new Float32Array(n * 3)
    const ap = new THREE.InstancedBufferAttribute(pos, 3)
    const ad = new THREE.InstancedBufferAttribute(data, 4)
    const ac = new THREE.InstancedBufferAttribute(col, 3)
    ap.setUsage(THREE.DynamicDrawUsage); ad.setUsage(THREE.DynamicDrawUsage); ac.setUsage(THREE.DynamicDrawUsage)
    geo.setAttribute('iPos', ap)
    geo.setAttribute('iData', ad)
    geo.setAttribute('iCol', ac)
    geo.instanceCount = n
    const mesh = new THREE.Mesh(geo, mat)
    mesh.frustumCulled = false
    mesh.renderOrder = 10
    mesh.visible = false
    mesh.userData.noOutline = true
    scene.add(mesh)
    const age = new Float32Array(n)
    const life = new Float32Array(n).fill(1)
    age.fill(1)
    pools.set(kind, {
      cfg, mesh, geo, pos, data, col, vel: new Float32Array(n * 3), age, life, size: new Float32Array(n), rot: new Float32Array(n),
      spin: new Float32Array(n), ph: new Float32Array(n), cols: cfg.cols.map((c) => new THREE.Color(c)), cursor: 0, live: 0,
    })
  }
  const rnd = (a: number, b: number) => a + Math.random() * (b - a)

  return {
    burst(kind, p, count) {
      const P = pools.get(kind)
      if (!P) return
      const c = P.cfg
      const n = count ?? c.count
      for (let k = 0; k < n; k++) {
        // find a dead slot starting at the cursor; otherwise recycle the oldest one (cursor)
        let i = P.cursor
        for (let j = 0; j < c.pool; j++) {
          const q = (P.cursor + j) % c.pool
          if (P.age[q] >= P.life[q]) { i = q; break }
        }
        P.cursor = (i + 1) % c.pool
        const a = Math.random() * Math.PI * 2
        const sp = rnd(c.speed[0], c.speed[1])
        const r = c.radius * Math.sqrt(Math.random())
        P.pos[i * 3] = p.x + Math.cos(a) * r
        P.pos[i * 3 + 1] = p.y + (kind === 'dust' ? 0.12 : 0.2) + Math.random() * 0.15
        P.pos[i * 3 + 2] = p.z + Math.sin(a) * r
        const ang = c.ring ? a : Math.random() * Math.PI * 2
        P.vel[i * 3] = Math.cos(ang) * sp
        P.vel[i * 3 + 1] = rnd(c.up[0], c.up[1])
        P.vel[i * 3 + 2] = Math.sin(ang) * sp
        P.age[i] = 0
        P.life[i] = rnd(c.life[0], c.life[1])
        P.size[i] = rnd(c.size[0], c.size[1])
        P.rot[i] = Math.random() * Math.PI * 2
        P.spin[i] = (Math.random() - 0.5) * 2 * c.spin
        P.ph[i] = Math.random() * 10
        const col = P.cols[(Math.random() * P.cols.length) | 0]
        P.col[i * 3] = col.r; P.col[i * 3 + 1] = col.g; P.col[i * 3 + 2] = col.b
      }
      P.mesh.visible = true
    },
    update(dt) {
      for (const P of pools.values()) {
        if (!P.mesh.visible) continue
        const c = P.cfg
        let live = 0
        for (let i = 0; i < c.pool; i++) {
          if (P.age[i] >= P.life[i]) { P.data[i * 4 + 2] = 0; P.data[i * 4] = 0; continue }
          live++
          P.age[i] += dt
          const u = Math.min(1, P.age[i] / P.life[i])
          const drag = Math.exp(-c.drag * dt)
          P.vel[i * 3] *= drag
          P.vel[i * 3 + 2] *= drag
          P.vel[i * 3 + 1] = (P.vel[i * 3 + 1] - c.grav * dt) * (c.grav === 0 ? drag : 1)
          const sw = c.sway ? Math.sin(P.age[i] * 4 + P.ph[i]) * c.sway : 0
          P.pos[i * 3] += (P.vel[i * 3] + sw) * dt
          P.pos[i * 3 + 1] += P.vel[i * 3 + 1] * dt
          P.pos[i * 3 + 2] += P.vel[i * 3 + 2] * dt
          if (P.pos[i * 3 + 1] < 0.05 && c.grav > 0) { P.pos[i * 3 + 1] = 0.05; P.vel[i * 3 + 1] *= -0.25; P.vel[i * 3] *= 0.6; P.vel[i * 3 + 2] *= 0.6 }
          P.rot[i] += P.spin[i] * dt
          const pop = u < 0.15 ? easeBack(u / 0.15) : 1
          const sz = P.size[i] * (1 + (c.end - 1) * u) * pop
          P.data[i * 4] = Math.max(0, sz)
          P.data[i * 4 + 1] = P.rot[i]
          P.data[i * 4 + 2] = u > 0.6 ? (1 - u) / 0.4 : 1
          P.data[i * 4 + 3] = c.flutter ? Math.max(0.15, Math.abs(Math.cos(P.age[i] * 11 + P.ph[i]))) : 1
        }
        P.live = live
        ;(P.geo.attributes.iPos as THREE.BufferAttribute).needsUpdate = true
        ;(P.geo.attributes.iData as THREE.BufferAttribute).needsUpdate = true
        ;(P.geo.attributes.iCol as THREE.BufferAttribute).needsUpdate = true
        if (!live) P.mesh.visible = false
      }
    },
  }
}

// ---------------------------------------------------------------- juice: expanding ground rings + speed streaks

export interface Juice {
  /** flat ground ring that expands 0 -> maxR metres over dur seconds while fading */
  ring(x: number, z: number, maxR: number, dur: number, color?: number): void
  /** spawn speed streaks around (x,z) travelling along (dx,dz); rate = streaks per second (call every frame while fast) */
  streaks(x: number, z: number, dx: number, dz: number, rate: number, dt: number): void
  update(dt: number): void
}

const RINGS = 4
const STREAKS = 16
const STREAK_LIFE = 0.28

export function createJuice(scene: THREE.Scene): Juice {
  const ringGeo = new THREE.RingGeometry(0.86, 1, 40)
  ringGeo.rotateX(-Math.PI / 2)
  const rings = Array.from({ length: RINGS }, () => {
    const mesh = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xf6ecd2, transparent: true, opacity: 0, depthWrite: false, fog: false }))
    mesh.visible = false
    mesh.renderOrder = 3
    mesh.userData.noOutline = true
    scene.add(mesh)
    return { mesh, t: 1, dur: 1, r: 1 }
  })
  const lineGeo = new THREE.PlaneGeometry(1, 1)
  lineGeo.rotateX(-Math.PI / 2)
  const lines = new THREE.InstancedMesh(lineGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, depthWrite: false, fog: false }), STREAKS)
  lines.frustumCulled = false
  lines.visible = false
  lines.renderOrder = 11
  lines.userData.noOutline = true
  scene.add(lines)
  const st = Array.from({ length: STREAKS }, () => ({ age: 1, x: 0, y: 0, z: 0, yaw: 0, len: 1 }))
  let cursor = 0
  let acc = 0
  const o = new THREE.Object3D()
  const hide = new THREE.Matrix4().makeScale(0, 0, 0)

  return {
    ring(x, z, maxR, dur, color = 0xf6ecd2) {
      const r = rings.find((q) => q.t >= 1) ?? rings[0]
      r.t = 0
      r.dur = dur
      r.r = maxR
      ;(r.mesh.material as THREE.MeshBasicMaterial).color.setHex(color)
      r.mesh.position.set(x, 0.12, z)
      r.mesh.visible = true
    },
    streaks(x, z, dx, dz, rate, dt) {
      acc += rate * dt
      while (acc >= 1) {
        acc -= 1
        const s = st[cursor]
        cursor = (cursor + 1) % STREAKS
        const side = (Math.random() - 0.5) * 2.6
        const ahead = Math.random() * 2.4 - 0.8
        s.x = x - dz * side + dx * ahead
        s.z = z + dx * side + dz * ahead
        s.y = 0.2 + Math.random() * 1.5
        s.yaw = Math.atan2(-dz, dx) // plane long axis (x) along travel
        s.len = 1.2 + Math.random() * 1.6
        s.age = 0
      }
    },
    update(dt) {
      for (const r of rings) {
        if (r.t >= 1) { r.mesh.visible = false; continue }
        r.t = Math.min(1, r.t + dt / r.dur)
        const e = 1 - (1 - r.t) * (1 - r.t)
        r.mesh.scale.setScalar(Math.max(0.01, r.r * e))
        ;(r.mesh.material as THREE.MeshBasicMaterial).opacity = 0.75 * (1 - r.t)
        if (r.t >= 1) r.mesh.visible = false
      }
      let live = false
      for (let i = 0; i < STREAKS; i++) {
        const s = st[i]
        if (s.age >= STREAK_LIFE) { if (s.age < 99) { lines.setMatrixAt(i, hide); s.age = 99 } continue }
        live = true
        s.age += dt
        const k = 1 - Math.min(1, s.age / STREAK_LIFE)
        o.position.set(s.x, s.y, s.z)
        o.rotation.set(0, s.yaw, 0)
        o.scale.set(s.len * k, 1, 0.05 * (0.4 + k))
        o.updateMatrix()
        lines.setMatrixAt(i, o.matrix)
      }
      lines.instanceMatrix.needsUpdate = true
      lines.visible = live
    },
  }
}

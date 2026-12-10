// Readability props for guardians: ground vision-cone decal + world-space status icon + speech bubble.
import * as THREE from 'three'

const NAVY = '#2b1d3a'
const FONT = '"Trebuchet MS", "Segoe UI", system-ui, sans-serif'
const C0 = new THREE.Color('#ffd23f')
const C1 = new THREE.Color('#ff8a3d')
const C2 = new THREE.Color('#ff3b3b')
const WHITE = new THREE.Color('#ffffff')

/** yellow -> orange -> red as the notice meter fills */
export function setNoticeColor(out: THREE.Color, n: number): THREE.Color {
  return n < 0.5 ? out.lerpColors(C0, C1, n * 2) : out.lerpColors(C1, C2, (n - 0.5) * 2)
}

// ---------------------------------------------------------------- cone decal

export interface Cone {
  group: THREE.Group
  /** alpha 0 hides it. Range scales the unit fan. */
  set(x: number, z: number, yaw: number, range: number, notice: number, alpha: number): void
}

export function createCone(angleDeg: number): Cone {
  const half = (angleDeg * Math.PI) / 360
  const start = Math.PI / 2 - half // fan points -z at yaw 0
  const mk = (geo: THREE.BufferGeometry, opacity: number) => {
    const mat = new THREE.MeshBasicMaterial({ color: C0, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
    const m = new THREE.Mesh(geo, mat)
    m.rotation.x = -Math.PI / 2
    m.renderOrder = 2
    m.userData.noOutline = true
    return m
  }
  const fan = mk(new THREE.CircleGeometry(1, 28, start, 2 * half), 0.36)
  const rim = mk(new THREE.RingGeometry(0.94, 1, 28, 1, start, 2 * half), 0.6)
  const group = new THREE.Group()
  group.name = 'visionCone'
  group.add(fan, rim)
  group.position.y = 0.08
  group.visible = false
  const col = new THREE.Color()
  return {
    group,
    set(x, z, yaw, range, notice, alpha) {
      group.visible = alpha > 0.01
      if (!group.visible) return
      group.position.x = x
      group.position.z = z
      group.rotation.y = yaw
      group.scale.setScalar(range)
      setNoticeColor(col, notice)
      ;(fan.material as THREE.MeshBasicMaterial).color.copy(col).lerp(WHITE, 0.35)
      ;(rim.material as THREE.MeshBasicMaterial).color.copy(col)
      ;(fan.material as THREE.MeshBasicMaterial).opacity = alpha
      ;(rim.material as THREE.MeshBasicMaterial).opacity = Math.min(1, alpha * 3)
    },
  }
}

// ---------------------------------------------------------------- icon + bubble sprites

export type IconKind = 'none' | 'q' | 'qs' | 'x' | 'xs' | 'z'

function makeSprite(w: number, h: number) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const g = canvas.getContext('2d')!
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.generateMipmaps = false
  tex.minFilter = THREE.LinearFilter
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false })
  const sprite = new THREE.Sprite(mat)
  sprite.renderOrder = 20
  sprite.visible = false
  return { canvas, g, tex, sprite }
}

function outlinedText(g: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, fill: string, stroke = NAVY, lw = 9) {
  g.font = `900 ${size}px ${FONT}`
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.lineJoin = 'round'
  g.lineWidth = lw
  g.strokeStyle = stroke
  g.strokeText(text, x, y)
  g.fillStyle = fill
  g.fillText(text, x, y)
}

const tmp = new THREE.Color()
function drawIcon(g: CanvasRenderingContext2D, kind: IconKind, meter: number) {
  g.clearRect(0, 0, 128, 128)
  const bubble = (fill: string) => {
    g.beginPath()
    g.arc(64, 64, 44, 0, Math.PI * 2)
    g.fillStyle = fill
    g.fill()
    g.lineWidth = 7
    g.strokeStyle = NAVY
    g.stroke()
  }
  if (kind === 'q' || kind === 'qs') {
    const m = kind === 'qs' ? 0.5 : meter
    const hex = '#' + setNoticeColor(tmp, m).getHexString()
    g.lineCap = 'round'
    g.lineWidth = 11
    g.strokeStyle = 'rgba(43,29,58,0.35)'
    g.beginPath()
    g.arc(64, 64, 55, 0, Math.PI * 2)
    g.stroke()
    g.strokeStyle = hex
    g.beginPath()
    g.arc(64, 64, 55, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (kind === 'qs' ? 1 : meter))
    g.stroke()
    bubble('#fff8ea')
    outlinedText(g, '?', 64, 69, 78, hex)
  } else if (kind === 'x' || kind === 'xs') {
    bubble(kind === 'x' ? '#ff3b3b' : '#ff9a3d')
    outlinedText(g, '!', 64, 68, 82, '#ffffff')
  } else if (kind === 'z') {
    bubble('#dfe9ff')
    outlinedText(g, 'Zzz', 64, 66, 44, '#5a4bd6', '#ffffff', 6)
  }
}

export interface Indicator {
  group: THREE.Group
  /** meter 0..1 only matters for 'q' */
  set(kind: IconKind, meter?: number): void
  say(text: string): void
  update(dt: number): void
}

export function createIndicator(height: number, size: number): Indicator {
  const group = new THREE.Group()
  group.name = 'guardianIndicator'
  const icon = makeSprite(128, 128)
  const talk = makeSprite(256, 112)
  icon.sprite.position.y = height
  talk.sprite.position.y = height + size * 0.5 + 0.9
  group.add(icon.sprite, talk.sprite)
  let kind: IconKind = 'none'
  let q = -1
  let pop = 1
  let t = Math.random() * 6
  let sayT = 0
  const s = size * 0.5

  return {
    group,
    set(k, meter = 0) {
      const qm = k === 'q' ? Math.round(meter * 20) : 0
      if (k === kind && qm === q) return
      if (k !== kind) pop = 0
      kind = k
      q = qm
      icon.sprite.visible = k !== 'none'
      if (k !== 'none') {
        drawIcon(icon.g, k, qm / 20)
        icon.tex.needsUpdate = true
      }
    },
    say(text) {
      const g = talk.g
      g.clearRect(0, 0, 256, 112)
      let size = 28
      let lines = [text]
      const fit = () => { g.font = `800 ${size}px ${FONT}`; return Math.max(...lines.map((l) => g.measureText(l).width)) }
      while (fit() > 224 && size > 18) size--
      if (fit() > 224) {
        // two balanced lines
        const w = text.split(' ')
        let best = 1
        let bd = Infinity
        for (let i = 1; i < w.length; i++) {
          const d = Math.abs(w.slice(0, i).join(' ').length - w.slice(i).join(' ').length)
          if (d < bd) { bd = d; best = i }
        }
        lines = [w.slice(0, best).join(' '), w.slice(best).join(' ')]
        size = 24
        while (fit() > 224 && size > 14) size--
      }
      const lh = size + 6
      const h = lines.length * lh + 22
      const top = 112 - h - 4
      const bw = Math.min(250, fit() + 30)
      g.beginPath()
      g.roundRect(128 - bw / 2, top, bw, h, 22)
      g.fillStyle = '#fff8ea'
      g.fill()
      g.lineWidth = 5
      g.strokeStyle = NAVY
      g.stroke()
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillStyle = NAVY
      lines.forEach((l, i) => g.fillText(l, 128, top + 11 + lh * (i + 0.5)))
      talk.tex.needsUpdate = true
      talk.sprite.visible = true
      sayT = 2.6
    },
    update(dt) {
      t += dt
      if (kind !== 'none') {
        pop = Math.min(1, pop + dt * 5)
        const k = pop >= 1 ? 1 : 1 + 2.7 * (pop - 1) ** 3 + 1.7 * (pop - 1) ** 2 // easeOutBack
        const beat = kind === 'x' ? 1 + Math.sin(t * 18) * 0.06 : 1
        icon.sprite.scale.setScalar(s * k * beat)
        icon.sprite.position.y = height + Math.sin(t * 4) * 0.12
      }
      if (sayT > 0) {
        sayT -= dt
        talk.sprite.scale.set(s * 2.5, s * 1.1, 1)
        talk.sprite.material.opacity = Math.min(1, sayT * 3)
        if (sayT <= 0) talk.sprite.visible = false
      }
    },
  }
}

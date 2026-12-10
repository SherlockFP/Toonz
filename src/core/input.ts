// Touch-first input: floating left stick + named buttons (wired by the HUD) + keyboard for desktop.
// World mapping: at camera yaw 0 the view looks north (-z); the stick is rotated by `camYaw`.
// The camera recentres to north on a double tap of the look zone, the X key, and every respawn.

export type ButtonId = 'action' | 'berry'

const STICK_TRAVEL = 44 // CSS px
const DEAD = 0.12
export const RUN_THRESHOLD = 0.7

/** Yaw wrapped to (-PI, PI]: the short way back to north. */
export const wrapYaw = (yaw: number): number => yaw - Math.ceil((yaw - Math.PI) / (Math.PI * 2)) * Math.PI * 2

export class Input {
  /** normalized move vector in world XZ, length 0..1 */
  readonly move = { x: 0, z: 0, mag: 0 }
  enabled = true

  private pressed = new Set<ButtonId>()
  private keys = new Set<string>()
  private stickId: number | null = null
  private origin = { x: 0, y: 0 }
  private stickVec = { x: 0, y: 0 }
  private zone: HTMLDivElement
  /** right half: drag to orbit the camera, pinch to zoom */
  private lookZone: HTMLDivElement
  private lookPts = new Map<number, { x: number; y: number }>()
  private lookYaw = 0
  private lookZoom = 0
  private lastLookTap = 0
  /** set by a double tap on the look zone or X; Game consumes it and eases the camera back north */
  recentre = false
  /** camera yaw set by Game: the stick is camera-relative */
  camYaw = 0
  private base: HTMLDivElement
  private knob: HTMLDivElement

  constructor(root: HTMLElement) {
    this.zone = document.createElement('div')
    this.zone.className = 'stick-zone'
    this.base = document.createElement('div')
    this.base.className = 'stick-base'
    this.knob = document.createElement('div')
    this.knob.className = 'stick-knob'
    this.base.appendChild(this.knob)
    this.zone.appendChild(this.base)
    root.appendChild(this.zone)
    this.lookZone = document.createElement('div')
    this.lookZone.className = 'look-zone'
    root.appendChild(this.lookZone)
    this.lookZone.addEventListener('pointerdown', (e) => {
      if (!this.enabled) return
      this.lookZone.setPointerCapture(e.pointerId)
      this.lookPts.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (this.lookPts.size === 1) {
        if (e.timeStamp - this.lastLookTap < 300) this.recentre = true
        this.lastLookTap = e.timeStamp
      }
    })
    this.lookZone.addEventListener('pointermove', (e) => {
      const p = this.lookPts.get(e.pointerId)
      if (!p) return
      if (this.lookPts.size === 1) this.lookYaw -= (e.clientX - p.x) * 0.008
      else {
        const [a, b] = [...this.lookPts.values()]
        const before = Math.hypot(a.x - b.x, a.y - b.y)
        p.x = e.clientX
        p.y = e.clientY
        const [c, d] = [...this.lookPts.values()]
        this.lookZoom -= (Math.hypot(c.x - d.x, c.y - d.y) - before) * 0.004
        return
      }
      p.x = e.clientX
      p.y = e.clientY
    })
    const endLook = (e: PointerEvent) => this.lookPts.delete(e.pointerId)
    this.lookZone.addEventListener('pointerup', endLook)
    this.lookZone.addEventListener('pointercancel', endLook)
    this.lookZone.addEventListener('lostpointercapture', endLook)
    window.addEventListener('wheel', (e) => { if (this.enabled) this.lookZoom += e.deltaY * 0.0012 }, { passive: true })

    this.zone.addEventListener('pointerdown', this.onDown)
    this.zone.addEventListener('pointermove', this.onMove)
    this.zone.addEventListener('pointerup', this.onUp)
    this.zone.addEventListener('pointercancel', this.onUp)
    this.zone.addEventListener('lostpointercapture', this.onUp)

    window.addEventListener('keydown', (e) => {
      if (e.repeat) return
      this.keys.add(e.code)
      if (this.enabled && (e.code === 'Space' || e.code === 'KeyE' || e.code === 'Enter')) {
        // a focused HUD button would otherwise get Space as a click and reopen its panel
        if (e.code !== 'KeyE') e.preventDefault()
        ;(document.activeElement as HTMLElement | null)?.blur?.()
        this.trigger('action')
      }
      if (e.code === 'KeyQ') this.trigger('berry')
      if (e.code === 'KeyX' && this.enabled) this.recentre = true
    })
    window.addEventListener('keyup', (e) => this.keys.delete(e.code))
    window.addEventListener('blur', () => this.reset())
  }

  setLeftHanded(on: boolean): void {
    this.zone.classList.toggle('right', on)
    this.lookZone.classList.toggle('left', on)
  }

  /** camera input since the last call: yaw radians (drag / Z,C keys) and zoom delta (pinch / wheel) */
  consumeLook(dt: number): { yaw: number; zoom: number } {
    let yaw = this.lookYaw
    if (this.enabled) {
      if (this.keys.has('KeyZ')) yaw += dt * 2.2
      if (this.keys.has('KeyC')) yaw -= dt * 2.2
    }
    const out = { yaw, zoom: this.lookZoom }
    this.lookYaw = this.lookZoom = 0
    return out
  }

  /** Called by HUD buttons and keyboard. Consumed once by `consume`. */
  trigger(id: ButtonId): void {
    if (this.enabled) this.pressed.add(id)
  }

  /** True once per press. */
  consume(id: ButtonId): boolean {
    return this.pressed.delete(id)
  }

  /** Clear everything (app backgrounded, modal opened, respawn). */
  reset(): void {
    this.lookPts.clear()
    this.pressed.clear()
    this.keys.clear()
    this.stickId = null
    this.stickVec.x = this.stickVec.y = 0
    this.base.classList.remove('active')
    this.move.x = this.move.z = this.move.mag = 0
  }

  get running(): boolean {
    return this.move.mag >= RUN_THRESHOLD
  }

  /** Call once per frame before gameplay reads `move`. */
  update(): void {
    let x = 0
    let y = 0
    if (this.stickId !== null) {
      x = this.stickVec.x
      y = this.stickVec.y
    } else {
      const k = this.keys
      if (k.has('KeyA') || k.has('ArrowLeft')) x -= 1
      if (k.has('KeyD') || k.has('ArrowRight')) x += 1
      if (k.has('KeyW') || k.has('ArrowUp')) y -= 1
      if (k.has('KeyS') || k.has('ArrowDown')) y += 1
      const l = Math.hypot(x, y)
      // Shift = walk (quiet) on keyboard
      const scale = k.has('ShiftLeft') || k.has('ShiftRight') ? 0.5 : 1
      if (l > 0) {
        x = (x / l) * scale
        y = (y / l) * scale
      }
    }
    if (!this.enabled) x = y = 0
    let mag = Math.min(1, Math.hypot(x, y))
    if (mag < DEAD) {
      this.move.x = this.move.z = this.move.mag = 0
      return
    }
    // remap so dead zone edge = 0
    const m = (mag - DEAD) / (1 - DEAD)
    // stick is screen-relative: rotate by the camera yaw (0 = looking north)
    const c = Math.cos(this.camYaw), s = Math.sin(this.camYaw)
    this.move.x = ((x * c + y * s) / mag) * m
    this.move.z = ((-x * s + y * c) / mag) * m
    this.move.mag = m
  }

  private onDown = (e: PointerEvent) => {
    if (this.stickId !== null || !this.enabled) return
    e.preventDefault()
    this.stickId = e.pointerId
    this.zone.setPointerCapture(e.pointerId)
    this.origin.x = e.clientX
    this.origin.y = e.clientY
    this.stickVec.x = this.stickVec.y = 0
    this.base.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`
    this.knob.style.transform = 'translate(-50%, -50%)'
    this.base.classList.add('active')
  }

  private onMove = (e: PointerEvent) => {
    if (e.pointerId !== this.stickId) return
    e.preventDefault()
    let dx = e.clientX - this.origin.x
    let dy = e.clientY - this.origin.y
    const d = Math.hypot(dx, dy)
    if (d > STICK_TRAVEL) {
      // drag the origin along so the stick never "sticks" at the rim
      const over = d - STICK_TRAVEL
      this.origin.x += (dx / d) * over
      this.origin.y += (dy / d) * over
      dx = e.clientX - this.origin.x
      dy = e.clientY - this.origin.y
      this.base.style.transform = `translate(${this.origin.x}px, ${this.origin.y}px)`
    }
    this.stickVec.x = dx / STICK_TRAVEL
    this.stickVec.y = dy / STICK_TRAVEL
    this.knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`
  }

  private onUp = (e: PointerEvent) => {
    if (e.pointerId !== this.stickId) return
    this.stickId = null
    this.stickVec.x = this.stickVec.y = 0
    this.base.classList.remove('active')
  }
}

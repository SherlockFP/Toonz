// Boot + main loop + camera + lifecycle. Owns the Ctx. Gameplay lives in the modules it wires together.
import * as THREE from 'three'
import { Events, type GameEvents } from '../core/events'
import { Input, wrapYaw } from '../core/input'
import { Rng } from '../core/rng'
import type { OwnerId } from '../data/types'
import { RIVALS } from '../data/types'
import { createAudio } from '../audio/audio'
import { createGuardians } from '../entities/guardian'
import { createPlayer } from '../entities/player'
import { createRivals } from '../entities/rival'
import { createVillagers } from '../entities/villagers'
import { createDaily } from '../systems/daily'
import { createFinds } from '../systems/finds'
import { createStand } from '../systems/stand'
import { createTrials } from '../systems/trials'
import { createStatues } from '../world/statues'
import { createFx } from '../render/fx'
import { dayAt } from '../systems/day'
import { createEggSystem } from '../systems/eggs'
import { Home } from '../systems/home'
import { createUI } from '../ui/ui'
import { buildWorld } from '../world/world'
import { createYardView } from '../world/yardView'
import type { Ctx, Interaction, InteractionProvider, Keeper, System } from './context'
import { YARDS } from './layout'
import { SAVE_KEY, loadState, writeState } from './state'

const DPR_MAX = 1.5

export async function startGame(root: HTMLElement): Promise<void> {
  // ---------- renderer
  const lowEnd = (navigator.hardwareConcurrency ?? 4) <= 4 || /Android [4-8]/.test(navigator.userAgent)
  const renderer = new THREE.WebGLRenderer({ antialias: window.devicePixelRatio <= 1, powerPreference: 'high-performance', stencil: false })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, lowEnd ? 1.25 : DPR_MAX))
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.domElement.className = 'game-canvas'
  root.appendChild(renderer.domElement)

  const hud = document.createElement('div')
  hud.className = 'hud'
  root.appendChild(hud)

  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(50, 1, 0.5, 260)

  const events = new Events<GameEvents>()
  const input = new Input(hud)
  const state = loadState()
  const rng = new Rng((Date.now() & 0xffffffff) >>> 0)

  // ---------- keepers (records; models + brains are attached by player/rival modules)
  const makeKeeper = (id: OwnerId): Keeper => {
    const y = YARDS[id]
    const object = new THREE.Group()
    object.name = `keeper:${id}`
    scene.add(object)
    const k: Keeper = {
      id, pos: object.position, facing: 0, speed: 0, running: false, hidden: false,
      carrying: null, carryNest: null, seenThisRun: false, grace: 0, stunned: 0, object,
    }
    k.pos.set(y.rect.x, 0, y.rect.z - 2)
    return k
  }
  const player = makeKeeper('player')
  const keepers = [player, ...RIVALS.map(makeKeeper)]

  const providers = new Set<InteractionProvider>()
  let saveTimer = 0
  // another tab saved: stop writing here so this older state cannot overwrite it; reload when shown
  let staleTab = false
  const persist = (now?: number) => { if (!staleTab) writeState(state, now) }
  const ctx: Ctx = {
    renderer, scene, camera, hud, events, input, rng, state,
    time: 0,
    day: dayAt(0),
    keepers, player,
    access: (owner) => ({ projects: state.projects, rival: owner !== 'player' }),
    addInteraction: (p) => {
      providers.add(p)
      return () => providers.delete(p)
    },
    currentInteraction: null,
    save: () => {
      if (!saveTimer) saveTimer = window.setTimeout(() => { saveTimer = 0; persist() }, 1500)
    },
    modal: false,
    cam: null as unknown as Ctx['cam'], // assigned with the camera juice state below
    photo: { on: false, zoom: 1, yaw: 0 },
    quality: lowEnd || state.settings.lowQuality ? 'low' : 'high',
    fx: createFx(scene),
  }
  // the day continues across sessions: derive from total play time so the forecast is stable
  ctx.time = ((Date.now() - state.created) / 1000) % 100000

  // ---------- modules (order matters for update)
  const home = new Home(state, events, rng)
  home.clock = ctx.time
  const offline = home.applyOffline(Date.now())
  const world = buildWorld(ctx)
  const eggs = createEggSystem(ctx)
  const playerSys = createPlayer(ctx, eggs)
  const trials = createTrials(ctx, eggs)
  const rivals = createRivals(ctx, eggs)
  const guardians = createGuardians(ctx, eggs)
  const yard = createYardView(ctx, home)
  const audio = createAudio(ctx)
  const ui = createUI(ctx, home)
  const villagers = createVillagers(ctx)
  const daily = createDaily(ctx)
  const stand = createStand(ctx)
  const finds = createFinds(ctx)
  const statues = createStatues(ctx)
  events.on('project:funded', () => world.refreshGates())
  events.on('migrate', () => world.refreshGates())
  events.on('save', () => ctx.save())
  if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__nook = { ctx, home, eggs, guardians, world }

  const systems: System[] = [eggs, playerSys, trials, rivals, guardians, villagers, yard, world, daily, stand, finds, statues, ctx.fx, audio, ui]

  // ---------- camera follow (~42° pitch, player-orbitable yaw + zoom, lead in travel direction)
  const camOffset = new THREE.Vector3(0, 9.5, 10.5)
  const UP = new THREE.Vector3(0, 1, 0)
  let camYaw = 0
  let recentring = false
  let camZoom = 1
  const lead = new THREE.Vector3()
  const camTarget = new THREE.Vector3().copy(player.pos)
  const placeCamera = (dt: number, snap = false) => {
    const aspect = camera.aspect
    // portrait phones: pull back so the run ahead stays visible
    const pull = aspect < 1 ? 1.45 : aspect < 1.4 ? 1.15 : 1
    const want = new THREE.Vector3(Math.sin(player.facing) * -2.2 * Math.min(1, player.speed / 5), 0, -Math.cos(player.facing) * 2.6 * Math.min(1, player.speed / 5))
    lead.lerp(want, snap ? 1 : 1 - Math.exp(-dt * 2.5))
    // look ahead along the camera's forward so the keeper sits in the lower third
    const fwd = new THREE.Vector3(-Math.sin(camYaw), 0, -Math.cos(camYaw))
    const goal = new THREE.Vector3().copy(player.pos).add(lead).addScaledVector(fwd, 2)
    // near a guardian, frame both of you so its cone and '?' stay on screen
    let near: THREE.Vector3 | null = null
    let nd = 14
    for (const g of guardians.agents) {
      const d = g.pos.distanceTo(player.pos)
      if (d < nd) { nd = d; near = g.pos }
    }
    if (near) goal.lerp(near, 0.25 * (1 - nd / 14) + 0.05)
    camTarget.lerp(goal, snap ? 1 : 1 - Math.exp(-dt / 0.15))
    if (focusAt) camTarget.lerp(focusAt, focusW * (1 - Math.exp(-dt * 6)))
    camera.position.copy(camTarget).addScaledVector(camOffset.clone().applyAxisAngle(UP, camYaw), pull * camZoom * (1 - dollyNow))
    if (ctx.photo.on) {
      // photo mode: orbit around the keeper at a lower, closer angle (zoom 0.45..1.4, yaw in radians)
      const z = THREE.MathUtils.clamp(ctx.photo.zoom, 0.45, 1.4)
      const off = new THREE.Vector3(0, 4.5 * z + 1.2, 8 * z).applyAxisAngle(new THREE.Vector3(0, 1, 0), ctx.photo.yaw)
      camera.position.copy(player.pos).add(off)
      camera.lookAt(player.pos.x, 1, player.pos.z)
      return
    }
    if (shake > 0 && !state.settings.reduceMotion) {
      const a = shake * 0.35
      camera.position.x += (Math.random() - 0.5) * a
      camera.position.y += (Math.random() - 0.5) * a
    }
    camera.lookAt(camTarget.x + fwd.x * 1.5, camTarget.y + 0.6, camTarget.z + fwd.z * 1.5)
  }

  // ---------- juice: hit-stop + shake on a catch, a breath of slow-mo on a near miss
  let shake = 0
  let slowFor = 0
  let slowScale = 1
  const slow = (seconds: number, scale: number) => { slowFor = seconds; slowScale = scale }
  const calm = () => state.settings.reduceMotion
  let kick = 0
  let kickDecay = 1
  let fovHeld = 0
  let fovHeldWant = 0
  let dollyNow = 0
  let dollyWant = 0
  let focusAt: THREE.Vector3 | null = null
  let focusW = 0
  ctx.cam = {
    hitstop: (ms) => { if (!calm()) slow(ms / 1000, 0.05) },
    slowmo: (ms, scale) => { if (!calm()) slow(ms / 1000, scale) },
    shake: (a) => { if (!calm()) shake = Math.max(shake, a) },
    punch: (d, ms) => { if (!calm()) { kick = d; kickDecay = Math.max(0.05, ms / 1000) } },
    fovHold: (d) => { fovHeldWant = calm() ? 0 : d },
    dolly: (a) => { dollyWant = a },
    focus: (t, w = 0.5) => { focusAt = t; focusW = t ? w : 0 },
  }
  events.on('guardian:catch', (e) => { if (e.target === 'player') { ctx.cam.shake(1); ctx.cam.slowmo(220, 0.12) } })
  events.on('player:respawn', () => { recentring = true })
  events.on('player:nearMiss', () => ctx.cam.slowmo(450, 0.4))
  events.on('keeper:tag', (e) => { if (e.target === 'player' || e.by === 'player') ctx.cam.shake(0.5) })

  let baseFov = 50
  // ---------- resize (safe areas are handled in CSS; canvas is full-bleed)
  const resize = () => {
    const w = root.clientWidth
    const h = root.clientHeight
    renderer.setSize(w, h, false)
    camera.aspect = w / Math.max(1, h)
    baseFov = camera.aspect < 1 ? 62 : 50
    camera.fov = baseFov
    camera.updateProjectionMatrix()
  }
  window.addEventListener('resize', resize)
  resize()
  placeCamera(0, true)

  // ---------- lifecycle
  let paused = false
  const setPaused = (p: boolean) => {
    if (paused === p) return
    paused = p
    input.reset()
    events.emit('pause', { paused: p })
    if (p) persist()
    else {
      // backgrounded on a phone: credit the time away like a cold start would
      const r = home.applyOffline(Date.now())
      if (r.seconds >= 600) ui.welcomeBack(r)
    }
  }
  document.addEventListener('visibilitychange', () => {
    if (staleTab && !document.hidden) location.reload()
    else setPaused(document.hidden)
  })
  window.addEventListener('pagehide', () => persist())
  window.addEventListener('storage', (e) => {
    if (e.key !== SAVE_KEY) return
    staleTab = true
    if (!document.hidden) location.reload()
  })
  renderer.domElement.addEventListener('webglcontextlost', (e) => { e.preventDefault(); setPaused(true) })
  renderer.domElement.addEventListener('webglcontextrestored', () => setPaused(document.hidden))

  // ---------- adaptive resolution: if frames stay slow, step DPR down
  let slowTime = 0
  const adapt = (dt: number) => {
    if (dt > 0.022) slowTime += dt
    else slowTime = Math.max(0, slowTime - dt * 0.5)
    if (slowTime > 1.2) {
      slowTime = 0
      const pr = renderer.getPixelRatio()
      if (pr > 1) {
        renderer.setPixelRatio(Math.max(1, pr - 0.25))
        resize()
      } else if (ctx.quality === 'high') ctx.quality = 'low'
    }
  }

  // ---------- title, then go
  renderer.render(scene, camera)
  await ui.title()
  audio.unlock()
  // time spent on the title screen is not ticked: credit it like time away
  const idle = home.applyOffline(Date.now())
  offline.seconds += idle.seconds
  offline.coins += idle.coins
  offline.readyEggs = idle.readyEggs
  if (offline.seconds >= 600) ui.welcomeBack(offline)
  yard.welcome(offline.seconds)

  let last = performance.now()
  let autosave = 0
  const frame = () => {
    requestAnimationFrame(frame)
    const t = performance.now()
    const raw = (t - last) / 1000
    last = t
    if (paused) return
    let dt = Math.min(raw, 0.05)
    if (slowFor > 0) { slowFor -= dt; dt *= slowScale }
    shake = Math.max(0, shake - raw * 3)
    ctx.time += dt
    const prevPhase = ctx.day.phase
    ctx.day = dayAt(ctx.time)
    if (ctx.day.phase !== prevPhase) events.emit('day:phase', { phase: ctx.day.phase, next: ctx.day.next, secondsLeft: ctx.day.secondsLeft })

    input.enabled = !ctx.modal
    input.setLeftHanded(state.settings.leftHanded)
    if (!ctx.modal && !ctx.photo.on) {
      const look = input.consumeLook(raw)
      camYaw += look.yaw
      if (input.recentre) recentring = true
      if (look.yaw !== 0) recentring = false
      if (recentring) {
        camYaw = wrapYaw(camYaw) * Math.exp(-raw * 8)
        if (Math.abs(camYaw) < 0.002) { camYaw = 0; recentring = false }
      }
      camZoom = THREE.MathUtils.clamp(camZoom + look.zoom, 0.7, 1.4)
    } else input.consumeLook(raw)
    input.recentre = false
    input.camYaw = camYaw
    input.update()

    const now = Date.now()
    // income and hatching follow real time (capped), not the clamped/slowed game dt
    home.tick(Math.min(raw, 1), now)
    for (const s of systems) s.update(dt)

    // pick the Action target: nearest in range, then lowest priority value
    let best: Interaction | null = null
    if (!ctx.modal) {
      for (const p of providers) {
        const it = p(player)
        if (!it) continue
        if (!best || it.dist + it.priority * 0.25 < best.dist + best.priority * 0.25) best = it
      }
    }
    ctx.currentInteraction = best
    if (input.consume('action') && best) best.run()

    // camera juice: eased dolly/fov offsets, one-shot kicks decay
    dollyNow += (dollyWant - dollyNow) * (1 - Math.exp(-raw * 5))
    dollyWant = 0
    fovHeld += (fovHeldWant - fovHeld) * (1 - Math.exp(-raw * 4))
    fovHeldWant = 0
    kick *= Math.exp(-raw / kickDecay * 3)
    const fov = baseFov + fovHeld + kick
    if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix() }
    placeCamera(dt)
    renderer.render(scene, camera)
    adapt(raw)

    autosave += dt
    if (autosave > 10) {
      autosave = 0
      persist(now)
    }
  }
  requestAnimationFrame(frame)
}

// The shared runtime context every module receives. Owned by Game.ts.
import type * as THREE from 'three'
import type { Events, GameEvents } from '../core/events'
import type { Input } from '../core/input'
import type { Rng } from '../core/rng'
import type { DayPhase, EggData, OwnerId } from '../data/types'
import type { Access } from './layout'
import type { GameState } from './state'

/** A keeper is anyone who runs for eggs: the player or a rival bot. Movement code owns `pos`. */
export interface Keeper {
  id: OwnerId
  pos: THREE.Vector3
  /** yaw in radians, 0 = facing north (-z) */
  facing: number
  /** current planar speed, m/s */
  speed: number
  running: boolean
  /** in tall cover and walking */
  hidden: boolean
  carrying: EggData | null
  /** nest the carried egg came from (to roll it back) */
  carryNest: string | null
  /** spotted by a guardian since grabbing the current egg */
  seenThisRun: boolean
  /** seconds of tag immunity left */
  grace: number
  /** seconds unable to act (bonked / tagged) */
  stunned: number
  /** set while a guardian is distracted / not interested */
  object: THREE.Object3D
}

/** Something the Action button can do right now (grab, tag, pat, hatch, open board...). */
export interface Interaction {
  label: string
  /** lower wins when two are in range at the same distance band */
  priority: number
  /** distance from the player, metres */
  dist: number
  run(): void
}
export type InteractionProvider = (player: Keeper) => Interaction | null

export interface Ctx {
  renderer: THREE.WebGLRenderer
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  /** DOM root for HUD/overlays (above the canvas) */
  hud: HTMLElement
  events: Events<GameEvents>
  input: Input
  rng: Rng
  state: GameState
  /** game seconds since boot (stops while paused) */
  time: number
  /** day cycle */
  day: { phase: DayPhase; t: number; secondsLeft: number; next: DayPhase }
  /** player first, then rivals */
  keepers: Keeper[]
  player: Keeper
  /** what the player can access (projects) */
  access(owner: OwnerId): Access
  /** register an Action-button provider; returns unregister */
  addInteraction(p: InteractionProvider): () => void
  /** the interaction the Action button will run (computed each frame by Game) */
  currentInteraction: Interaction | null
  /** request a debounced save */
  save(): void
  /** true while a modal panel is open (gameplay input disabled, world keeps running) */
  modal: boolean
  /** quality tier chosen at boot / by the frame probe */
  quality: 'low' | 'high'
  /** photo mode: UI sets this; the camera then frames the player closer and lower, and the HUD hides itself */
  photo: { on: boolean; zoom: number; yaw: number }
  /** particle bursts (src/render/fx.ts) */
  fx: Fx
}

export type FxKind = 'dust' | 'hearts' | 'coins' | 'sparkle' | 'feathers' | 'splash' | 'confetti' | 'zzz' | 'leaves' | 'stars'
export interface Fx {
  burst(kind: FxKind, pos: THREE.Vector3, count?: number): void
  update(dt: number): void
}

/** Optional per-frame module. */
export interface System {
  update(dt: number): void
}

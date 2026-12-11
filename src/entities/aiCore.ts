// Pure helpers shared by guardian + rival AI (unit tested in tests/ai.test.ts) and a tiny registry.
import type { BiomeId, DayPhase, GuardianDef } from '../data/types'

export interface P2 { x: number; z: number }

const TAU = Math.PI * 2

/** Facing convention (same as the player): yaw 0 = north (-z), forward = (-sin, -cos). */
export const forward = (yaw: number): P2 => ({ x: -Math.sin(yaw), z: -Math.cos(yaw) })
export const yawOf = (dx: number, dz: number): number => Math.atan2(-dx, -dz)

/** Signed shortest rotation from a to b, in (-PI, PI]. */
export function angleDiff(a: number, b: number): number {
  let d = (b - a) % TAU
  if (d > Math.PI) d -= TAU
  else if (d <= -Math.PI) d += TAU
  return d
}

export function turnToward(cur: number, want: number, maxStep: number): number {
  const d = angleDiff(cur, want)
  return Math.abs(d) <= maxStep ? want : cur + Math.sign(d) * maxStep
}

/** Is `to` inside the view cone (range + half angle) of an observer at `from` facing `yaw`? */
export function inCone(from: P2, yaw: number, to: P2, range: number, angleDeg: number): boolean {
  const dx = to.x - from.x
  const dz = to.z - from.z
  const d = Math.hypot(dx, dz)
  if (d > range) return false
  if (d < 0.01) return true
  return Math.abs(angleDiff(yaw, yawOf(dx, dz))) <= (angleDeg * Math.PI) / 360
}

/** Hidden keepers (walking in tall cover) are only seen from very close. Line of sight is checked by the caller. */
export const HIDDEN_SEE_RANGE = 2.5
export function visibleGeom(from: P2, yaw: number, to: P2, range: number, angleDeg: number, hidden: boolean): boolean {
  const r = hidden ? Math.min(range, HIDDEN_SEE_RANGE) : range
  return inCone(from, yaw, to, r, angleDeg)
}

/** Hushwing sees further at night and squints by day. */
export function effectiveRange(def: GuardianDef, phase: DayPhase): number {
  if (def.trait !== 'nocturnal') return def.viewRange
  return phase === 'night' || phase === 'dusk' ? def.viewRange * 1.2 : def.viewRange * 0.8
}

/** Notice meter fill per second (1 = a full meter). Faster when running or close, quieter when walking; Quiet Paws slows it. */
export function noticeRate(noticeSeconds: number, paws: number, running: boolean, dist: number, range: number, walking = false): number {
  const base = 1 / (noticeSeconds * (1 + 0.12 * paws))
  const near = 1 + 0.8 * (1 - Math.min(1, dist / Math.max(range, 0.01)))
  return base * near * (running ? 1.5 : walking ? 0.7 : 1)
}

/** Heist middle: a grab under a guardian's nose (within r metres, or while it is already watching the grabber) startles it
 *  for s seconds (no catching) before the chase, so a close grab becomes a chase instead of a bonk (tuned in tests/balance.test.ts). */
export const STARTLE = { s: 1.2, r: 3.5 }
/** slower runners get a shorter startle, else a close grab would be safer than a far one */
export const startleSeconds = (def: Pick<GuardianDef, 'speed'>): number => (def.speed < 9 ? 0.75 : STARTLE.s)
/** Does a grab startle the nest's guardian? dGrab: guardian to grabber, dNest: grabber to nest, watching: it was noticing / shooing the grabber. */
export function startles(state: string, watching: boolean, dGrab: number, dNest: number): boolean {
  // a napping guardian sleeps through a quiet grab: sneaking up on a nap is the reward for patience
  if (dNest > STARTLE.r || state === 'chase' || state === 'distracted' || state === 'startled' || (state === 'nap' && !watching)) return false
  return watching || dGrab <= STARTLE.r
}

export const NOTICE_DRAIN = 0.6
export function stepNotice(n: number, dt: number, visible: boolean, rate: number): number {
  return visible ? Math.min(1, n + rate * dt) : Math.max(0, n - NOTICE_DRAIN * dt)
}

/** Multipliers on napEvery / napSeconds by trait and time of day. */
export function napScale(def: GuardianDef, phase: DayPhase): { every: number; len: number } {
  if (def.trait === 'drowsy') return { every: 1, len: 1.5 }
  if (def.trait === 'nocturnal') {
    return phase === 'dusk' || phase === 'night' ? { every: 3, len: 0.4 } : { every: 0.45, len: 1.6 }
  }
  return { every: 1, len: 1 }
}

/** Minimal view of a guardian that rivals read (to sneak past it). */
export interface GuardianView { state: string; pos: { x: number; z: number }; facing: number; target: string | null }
const registry = new Map<BiomeId, GuardianView>()
export const registerGuardian = (b: BiomeId, g: GuardianView): void => { registry.set(b, g) }
export const guardianOf = (b: BiomeId): GuardianView | undefined => registry.get(b)

// Numbers for the yard's memory moments: how big a hatchling is, where bonded creatures gather, and the hidden egg's knocks.
import { bondLevel } from '../data/economy'
import type { EggData } from '../data/types'
import { insideYard, segDist, YARDS } from '../game/layout'

const DAY_MS = 86_400_000

/** hatchlings start small and grow in two steps: bond level 1 and 3, or 1 and 3 real days together, whichever comes first */
export const GROW_SCALE = [0.75, 0.875, 1] as const

export function growStage(bond: number, bornAt: number, now: number): 0 | 1 | 2 {
  const lvl = bondLevel(bond)
  const days = (now - bornAt) / DAY_MS
  return lvl >= 3 || days >= 3 ? 2 : lvl >= 1 || days >= 1 ? 1 : 0
}

/** an egg that hid on its way home knocks twice before it cracks: knock times from the ceremony start and the lead-in they add, seconds */
export const KNOCKS = [0.2, 0.6] as const
export const KNOCK_LEAD = 1.05
export const knockLead = (egg: EggData | null | undefined): number => (egg?.origin?.hid ? KNOCK_LEAD : 0)

/** i-th of n spots on an arc around the yard side of the mat (+z): the gathering at the gate, waiting for an egg */
export function gateSpot(mat: { x: number; z: number; r: number }, i: number, n: number): { x: number; z: number } {
  const a = 0.5 + (Math.PI - 1) * (n > 1 ? i / (n - 1) : 0.5)
  const r = mat.r + 1
  return { x: mat.x + Math.cos(a) * r, z: mat.z + Math.sin(a) * r }
}

/** the yard or the path up to its mat: the mat sits north of the yard rect, so a carrier banks before they are 'inside' */
export function onHomeGround(x: number, z: number): boolean {
  const e = YARDS.player.entrance
  return insideYard('player', x, z) || segDist(x, z, e.a.x, e.a.z, e.b.x, e.b.z) <= e.r
}

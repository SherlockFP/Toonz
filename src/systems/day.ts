import { BASE } from '../data/economy'
import type { DayPhase } from '../data/types'

export interface DayInfo { phase: DayPhase; t: number; secondsLeft: number; next: DayPhase }

/** Phase order and share of the day (sums to 1). */
export const DAY_PHASES: readonly { phase: DayPhase; share: number }[] = [
  { phase: 'dawn', share: 0.12 },
  { phase: 'day', share: 0.38 },
  { phase: 'shower', share: 0.14 },
  { phase: 'dusk', share: 0.14 },
  { phase: 'night', share: 0.22 },
]

function locate(seconds: number): { i: number; t: number; secondsLeft: number } {
  const len = BASE.dayLengthSeconds
  const s = Number.isFinite(seconds) ? seconds : 0
  const t = (((s % len) + len) % len) / len
  let start = 0
  for (let i = 0; i < DAY_PHASES.length; i++) {
    const end = i === DAY_PHASES.length - 1 ? 1 : start + DAY_PHASES[i].share
    if (t < end) return { i, t, secondsLeft: (end - t) * len }
    start = end
  }
  return { i: DAY_PHASES.length - 1, t, secondsLeft: 0 }
}

/** Pure: day cycle at a given game time (seconds). The game starts at dawn. */
export function dayAt(seconds: number): DayInfo {
  const { i, t, secondsLeft } = locate(seconds)
  return { phase: DAY_PHASES[i].phase, t, secondsLeft, next: DAY_PHASES[(i + 1) % DAY_PHASES.length].phase }
}

/** The next `count` phases after the current one, with seconds until each starts. */
export function forecast(seconds: number, count: number): { phase: DayPhase; in: number }[] {
  const { i, secondsLeft } = locate(seconds)
  const out: { phase: DayPhase; in: number }[] = []
  let wait = secondsLeft
  for (let k = 1; k <= count; k++) {
    const idx = (i + k) % DAY_PHASES.length
    out.push({ phase: DAY_PHASES[idx].phase, in: wait })
    wait += DAY_PHASES[idx].share * BASE.dayLengthSeconds
  }
  return out
}

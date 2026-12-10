// STUB — owned by the "home logic" agent. Keep the exported signature.
import type { DayPhase } from '../data/types'

export interface DayInfo { phase: DayPhase; t: number; secondsLeft: number; next: DayPhase }
/** Pure: day cycle at a given game time (seconds). */
export function dayAt(_seconds: number): DayInfo {
  return { phase: 'day', t: 0.3, secondsLeft: 60, next: 'shower' }
}

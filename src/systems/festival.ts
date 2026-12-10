// Lantern Night: every third in-game night the village throws a small festival. Pure check plus an on/off emitter.
import { BASE } from '../data/economy'
import type { Ctx } from '../game/context'
import { dayAt } from './day'

export const FESTIVAL_EVERY = 3
export const FESTIVAL_STARRY_MULT = 2
export const FESTIVAL_REFILL_MULT = 1.3

/** Nights are counted from 0 at the first dawn; the third night (index 2), sixth, ninth... are festival nights. */
export function isFestivalNight(time: number): boolean {
  if (!Number.isFinite(time) || time < 0) return false
  const night = Math.floor(time / BASE.dayLengthSeconds)
  return night % FESTIVAL_EVERY === FESTIVAL_EVERY - 1 && dayAt(time).phase === 'night'
}

export interface Festival {
  readonly on: boolean
  update(): void
}

/** Emits 'festival' {on} once when the festival begins and once when it ends. */
export function createFestival(ctx: Ctx): Festival {
  let on = false
  return {
    get on() { return on },
    update() {
      const now = isFestivalNight(ctx.time)
      if (now === on) return
      on = now
      ctx.events.emit('festival', { on })
    },
  }
}

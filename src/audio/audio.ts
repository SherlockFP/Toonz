// STUB — owned by the "audio & juice" agent. Keep the exported signature.
import type { Ctx, System } from '../game/context'

export interface Audio extends System {
  /** call from a user gesture (Play button) to unlock WebAudio on iOS */
  unlock(): void
}
export function createAudio(_ctx: Ctx): Audio {
  return { update() {}, unlock() {} }
}

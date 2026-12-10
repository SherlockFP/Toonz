// STUB — owned by the "UI" agent. Keep the exported signature.
import type { Ctx, System } from '../game/context'
import type { Home, OfflineReport } from '../systems/home'

export interface UI extends System {
  /** show the title screen; resolves when the player taps Play (first user gesture: unlock audio there) */
  title(): Promise<void>
  welcomeBack(r: OfflineReport): void
}
export function createUI(ctx: Ctx, _home: Home): UI {
  return { update() {}, title: async () => { void ctx }, welcomeBack() {} }
}

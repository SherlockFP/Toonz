// STUB — owned by the "run gameplay" agent. Keep the exported signature.
import type { Ctx, System } from '../game/context'
import type { EggSystem } from '../systems/eggs'

export function createPlayer(_ctx: Ctx, _eggs: EggSystem): System {
  return { update() {} }
}

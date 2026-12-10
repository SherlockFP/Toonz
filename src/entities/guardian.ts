// STUB — owned by the "AI" agent. Keep the exported signatures.
import type * as THREE from 'three'
import type { GuardianDef, OwnerId } from '../data/types'
import type { Ctx, System } from '../game/context'
import type { EggSystem } from '../systems/eggs'

export type GuardianState = 'nap' | 'patrol' | 'notice' | 'chase' | 'search' | 'return' | 'distracted' | 'shoo'
export interface GuardianAgent { def: GuardianDef; pos: THREE.Vector3; state: GuardianState; notice: number; target: OwnerId | null }
export interface Guardians extends System { agents: GuardianAgent[] }
export function createGuardians(_ctx: Ctx, _eggs: EggSystem): Guardians {
  return { agents: [], update() {} }
}

// STUB — owned by the "run gameplay" agent. Keep the exported signatures.
import type * as THREE from 'three'
import type { BiomeId, EggData } from '../data/types'
import type { Ctx, Keeper, System } from '../game/context'

export interface NestInfo { id: string; biome: BiomeId; pos: THREE.Vector3; eggs: EggData[] }
export interface LooseEgg { egg: EggData; nestId: string; pos: THREE.Vector3; age: number }
export interface EggSystem extends System {
  nests: NestInfo[]
  loose: LooseEgg[]
  /** pick up an egg from a nest or the ground (by egg id). false if gone / out of range */
  grab(k: Keeper, eggId: string): boolean
  /** tagged: egg pops loose at the keeper's feet. caught: egg rolls straight back to its nest */
  drop(k: Keeper, reason: 'tagged' | 'caught'): void
  /** nearest grabbable egg within range of pos */
  nearest(pos: THREE.Vector3, range: number): { egg: EggData; dist: number } | null
}
export function createEggSystem(_ctx: Ctx): EggSystem {
  return { nests: [], loose: [], grab: () => false, drop() {}, nearest: () => null, update() {} }
}

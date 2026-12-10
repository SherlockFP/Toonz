// STUB — owned by the "characters & fx" agent. Keep the exported signatures.
import * as THREE from 'three'
import type { CreatureLook, MutationId } from '../data/types'

export type Mood = 'idle' | 'happy' | 'alert' | 'sleep' | 'chase' | 'search' | 'confused' | 'eat'
export interface CreatureRig {
  root: THREE.Group
  /** speed = planar m/s (drives gait), call every frame */
  update(dt: number, speed: number): void
  setMood(m: Mood): void
  /** one-shot idle flourish matching CreatureDef.idle */
  flourish(kind: string): void
}
export function buildCreature(look: CreatureLook, _opts: { mutation?: MutationId; outline?: boolean; seed?: number } = {}): CreatureRig {
  const root = new THREE.Group()
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.5 * look.size), new THREE.MeshToonMaterial({ color: look.colors.main }))
  m.position.y = 0.5 * look.size
  root.add(m)
  return { root, update() {}, setMood() {}, flourish() {} }
}

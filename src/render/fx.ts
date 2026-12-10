// STUB — owned by the "characters & fx" agent. Keep the exported signature.
import type * as THREE from 'three'
import type { Fx, FxKind } from '../game/context'

export function createFx(_scene: THREE.Scene): Fx {
  return { burst(_k: FxKind, _p: THREE.Vector3, _n?: number) {}, update() {} }
}

// STUB — owned by the "world" agent. Keep the exported signature.
import * as THREE from 'three'
import type { Ctx } from '../game/context'

export interface WorldView {
  update(dt: number): void
  /** re-check project gates (biome gates / hedge) after a project is funded */
  refreshGates(): void
}
export function buildWorld(ctx: Ctx): WorldView {
  ctx.scene.add(new THREE.HemisphereLight('#bfe9ff', '#6fd65a', 2))
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshToonMaterial({ color: '#6fd65a' }))
  ground.rotation.x = -Math.PI / 2
  ctx.scene.add(ground)
  return { update() {}, refreshGates() {} }
}

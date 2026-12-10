// STUB — owned by the "characters & fx" agent. Keep the exported signature.
import * as THREE from 'three'
import type { EggData } from '../data/types'

/** Egg mesh ~0.55 m tall at scale 1, origin at its base. Shell pattern/colours from the creature def, glow by mutation. */
export function buildEgg(_egg: EggData, scale = 1): THREE.Group {
  const g = new THREE.Group()
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.22 * scale), new THREE.MeshToonMaterial({ color: '#fff6e0' }))
  m.scale.y = 1.3
  m.position.y = 0.28 * scale
  g.add(m)
  return g
}

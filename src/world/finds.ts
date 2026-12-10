// Pocket finds, world side: one InstancedMesh of faint glints (a single draw call) over every find that can be picked up now.
import * as THREE from 'three'

const MAX = 32
const _m = new THREE.Matrix4()
const _q = new THREE.Quaternion()
const _p = new THREE.Vector3()
const _s = new THREE.Vector3()
const _y = new THREE.Vector3(0, 1, 0)

export interface Glint { x: number; z: number; /** 0..1, how close the player is */ near: number }

export function buildGlints(scene: THREE.Scene) {
  const mesh = new THREE.InstancedMesh(
    new THREE.OctahedronGeometry(0.28, 0).scale(1, 1.8, 1),
    new THREE.MeshBasicMaterial({ color: '#ffd84a', transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }),
    MAX,
  )
  mesh.name = 'finds'
  mesh.frustumCulled = false
  mesh.renderOrder = 5
  mesh.count = 0
  scene.add(mesh)
  return {
    set(list: readonly Glint[], t: number) {
      mesh.count = Math.min(MAX, list.length)
      for (let i = 0; i < mesh.count; i++) {
        const g = list[i]
        // a short bright pop every few seconds so a find catches the eye from across a field
        const pop = Math.pow(Math.max(0, Math.sin(t * 1.3 + i * 2.1)), 12) * 0.9
        const k = (0.75 + 0.25 * Math.sin(t * 3 + i * 1.7) + pop) * (1 + g.near * 0.9)
        _q.setFromAxisAngle(_y, t * 1.4 + i)
        _p.set(g.x, 0.7 + Math.sin(t * 2 + i) * 0.08, g.z)
        _s.setScalar(k)
        mesh.setMatrixAt(i, _m.compose(_p, _q, _s))
      }
      mesh.instanceMatrix.needsUpdate = true
    },
  }
}

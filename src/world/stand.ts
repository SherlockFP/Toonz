// Egg Stand prop: a small striped market stall on the plaza, east of the village board (away from the daily basket and the bench).
import * as THREE from 'three'
import { BOARD, PLAZA } from '../game/layout'
import { merge, part } from './gfx'

export const STAND_AT = { x: BOARD.x + 3.2, z: BOARD.z + 2.2 }
/** faces the plaza centre (local +z is the front) */
export const STAND_RY = Math.atan2(PLAZA.x - STAND_AT.x, PLAZA.z - STAND_AT.z)
/** where the eggs on offer sit, in the stall's local space */
export const STAND_EGG_SPOTS: [number, number, number][] = [[-0.42, 1.02, 0.12], [0.42, 1.02, 0.12]]

export function standGeo(): THREE.BufferGeometry {
  const ps: THREE.BufferGeometry[] = []
  ps.push(part(new THREE.BoxGeometry(2.0, 0.9, 0.8), '#c98a52', { p: [0, 0.45, 0], wob: 0.02, top: '#e0a870', y0: 0.3, y1: 0.9 })) // counter
  ps.push(part(new THREE.BoxGeometry(2.1, 0.08, 0.9), '#7a4a3a', { p: [0, 0.92, 0] }))
  ps.push(part(new THREE.BoxGeometry(1.9, 0.05, 0.7), '#fff6d0', { p: [0, 0.97, 0.02] })) // cloth
  for (const sx of [-0.95, 0.95]) ps.push(part(new THREE.BoxGeometry(0.12, 2.3, 0.12), '#8a5a3a', { p: [sx, 1.15, -0.32], wob: 0.02 }))
  for (let i = 0; i < 5; i++) {
    const x = -0.92 + i * 0.46
    ps.push(part(new THREE.BoxGeometry(0.46, 0.08, 1.2), i % 2 ? '#fff3e0' : '#e8433a', { p: [x, 2.35, 0.1], r: [0.32, 0, 0] })) // awning
  }
  ps.push(part(new THREE.BoxGeometry(0.9, 0.36, 0.05), '#fff0a0', { p: [0, 0.55, 0.43], r: [0.06, 0, 0] })) // sign board
  ps.push(part(new THREE.SphereGeometry(0.1, 6, 5), '#f6e2b8', { p: [0, 0.56, 0.47], s: [1, 1.3, 0.5] })) // an egg drawn on the sign
  for (const sx of [-0.42, 0.42]) ps.push(part(new THREE.CylinderGeometry(0.24, 0.18, 0.08, 8), '#b9803f', { p: [sx, 1.0, 0.12] })) // nests
  return merge(ps)
}

/** one egg on the counter (instanced: count = stock) */
export function standEggGeo(): THREE.BufferGeometry {
  return merge([part(new THREE.SphereGeometry(0.17, 8, 6), '#fff3e0', { s: [1, 1.3, 1], p: [0, 0.2, 0], top: '#ffd0a0', y0: 0, y1: 0.42 })])
}

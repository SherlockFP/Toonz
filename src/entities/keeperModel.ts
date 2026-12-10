// STUB — owned by the "characters & fx" agent. Keep the exported signatures.
import * as THREE from 'three'
import type { OwnerId } from '../data/types'

export interface KeeperStyle { skin: string; hair: string; hat: string; hatKind: 'beanie' | 'straw' | 'cap' | 'bow'; shirt: string; pants: string; scarf?: string }
export const KEEPER_STYLES: Record<OwnerId, KeeperStyle> = {
  player: { skin: '#ffd2b0', hair: '#6b3b1f', hat: '#ffc928', hatKind: 'beanie', shirt: '#ffffff', pants: '#8e44ec' },
  tansy: { skin: '#f6c49a', hair: '#ff8a3d', hat: '#ff4d6d', hatKind: 'bow', shirt: '#3fd0c9', pants: '#2d6cdf', scarf: '#ff4d6d' },
  bram: { skin: '#c98b5e', hair: '#2d1b12', hat: '#3d8bff', hatKind: 'cap', shirt: '#ffd23f', pants: '#6b4f3a' },
  nell: { skin: '#ffe0c7', hair: '#f5f0e1', hat: '#7ed957', hatKind: 'straw', shirt: '#e0359b', pants: '#4a3b8f' },
}
export interface KeeperAnimState { speed: number; running: boolean; carrying: boolean; stunned: boolean; hidden: boolean }
export interface KeeperRig {
  root: THREE.Group
  update(dt: number, s: KeeperAnimState): void
  /** parent an egg mesh above the head (null clears) */
  setCarried(egg: THREE.Object3D | null): void
  emote(kind: 'happy' | 'shock' | 'whistle' | 'wave' | 'dizzy'): void
}
export function buildKeeper(style: KeeperStyle): KeeperRig {
  const root = new THREE.Group()
  const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.35, 0.6), new THREE.MeshToonMaterial({ color: style.shirt }))
  m.position.y = 0.7
  root.add(m)
  return { root, update() {}, setCarried() {}, emote() {} }
}

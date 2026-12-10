// Yard decorations: 13 cosmetic lawn items, how each one unlocks, and pure state edits (buy / place / remove). No income.
import type { BiomeId, ProjectId } from '../data/types'
import type { GameState } from '../game/state'
import { biomeComplete } from './finds'

export type Unlock =
  | { kind: 'stamp'; id: string }
  /** every pocket find of the biome */
  | { kind: 'finds'; biome: BiomeId }
  | { kind: 'dares'; n: number }
  | { kind: 'milestone'; id: string }
  | { kind: 'project'; id: ProjectId }
  | { kind: 'price'; coins: number }

export interface DecorDef { id: string; unlock: Unlock }

const stamp = (id: string): Unlock => ({ kind: 'stamp', id })

export const decorDefs: DecorDef[] = [
  { id: 'flowerBed', unlock: stamp('allMeadow') },
  { id: 'miniPond', unlock: stamp('allMarsh') },
  { id: 'toadstoolStool', unlock: stamp('allWoods') },
  { id: 'rockGarden', unlock: stamp('allBluffs') },
  { id: 'windchime', unlock: { kind: 'finds', biome: 'meadow' } },
  { id: 'birdBath', unlock: { kind: 'finds', biome: 'marsh' } },
  { id: 'lanternPost', unlock: { kind: 'finds', biome: 'woods' } },
  { id: 'cairn', unlock: { kind: 'finds', biome: 'bluffs' } },
  { id: 'scarecrow', unlock: { kind: 'dares', n: 1 } },
  { id: 'banner', unlock: { kind: 'milestone', id: 'clean5' } },
  { id: 'porchSwing', unlock: { kind: 'project', id: 'porchSwing' } },
  { id: 'rug', unlock: { kind: 'price', coins: 90 } },
  { id: 'paintedSign', unlock: { kind: 'price', coins: 140 } },
]

export const DECOR_BY_ID: Record<string, DecorDef> = Object.fromEntries(decorDefs.map((d) => [d.id, d]))

/** Lawn spots in the south half of the player yard, clear of pens, incubators, the porch strip and the stepping-stone lane. */
export const DECOR_SLOTS: readonly { x: number; z: number }[] = [
  { x: 8.3, z: 24.8 }, { x: 8.3, z: 28.0 }, { x: 8.3, z: 31.2 }, { x: 7.4, z: 34.7 },
  { x: 4.6, z: 34.8 }, { x: 2.0, z: 34.8 }, { x: -2.0, z: 34.8 }, { x: -4.2, z: 34.8 },
]

export const priceOf = (id: string): number | null => {
  const u = DECOR_BY_ID[id]?.unlock
  return u?.kind === 'price' ? u.coins : null
}

/** true when the item's non-price condition is met right now */
export function unlockMet(s: GameState, d: DecorDef): boolean {
  const u = d.unlock
  switch (u.kind) {
    case 'stamp': return s.stamps.includes(u.id)
    case 'finds': return biomeComplete(s, u.biome)
    case 'dares': return Object.values(s.rivals).reduce((a, r) => a + r.daresWon, 0) >= u.n
    case 'milestone': return s.milestones.includes(u.id)
    case 'project': return s.projects.includes(u.id)
    case 'price': return false
  }
}

/** add every newly unlocked item to decor.owned; returns the new ids */
export function syncDecor(s: GameState): string[] {
  // old saves carry 'finds:<biome>' unlock markers in owned; they are not items
  s.decor.owned = s.decor.owned.filter((id) => DECOR_BY_ID[id])
  const added: string[] = []
  for (const d of decorDefs) {
    if (s.decor.owned.includes(d.id) || !unlockMet(s, d)) continue
    s.decor.owned.push(d.id)
    added.push(d.id)
  }
  return added
}

export function buyDecor(s: GameState, id: string): boolean {
  const price = priceOf(id)
  if (price === null || s.decor.owned.includes(id) || s.coins < price) return false
  s.coins -= price
  s.decor.owned.push(id)
  return true
}

/** put an owned item on a slot; an item lives in one slot at a time and a slot holds one item */
export function placeDecor(s: GameState, item: string, slot: number, rot = 0): boolean {
  if (!DECOR_BY_ID[item] || !s.decor.owned.includes(item) || !Number.isInteger(slot) || slot < 0 || slot >= DECOR_SLOTS.length) return false
  s.decor.placed = s.decor.placed.filter((p) => p.item !== item && p.slot !== slot)
  s.decor.placed.push({ item, slot, rot })
  return true
}

export function removeDecor(s: GameState, slot: number): boolean {
  const n = s.decor.placed.length
  s.decor.placed = s.decor.placed.filter((p) => p.slot !== slot)
  return s.decor.placed.length < n
}

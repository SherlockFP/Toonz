// Book (collection) helpers. Pure reads over GameState.book, keys are `${defId}:${mutation}`.
import { CREATURES } from '../data/creatures'
import { RIVAL_INFO, SYS } from '../data/text'
import { MUTATIONS } from '../data/types'
import type { AlbumEntry, CreatureInstance, MutationId, Origin } from '../data/types'
import type { GameState } from '../game/state'

export interface BookEntry { defId: string; counts: Record<MutationId, number>; total: number }
/** every variant a row shows; prism is a flex, so 'all variants' checks use MUTATIONS (no prism) instead */
export const BOOK_MUTATIONS: readonly MutationId[] = [...MUTATIONS, 'prism']

export function bookEntries(state: GameState): BookEntry[] {
  return CREATURES.map((c) => {
    const counts = {} as Record<MutationId, number>
    let total = 0
    for (const m of BOOK_MUTATIONS) {
      counts[m] = state.book[`${c.id}:${m}`] ?? 0
      total += counts[m]
    }
    return { defId: c.id, counts, total }
  })
}

export function bookSummary(state: GameState): { found: number; species: number; variants: number } {
  const entries = bookEntries(state)
  return {
    found: entries.filter((e) => e.total > 0).length,
    species: CREATURES.length,
    variants: Object.values(state.book).filter((n) => n > 0).length,
  }
}

// ---------- memory: where a creature came from, its own habit, the goodbye album

/** stable 32-bit hash (FNV-1a): a creature's trait and lines never change between sessions */
export function seedOf(s: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193)
  return h >>> 0
}

/** trait slot 0..3 rolled from the uid seed (Home.hatch stores it) */
export const traitIndex = (uid: string): number => seedOf(uid) % 4

/** the creature's own small habit; creatures from before traits fall back to their uid roll */
export function traitLine(c: Pick<CreatureInstance, 'uid' | 'defId' | 'trait'>): string {
  return SYS.memory.traits[c.defId]?.[c.trait ?? traitIndex(c.uid)] ?? ''
}

/** one line about the run that brought it home; uid picks the variant so it reads the same every time */
export function originLine(o: Origin, creatureName: string, guardianName: string, uid = ''): string {
  const M = SYS.memory
  const kind = o.tagged ? 'tagged' : o.clean ? (o.hid ? 'hidden' : 'clean') : o.chased ? (o.berry ? 'chasedBerry' : 'chased') : o.berry ? 'berry' : 'seen'
  const pool = M.origin[kind]
  return pool[seedOf(`origin:${uid}`) % pool.length]({
    c: creatureName, g: guardianName, r: o.tagged ? RIVAL_INFO[o.tagged].name : '', day: o.day + 1, when: M.when[o.phase], where: M.where[o.biome],
  })
}

/** creatures you said goodbye to, newest first */
export const albumEntries = (state: GameState): AlbumEntry[] => state.album

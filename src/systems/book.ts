// Book (collection) helpers. Pure reads over GameState.book, keys are `${defId}:${mutation}`.
import { CREATURES } from '../data/creatures'
import { MUTATIONS } from '../data/types'
import type { MutationId } from '../data/types'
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

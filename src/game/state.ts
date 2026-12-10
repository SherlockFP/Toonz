// Persistent game state: plain JSON, versioned, saved to localStorage (debounced by Game).
import type { CreatureInstance, EggData, HatKind, ProjectId, RequestState, RivalId, UpgradeId } from '../data/types'

export const SAVE_KEY = 'nookhatch.save'
export const SAVE_VERSION = 1

export interface IncubatorSlot {
  egg: EggData | null
  /** epoch ms when the egg was set; ready when elapsed >= hatchMs */
  startedAt: number
  hatchMs: number
}

export interface RivalState {
  /** how many eggs they banked (drives their yard size + dialogue) */
  banked: number
  /** dares won by the player against this rival */
  daresWon: number
  /** story beat index 0..5 */
  beat: number
}

export interface GameState {
  v: number
  coins: number
  totalEarned: number
  berries: number
  upgrades: Record<UpgradeId, number>
  projects: ProjectId[]
  /** banked eggs waiting for a free incubator (always safe) */
  basket: EggData[]
  incubators: IncubatorSlot[]
  /** creatures in pens (length <= pen capacity) */
  pens: CreatureInstance[]
  /** hatched while pens were full; waiting on the porch, not earning */
  porch: CreatureInstance[]
  /** Book: key `${defId}:${mutation}` -> count hatched */
  book: Record<string, number>
  stamps: string[]
  requests: RequestState[]
  requestSeq: number
  rivals: Record<RivalId, RivalState>
  stats: { hatches: number; cleanRuns: number; catches: number; tags: number; pats: number; runs: number }
  /** uid of the pen creature that follows you on runs (needs bond level >= 2) */
  buddy: string | null
  /** what the player wears; owned = unlocked item ids like 'hat:straw' or 'colour:#ff4d6d' */
  wardrobe: { hat: HatKind; colour: string; owned: string[] }
  /** prestige: feathers earned from Migrations (permanent), and how many Migrations so far */
  feathers: number
  season: number
  /** tutorial step; -1 = done */
  tutorial: number
  /** epoch ms of last save, used for offline progress */
  lastSeen: number
  /** epoch ms first launch */
  created: number
  settings: { sound: boolean; music: boolean; haptics: boolean; lowQuality: boolean; leftHanded: boolean }
}

export function freshState(now = Date.now()): GameState {
  return {
    v: SAVE_VERSION,
    coins: 0,
    totalEarned: 0,
    berries: 1,
    upgrades: { pens: 0, nursery: 0, lamp: 0, paws: 0, pockets: 0 },
    projects: [],
    basket: [],
    incubators: [{ egg: null, startedAt: 0, hatchMs: 0 }],
    pens: [],
    porch: [],
    book: {},
    stamps: [],
    requests: [],
    requestSeq: 0,
    rivals: {
      tansy: { banked: 0, daresWon: 0, beat: 0 },
      bram: { banked: 0, daresWon: 0, beat: 0 },
      nell: { banked: 0, daresWon: 0, beat: 0 },
    },
    stats: { hatches: 0, cleanRuns: 0, catches: 0, tags: 0, pats: 0, runs: 0 },
    buddy: null,
    feathers: 0,
    season: 0,
    wardrobe: { hat: 'beanie', colour: '#ffc928', owned: ['hat:beanie', 'colour:#ffc928'] },
    tutorial: 0,
    lastSeen: now,
    created: now,
    settings: { sound: true, music: true, haptics: true, lowQuality: false, leftHanded: false },
  }
}

/** Fill in fields added after a save was written. Never throws. */
export function migrate(raw: unknown, now = Date.now()): GameState {
  const base = freshState(now)
  if (!raw || typeof raw !== 'object') return base
  const r = raw as Partial<GameState>
  const s: GameState = {
    ...base,
    ...r,
    upgrades: { ...base.upgrades, ...(r.upgrades ?? {}) },
    rivals: { ...base.rivals, ...(r.rivals ?? {}) },
    stats: { ...base.stats, ...(r.stats ?? {}) },
    settings: { ...base.settings, ...(r.settings ?? {}) },
    wardrobe: { ...base.wardrobe, ...(r.wardrobe ?? {}) },
    buddy: r.buddy ?? null,
    v: SAVE_VERSION,
  }
  if (!Array.isArray(s.incubators) || s.incubators.length === 0) s.incubators = base.incubators
  if (!Number.isFinite(s.coins) || s.coins < 0) s.coins = 0
  return s
}

export function loadState(now = Date.now()): GameState {
  try {
    const txt = localStorage.getItem(SAVE_KEY)
    return txt ? migrate(JSON.parse(txt), now) : freshState(now)
  } catch {
    return freshState(now)
  }
}

export function writeState(s: GameState, now = Date.now()): void {
  s.lastSeen = now
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(s))
  } catch {
    // storage full or blocked (private mode): keep playing, nothing else to do
  }
}

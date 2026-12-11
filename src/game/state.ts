// Persistent game state: plain JSON, versioned, saved to localStorage (debounced by Game).
import { BIOME_DEFS, CREATURE_BY_ID, MUTATION_DEFS } from '../data/creatures'
import { RIVALS } from '../data/types'
import { backupSave } from '../native'
import type { AlbumEntry, CreatureInstance, DayPhase, EggData, Origin, HatKind, MutationId, ProjectId, RequestState, RivalId, UpgradeId } from '../data/types'

export const SAVE_KEY = 'nookhatch.save'
export const SAVE_VERSION = 1
const HATS: HatKind[] = ['beanie', 'straw', 'cap', 'bow']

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
  /** yard decorations placed on lawn slots; owned = decoration ids unlocked */
  decor: { placed: { item: string; slot: number; rot: number }[]; owned: string[] }
  /** daily basket: last local date picked (YYYY-MM-DD) and stored picks (max 2) */
  daily: { last: string; stored: number }
  /** pocket finds collected: id -> count */
  finds: Record<string, number>
  /** egg stand: eggs on offer, restocked by wild banks (no clock) */
  stand: { stock: number }
  /** rival time trials: best time in ms per trial id */
  trials: Record<string, number>
  /** creatures you said goodbye to, newest first (cap 200) */
  album: AlbumEntry[]
  /** first-10-minutes quest strip step (0..6), -1 = finished */
  quest: number
  /** earned milestone ids */
  milestones: string[]
  /** lifetime counters for milestones not covered by stats */
  counters: Record<string, number>
  /** tutorial step; -1 = done */
  tutorial: number
  /** epoch ms of last save, used for offline progress */
  lastSeen: number
  /** epoch ms first launch */
  created: number
  settings: { sound: boolean; music: boolean; haptics: boolean; lowQuality: boolean; leftHanded: boolean; reduceMotion: boolean; textSize: 'normal' | 'large' }
}

export function freshState(now = Date.now()): GameState {
  return {
    v: SAVE_VERSION,
    coins: 0,
    totalEarned: 0,
    berries: 1,
    upgrades: { pens: 0, nursery: 0, lamp: 0, paws: 0, pockets: 0, sneakers: 0 },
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
    decor: { placed: [], owned: [] },
    daily: { last: '', stored: 1 },
    finds: {},
    stand: { stock: 0 },
    trials: {},
    album: [],
    quest: 0,
    milestones: [],
    counters: {},
    feathers: 0,
    season: 0,
    wardrobe: { hat: 'beanie', colour: '#ffc928', owned: ['hat:beanie', 'colour:#ffc928'] },
    tutorial: 0,
    lastSeen: now,
    created: now,
    settings: { sound: true, music: true, haptics: true, lowQuality: false, leftHanded: false, reduceMotion: false, textSize: 'normal' },
  }
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const num = (v: unknown, def: number, min = 0): number => (typeof v === 'number' && Number.isFinite(v) && v >= min ? v : def)
const count = (v: unknown, def = 0): number => Math.floor(num(v, def))
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const strs = (v: unknown): string[] => list(v).filter((x): x is string => typeof x === 'string')
const mutationOf = (v: unknown): MutationId => (typeof v === 'string' && v in MUTATION_DEFS ? (v as MutationId) : 'plain')

const PHASES: readonly DayPhase[] = ['dawn', 'day', 'dusk', 'night', 'shower']
function origin(v: unknown): Origin | undefined {
  if (!isObj(v) || typeof v.biome !== 'string' || !(v.biome in BIOME_DEFS) || !PHASES.includes(v.phase as DayPhase)) return undefined
  const o: Origin = { biome: v.biome as Origin['biome'], phase: v.phase as DayPhase, day: count(v.day), clean: v.clean === true, chased: v.chased === true, berry: v.berry === true, hid: v.hid === true }
  if (typeof v.tagged === 'string' && (RIVALS as readonly string[]).includes(v.tagged)) o.tagged = v.tagged as RivalId
  return o
}

function albumEntry(v: unknown, now: number): AlbumEntry | null {
  if (!isObj(v) || typeof v.uid !== 'string' || typeof v.defId !== 'string' || !(v.defId in CREATURE_BY_ID)) return null
  const a: AlbumEntry = { uid: v.uid, defId: v.defId, mutation: mutationOf(v.mutation), bond: num(v.bond, 0), days: count(v.days), season: count(v.season), how: v.how === 'migration' ? 'migration' : 'sanctuary', at: Math.min(num(v.at, now), now) }
  if (typeof v.nick === 'string') a.nick = v.nick.slice(0, 24)
  const o = origin(v.origin)
  if (o) a.origin = o
  return a
}

function egg(v: unknown): EggData | null {
  if (!isObj(v) || typeof v.creatureId !== 'string' || !(v.creatureId in CREATURE_BY_ID)) return null
  const def = CREATURE_BY_ID[v.creatureId]
  const e: EggData = {
    id: typeof v.id === 'string' ? v.id : `e${Math.random().toString(36).slice(2, 8)}`,
    creatureId: v.creatureId,
    biome: typeof v.biome === 'string' && v.biome in BIOME_DEFS ? (v.biome as EggData['biome']) : def.biome,
    rarity: v.rarity === 'common' || v.rarity === 'uncommon' || v.rarity === 'rare' || v.rarity === 'epic' ? v.rarity : def.rarity,
    mutation: mutationOf(v.mutation),
  }
  if (typeof v.ribbon === 'string' && (RIVALS as readonly string[]).includes(v.ribbon)) e.ribbon = v.ribbon as RivalId
  if (v.quirk === 'heavy' || v.quirk === 'shiny' || v.quirk === 'wobbly') e.quirk = v.quirk
  if (v.bought === true) e.bought = true
  const o = origin(v.origin)
  if (o) e.origin = o
  return e
}

function creature(v: unknown, now: number): CreatureInstance | null {
  if (!isObj(v) || typeof v.uid !== 'string' || typeof v.defId !== 'string' || !(v.defId in CREATURE_BY_ID)) return null
  const c: CreatureInstance = { uid: v.uid, defId: v.defId, mutation: mutationOf(v.mutation), bornAt: Math.min(num(v.bornAt, now), now), bond: num(v.bond, 0) }
  if (typeof v.nick === 'string') c.nick = v.nick
  const o = origin(v.origin)
  if (o) c.origin = o
  if (typeof v.trait === 'number' && Number.isInteger(v.trait) && v.trait >= 0 && v.trait < 16) c.trait = v.trait
  if (typeof v.patDay === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v.patDay)) c.patDay = v.patDay
  const held = num(v.held, 0)
  if (held > 0) c.held = held
  return c
}

function request(v: unknown): RequestState | null {
  if (!isObj(v) || typeof v.id !== 'string' || typeof v.kind !== 'string' || typeof v.text !== 'string') return null
  const need = Math.max(1, count(v.need, 1))
  const rw = isObj(v.reward) ? v.reward : {}
  const reward: RequestState['reward'] = {}
  if (typeof rw.coins === 'number' && rw.coins >= 0 && Number.isFinite(rw.coins)) reward.coins = rw.coins
  if (typeof rw.berries === 'number' && rw.berries >= 0 && Number.isFinite(rw.berries)) reward.berries = rw.berries
  if (typeof rw.stamp === 'string') reward.stamp = rw.stamp
  return {
    id: v.id, kind: v.kind as RequestState['kind'], by: typeof v.by === 'string' ? v.by : '', text: v.text,
    target: typeof v.target === 'string' ? v.target : '', need, have: Math.min(count(v.have), need), reward,
  }
}

/** Fill in fields added after a save was written; coerce junk to safe values. Never throws, never drops good data. */
export function migrate(raw: unknown, now = Date.now()): GameState {
  const base = freshState(now)
  if (!isObj(raw)) return base
  try {
    const s = base
    s.coins = num(raw.coins, 0)
    s.totalEarned = num(raw.totalEarned, s.coins)
    s.berries = count(raw.berries, base.berries)
    s.feathers = count(raw.feathers)
    s.season = count(raw.season)
    s.requestSeq = count(raw.requestSeq)
    const up = isObj(raw.upgrades) ? raw.upgrades : {}
    for (const k of Object.keys(base.upgrades) as UpgradeId[]) s.upgrades[k] = count(up[k])
    s.projects = strs(raw.projects) as ProjectId[]
    s.basket = list(raw.basket).map(egg).filter((e): e is EggData => !!e)
    const inc = list(raw.incubators).map((x): IncubatorSlot => {
      const e = isObj(x) ? egg(x.egg) : null
      return e && isObj(x) ? { egg: e, startedAt: num(x.startedAt, now), hatchMs: num(x.hatchMs, 0) } : { egg: null, startedAt: 0, hatchMs: 0 }
    })
    if (inc.length) s.incubators = inc
    s.pens = list(raw.pens).map((c) => creature(c, now)).filter((c): c is CreatureInstance => !!c)
    s.porch = list(raw.porch).map((c) => creature(c, now)).filter((c): c is CreatureInstance => !!c)
    s.book = {}
    if (isObj(raw.book)) for (const [k, n] of Object.entries(raw.book)) if (typeof n === 'number' && Number.isFinite(n) && n > 0) s.book[k] = Math.floor(n)
    s.stamps = strs(raw.stamps)
    s.requests = list(raw.requests).map(request).filter((r): r is RequestState => !!r)
    const rv = isObj(raw.rivals) ? raw.rivals : {}
    for (const id of RIVALS) {
      const r = isObj(rv[id]) ? rv[id] : {}
      s.rivals[id] = { banked: count(r.banked), daresWon: count(r.daresWon), beat: Math.min(5, count(r.beat)) }
    }
    const st = isObj(raw.stats) ? raw.stats : {}
    for (const k of Object.keys(base.stats) as (keyof GameState['stats'])[]) s.stats[k] = count(st[k])
    const owned = new Set([...base.wardrobe.owned, ...strs(isObj(raw.wardrobe) ? raw.wardrobe.owned : [])])
    const w = isObj(raw.wardrobe) ? raw.wardrobe : {}
    const hat = typeof w.hat === 'string' && owned.has(`hat:${w.hat}`) && HATS.includes(w.hat as HatKind) ? (w.hat as HatKind) : 'beanie'
    s.wardrobe = { hat, colour: typeof w.colour === 'string' && /^#[0-9a-f]{6}$/i.test(w.colour) ? w.colour : base.wardrobe.colour, owned: [...owned] }
    const buddy = typeof raw.buddy === 'string' ? raw.buddy : null
    s.buddy = buddy && s.pens.some((c) => c.uid === buddy) ? buddy : null
    // fields added after v1 launch: keep them across reloads (missing -> fresh defaults)
    s.quest = typeof raw.quest === 'number' && Number.isInteger(raw.quest) && raw.quest >= -1 && raw.quest <= 6 ? raw.quest : base.quest
    s.milestones = strs(raw.milestones)
    s.counters = {}
    if (isObj(raw.counters)) for (const [k, n] of Object.entries(raw.counters)) if (typeof n === 'number' && Number.isFinite(n) && n >= 0) s.counters[k] = Math.floor(n)
    s.stand = { stock: Math.min(2, count(isObj(raw.stand) ? raw.stand.stock : 0)) }
    s.album = list(raw.album).map((x) => albumEntry(x, now)).filter((x): x is AlbumEntry => !!x).slice(0, 200)
    s.trials = {}
    if (isObj(raw.trials)) for (const [k, n] of Object.entries(raw.trials)) if (typeof n === 'number' && Number.isFinite(n) && n > 0) s.trials[k] = Math.floor(n)
    s.finds = {}
    if (isObj(raw.finds)) for (const [k, n] of Object.entries(raw.finds)) if (typeof n === 'number' && Number.isFinite(n) && n > 0) s.finds[k] = Math.floor(n)
    const dc = isObj(raw.decor) ? raw.decor : {}
    s.decor = {
      owned: strs(dc.owned),
      placed: list(dc.placed).filter(isObj).filter((p) => typeof p.item === 'string' && Number.isInteger(p.slot) && (p.slot as number) >= 0)
        .map((p) => ({ item: p.item as string, slot: p.slot as number, rot: num(p.rot, 0, -Math.PI) })),
    }
    const dy = isObj(raw.daily) ? raw.daily : {}
    s.daily = { last: typeof dy.last === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dy.last) ? dy.last : '', stored: Math.min(2, count(dy.stored, base.daily.stored)) }
    s.tutorial = typeof raw.tutorial === 'number' && Number.isInteger(raw.tutorial) && raw.tutorial >= -1 && raw.tutorial <= 4 ? raw.tutorial : 0
    const se = isObj(raw.settings) ? raw.settings : {}
    for (const k of Object.keys(base.settings) as (keyof GameState['settings'])[]) {
      if (k === 'textSize') continue
      if (typeof se[k] === 'boolean') s.settings[k] = se[k] as boolean
    }
    s.settings.textSize = se.textSize === 'large' ? 'large' : 'normal'
    s.created = Math.min(num(raw.created, now), now)
    s.lastSeen = Math.min(num(raw.lastSeen, now), now)
    return s
  } catch {
    return base
  }
}

/** Parse one stored string; null when it is unparseable or not an object. */
function parse(txt: string | null, now: number): GameState | null {
  if (!txt) return null
  try {
    const j: unknown = JSON.parse(txt)
    return isObj(j) ? migrate(j, now) : null
  } catch {
    return null
  }
}

export function loadState(now = Date.now()): GameState {
  try {
    const txt = localStorage.getItem(SAVE_KEY)
    if (!txt) return freshState(now)
    const s = parse(txt, now)
    if (s) return s
    // corrupt: keep the raw bytes for recovery, then fall back to the previous good save
    localStorage.setItem(SAVE_KEY + '.corrupt', txt)
    return parse(localStorage.getItem(SAVE_KEY + '.prev'), now) ?? freshState(now)
  } catch {
    return freshState(now)
  }
}

export function writeState(s: GameState, now = Date.now()): void {
  s.lastSeen = now
  try {
    const prev = localStorage.getItem(SAVE_KEY)
    const json = JSON.stringify(s)
    localStorage.setItem(SAVE_KEY, json)
    // backup second: a quota failure here must never cost the real save
    if (prev && parse(prev, now)) {
      try { localStorage.setItem(SAVE_KEY + '.prev', prev) } catch { /* no room for a backup */ }
    }
    backupSave(json)
  } catch {
    // storage full or blocked (private mode): keep playing, nothing else to do
  }
}

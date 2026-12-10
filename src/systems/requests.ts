// Village requests: always 3 open, progress from events, replaced the moment one is done.
import { BIOME_DEFS, CREATURES, MUTATION_DEFS } from '../data/creatures'
import { LANG, REQUEST_TEXT, RIVAL_INFO, SYS, VILLAGERS } from '../data/text'
import { VILLAGERS as VILLAGERS_EN } from '../data/text.en'
import { VILLAGERS as VILLAGERS_TR } from '../data/text.tr'
import { BIOMES, MUTATIONS } from '../data/types'
import type { RequestKind, RequestState } from '../data/types'
import { dayAt, forecast } from './day'
import type { Home } from './home'

export const OPEN_REQUESTS = 3

type Kind = Exclude<RequestKind, 'earnCoins'>
type Cat = 'delivery' | 'skill' | 'collection'
const CAT: Record<Kind, Cat> = { bringBiome: 'delivery', bringMutation: 'delivery', cleanRun: 'skill', tagRival: 'skill', hatchSpecies: 'collection', patTimes: 'collection' }
const CATS: Cat[] = ['delivery', 'skill', 'collection']
/** coin value of one errand step by biome tier (meadow..bluffs), tied to the world not to income */
const TIER_COINS = [30, 100, 350, 1100]

/** the request's one-line errand text in the current language */
function requestText(kind: RequestKind, target: string, need: number): string {
  const label =
    kind === 'bringBiome' ? BIOME_DEFS[target].name
    : kind === 'bringMutation' ? MUTATION_DEFS[target].name.toLocaleLowerCase(LANG)
    : kind === 'hatchSpecies' ? CREATURES.find((c) => c.id === target)!.name
    : kind === 'tagRival' ? RIVAL_INFO.tansy.name
    : target
  return REQUEST_TEXT[kind as Kind](label, need)
}

/** a villager name saved in either language, shown in the current one */
function localName(by: string): string {
  const i = Math.max(VILLAGERS_EN.findIndex((v) => v.name === by), VILLAGERS_TR.findIndex((v) => v.name === by))
  return i < 0 ? by : VILLAGERS[i].name
}

interface Pick { kind: Kind; target: string; need: number; weight: number }

export class Requests {
  private home: Home
  /** ignore coin events while we are paying out, so an earnCoins reward cannot feed itself */
  private paying = false

  constructor(home: Home) {
    this.home = home
    const ev = home.events
    ev.on('egg:bank', ({ who, egg, clean }) => {
      if (who !== 'player') return
      this.bump('bringBiome', (r) => r.target === egg.biome)
      this.bump('bringMutation', (r) => r.target === egg.mutation)
      if (clean) this.bump('cleanRun')
    })
    ev.on('hatch', ({ creature }) => this.bump('hatchSpecies', (r) => r.target === creature.defId))
    ev.on('keeper:tag', ({ by, target }) => {
      if (by === 'player') this.bump('tagRival', (r) => r.target === target)
    })
    ev.on('creature:pat', () => this.bump('patTimes'))
    ev.on('coins', ({ delta }) => {
      if (!this.paying && delta > 0) this.bump('earnCoins', undefined, delta)
    })
    // saved text and names were rendered in whatever language was active then
    for (const r of home.state.requests) {
      if (r.kind === 'earnCoins' || !(r.kind in CAT)) continue
      r.by = localName(r.by)
      try { r.text = requestText(r.kind, r.target, r.need) } catch { /* unknown target in an old save: keep the saved text */ }
    }
    this.refill()
  }

  open(): RequestState[] { return this.home.state.requests }

  private bump(kind: RequestKind, match?: (r: RequestState) => boolean, by = 1): void {
    const done: RequestState[] = []
    for (const r of this.home.state.requests) {
      if (r.kind !== kind || (match && !match(r))) continue
      r.have = Math.min(r.need, r.have + by)
      if (r.have >= r.need) done.push(r)
      else this.home.events.emit('request:progress', { request: r })
    }
    for (const r of done) this.complete(r)
  }

  private complete(r: RequestState): void {
    const s = this.home.state
    const i = s.requests.indexOf(r)
    if (i < 0) return
    s.requests.splice(i, 1)
    this.paying = true
    if (r.reward.coins) this.home.grant(r.reward.coins)
    this.paying = false
    // never take berries away: a retired bluffs buddy can leave berries above the new max
    if (r.reward.berries) s.berries = Math.max(s.berries, Math.min(this.home.berriesMax(), s.berries + r.reward.berries))
    if (r.reward.stamp) this.home.addStamp(r.reward.stamp)
    this.home.events.emit('request:progress', { request: r })
    this.home.events.emit('request:done', { request: r })
    this.home.events.emit('toast', { text: SYS.requestDone(r.by), tone: 'good' })
    this.home.events.emit('save', {})
    this.refill()
  }

  private refill(): void {
    const s = this.home.state
    while (s.requests.length < OPEN_REQUESTS) s.requests.push(this.make())
  }

  private candidates(): Pick[] {
    const { state, rng } = this.home
    const open = BIOMES.filter((b) => { const q = BIOME_DEFS[b].requires; return !q || state.projects.includes(q) })
    const out: Pick[] = []
    for (const b of open) out.push({ kind: 'bringBiome', target: b, need: rng.int(1, 3), weight: 3 })

    const upcoming = new Set(forecast(this.home.clock, 3).map((f) => f.phase))
    upcoming.add(dayAt(this.home.clock).phase)
    for (const m of MUTATIONS) {
      const phase = MUTATION_DEFS[m].phase
      if (phase && upcoming.has(phase)) out.push({ kind: 'bringMutation', target: m, need: 1, weight: 2 })
    }
    if (state.projects.includes('bigBell')) out.push({ kind: 'bringMutation', target: 'golden', need: 1, weight: 1 })

    out.push({ kind: 'cleanRun', target: '', need: rng.int(1, 2), weight: 2 })
    for (const c of CREATURES) if (open.includes(c.biome) && c.rarity !== 'rare' && c.rarity !== 'epic') out.push({ kind: 'hatchSpecies', target: c.id, need: rng.int(1, 2), weight: 1 })
    if (state.tutorial >= 2 || state.tutorial === -1) out.push({ kind: 'tagRival', target: 'tansy', need: rng.int(1, 2), weight: 1.5 })
    out.push({ kind: 'patTimes', target: '', need: rng.int(5, 12), weight: 1.5 })
    return out
  }

  private make(): RequestState {
    const s = this.home.state
    const { rng } = this.home
    // one delivery, one skill, one collection: fill whichever category is missing
    const have = new Set(s.requests.map((r) => CAT[r.kind as Kind]))
    const missing = CATS.filter((c) => !have.has(c))
    const cat = missing.length ? rng.pick(missing) : rng.pick(CATS)
    const all = this.candidates().filter((c) => CAT[c.kind] === cat)
    const fresh = all.filter((c) => !s.requests.some((r) => r.kind === c.kind && r.target === c.target))
    const pool = fresh.length ? fresh : all
    let roll = rng.next() * pool.reduce((a, c) => a + c.weight, 0)
    let pick = pool[pool.length - 1]
    for (const c of pool) {
      roll -= c.weight
      if (roll < 0) { pick = c; break }
    }

    // reward scales with the biome tier of the target (highest unlocked tier when the target has none)
    const tierOf = (b: string): number => BIOMES.indexOf(b as (typeof BIOMES)[number])
    // pats and tags cost no real effort, so they stay at the first tier instead of scaling with progress
    const tier = pick.kind === 'bringBiome' ? tierOf(pick.target)
      : pick.kind === 'hatchSpecies' ? tierOf(CREATURES.find((c) => c.id === pick.target)!.biome)
      : pick.kind === 'bringMutation' || pick.kind === 'cleanRun' ? Math.max(...BIOMES.filter((b) => { const q = BIOME_DEFS[b].requires; return !q || s.projects.includes(q) }).map(tierOf))
      : 0
    const w: Record<Kind, number> = { bringBiome: 1, bringMutation: 2.5, cleanRun: 1.3, hatchSpecies: 1.2, tagRival: 1.3, patTimes: 0.6 }
    const reward: RequestState['reward'] = { coins: Math.round((TIER_COINS[tier] * w[pick.kind] * (0.7 + 0.3 * pick.need)) / 5) * 5 }
    if (pick.kind === 'cleanRun' || pick.kind === 'tagRival' || pick.kind === 'bringMutation') reward.berries = 1
    if (pick.kind === 'bringMutation') reward.stamp = `errand:${pick.target}`

    return {
      id: `r${s.requestSeq++}`,
      kind: pick.kind,
      by: rng.pick(VILLAGERS.filter((v) => !s.requests.some((r) => r.by === v.name))).name,
      text: requestText(pick.kind, pick.target, pick.need),
      target: pick.target,
      need: pick.need,
      have: 0,
      reward,
    }
  }
}

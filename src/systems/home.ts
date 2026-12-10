import type { Events, GameEvents } from '../core/events'
import { uid } from '../core/rng'
import type { Rng } from '../core/rng'
import { BIOME_DEFS, CREATURE_BY_ID, GUARDIANS, CREATURES, MUTATION_DEFS } from '../data/creatures'
import { BASE, PROJECTS, UPGRADES, bondLevel } from '../data/economy'
import { LANG, STAMPS, TUTORIAL } from '../data/text'
import { BIOMES } from '../data/types'
import type { CreatureInstance, EggData, HatKind, ProjectId, UpgradeId } from '../data/types'
import type { GameState } from '../game/state'
import { Requests } from './requests'

export interface OfflineReport { seconds: number; coins: number; readyEggs: number }
export interface MigrationPreview { available: boolean; reason: string; feathersGain: number; keeps: string[]; resets: string[] }
export interface Goal {
  text: string
  progress: number
  fund?: boolean
  /** one-line pill text */
  short?: string
  /** which panel tapping the goal should open */
  panel?: 'projects' | 'shop' | 'requests' | 'book'
}
const G = LANG === 'tr'
  ? { hatch: (n: number) => `${n} yaratık çıkar`, hatches: 'kuluçka', coins: 'altın', toFund: ' - fonlamak için Panoya bak', done: 'Her şey yapıldı. Bahçenin tadını çıkar.' }
  : { hatch: (n: number) => `hatch ${n} creatures`, hatches: 'hatches', coins: 'coins', toFund: ' - open the Board to fund', done: 'Everything is built. Enjoy the yard.' }

const FIRST_EGG_MS = 8000
const PAT_COOLDOWN = 2.5
const MIN_HATCH_FACTOR = 0.3
/** per-feather bonuses and the feather counts that unlock season-start perks */
// coinsPerSquare: economy sim puts ~2.5M earned at bluffs and ~45M by 2 h, i.e. 1-6 feathers for a first season
export const FEATHER = { income: 0.05, hatch: 0.02, hedgeAt: 3, twoIncubatorsAt: 6, goldenAt: 10, coinsPerSquare: 1_000_000 }
export const MIGRATE_HATCHES = 65
const MIGRATE_PROJECTS: ProjectId[] = ['boardwalk', 'lanterns', 'ladder']
/** stamp id -> wardrobe item it unlocks, with the label shown in the toast */
const STAMP_UNLOCKS: Record<string, [string, string]> = {
  firstGolden: ['colour:#ffd23f', 'Sunflower beanie colour'],
  allMeadow: ['colour:#7ed957', 'Clover beanie colour'],
  allMarsh: ['colour:#3d8bff', 'Puddle beanie colour'],
  allWoods: ['colour:#8e44ec', 'Dusk beanie colour'],
  allBluffs: ['colour:#ff6b35', 'Ember beanie colour'],
  bond5: ['colour:#ffffff', 'Cloud beanie colour'],
  nearMiss: ['colour:#2b1d3a', 'Close-call beanie colour'],
}

/** clean-run coin bonus multiplier for a streak: 2 = +10%, 3 = +20%, 4+ = +30% */
export const streakMult = (n: number): number => 1 + 0.1 * Math.min(3, Math.max(0, n - 1))
const STREAK_TOAST: Record<string, string> = {
  motherClover: 'Three in a row. Mother Clover is starting to take it personally.',
  oldPondmaw: 'Three in a row. Old Pondmaw has checked his lily pad hat twice.',
  hushwing: 'Three in a row. Hushwing did not hear a thing. Again.',
  grumbleram: 'Three in a row. Grumbleram is stamping at the wrong patch of grass.',
}

export class Home {
  readonly state: GameState
  readonly events: Events<GameEvents>
  readonly rng: Rng
  readonly requests: Requests
  /** game seconds since launch (sum of tick dt): drives pat cooldowns and the request day forecast */
  clock = 0
  private incomeAcc = 0
  private coinDelta = 0
  private coinTimer = 0
  private lastPat = new Map<string, number>()
  private notified = new Set<string>()
  /** consecutive clean banks this session (not saved, never shown as lost) */
  streak = 0
  private streakToasted = false

  constructor(state: GameState, events: Events<GameEvents>, rng: Rng) {
    this.state = state
    this.events = events
    this.rng = rng
    events.on('player:nearMiss', () => this.addStamp('nearMiss'))
    this.requests = new Requests(this)

    events.on('egg:bank', ({ who, egg, clean }) => {
      if (who !== 'player') {
        this.state.rivals[who].banked++
        return
      }
      this.state.basket.push(egg)
      this.fillIncubators(Date.now())
      this.state.stats.runs++
      if (!clean) this.streak = 0
      if (clean) {
        this.streak++
        this.state.stats.cleanRuns++
        const def = CREATURE_BY_ID[egg.creatureId]
        const mult = MUTATION_DEFS[egg.mutation]?.mult ?? 1
        if (def) this.addCoins(Math.max(1, Math.round(def.income * mult * 60 * BASE.cleanRunBonus * streakMult(this.streak))), true)
        this.addStamp('cleanRun')
        if (this.streak >= 3 && !this.streakToasted) {
          this.streakToasted = true
          const g = GUARDIANS.find((x) => x.biome === egg.biome)
          const text = (g && STREAK_TOAST[g.id]) ?? STREAK_TOAST.motherClover
          this.events.emit('toast', { text, tone: 'good' })
        }
      }
      if (this.state.tutorial === 2) this.state.tutorial = 3
    })
    events.on('player:enterBiome', ({ biome }) => {
      if (biome === 'meadow' && this.state.tutorial === 0) this.state.tutorial = 1
    })
    events.on('stamp', ({ id }) => {
      const u = STAMP_UNLOCKS[id]
      const owned = this.state.wardrobe.owned
      if (!u || owned.includes(u[0])) return
      owned.push(u[0])
      this.events.emit('unlock', { item: u[0], label: u[1] })
      this.events.emit('save', {})
    })
    events.on('egg:grab', ({ who }) => {
      if (who === 'player' && this.state.tutorial === 1) this.state.tutorial = 2
    })
  }

  // ---------- numbers

  penCapacity(): number { return BASE.pens + this.state.upgrades.pens }
  incubatorCount(): number { return this.state.incubators.length }
  berriesMax(): number {
    const buddy = this.state.pens.find((c) => c.uid === this.state.buddy)
    const perk = buddy && CREATURE_BY_ID[buddy.defId]?.biome === 'bluffs' ? 1 : 0
    return BASE.berriesMax + this.state.upgrades.pockets + perk
  }

  private creatureIncome(c: CreatureInstance): number {
    const def = CREATURE_BY_ID[c.defId]
    if (!def) return 0
    return def.income * (MUTATION_DEFS[c.mutation]?.mult ?? 1) * (1 + bondLevel(c.bond) * BASE.bondIncomePerLevel)
  }

  incomePerSecond(): number {
    let sum = 0
    for (const c of this.state.pens) sum += this.creatureIncome(c)
    return sum * (1 + FEATHER.income * this.state.feathers)
  }

  /** multiplier for the golden mutation chance (eggs.ts reads this); doubled at 10 feathers */
  goldenChanceMult(): number { return this.state.feathers >= FEATHER.goldenAt ? 2 : 1 }

  private baseIncubators(): number { return BASE.incubators + (this.state.feathers >= FEATHER.twoIncubatorsAt ? 1 : 0) }

  hatchMs(egg: EggData): number {
    const def = CREATURE_BY_ID[egg.creatureId]
    const base = (def?.hatchSeconds ?? 15) * 1000
    const ms = base * Math.max(MIN_HATCH_FACTOR, 1 - 0.12 * this.state.upgrades.lamp) / (1 + FEATHER.hatch * this.state.feathers)
    // the very first egg is a quick win
    return this.state.stats.hatches === 0 ? Math.min(ms, FIRST_EGG_MS) : ms
  }

  // ---------- coins / stamps

  private addCoins(n: number, announce = false): void {
    if (n <= 0) return
    this.state.coins += n
    this.state.totalEarned += n
    if (announce) this.events.emit('coins', { delta: n, total: this.state.coins })
  }

  /** Grant coins from a one-off source (requests, bonuses) with an immediate event. */
  grant(n: number): void { this.addCoins(n, true) }

  private spend(n: number): void {
    this.state.coins -= n
    this.events.emit('coins', { delta: -n, total: this.state.coins })
  }

  addStamp(id: string): void {
    if (this.state.stamps.includes(id)) return
    this.state.stamps.push(id)
    this.events.emit('stamp', { id, label: stampLabel(id) })
  }

  // ---------- incubators

  private fillIncubators(now: number): void {
    for (const slot of this.state.incubators) {
      if (slot.egg || this.state.basket.length === 0) continue
      const egg = this.state.basket.shift()!
      slot.egg = egg
      slot.startedAt = now
      slot.hatchMs = this.hatchMs(egg)
    }
  }

  isReady(slot: number, now: number): boolean {
    const s = this.state.incubators[slot]
    return !!s && !!s.egg && now - s.startedAt >= s.hatchMs
  }

  tick(dt: number, now: number): void {
    this.clock += dt
    const s = this.state
    this.incomeAcc += this.incomePerSecond() * dt
    const whole = Math.floor(this.incomeAcc)
    if (whole > 0) {
      this.incomeAcc -= whole
      this.addCoins(whole)
      this.coinDelta += whole
    }
    this.coinTimer += dt
    if (this.coinTimer >= 1) {
      this.coinTimer = 0
      if (this.coinDelta > 0) {
        this.events.emit('coins', { delta: this.coinDelta, total: s.coins })
        this.coinDelta = 0
      }
    }
    this.fillIncubators(now)
    s.incubators.forEach((slot, i) => {
      if (!slot.egg) return
      if (slot.startedAt > now) slot.startedAt = now // clock went backwards
      if (this.isReady(i, now) && !this.notified.has(slot.egg.id)) {
        this.notified.add(slot.egg.id)
        this.events.emit('incubator:ready', { slot: i, egg: slot.egg })
      }
    })
  }

  hatch(slot: number, now: number): CreatureInstance | null {
    if (!this.isReady(slot, now)) return null
    const s = this.state
    const inc = s.incubators[slot]
    const egg = inc.egg!
    inc.egg = null
    inc.startedAt = 0
    inc.hatchMs = 0
    this.notified.delete(egg.id)

    const creature: CreatureInstance = { uid: uid('c'), defId: egg.creatureId, mutation: egg.mutation, bornAt: now, bond: 0 }
    ;(s.pens.length < this.penCapacity() ? s.pens : s.porch).push(creature)
    const key = `${creature.defId}:${creature.mutation}`
    const first = !s.book[key]
    s.book[key] = (s.book[key] ?? 0) + 1
    const firstEver = s.stats.hatches === 0
    s.stats.hatches++

    if (firstEver) this.addStamp('firstHatch')
    this.addStamp(`hatch:${creature.defId}`)
    if (creature.mutation !== 'plain') this.addStamp(`first${cap(creature.mutation)}`)
    const def = CREATURE_BY_ID[creature.defId]
    if (def && CREATURES.filter((c) => c.biome === def.biome).every((c) => s.stamps.includes(`hatch:${c.id}`))) {
      this.addStamp(`all${cap(def.biome)}`)
    }
    if (s.tutorial === 3) s.tutorial = 4

    this.fillIncubators(now)
    this.events.emit('hatch', { creature, first })
    this.events.emit('save', {})
    return creature
  }

  // ---------- creatures

  pat(uidStr: string): void {
    const s = this.state
    const c = s.pens.find((x) => x.uid === uidStr) ?? s.porch.find((x) => x.uid === uidStr)
    if (!c) return
    const last = this.lastPat.get(uidStr)
    if (last !== undefined && this.clock - last < PAT_COOLDOWN) return
    this.lastPat.set(uidStr, this.clock)
    const before = bondLevel(c.bond)
    c.bond += BASE.bondPerPat
    const after = bondLevel(c.bond)
    s.stats.pats++
    if (after >= 5) this.addStamp('bond5')
    if (s.tutorial === 4) s.tutorial = -1
    this.events.emit('creature:pat', { uid: uidStr, bondLevelUp: after > before })
  }

  canBuddy(uidStr: string): boolean {
    const c = this.state.pens.find((x) => x.uid === uidStr)
    return !!c && bondLevel(c.bond) >= 2
  }

  setBuddy(uidStr: string | null): boolean {
    if (uidStr !== null && !this.canBuddy(uidStr)) return false
    this.state.buddy = uidStr
    this.events.emit('buddy:set', { uid: uidStr })
    this.events.emit('save', {})
    return true
  }

  setWardrobe(hat: HatKind, colour: string): boolean {
    const w = this.state.wardrobe
    if (!w.owned.includes(`hat:${hat}`) || !w.owned.includes(`colour:${colour}`)) return false
    w.hat = hat
    w.colour = colour
    this.events.emit('wardrobe', { hat, colour })
    this.events.emit('save', {})
    return true
  }

  retire(uidStr: string): void {
    const s = this.state
    let i = s.pens.findIndex((x) => x.uid === uidStr)
    const list = i >= 0 ? s.pens : s.porch
    if (i < 0) i = s.porch.findIndex((x) => x.uid === uidStr)
    if (i < 0) return
    const [c] = list.splice(i, 1)
    const coins = Math.round(this.creatureIncome(c) * BASE.retireIncomeSeconds)
    this.lastPat.delete(uidStr)
    if (s.buddy === uidStr) this.setBuddy(null)
    this.promotePorch()
    this.addCoins(coins, true)
    this.events.emit('creature:retire', { uid: uidStr, coins })
    this.events.emit('save', {})
  }

  private promotePorch(): void {
    const s = this.state
    while (s.porch.length && s.pens.length < this.penCapacity()) s.pens.push(s.porch.shift()!)
  }

  // ---------- upgrades / projects / berries

  upgradeCost(id: UpgradeId): number {
    const lvl = this.state.upgrades[id]
    return lvl >= UPGRADES[id].maxLevel ? Infinity : UPGRADES[id].cost(lvl)
  }

  buyUpgrade(id: UpgradeId): boolean {
    const cost = this.upgradeCost(id)
    if (!Number.isFinite(cost) || this.state.coins < cost) return false
    this.spend(cost)
    const level = ++this.state.upgrades[id]
    if (id === 'nursery') {
      while (this.state.incubators.length < this.baseIncubators() + level) this.state.incubators.push({ egg: null, startedAt: 0, hatchMs: 0 })
      this.fillIncubators(Date.now())
    }
    if (id === 'pens') this.promotePorch()
    this.events.emit('upgrade', { id, level })
    this.events.emit('save', {})
    return true
  }

  canFund(id: ProjectId): { ok: boolean; reason?: string } {
    const p = PROJECTS[id]
    const s = this.state
    if (!p) return { ok: false, reason: 'Unknown project.' }
    if (s.projects.includes(id)) return { ok: false, reason: 'Already done.' }
    if (p.requires && !s.projects.includes(p.requires)) return { ok: false, reason: `Needs "${PROJECTS[p.requires].name}" first.` }
    if (s.stats.hatches < p.needsHatches) return { ok: false, reason: `Hatch ${p.needsHatches} creatures first (${s.stats.hatches}/${p.needsHatches}).` }
    if (s.coins < p.cost) return { ok: false, reason: `Needs ${p.cost} coins.` }
    return { ok: true }
  }

  fundProject(id: ProjectId): boolean {
    if (!this.canFund(id).ok) return false
    this.spend(PROJECTS[id].cost)
    this.state.projects.push(id)
    this.events.emit('project:funded', { id })
    this.events.emit('toast', { text: `${PROJECTS[id].name}: done!`, tone: 'good' })
    this.events.emit('save', {})
    return true
  }

  buyBerry(): boolean {
    const s = this.state
    if (s.berries >= this.berriesMax() || s.coins < BASE.berryCost) return false
    this.spend(BASE.berryCost)
    s.berries++
    return true
  }

  // ---------- migration (prestige)

  /** Feathers a Migration would give now. totalEarned is the coins earned this season: migrate() zeroes it. */
  feathersGain(): number { return Math.floor(Math.sqrt(this.state.totalEarned / FEATHER.coinsPerSquare)) }

  migrationPreview(): MigrationPreview {
    const s = this.state
    const missing = MIGRATE_PROJECTS.filter((id) => !s.projects.includes(id)).map((id) => PROJECTS[id].name)
    const feathersGain = this.feathersGain()
    let reason = ''
    if (missing.length) reason = `Still to do: ${missing.join(', ')}.`
    else if (s.stats.hatches < MIGRATE_HATCHES) reason = `Hatch ${MIGRATE_HATCHES} creatures first (${s.stats.hatches}/${MIGRATE_HATCHES}).`
    else if (feathersGain < 1) reason = 'The flock has not earned a feather yet. Keep the pens busy a little longer.'
    const next = s.feathers + feathersGain
    const resets = ['Coins and berries', 'Pens, porch and incubators', 'Village projects', 'Upgrades except Deeper Pockets and Quiet Paws', 'Open requests']
    const perks = [
      next >= FEATHER.hedgeAt && 'The hedge gap starts trimmed',
      next >= FEATHER.twoIncubatorsAt && 'Start with two incubators',
      next >= FEATHER.goldenAt && 'Golden eggs twice as likely',
    ].filter((x): x is string => !!x)
    return {
      available: !reason, reason, feathersGain,
      keeps: ['Book and stamps', 'Wardrobe', 'Buddy history', 'Rival stories', 'Feathers: +5% income, +2% hatch speed each', ...perks],
      resets,
    }
  }

  /** Send the flock off to the far valley. Returns false when not available. */
  migrate(): boolean {
    const p = this.migrationPreview()
    if (!p.available) return false
    const s = this.state
    s.feathers += p.feathersGain
    s.season++
    s.coins = 0
    s.totalEarned = 0
    s.berries = 1
    s.pens = []
    s.porch = []
    s.basket = []
    s.buddy = null
    s.upgrades = { pens: 0, nursery: 0, lamp: 0, paws: s.upgrades.paws, pockets: s.upgrades.pockets }
    s.incubators = Array.from({ length: this.baseIncubators() }, () => ({ egg: null, startedAt: 0, hatchMs: 0 }))
    s.projects = s.feathers >= FEATHER.hedgeAt ? ['hedgeGap'] : []
    s.requests = []
    s.tutorial = -1
    this.incomeAcc = 0
    this.coinDelta = 0
    this.lastPat.clear()
    this.notified.clear()
    this.requests['refill']()
    this.events.emit('migrate', { feathers: s.feathers, season: s.season })
    this.events.emit('save', {})
    return true
  }

  // ---------- offline

  applyOffline(now: number): OfflineReport {
    const s = this.state
    const raw = (now - s.lastSeen) / 1000
    const seconds = Number.isFinite(raw) ? Math.min(Math.max(raw, 0), BASE.offlineCapHours * 3600) : 0
    const coins = Math.floor(this.incomePerSecond() * seconds * BASE.offlineRate)
    this.addCoins(coins)
    const readyEggs = s.incubators.filter((_, i) => this.isReady(i, now)).length
    s.lastSeen = now
    return { seconds, coins, readyEggs }
  }

  // ---------- goals

  nextGoal(): Goal {
    const s = this.state
    if (s.tutorial >= 0) return { text: TUTORIAL[s.tutorial] ?? '', progress: s.tutorial / TUTORIAL.length }

    // biome projects first (in unlock order), then the cosmetic/utility ones
    const order: ProjectId[] = ['boardwalk', 'lanterns', 'ladder', 'hedgeGap', 'porchSwing', 'bigBell']
    const id = order.find((i) => !s.projects.includes(i) && (!PROJECTS[i].requires || s.projects.includes(PROJECTS[i].requires)))
    if (id) {
      const p = PROJECTS[id]
      if (s.stats.hatches < p.needsHatches) {
        return { text: `${p.name}: ${G.hatch(p.needsHatches)} (${s.stats.hatches}/${p.needsHatches})`, short: `${p.name} ${s.stats.hatches}/${p.needsHatches} ${G.hatches}`,
          progress: s.stats.hatches / p.needsHatches, panel: 'projects' }
      }
      return { ...coinGoal(p.name, s.coins, p.cost), panel: 'projects' }
    }
    const r = s.requests[0]
    if (r) return { text: r.text, progress: Math.min(1, r.have / r.need), panel: 'requests' }

    let up: UpgradeId | null = null
    for (const id of Object.keys(UPGRADES) as UpgradeId[]) {
      if (Number.isFinite(this.upgradeCost(id)) && (!up || this.upgradeCost(id) < this.upgradeCost(up))) up = id
    }
    if (up) {
      const cost = this.upgradeCost(up)
      return { ...coinGoal(UPGRADES[up].name, s.coins, cost), panel: 'shop' }
    }
    return { text: G.done, progress: 1, panel: 'book' }
  }
}

function coinGoal(name: string, coins: number, cost: number): Goal {
  const fund = coins >= cost
  const cur = Math.min(Math.floor(coins), cost)
  return { text: `${name}: ${cur}/${cost} ${G.coins}${fund ? G.toFund : ''}`, short: `${name} ${cur}/${cost}`, progress: Math.min(1, coins / cost), fund }
}

const cap = (x: string): string => x[0].toUpperCase() + x.slice(1)

export function stampLabel(id: string): string {
  if (STAMPS[id]) return STAMPS[id]
  if (id.startsWith('hatch:')) return `Hatched ${CREATURE_BY_ID[id.slice(6)]?.name ?? id.slice(6)}`
  const biome = BIOMES.find((b) => id === `all${cap(b)}`)
  if (biome) return `All of ${BIOME_DEFS[biome].name}`
  if (id.startsWith('first')) return `First ${id.slice(5)} hatch`
  if (id === 'bond5') return 'Best Friends'
  if (id.startsWith('errand:')) return `${cap(id.slice(7))} errand`
  return id
}

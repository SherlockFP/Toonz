import type { Events, GameEvents } from '../core/events'
import { uid } from '../core/rng'
import type { Rng } from '../core/rng'
import { BIOME_DEFS, CREATURE_BY_ID, GUARDIANS, CREATURES, MUTATION_DEFS } from '../data/creatures'
import { BASE, PROJECTS, UPGRADES, bondLevel } from '../data/economy'
import { LANG, STAMPS, SYS, TUTORIAL } from '../data/text'
import { BIOMES } from '../data/types'
import type { AlbumEntry, CreatureInstance, EggData, HatKind, ProjectId, UpgradeId } from '../data/types'
import type { GameState } from '../game/state'
import { YARDS } from '../game/layout'
import { traitIndex } from './book'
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
/** seconds of a creature's income its coin bubble can hold; more than that goes straight to the purse */
export const HELD_SECONDS = 60
export const MIGRATE_HATCHES = 65
export const ALBUM_CAP = 200
const MIGRATE_PROJECTS: ProjectId[] = ['boardwalk', 'lanterns', 'ladder']
/** stamp id -> wardrobe item it unlocks (the toast label lives in SYS.unlock) */
const STAMP_UNLOCKS: Record<string, string> = {
  firstGolden: 'colour:#ffd23f',
  allMeadow: 'colour:#7ed957',
  allMarsh: 'colour:#3d8bff',
  allWoods: 'colour:#8e44ec',
  allBluffs: 'colour:#ff6b35',
  bond5: 'colour:#ffffff',
  nearMiss: 'colour:#2b1d3a',
}

/** egg risk dial: roll chances, hatch payout multiples, carry speed (a carry factor like MOVE.carryFactor) and how much further a guardian sees the carrier */
export const QUIRK = {
  heavy: { chance: 0.18, coins: 3, hatch: 2, carry: 0.65, notice: 1.25, scale: 1.25 },
  shiny: { chance: 0.1, coins: 2, notice: 2 },
  wobbly: { chance: 0.08 },
}
/** player's carried egg: seconds unseen, and the bank bonus that earns (+1%/s up to +30%, gone once a guardian notices) */
export const UNSEEN = { perSec: 0.01, max: 0.3 }
export const unseenBonus = { eggId: '', t: 0, pct: 0 }

/** one-off coins when a quirk egg hatches: heavy 3x, shiny 2x the clean-run style bonus of its creature (0 for plain / wobbly) */
export function hatchBonus(egg: EggData): number {
  const mult = egg.quirk === 'heavy' ? QUIRK.heavy.coins : egg.quirk === 'shiny' ? QUIRK.shiny.coins : 0
  const def = CREATURE_BY_ID[egg.creatureId]
  if (!mult || !def) return 0
  return Math.max(1, Math.round(def.income * (MUTATION_DEFS[egg.mutation]?.mult ?? 1) * 60 * BASE.cleanRunBonus * mult))
}

/** clean-run coin bonus multiplier for a streak: 2 = +10%, 3 = +20%, 4+ = +30% */
export const streakMult = (n: number): number => 1 + 0.1 * Math.min(3, Math.max(0, n - 1))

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
  /** tests / sim: income skips the bubbles and lands in the purse as before */
  private readonly autoCollect: boolean

  constructor(state: GameState, events: Events<GameEvents>, rng: Rng, opts: { autoCollect?: boolean } = {}) {
    this.autoCollect = !!opts.autoCollect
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
      if (egg.bought) return // a bought egg is not a run: no run stats or clean bonus (the Stand restock lives in stand.ts)
      const buddy = this.state.pens.find((c) => c.uid === this.state.buddy)
      if (buddy) this.addBond(buddy, BASE.bondBank)
      this.state.stats.runs++
      if (!clean) this.streak = 0
      if (clean) {
        this.streak++
        this.state.stats.cleanRuns++
        const def = CREATURE_BY_ID[egg.creatureId]
        const mult = MUTATION_DEFS[egg.mutation]?.mult ?? 1
        const unseen = unseenBonus.eggId === egg.id ? 1 + unseenBonus.pct : 1
        if (def) this.addCoins(Math.max(1, Math.round(def.income * mult * 60 * BASE.cleanRunBonus * streakMult(this.streak) * unseen)), true)
        this.addStamp('cleanRun')
        if (this.streak >= 3 && !this.streakToasted) {
          this.streakToasted = true
          const g = GUARDIANS.find((x) => x.biome === egg.biome)
          const text = (g && SYS.streak[g.id]) ?? SYS.streak.motherClover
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
      if (!u || owned.includes(u)) return
      owned.push(u)
      this.events.emit('unlock', { item: u, label: SYS.unlock[id] })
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

  private featherMult(): number { return 1 + FEATHER.income * this.state.feathers }

  incomePerSecond(): number {
    let sum = 0
    for (const c of this.state.pens) sum += this.creatureIncome(c)
    return sum * this.featherMult()
  }

  /** most coins a creature's bubble can hold */
  heldCap(c: CreatureInstance): number { return this.creatureIncome(c) * this.featherMult() * HELD_SECONDS }

  /** put `n` coins into the bubble; returns what did not fit */
  private hold(c: CreatureInstance, n: number): number {
    if (this.autoCollect) return n
    const have = c.held || 0
    const take = Math.max(0, Math.min(n, this.heldCap(c) - have))
    c.held = have + take
    return n - take
  }

  /** Move a creature's bubble into the purse. Returns the whole coins collected. */
  collect(uidStr: string, at?: { x: number; z: number }): number {
    const c = this.state.pens.find((x) => x.uid === uidStr)
    return c ? this.payOut([c], at) : 0
  }

  collectAll(at?: { x: number; z: number }): number { return this.payOut(this.state.pens, at) }

  private payOut(list: CreatureInstance[], at?: { x: number; z: number }): number {
    let n = 0
    for (const c of list) {
      const w = Math.floor(c.held || 0)
      if (w < 1) continue
      c.held = (c.held || 0) - w
      n += w
    }
    if (n < 1) return 0
    this.addCoins(n)
    this.events.emit('coins', { delta: n, total: this.state.coins })
    this.events.emit('coin:collect', { amount: n, at })
    return n
  }

  /** multiplier for the golden mutation chance (eggs.ts reads this); doubled at 10 feathers */
  goldenChanceMult(): number { return this.state.feathers >= FEATHER.goldenAt ? 2 : 1 }

  private baseIncubators(): number { return BASE.incubators + (this.state.feathers >= FEATHER.twoIncubatorsAt ? 1 : 0) }

  hatchMs(egg: EggData): number {
    const def = CREATURE_BY_ID[egg.creatureId]
    const base = (def?.hatchSeconds ?? 15) * 1000
    const ms = base * Math.max(MIN_HATCH_FACTOR, 1 - 0.12 * this.state.upgrades.lamp) / (1 + FEATHER.hatch * this.state.feathers) * (egg.quirk === 'heavy' ? QUIRK.heavy.hatch : 1)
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
    const fm = this.featherMult()
    for (const c of s.pens) this.incomeAcc += this.hold(c, this.creatureIncome(c) * fm * dt)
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

    const id = uid('c')
    const creature: CreatureInstance = { uid: id, defId: egg.creatureId, mutation: egg.mutation, bornAt: now, bond: 0, trait: traitIndex(id) }
    if (egg.origin) creature.origin = egg.origin
    ;(s.pens.length < this.penCapacity() ? s.pens : s.porch).push(creature)
    const key = `${creature.defId}:${creature.mutation}`
    const first = !s.book[key]
    s.book[key] = (s.book[key] ?? 0) + 1
    const firstEver = s.stats.hatches === 0
    if (!egg.bought) s.stats.hatches++ // project and Migration hatch gates count wild eggs only

    if (firstEver) this.addStamp('firstHatch')
    this.addStamp(`hatch:${creature.defId}`)
    if (creature.mutation !== 'plain') this.addStamp(`first${cap(creature.mutation)}`)
    const def = CREATURE_BY_ID[creature.defId]
    if (def && CREATURES.filter((c) => c.biome === def.biome && c.rarity !== 'epic').every((c) => s.stamps.includes(`hatch:${c.id}`))) {
      this.addStamp(`all${cap(def.biome)}`)
    }
    if (def?.rarity === 'epic' && !s.stamps.includes(`epic:${def.id}`)) {
      this.addStamp(`epic:${def.id}`)
      this.events.emit('toast', { text: SYS.epicFirst(def.name), tone: 'good' })
      if (CREATURES.filter((c) => c.rarity === 'epic').every((c) => s.stamps.includes(`epic:${c.id}`))) this.addStamp('allEpics')
    }
    if (s.tutorial === 3) s.tutorial = 4
    const hb = hatchBonus(egg)
    if (hb > 0 && egg.quirk) {
      this.addCoins(hb, true)
      this.events.emit('toast', { text: SYS.quirks.bonus(SYS.quirks[egg.quirk], hb), tone: 'good' })
    }

    this.fillIncubators(now)
    this.events.emit('hatch', { creature, first })
    this.events.emit('save', {})
    return creature
  }

  // ---------- creatures

  /** first pat of the local day gives BASE.bondFirstPat, later ones BASE.bondPerPat (same cooldown) */
  pat(uidStr: string, now = Date.now()): void {
    const s = this.state
    const c = s.pens.find((x) => x.uid === uidStr) ?? s.porch.find((x) => x.uid === uidStr)
    if (!c) return
    const last = this.lastPat.get(uidStr)
    if (last !== undefined && this.clock - last < PAT_COOLDOWN) return
    this.lastPat.set(uidStr, this.clock)
    const day = localDay(now)
    const first = c.patDay !== day
    c.patDay = day
    const up = this.addBond(c, first ? BASE.bondFirstPat : BASE.bondPerPat)
    s.stats.pats++
    if (s.tutorial === 4) s.tutorial = -1
    this.events.emit('creature:pat', { uid: uidStr, bondLevelUp: up })
  }

  /** the player took this creature's gift in the yard */
  bondGift(uidStr: string): void {
    const c = this.state.pens.find((x) => x.uid === uidStr) ?? this.state.porch.find((x) => x.uid === uidStr)
    if (c) this.addBond(c, BASE.bondGift)
  }

  /** bond only grows; emits 'bond:up' when the level rises. Returns whether it did. */
  private addBond(c: CreatureInstance, n: number): boolean {
    const before = bondLevel(c.bond)
    c.bond += n
    const after = bondLevel(c.bond)
    if (after >= 5) this.addStamp('bond5')
    if (after > before) this.events.emit('bond:up', { uid: c.uid, level: after })
    return after > before
  }

  /** write goodbyes to the album, newest first, keeping ALBUM_CAP */
  private remember(list: CreatureInstance[], how: AlbumEntry['how'], now: number): void {
    const s = this.state
    s.album.unshift(...list.map((c) => {
      const a: AlbumEntry = { uid: c.uid, defId: c.defId, mutation: c.mutation, bond: c.bond, days: Math.max(0, Math.floor((now - c.bornAt) / 86_400_000)), season: s.season, how, at: now }
      if (c.nick) a.nick = c.nick
      if (c.origin) a.origin = c.origin
      return a
    }))
    s.album.splice(ALBUM_CAP)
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

  /** Send a creature to the Sanctuary: album entry and 'goodbye' first (the UI's send-off), then the coins. */
  retire(uidStr: string, now = Date.now()): void {
    const s = this.state
    const gone = s.pens.find((x) => x.uid === uidStr) ?? s.porch.find((x) => x.uid === uidStr)
    if (!gone) return
    this.remember([gone], 'sanctuary', now)
    this.events.emit('goodbye', { uid: uidStr, how: 'sanctuary' })
    let i = s.pens.findIndex((x) => x.uid === uidStr)
    const list = i >= 0 ? s.pens : s.porch
    if (i < 0) i = s.porch.findIndex((x) => x.uid === uidStr)
    if (i < 0) return
    const [c] = list.splice(i, 1)
    if (c.held) { this.addCoins(Math.floor(c.held)); c.held = 0 }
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
    if (lvl >= UPGRADES[id].maxLevel) return Infinity
    // the yard only has slots for so many incubators; a further level would feed an egg that can never hatch
    if (id === 'nursery' && this.baseIncubators() + lvl >= YARDS.player.incubators.length) return Infinity
    return UPGRADES[id].cost(lvl)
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
    if (!p) return { ok: false, reason: SYS.unknownProject }
    if (s.projects.includes(id)) return { ok: false, reason: SYS.already }
    if (p.requires && !s.projects.includes(p.requires)) return { ok: false, reason: SYS.needsFirst(PROJECTS[p.requires].name) }
    if (s.stats.hatches < p.needsHatches) return { ok: false, reason: SYS.hatchFirst(p.needsHatches, s.stats.hatches) }
    if (s.coins < p.cost) return { ok: false, reason: SYS.needsCoins(p.cost) }
    return { ok: true }
  }

  fundProject(id: ProjectId): boolean {
    if (!this.canFund(id).ok) return false
    this.spend(PROJECTS[id].cost)
    this.state.projects.push(id)
    this.events.emit('project:funded', { id })
    this.events.emit('toast', { text: SYS.projectDone(PROJECTS[id].name), tone: 'good' })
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
    if (missing.length) reason = SYS.stillToDo(missing.join(', '))
    else if (s.stats.hatches < MIGRATE_HATCHES) reason = SYS.hatchFirst(MIGRATE_HATCHES, s.stats.hatches)
    else if (feathersGain < 1) reason = SYS.noFeather
    const next = s.feathers + feathersGain
    const resets = SYS.resets
    const perks = [
      next >= FEATHER.hedgeAt && SYS.perks[0],
      next >= FEATHER.twoIncubatorsAt && SYS.perks[1],
      next >= FEATHER.goldenAt && SYS.perks[2],
    ].filter((x): x is string => !!x)
    return {
      available: !reason, reason, feathersGain,
      keeps: [...SYS.keeps, ...perks],
      resets,
    }
  }

  /** Send the flock off to the far valley. Returns false when not available. */
  migrate(now = Date.now()): boolean {
    const p = this.migrationPreview()
    if (!p.available) return false
    const s = this.state
    // the flock flies off: every pen and porch creature goes in the album (with the season it lived in) before the wipe
    const flock = [...s.pens, ...s.porch]
    this.remember(flock, 'migration', now)
    for (const c of flock) this.events.emit('goodbye', { uid: c.uid, how: 'migration' })
    s.feathers += p.feathersGain
    s.season++
    s.coins = 0
    s.totalEarned = 0
    s.berries = 1
    s.pens = []
    s.porch = []
    s.basket = []
    s.buddy = null
    s.upgrades = { pens: 0, nursery: 0, lamp: 0, paws: s.upgrades.paws, pockets: s.upgrades.pockets, sneakers: s.upgrades.sneakers }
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
    // pay from the latest clock ever seen here (kept in counters, like statues): setting the clock back and forward again pays nothing twice
    const seen = Math.max(s.lastSeen, s.counters.seenMax ?? 0)
    const raw = (now - seen) / 1000
    const seconds = Number.isFinite(raw) ? Math.min(Math.max(raw, 0), BASE.offlineCapHours * 3600) : 0
    const fm = this.featherMult()
    let total = 0
    let over = 0
    for (const c of s.pens) {
      const n = this.creatureIncome(c) * fm * seconds * BASE.offlineRate
      total += n
      over += this.hold(c, n)
    }
    const coins = Math.floor(total)
    this.addCoins(Math.floor(over))
    const readyEggs = s.incubators.filter((_, i) => this.isReady(i, now)).length
    s.lastSeen = now
    if (Number.isFinite(now)) s.counters.seenMax = Math.max(seen, now)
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

/** local calendar date YYYY-MM-DD (the 'first pat of the day' key) */
export function localDay(t: number): string {
  const d = new Date(t)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const cap = (x: string): string => x[0].toLocaleUpperCase(LANG) + x.slice(1)

export function stampLabel(id: string): string {
  if (STAMPS[id]) return STAMPS[id]
  if (id === 'firstPrism') return SYS.prism.stamp
  if (id.startsWith('hatch:')) return `Hatched ${CREATURE_BY_ID[id.slice(6)]?.name ?? id.slice(6)}`
  if (id.startsWith('epic:')) return SYS.milestoneEpic(CREATURE_BY_ID[id.slice(5)]?.name ?? id.slice(5))
  if (id === 'allEpics') return 'All the epics'
  const biome = BIOMES.find((b) => id === `all${cap(b)}`)
  if (biome) return `All of ${BIOME_DEFS[biome].name}`
  if (id.startsWith('first')) return `First ${id.slice(5)} hatch`
  if (id === 'bond5') return 'Best Friends'
  if (id.startsWith('errand:')) return SYS.errand(MUTATION_DEFS[id.slice(7)]?.name ?? cap(id.slice(7)))
  return id
}

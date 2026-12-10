// DOM UI: title, HUD, panels, event feedback. Everything is plain DOM over the canvas (see ui.css).
import * as THREE from 'three'
import type { GameEvents } from '../core/events'
import { BIOME_DEFS, CREATURE_BY_ID, MUTATION_DEFS } from '../data/creatures'
import { BASE, PROJECTS, UPGRADES, bondLevel } from '../data/economy'
import * as Text from '../data/text'
import type { HatKind, MutationId, ProjectId, RivalId, UpgradeId } from '../data/types'
import { BIOMES, MUTATIONS } from '../data/types'
import type { Ctx, Interaction, Keeper, System } from '../game/context'
import { BIOME_LAYOUT, BOARD, YARDS } from '../game/layout'
import { SAVE_KEY, freshState } from '../game/state'
import { stampLabel, type Home, type OfflineReport } from '../systems/home'
import './ui.css'

export interface UI extends System {
  /** show the title screen; resolves when the player taps Play (first user gesture: unlock audio there) */
  title(): Promise<void>
  welcomeBack(r: OfflineReport): void
}

// Local copy; text.ts may export UI_TEXT with the same keys to override these.
const UI_LOCAL = {
  play: 'Play', credit: 'a Toonz game',
  board: 'Board', book: 'Book', settings: 'Settings', yard: 'Yard',
  requests: 'Requests', projects: 'Projects', shop: 'Shop', migration: 'Migration', stamps: 'Stamps',
  bringHome: 'Bring it home!', welcomeHome: 'Welcome home', newInBook: 'New in your Book!',
  safe: 'Safe!', clean: 'Clean run!', caught: 'Caught! Back to the fork.', village: 'Nook Village',
  noRequests: 'No requests right now. Check back after a hatch.', fund: 'Fund', done: 'Done', maxed: 'Maxed', buy: 'Buy',
  retire: 'Retire', sure: 'Sure?', yes: 'Yes', no: 'No', emptyYard: 'No creatures yet. Hatch an egg!',
  porch: 'Waiting on the porch', reqDone: 'Request done!', thanks: 'Thanks!', away: 'While you were away',
  sound: 'Sound', music: 'Music', haptics: 'Vibration', lowQuality: 'Low quality (faster)', leftHanded: 'Left-handed buttons',
  reset: 'Reset progress', resetSure: 'Erase everything?', resetFinal: 'Yes, erase it all', cancel: 'Cancel',
  berryShop: 'Berries distract guardians for a few seconds.', buyBerry: 'Buy a berry', unknown: '???',
  action: 'Action', berryLeft: 'No berries',
}
// Only flat string entries of UI_TEXT whose key we know override the local copy; the rest of its shape is used explicitly below.
const UT = (Text as unknown as { UI_TEXT?: Record<string, unknown> }).UI_TEXT ?? {}
const T: typeof UI_LOCAL = { ...UI_LOCAL }
for (const k of Object.keys(UI_LOCAL) as (keyof typeof UI_LOCAL)[]) if (typeof UT[k] === 'string') T[k] = UT[k] as string
const caughtLines = Array.isArray(UT.caught) ? (UT.caught as string[]) : [T.caught]
const resetAsk = (UT.confirmDialog as { reset?: string } | undefined)?.reset ?? T.resetSure

// ---------- tiny helpers
type Kid = string | Node | null | false | undefined
function h(tag: string, cls = '', ...kids: Kid[]): HTMLElement {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  for (const k of kids) if (k) e.append(k)
  return e
}
const icon = (k: 'coin' | 'berry') => h('i', `ic ${k}`)
const fmt = (n: number): string => {
  if (n < 10000) return String(Math.floor(n))
  const u = ['K', 'M', 'B', 'T']
  let i = -1
  while (n >= 1000 && i < u.length - 1) { n /= 1000; i++ }
  return (n < 100 ? n.toFixed(1).replace(/\.0$/, '') : Math.floor(n)) + u[i]
}
const rate = (n: number) => (n < 10 ? n.toFixed(1).replace(/\.0$/, '') : fmt(n))
const img = (path: string, alt = '') => {
  const i = document.createElement('img')
  i.src = `${import.meta.env.BASE_URL}img/${path}`
  i.alt = alt
  i.draggable = false
  return i
}
const COLORS = ['#ffc928', '#ff8a3d', '#ff4d8d', '#5ec8ff', '#4cc552', '#8e44ec']
const hue = (s: string) => COLORS[[...s].reduce((a, c) => a + c.charCodeAt(0), 0) % COLORS.length]
const pick = <A>(a: readonly A[]): A => a[Math.floor(Math.random() * a.length)]

const PHASE_ICON = { dawn: '🌅', day: '☀️', shower: '🌧️', dusk: '🌇', night: '🌙' } as const
const PHASE_NAME = { dawn: 'Dawn', day: 'Sunny', shower: 'Rain', dusk: 'Dusk', night: 'Night' } as const
const PHASE_MUT: Partial<Record<keyof typeof PHASE_ICON, string>> = { dawn: 'dewy', shower: 'mossy', night: 'starry' }
const ACT_ICON: Record<string, string> = { Grab: '🥚', Tag: '👋', Pat: '💗', Hatch: '🐣', Board: '📋' }

interface MigrationPreview { available: boolean; reason: string; feathersGain: number; keeps: string[]; resets: string[] }
type HomeMigration = { migrationPreview(): MigrationPreview; migrate(): void }
const MIGRATE_BIOME_PROJECTS: ProjectId[] = ['boardwalk', 'lanterns', 'ladder']
const MIGRATE_HATCHES = 25
const FAREWELL_LINES = ['They will be fine.', 'Bram measured the valley twice.', 'Nobody cried. The porch light was just bright.']

type PanelKind = 'board' | 'book' | 'settings' | 'wardrobe'

const BIOME_PROJECT: Partial<Record<string, ProjectId>> = { marsh: 'boardwalk', woods: 'lanterns', bluffs: 'ladder' }
// hat colours of the keeper models (src/entities/keeperModel.ts)
const RIVAL_COL: Record<RivalId, string> = { tansy: '#ff3d6b', bram: '#2f7bff', nell: '#8fe05a' }
const BUDDY_PERK: Record<string, string> = {
  meadow: 'Buddy perk: you run a little faster.',
  marsh: 'Buddy perk: guardians notice you slower.',
  woods: 'Buddy perk: cones show from further, hiding works closer.',
  bluffs: 'Buddy perk: +1 berry.',
}
const HATS: { kind: HatKind; name: string; hint: string }[] = [
  { kind: 'beanie', name: 'Beanie', hint: 'You start with this one.' },
  { kind: 'bow', name: 'Bow', hint: 'Win a dare against Tansy.' },
  { kind: 'cap', name: 'Cap', hint: 'Win a dare against Bram.' },
  { kind: 'straw', name: 'Straw hat', hint: 'Win a dare against Nell.' },
]
const COLOURS: { c: string; name: string; hint: string }[] = [
  { c: '#ffc928', name: 'Butter', hint: 'You start with this one.' },
  { c: '#ff4d6d', name: 'Berry', hint: 'Win a dare against anyone.' },
  { c: '#ffd23f', name: 'Sunflower', hint: 'Hatch a golden egg.' },
  { c: '#7ed957', name: 'Clover', hint: 'Hatch every meadow creature.' },
  { c: '#3d8bff', name: 'Puddle', hint: 'Hatch every marsh creature.' },
  { c: '#8e44ec', name: 'Dusk', hint: 'Hatch every woods creature.' },
  { c: '#ff6b35', name: 'Ember', hint: 'Hatch every bluffs creature.' },
  { c: '#ffffff', name: 'Cloud', hint: 'Make best friends: bond level 5.' },
  { c: '#2b1d3a', name: 'Close call', hint: 'Get away with a near miss.' },
]

export function createUI(ctx: Ctx, home: Home): UI {
  const st = ctx.state
  const ev = ctx.events
  const root = h('div', 'ui pre')
  ctx.hud.appendChild(root)
  const layer = (cls: string) => root.appendChild(h('div', cls))
  const applyLefty = () => root.classList.toggle('lefty', st.settings.leftHanded)
  applyLefty()

  let W = window.innerWidth
  let H = window.innerHeight
  window.addEventListener('resize', () => { W = window.innerWidth; H = window.innerHeight })
  const v3 = new THREE.Vector3()
  /** world -> css px; behind = point is behind the camera */
  const toScreen = (x: number, y: number, z: number) => {
    v3.set(x, y, z).project(ctx.camera)
    const behind = v3.z > 1
    return { x: (v3.x * 0.5 + 0.5) * W * (behind ? -1 : 1), y: (-v3.y * 0.5 + 0.5) * H * (behind ? -1 : 1), behind, nx: v3.x * (behind ? -1 : 1), ny: v3.y * (behind ? -1 : 1) }
  }

  // ================= HUD =================
  const tl = h('div', 'tl hud-part')
  const coinPill = h('div', 'pill hit')
  const coinNum = h('span', '', '0')
  const incSpan = h('small', '')
  coinPill.append(icon('coin'), coinNum, incSpan)
  const dayChip = h('div', 'chip')
  const dayIcon = h('span', 'em')
  const dayText = h('span')
  dayChip.append(dayIcon, dayText)
  const goalChip = h('button', 'chip goal hit')
  const goalText = h('span')
  const goalBar = h('i')
  const fundPill = h('span', 'fundpill', T.fund)
  fundPill.hidden = true
  goalChip.append(h('div', 'gt', h('span', 'em', '⭐'), goalText, fundPill), h('div', 'bar', goalBar))
  const topRow = h('div', 'row')
  const buddyImg = document.createElement('img')
  buddyImg.draggable = false
  const buddyChip = h('div', 'buddychip', buddyImg)
  buddyChip.hidden = true
  const featherNum = h('span', '', '0')
  const featherPill = h('div', 'pill sm feathers', h('span', 'em', '🪶'), featherNum)
  featherPill.hidden = true
  featherPill.title = 'Feathers'
  topRow.append(coinPill, featherPill)
  tl.append(topRow, h('div', 'row', dayChip, buddyChip), goalChip)

  const tr = h('div', 'tr hud-part')
  const mkRound = (emoji: string, label: string, kind: PanelKind, color: string) => {
    const b = h('button', `btn round ${color}`, emoji)
    b.setAttribute('aria-label', label)
    b.addEventListener('click', () => openPanel(kind))
    return b
  }
  tr.append(mkRound('🧢', 'Wardrobe', 'wardrobe', 'pink'), mkRound('📋', T.board, 'board', 'sky'), mkRound('📖', T.book, 'book', 'sun'), mkRound('⚙️', T.settings, 'settings', 'cream'))

  const tc = h('div', 'tc hud-part')
  const carryBan = h('div', 'bubble carry')
  const carryEgg = h('i', 'egg')
  const carryMut = h('span', 'badge')
  carryBan.append(carryEgg, h('span', '', T.bringHome), carryMut)
  const streakChip = h('div', 'bubble streakchip')
  const hintBan = h('div', 'bubble hint')
  const hintStep = h('span', 'step')
  const hintText = h('span')
  hintBan.append(hintStep, hintText)
  const dareChip = h('div', 'bubble darechip')
  tc.append(dareChip, carryBan, streakChip, hintBan)
  carryBan.hidden = hintBan.hidden = dareChip.hidden = streakChip.hidden = true

  const br = h('div', 'br hud-part')
  const actBtn = h('button', 'btn act off')
  const actIcon = h('span', 'big', '✨')
  const actLabel = h('span', '', T.action)
  actBtn.append(actIcon, actLabel)
  const berryBtn = h('button', 'btn berry-btn off')
  const berryCount = h('span', 'n', '0')
  berryBtn.append(icon('berry'), berryCount)
  berryBtn.style.fontSize = '28px'
  br.append(berryBtn, actBtn)
  actBtn.addEventListener('pointerdown', (e) => {
    e.preventDefault()
    if (!ctx.currentInteraction) return
    ctx.input.trigger('action')
    if (st.settings.haptics) navigator.vibrate?.(10)
    actBtn.classList.remove('press'); void actBtn.offsetWidth; actBtn.classList.add('press')
  })
  berryBtn.addEventListener('pointerdown', (e) => {
    e.preventDefault()
    if (st.berries <= 0) return
    ctx.input.trigger('berry')
    berryBtn.classList.remove('press'); void berryBtn.offsetWidth; berryBtn.classList.add('press')
  })
  let goalFund: 'projects' | 'shop' | null = null
  goalChip.addEventListener('click', () => {
    const t = goalText.textContent ?? ''
    if (goalFund) openPanel('board', goalFund)
    else if (/fund|project|mend|hang|light|trim|build/i.test(t)) openPanel('board', 'projects')
    else if (/upgrade|pen|lamp|incubator|pocket|paws|buy/i.test(t)) openPanel('board', 'shop')
    else if (/book|creature|hatch|pat|bond/i.test(t)) openPanel('book', 'book')
    else openPanel('board', 'requests')
  })

  const arrow = h('div', 'edge-arrow')
  arrow.append(h('i', '', '▶'))
  const dareArrow = h('div', 'edge-arrow dare')
  dareArrow.append(h('i', '', '▶'))
  const arrowLbl = h('div', 'tut-lbl')
  const tutMark = h('div', 'tut-mark')
  const tutMarkText = h('b')
  tutMark.append(h('div', 'tut-bob', tutMarkText, h('i', '', '▼')))
  const worldLayer = layer('world')
  worldLayer.style.cssText = 'position:absolute;inset:0;pointer-events:none;overflow:hidden'
  const toasts = layer('toasts')
  const notes = layer('notes') // small bottom-centre banners (biome entry, duplicate hatch)
  root.append(tl, tr, tc, br, arrow, dareArrow, arrowLbl, tutMark)
  // keep banners above hud parts but below panels
  root.append(worldLayer, toasts, notes)

  // ---------- HUD update
  let shownCoins = st.coins
  let incTimer = 0
  let buddyKey: string | null | undefined
  let lastKey = ''
  let lastStreak = 0
  const setText = (el: HTMLElement, s: string) => { if (el.textContent !== s) el.textContent = s }

  /** set by the welcome letter: point at the incubators until the player gets there */
  let pointAt: { x: number; z: number } | null = null
  const goalTarget = (): { x: number; z: number } | null => {
    if (ctx.player.carrying) return YARDS.player.mat
    if (pointAt) return pointAt
    switch (st.tutorial) {
      case 0: case 1: return BIOME_LAYOUT.meadow.nest
      case 2: return BIOME_LAYOUT.meadow.nest // carrying is handled above: empty-handed at step 2 means the egg was dropped
      case 3: return YARDS.player.incubators[0]
      case 4: return YARDS.player.pens[0]
      default: return null
    }
  }

  const updateHud = (dt: number) => {
    // coins count-up
    const diff = st.coins - shownCoins
    shownCoins = Math.abs(diff) < 0.5 ? st.coins : shownCoins + diff * Math.min(1, dt * 7)
    setText(coinNum, fmt(shownCoins))
    setText(berryCount, String(st.berries))
    featherPill.hidden = !(st.feathers > 0)
    setText(featherNum, String(st.feathers))
    berryBtn.classList.toggle('off', st.berries <= 0)

    if (st.buddy !== buddyKey) {
      buddyKey = st.buddy
      const b = st.pens.find((c) => c.uid === st.buddy)
      buddyChip.hidden = !b
      if (b) {
        buddyImg.src = `${import.meta.env.BASE_URL}img/creatures/${b.defId}.webp`
        buddyChip.title = `Buddy: ${b.nick ?? CREATURE_BY_ID[b.defId]?.name ?? ''}`
      }
    }

    incTimer -= dt
    if (incTimer <= 0) {
      incTimer = 0.4
      const inc = home.incomePerSecond()
      setText(incSpan, inc > 0 ? `+${rate(inc)}/s` : '')
      const g = home.nextGoal()
      goalFund = g.fund ? (Object.values(PROJECTS).some((p) => g.text.startsWith(p.name)) ? 'projects' : 'shop') : null
      fundPill.hidden = !goalFund
      goalChip.classList.toggle('fundable', !!goalFund)
      setText(goalText, g.fund ? g.text.replace(/ - open the Board to fund$/, '') : g.text)
      goalChip.hidden = !g.text || ctx.state.tutorial >= 0
      goalBar.style.width = `${Math.round(Math.max(0, Math.min(1, g.progress)) * 100)}%`
      // day chip + forecast
      const d = ctx.day
      const soon = d.secondsLeft < 90
      const ph = soon ? d.next : d.phase
      const mut = PHASE_MUT[ph]
      const label = soon ? `${PHASE_NAME[ph]} soon` : PHASE_NAME[ph]
      setText(dayIcon, PHASE_ICON[ph])
      setText(dayText, mut ? `${label}: ${mut} eggs` : label)
    }

    // action button
    const it: Interaction | null = ctx.currentInteraction
    const label = it?.label ?? T.action
    actBtn.classList.toggle('off', !it)
    setText(actLabel, label)
    setText(actIcon, it ? (ACT_ICON[label] ?? '✨') : '·')

    // carry banner
    const c = ctx.player.carrying
    const key = c ? c.id : ''
    carryBan.hidden = !c || st.tutorial >= 0 // the tutorial hint says it
    if (key !== lastKey) {
      lastKey = key
      if (c) {
        const def = CREATURE_BY_ID[c.creatureId]
        const [a, b] = def?.eggColors ?? ['#fff', '#ccc']
        carryEgg.style.setProperty('--a', a); carryEgg.style.setProperty('--b', b)
        const m = MUTATION_DEFS[c.mutation]
        carryMut.hidden = c.mutation === 'plain'
        carryMut.textContent = m.name
        carryMut.style.setProperty('--tint', m.tint)
      }
    }
    // hot streak chip: tiny eggs, one per clean bank (max 4), only while streak >= 2
    const sk = home.streak
    streakChip.hidden = sk < 2
    if (sk !== lastStreak) {
      lastStreak = sk
      streakChip.replaceChildren(...Array.from({ length: Math.min(sk, 4) }, () => h('i', 'egg mini')), h('b', '', `${Math.min(sk, 4)}x${sk > 4 ? '+' : ''}`))
      streakChip.style.setProperty('--s', String(1 + 0.08 * Math.min(sk - 2, 2)))
    }
    // tutorial hint
    const tut = st.tutorial
    const hint = tut >= 0 && (c ? 'Bring it home! Follow the arrow' : tut === 2 ? 'Dropped it! Grab an egg again.' : Text.TUTORIAL[tut])
    hintBan.hidden = !hint
    if (hint) { setText(hintStep, `${tut + 1} / ${Text.TUTORIAL.length}`); setText(hintText, hint) }
  }

  // ---------- edge arrow
  const placeArrow = (arrow: HTMLElement, t: { x: number; z: number } | null, onNear?: () => void) => {
    const p = ctx.player.pos
    if (!t || ctx.modal || Math.hypot(t.x - p.x, t.z - p.z) < 3.5) {
      if (t && !ctx.modal) onNear?.()
      arrow.classList.remove('on')
      return null
    }
    const s = toScreen(t.x, 1.6, t.z)
    const mx = 40, mt = 78, mb = 60
    const inside = !s.behind && s.x > mx && s.x < W - mx && s.y > mt && s.y < H - mb
    let x = s.x, y = s.y - 28, rot = 90
    if (!inside) {
      const cx = W / 2, cy = H / 2
      // nx/ny are already flipped for points behind the camera, so they give the true screen direction
      let dx = s.nx * cx, dy = -s.ny * cy
      if (dx === 0 && dy === 0) dy = 1
      const k = Math.min((W / 2 - mx) / Math.abs(dx || 1e-6), (H / 2 - Math.max(mt, mb)) / Math.abs(dy || 1e-6))
      x = cx + dx * k; y = cy + dy * k
      rot = (Math.atan2(dy, dx) * 180) / Math.PI
      // keep the edge arrow off the bubble / top-left stack: slide it just past their far side
      for (const el of [tc, tl, tr, br]) {
        const r = el.getBoundingClientRect()
        if (r.width > 0 && x > r.left - 30 && x < r.right + 30 && y > r.top - 30 && y < r.bottom + 30) y = r.top < H / 2 ? r.bottom + 32 : r.top - 32
      }
    }
    arrow.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${rot.toFixed(0)}deg)`
    arrow.classList.add('on')
    return { x, y, rot }
  }
  const TUT_LABEL = ['Eggs here!', 'Eggs here!', 'Home!', 'Incubator!', 'Pat me!']
  /** tutorial guide: bouncing world marker when the target is on screen, else a labelled edge arrow */
  const placeTutorial = (t: { x: number; z: number }) => {
    const p = ctx.player.pos
    const d = Math.hypot(t.x - p.x, t.z - p.z)
    const s = toScreen(t.x, 0, t.z)
    const mt = 78, mb = 60, mx = 40
    const inside = !s.behind && s.x > mx && s.x < W - mx && s.y > mt + 40 && s.y < H - mb
    if (inside && d >= 2.5) {
      arrow.classList.remove('on'); arrowLbl.classList.remove('on')
      const top = toScreen(t.x, 2.6, t.z)
      const me = toScreen(p.x, 1, p.z)
      let y = top.y
      // never sit on the player: lift above their head
      if (Math.abs(top.x - me.x) < 70 && y > me.y - 110 && y < me.y + 40) y = me.y - 110
      setText(tutMarkText, TUT_LABEL[ctx.state.tutorial] ?? '')
      tutMark.style.transform = `translate(${top.x.toFixed(1)}px, ${Math.max(y, tc.getBoundingClientRect().bottom + 84).toFixed(1)}px)`
      tutMark.classList.add('on')
      return
    }
    tutMark.classList.remove('on')
    const a = placeArrow(arrow, t)
    if (!a) { arrowLbl.classList.remove('on'); return }
    // label sits beside the arrow (toward screen centre in x) so it never lands on the player
    arrowLbl.style.transform = `translate(${(a.x + (a.x < W / 2 ? 64 : -64)).toFixed(1)}px, ${a.y.toFixed(1)}px)`
    setText(arrowLbl, `${Math.round(d)} m`)
    arrowLbl.classList.add('on')
  }
  /** running dare: points at the ribbon egg's nest, then at our mat once we carry it */
  let dare: { by: RivalId; eggId: string; biome: keyof typeof BIOME_LAYOUT } | null = null
  const updateArrow = () => {
    const t = dare ? null : goalTarget()
    if (t && st.tutorial >= 0 && !pointAt && !ctx.modal) placeTutorial(t)
    else {
      tutMark.classList.remove('on'); arrowLbl.classList.remove('on')
      placeArrow(arrow, t, () => { pointAt = null })
    }
    placeArrow(dareArrow, dare ? (ctx.player.carrying?.id === dare.eggId ? YARDS.player.mat : BIOME_LAYOUT[dare.biome].nest) : null)
  }

  // ================= modal plumbing =================
  let panel: { el: HTMLElement; close(): void } | null = null
  let overlays = 0 // reveal / letter cards
  const syncModal = () => {
    const m = !!panel || overlays > 0
    if (m !== ctx.modal) { ctx.modal = m; if (m) ctx.input.reset() }
  }

  /** generic backdrop + card; returns close fn */
  const showCard = (card: HTMLElement, onClose?: () => void, dismissOnBackdrop = true) => {
    const bd = h('div', 'backdrop')
    bd.appendChild(card)
    root.appendChild(bd)
    let closed = false
    const close = () => {
      if (closed) return
      closed = true
      bd.classList.add('out')
      setTimeout(() => bd.remove(), 160)
      onClose?.()
    }
    if (dismissOnBackdrop) bd.addEventListener('pointerdown', (e) => { if (e.target === bd) close() })
    return { bd, close }
  }

  // ================= panels =================
  let kind: PanelKind = 'board'
  const tab: Record<PanelKind, string> = { board: 'requests', book: 'book', settings: '', wardrobe: '' }
  let bookDetail: string | null = null
  let confirmUid: string | null = null
  let resetStep = 0
  let body: HTMLElement
  let wallet: HTMLElement
  let walletCoins: HTMLElement, walletBerries: HTMLElement
  let tabsEl: HTMLElement
  let titleEl: HTMLElement
  let lastSig = ''
  let wardHint = ''

  const TABS: Record<PanelKind, [string, string][]> = {
    board: [['requests', T.requests], ['projects', T.projects], ['shop', T.shop], ['migration', T.migration]],
    book: [['book', T.book], ['stamps', T.stamps], ['yard', T.yard]],
    settings: [],
    wardrobe: [],
  }

  function openPanel(k: PanelKind, tb?: string) {
    if (panel) panel.close()
    kind = k
    if (tb) tab[k] = tb
    bookDetail = null; confirmUid = null; resetStep = 0
    const card = h('div', `panel${k === 'settings' || k === 'wardrobe' ? ' narrow' : ''}`)
    titleEl = h('h2')
    tabsEl = h('div', 'tabs')
    walletCoins = h('span'); walletBerries = h('span')
    wallet = h('div', 'wallet', icon('coin'), walletCoins, icon('berry'), walletBerries)
    const x = h('button', 'btn x', '✕')
    x.setAttribute('aria-label', 'Close')
    const head = h('div', 'ph', titleEl, tabsEl, wallet, x)
    body = h('div', 'pb')
    card.append(head, body)
    const { bd, close } = showCard(card, () => { panel = null; syncModal() })
    bd.classList.toggle('wr', k === 'wardrobe')
    wardHint = ''
    x.addEventListener('click', close)
    panel = { el: card, close }
    syncModal()
    renderPanel(true)
  }

  const goBook = (id: string | null) => { bookDetail = id; renderPanel(true) }

  function renderPanel(resetScroll = false) {
    if (!panel) return
    const sc = body.scrollTop
    titleEl.textContent = { board: T.board, book: T.book, settings: T.settings, wardrobe: 'Wardrobe' }[kind]
    tabsEl.replaceChildren(
      ...TABS[kind].map(([id, label]) => {
        const b = h('button', `tab${tab[kind] === id ? ' on' : ''}`, label)
        b.addEventListener('click', () => { tab[kind] = id; bookDetail = null; confirmUid = null; renderPanel(true) })
        return b
      }),
    )
    wallet.hidden = kind === 'settings' || kind === 'wardrobe'
    const t = tab[kind]
    const content =
      kind === 'board' ? (t === 'requests' ? viewRequests() : t === 'projects' ? viewProjects() : t === 'migration' ? viewMigration() : viewShop())
      : kind === 'book' ? (t === 'book' ? (bookDetail ? viewDetail(bookDetail) : viewBook()) : t === 'stamps' ? viewStamps() : viewYard())
      : kind === 'wardrobe' ? viewWardrobe()
      : viewSettings()
    body.replaceChildren(content)
    body.scrollTop = resetScroll ? 0 : sc
    lastSig = panelSig()
  }

  const panelSig = () => {
    const afford = Object.keys(UPGRADES).map((id) => (st.coins >= home.upgradeCost(id as UpgradeId) ? 1 : 0)).join('')
      + Object.keys(PROJECTS).map((id) => (home.canFund(id as ProjectId).ok ? 1 : 0)).join('')
      + (st.coins >= BASE.berryCost ? 1 : 0)
    return [
      afford, st.berries, st.projects.length, st.requests.map((r) => r.id + r.have).join(), JSON.stringify(st.upgrades),
      st.pens.map((p) => p.uid + p.bond).join(), st.porch.length, Object.keys(st.book).length, st.stamps.length, st.stats.hatches,
      st.feathers, st.season, st.buddy, st.wardrobe.hat, st.wardrobe.colour, st.wardrobe.owned.length,
    ].join('|')
  }

  // ---- Board
  const avatar = (name: string) => {
    const a = h('span', 'avatar', name.replace(/^(Grandpa|Mayor) /, '').charAt(0).toUpperCase())
    a.style.setProperty('--c', hue(name))
    return a
  }
  function viewRequests() {
    if (!st.requests.length) return h('div', 'empty', T.noRequests)
    const g = h('div', 'grid')
    for (const r of st.requests.slice(0, 3)) {
      const bar = h('i'); bar.style.width = `${Math.min(100, (r.have / Math.max(1, r.need)) * 100)}%`
      const rew = h('div', 'rew')
      if (r.reward.coins) rew.append(h('span', 'badge', icon('coin'), ` ${fmt(r.reward.coins)}`))
      if (r.reward.berries) rew.append(h('span', 'badge', icon('berry'), ` ${r.reward.berries}`))
      if (r.reward.stamp) rew.append(h('span', 'badge', `★ ${stampLabel(r.reward.stamp)}`))
      g.append(h('div', 'card',
        h('div', 'who', avatar(r.by), h('b', '', r.by)),
        h('p', 'grow', r.text),
        h('div', 'bar', bar),
        h('div', 'small', `${Math.min(r.have, r.need)} / ${r.need}`),
        rew))
    }
    return g
  }
  const PROJECT_BIOME: Partial<Record<ProjectId, string>> = { boardwalk: 'marsh', lanterns: 'woods', ladder: 'bluffs' }
  function viewProjects() {
    const g = h('div', 'grid')
    const meadow = h('div', 'card done biome')
    meadow.append(img('biomes/meadow.webp', 'Meadow'), h('h3', '', 'Sunny Meadow'), h('p', 'grow', 'Home. Where every nest starts.'), h('span', 'stamp', 'Open'))
    g.append(meadow)
    for (const p of Object.values(PROJECTS)) {
      const done = st.projects.includes(p.id)
      const locked = !done && !!p.requires && !st.projects.includes(p.requires)
      const can = home.canFund(p.id)
      const card = h('div', `card${done ? ' done' : ''}${locked ? ' locked' : ''}`)
      const biome = PROJECT_BIOME[p.id]
      if (biome) {
        card.classList.add('biome')
        card.append(img(`biomes/${biome}.webp`, biome))
        if (done) card.append(h('span', 'stamp', 'Open'))
        else if (locked) card.append(h('span', 'lock', '🔒'))
      }
      card.append(h('h3', '', p.name), h('div', 'who', avatar(p.by), h('span', '', p.by)), h('p', 'grow', p.blurb))
      if (done) { if (!biome) card.append(h('span', 'ribbon', T.done)) }
      else {
        card.append(h('div', 'small', `Hatched ${Math.min(st.stats.hatches, p.needsHatches)} / ${p.needsHatches}`))
        if (locked) card.append(h('div', 'small', `🔒 Needs: ${PROJECTS[p.requires!].name}`))
        const b = h('button', `btn pink sm${can.ok ? '' : ' off'}`, T.fund + ' ', icon('coin'), ` ${fmt(p.cost)}`)
        b.addEventListener('click', () => {
          if (!home.canFund(p.id).ok) return
          if (home.fundProject(p.id)) { ctx.fx.burst('confetti', ctx.player.pos, 20); renderPanel() }
        })
        card.append(b)
        if (!can.ok && can.reason && !locked) card.append(h('div', 'small', can.reason))
      }
      g.append(card)
    }
    return g
  }
  function viewShop() {
    const g = h('div', 'grid')
    for (const u of Object.values(UPGRADES)) {
      const lvl = st.upgrades[u.id]
      const maxed = lvl >= u.maxLevel
      const cost = home.upgradeCost(u.id)
      const pips = h('div', 'pips')
      for (let i = 0; i < u.maxLevel; i++) pips.append(h('i', i < lvl ? 'on' : ''))
      const card = h('div', 'card', h('h3', '', u.name), h('p', 'grow', u.blurb), pips)
      const can = !maxed && st.coins >= cost
      const b = h('button', `btn leaf sm${can ? '' : ' off'}`)
      if (maxed) b.append(T.maxed)
      else b.append(T.buy + ' ', icon('coin'), ` ${fmt(cost)}`)
      b.addEventListener('click', () => { if (!maxed && st.coins >= home.upgradeCost(u.id) && home.buyUpgrade(u.id)) renderPanel() })
      card.append(b)
      g.append(card)
    }
    const full = st.berries >= home.berriesMax()
    const bb = h('button', `btn pink sm${st.coins >= BASE.berryCost && !full ? '' : ' off'}`, full ? 'Full' : T.buyBerry + ' ', !full && icon('coin'), !full && ` ${BASE.berryCost}`)
    bb.addEventListener('click', () => { if (home.buyBerry()) renderPanel() })
    g.append(h('div', 'card', h('h3', '', 'Berries'), h('p', 'grow', T.berryShop), h('div', 'small', `${st.berries} / ${home.berriesMax()}`), bb))
    return g
  }

  // ---- Migration
  const mig = home as unknown as HomeMigration
  let migConfirm = false
  const migBar = (label: string, have: number, need: number) => {
    const bar = h('i'); bar.style.width = `${Math.min(100, (have / need) * 100)}%`
    return h('div', 'migrow', h('div', 'small', `${label} ${Math.min(have, need)} / ${need}`), h('div', 'bar', bar))
  }
  const list = (title: string, items: string[]) => h('div', 'migcol', h('h3', '', title), h('ul', '', ...items.map((i) => h('li', '', i))))
  function viewMigration() {
    const pv = mig.migrationPreview()
    const wrap = h('div', 'mig')
    if (!pv.available) {
      wrap.append(
        h('div', 'card migcard',
          h('h3', '', 'Not yet'),
          h('p', '', pv.reason || 'The flock is not ready to leave.'),
          h('p', '', 'Once the valley is open and the yard has seen some hatching, your creatures will want to see how far the wind carries them. Everyone leaves a feather behind.'),
          migBar('Biomes funded', st.projects.filter((p) => MIGRATE_BIOME_PROJECTS.includes(p)).length, MIGRATE_BIOME_PROJECTS.length),
          migBar('Hatches', st.stats.hatches, MIGRATE_HATCHES)))
      return wrap
    }
    wrap.append(h('p', 'miglead', `The flock has been standing at the gate since breakfast. Season ${st.season + 1} is out there.`))
    wrap.append(h('div', 'migcols', list('You keep', pv.keeps), list('Starts over', pv.resets)))
    wrap.append(h('div', 'card migcard feather', h('h3', '', `🪶 ${pv.feathersGain} feather${pv.feathersGain === 1 ? '' : 's'}`),
      h('p', '', 'Feathers stay with you for good. Each one adds 5% income and 2% hatch speed, and a few of them quietly fix things around the yard.')))
    const go = h('button', 'btn pink big', migConfirm ? 'Yes, send them off' : 'Start the Migration')
    go.addEventListener('click', () => {
      if (!migConfirm) { migConfirm = true; renderPanel(); return }
      migConfirm = false
      farewellIds = st.pens.map((p) => p.defId)
      mig.migrate()
    })
    const no = h('button', 'btn cream sm', 'Not yet')
    no.addEventListener('click', () => { migConfirm = false; renderPanel() })
    wrap.append(h('div', 'migact', go, migConfirm && no))
    return wrap
  }

  // ---- farewell
  let farewellIds: string[] = []
  ev.on('migrate', ({ feathers, season }) => {
    panel?.close()
    const ids = [...new Set(farewellIds.length ? farewellIds : Object.keys(CREATURE_BY_ID).slice(0, 8))].slice(0, 10)
    farewellIds = []
    const sky = h('div', 'farewell')
    ids.forEach((id, i) => {
      const c = img(`creatures/${id}.webp`)
      c.className = 'fw-c'
      c.style.setProperty('--i', String(i))
      sky.append(c)
    })
    const lines = h('div', 'fw-lines', ...FAREWELL_LINES.map((l, i) => { const p = h('p', '', l); p.style.animationDelay = `${1.2 + i * 1.6}s`; return p }))
    const ok = h('button', 'btn sun', 'Back to the yard')
    const done = h('div', 'fw-card', h('h2', '', `Season ${season} begins`), h('p', '', `${feathers} feather${feathers === 1 ? '' : 's'} in the pocket. The pens are empty and the porch light is on.`), ok)
    sky.append(lines, done)
    overlays++; syncModal()
    root.append(sky)
    ok.addEventListener('click', () => { sky.classList.add('out'); setTimeout(() => sky.remove(), 400); overlays--; syncModal() })
  })

  // ---- Book
  const hatched = (id: string) => MUTATIONS.some((m) => (st.book[`${id}:${m}`] ?? 0) > 0)
  function viewBook() {
    const g = h('div', 'grid tiles')
    for (const def of Object.values(CREATURE_BY_ID)) {
      const got = hatched(def.id)
      const t = h('button', `tile${got ? '' : ' dark'}`, img(`creatures/${def.id}.webp`, got ? def.name : '?'), !got && h('span', 'q', '?'), got && h('span', 'nm', def.name))
      t.addEventListener('click', () => goBook(def.id))
      g.append(t)
    }
    return g
  }
  const mutBadge = (m: MutationId) => {
    const b = h('span', 'badge', MUTATION_DEFS[m].name)
    b.style.setProperty('--tint', MUTATION_DEFS[m].tint)
    return b
  }
  function viewDetail(id: string) {
    const def = CREATURE_BY_ID[id]
    const got = hatched(id)
    const por = h('div', `portrait${got ? '' : ' tile dark'}`, img(`creatures/${id}.webp`))
    const stamps = h('div', 'stamps')
    for (const m of MUTATIONS) {
      const n = st.book[`${id}:${m}`] ?? 0
      const s = h('div', `mstamp${n ? '' : ' no'}`, n ? MUTATION_DEFS[m].name : '?')
      s.style.setProperty('--tint', MUTATION_DEFS[m].tint)
      stamps.append(s)
    }
    const back = h('button', 'btn sm cream', '← ' + T.book)
    back.addEventListener('click', () => goBook(null))
    const info = h('div', '')
    if (got) {
      info.append(
        h('h3', '', def.name),
        h('div', 'meta', h('span', `badge rar-${def.rarity}`, def.rarity), ' ', h('span', 'badge', BIOME_DEFS[def.biome].name)),
        h('p', '', def.quirk),
        h('div', '', icon('coin'), ` ${fmt(def.income)}/s`),
        h('div', 'small', 'Mutation stamps'),
        stamps)
    } else info.append(h('h3', '', T.unknown), h('p', '', `Found in ${BIOME_DEFS[def.biome].name}. Hatch one to fill this page.`))
    return h('div', '', back, h('div', 'detail', por, info))
  }
  function viewStamps() {
    const row = h('div', 'stamprow')
    const ids = [...new Set([...Object.keys(Text.STAMPS), ...st.stamps])]
    for (const id of ids) {
      const label = stampLabel(id)
      const on = st.stamps.includes(id)
      row.append(h('div', '', h('div', `mstamp stampbig${on ? ' on' : ' no'}`, on ? label : '?'), h('div', 'small', on ? '' : label)))
    }
    return row
  }

  // ---- Yard
  const incomeOf = (c: { defId: string; mutation: MutationId; bond: number }) =>
    CREATURE_BY_ID[c.defId].income * MUTATION_DEFS[c.mutation].mult * (1 + BASE.bondIncomePerLevel * bondLevel(c.bond))
  function yardRow(c: (typeof st.pens)[number], porch: boolean) {
    const def = CREATURE_BY_ID[c.defId]
    const lvl = bondLevel(c.bond)
    const hearts = h('div', '')
    for (let i = 0; i < 5; i++) hearts.append(h('span', `heart${i < lvl ? '' : ' dim'}`, '♥'))
    const inc = incomeOf(c)
    const isBuddy = st.buddy === c.uid
    const info = h('div', 'info', h('b', '', c.nick ?? def.name), ' ', isBuddy && h('span', 'badge buddy', 'Buddy'), ' ', c.mutation !== 'plain' && mutBadge(c.mutation),
      h('div', 'bondrow', hearts, h('span', 'small', `Bond ${lvl}`)),
      h('div', 'small', porch ? 'Resting. Needs a free pen.' : `${rate(inc)}/s`),
      !porch && h('div', 'small perk', lvl >= 2 ? BUDDY_PERK[def.biome] : 'Bond level 2 makes a buddy.'))
    const row = h('div', 'yrow', h('div', 'portrait', img(`creatures/${def.id}.webp`)), info)
    if (confirmUid === c.uid) {
      const yes = h('button', 'btn sm pink', `${T.yes} +${fmt(inc * BASE.retireIncomeSeconds)}`)
      const no = h('button', 'btn sm cream', T.no)
      yes.addEventListener('click', () => { confirmUid = null; home.retire(c.uid); renderPanel() })
      no.addEventListener('click', () => { confirmUid = null; renderPanel() })
      row.append(h('b', '', T.sure), yes, no)
    } else {
      if (!porch && (isBuddy || home.canBuddy(c.uid))) {
        const bb = h('button', `btn sm ${isBuddy ? 'cream' : 'leaf'}`, isBuddy ? 'Leave at home' : 'Make buddy')
        bb.addEventListener('click', () => { home.setBuddy(isBuddy ? null : c.uid); renderPanel() })
        row.append(bb)
      }
      const b = h('button', 'btn sm cream', T.retire)
      b.addEventListener('click', () => { confirmUid = c.uid; renderPanel() })
      row.append(b)
    }
    return row
  }
  function viewYard() {
    const wrap = h('div')
    if (!st.pens.length && !st.porch.length) return h('div', 'empty', T.emptyYard)
    for (const c of st.pens) wrap.append(yardRow(c, false))
    if (st.porch.length) {
      wrap.append(h('h4', 'sec', T.porch))
      for (const c of st.porch) wrap.append(yardRow(c, true))
    }
    return wrap
  }

  // ---- Wardrobe
  function viewWardrobe() {
    const w = st.wardrobe
    const wrap = h('div', 'wardrobe')
    const wear = (hat: HatKind, colour: string) => { if (home.setWardrobe(hat, colour)) renderPanel() }
    wrap.append(h('h4', 'sec', 'Hats'))
    const hats = h('div', 'hatgrid')
    for (const hd of HATS) {
      const own = w.owned.includes(`hat:${hd.kind}`)
      const b = h('button', `wtile${own ? '' : ' locked'}${w.hat === hd.kind ? ' on' : ''}`, h('b', '', hd.name), h('span', 'small', own ? (w.hat === hd.kind ? 'Wearing' : 'Wear') : '🔒 ' + hd.hint))
      b.addEventListener('click', () => { if (own) wear(hd.kind, w.colour); else { wardHint = `${hd.name}: ${hd.hint}`; renderPanel() } })
      hats.append(b)
    }
    wrap.append(hats, h('h4', 'sec', 'Colours'))
    const sw = h('div', 'swatches')
    const known = new Set(COLOURS.map((c) => c.c))
    const all = [...COLOURS, ...w.owned.filter((o) => o.startsWith('colour:') && !known.has(o.slice(7))).map((o) => ({ c: o.slice(7), name: 'Special', hint: '' }))]
    for (const co of all) {
      const own = w.owned.includes(`colour:${co.c}`)
      const b = h('button', `swatch${own ? '' : ' locked'}${w.colour === co.c ? ' on' : ''}`, !own && h('span', 'lk', '🔒'))
      b.style.setProperty('--sw', co.c)
      b.setAttribute('aria-label', co.name)
      b.addEventListener('click', () => { if (own) wear(w.hat, co.c); else { wardHint = `${co.name}: ${co.hint}`; renderPanel() } })
      sw.append(b)
    }
    wrap.append(sw)
    const cur = COLOURS.find((c) => c.c === w.colour)?.name ?? 'Special'
    wrap.append(h('div', 'small whint', wardHint || `Wearing: ${HATS.find((x) => x.kind === w.hat)?.name ?? ''}, ${cur}. Tap a locked one to see how to get it.`))
    return wrap
  }

  // ---- Settings
  function viewSettings() {
    const wrap = h('div')
    const toggle = (key: keyof typeof st.settings, label: string, after?: () => void) => {
      const sw = h('span', `sw${st.settings[key] ? ' on' : ''}`)
      const row = h('div', 'setrow', h('span', '', label), sw)
      row.addEventListener('click', () => {
        st.settings[key] = !st.settings[key]
        sw.classList.toggle('on', st.settings[key])
        after?.()
        ctx.save()
      })
      wrap.append(row)
    }
    toggle('sound', T.sound)
    toggle('music', T.music)
    toggle('haptics', T.haptics, () => { if (st.settings.haptics) navigator.vibrate?.(30) })
    toggle('lowQuality', T.lowQuality, () => { ctx.quality = st.settings.lowQuality ? 'low' : 'high' })
    toggle('leftHanded', T.leftHanded, applyLefty)
    if (resetStep === 0) {
      const b = h('button', 'btn sm cream', T.reset)
      b.style.marginTop = '8px'
      b.addEventListener('click', () => { resetStep = 1; renderPanel() })
      wrap.append(b)
    } else {
      const go = h('button', `btn sm pink`, resetStep === 1 ? resetAsk : T.resetFinal)
      const no = h('button', 'btn sm cream', T.cancel)
      go.addEventListener('click', () => {
        if (resetStep === 1) { resetStep = 2; renderPanel(); return }
        // overwrite live state first so the pagehide autosave cannot bring the old save back
        Object.assign(st, freshState())
        try { localStorage.removeItem(SAVE_KEY) } catch { /* storage blocked: nothing to remove */ }
        location.reload()
      })
      no.addEventListener('click', () => { resetStep = 0; renderPanel() })
      const row = h('div', 'row', go, no)
      row.style.marginTop = '8px'
      wrap.append(row)
    }
    return wrap
  }

  // register Board interaction
  ctx.addInteraction((pl: Keeper) => {
    const d = Math.hypot(pl.pos.x - BOARD.x, pl.pos.z - BOARD.z)
    return d < 2.5 ? { label: 'Board', priority: 2, dist: d, run: () => openPanel('board') } : null
  })
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Escape' && panel) panel.close()
    // keyboard players confirm the hatch reveal with the same key they hatch with
    if (e.code === 'Space' || e.code === 'Enter') document.querySelector<HTMLElement>('.reveal .btn')?.click()
  })

  // ================= event feedback =================
  const confetti = (parent: HTMLElement, n = 26) => {
    const c = h('div', 'confetti')
    for (let i = 0; i < n; i++) {
      const p = h('i')
      const a = Math.random() * Math.PI * 2
      const d = 90 + Math.random() * 200
      p.style.cssText = `--c:${pick(COLORS)};--dx:${Math.cos(a) * d}px;--dy:${Math.sin(a) * d * 0.8 - 40}px;--rot:${Math.random() * 720 - 360}deg`
      c.append(p)
    }
    parent.append(c)
    setTimeout(() => c.remove(), 1400)
  }
  const transient = (el: HTMLElement, host: HTMLElement, ms: number) => {
    host.append(el)
    setTimeout(() => el.remove(), ms)
    return el
  }

  // hatch reveal queue
  const reveals: GameEvents['hatch'][] = []
  let revealing = false
  const nextReveal = () => {
    const r = reveals.shift()
    if (!r) { revealing = false; return }
    revealing = true
    const c = r.creature
    const def = CREATURE_BY_ID[c.defId]
    if (!def) { nextReveal(); return }
    const ok = h('button', 'btn leaf', T.welcomeHome)
    const card = h('div', 'panel narrow reveal',
      h('div', 'rays'),
      r.first && h('span', 'new', T.newInBook),
      h('div', 'portrait', img(`creatures/${def.id}.webp`, def.name)),
      h('h2', '', def.name),
      h('div', 'meta', h('span', `badge rar-${def.rarity}`, def.rarity), c.mutation !== 'plain' && mutBadge(c.mutation)),
      h('p', 'line', def.quirk),
      h('p', 'line small', pick(Text.HATCH_LINES)),
      ok)
    overlays++; syncModal()
    const { close } = showCard(card, () => { overlays--; syncModal(); setTimeout(nextReveal, 200) }, false)
    ok.addEventListener('click', close)
    setTimeout(() => confetti(card, 34), 250)
  }
  ev.on('hatch', (r) => {
    if (r.first) { reveals.push(r); if (!revealing) nextReveal(); return }
    // duplicate: compact card, never blocks play
    const def = CREATURE_BY_ID[r.creature.defId]
    if (!def) return
    const m = r.creature.mutation
    const where = st.porch.some((x) => x.uid === r.creature.uid) ? 'porch' : 'pen'
    transient(h('div', 'note dup', img(`creatures/${def.id}.webp`, def.name), h('span', '', `Another ${m === 'plain' ? '' : MUTATION_DEFS[m].name + ' '}${def.name}! → ${where}`)), notes, 2500)
  })
  ev.on('toast', ({ text, tone }) => {
    while (toasts.children.length >= 3) toasts.firstElementChild?.remove()
    transient(h('div', `toast ${tone ?? 'info'}`, text), toasts, 2900)
  })

  ev.on('coins', ({ delta, at }) => {
    coinPill.classList.remove('bump'); void coinPill.offsetWidth; coinPill.classList.add('bump')
    if (!at || delta <= 0 || worldLayer.children.length > 40) return
    const s = toScreen(at.x, 1.5, at.z)
    if (s.behind) return
    const f = h('div', 'float', h('span', '', `+${fmt(delta)}`))
    f.style.transform = `translate(${s.x}px, ${s.y}px)`
    transient(f, worldLayer, 1150)
  })

  // rival speech bubbles follow the keeper
  const bubbles = new Map<string, { el: HTMLElement; t: number }>()
  ev.on('rival:say', ({ who, line }) => {
    let b = bubbles.get(who)
    if (!b) { b = { el: h('div', 'say'), t: 0 }; bubbles.set(who, b); worldLayer.append(b.el) }
    b.el.replaceChildren(h('span', '', line))
    b.t = 2.5
  })
  const updateBubbles = (dt: number) => {
    for (const [who, b] of bubbles) {
      b.t -= dt
      const k = ctx.keepers.find((x) => x.id === who)
      if (b.t <= 0 || !k) { b.el.remove(); bubbles.delete(who); continue }
      const s = toScreen(k.pos.x, k.pos.y + 2.5, k.pos.z)
      b.el.style.display = s.behind ? 'none' : ''
      b.el.style.transform = `translate(${s.x.toFixed(1)}px, ${s.y.toFixed(1)}px) translate(-50%, -100%)`
    }
  }

  ev.on('stamp', ({ label }) => transient(h('div', 'stampup', label), root, 2700))
  ev.on('request:done', ({ request }) => {
    const bits: string[] = []
    if (request.reward.coins) bits.push(`+${fmt(request.reward.coins)} coins`)
    if (request.reward.berries) bits.push(`+${request.reward.berries} berries`)
    const c = transient(h('div', 'celebrate', h('b', '', T.reqDone), h('span', '', `${request.by}: ${bits.join('  ')}`)), root, 3300)
    confetti(c, 30)
  })
  ev.on('guardian:catch', ({ target }) => {
    if (target !== 'player') return
    transient(h('div', 'vignette'), root, 1000)
    transient(h('div', 'caught', pick(caughtLines)), root, 1700)
    if (st.settings.haptics) navigator.vibrate?.([40, 30, 60])
  })
  ev.on('egg:bank', ({ who, clean }) => {
    if (who !== 'player') return
    const s = transient(h('div', 'safe', h('b', '', T.safe), clean && h('span', '', T.clean)), root, 2100)
    confetti(s, 22)
    if (st.settings.haptics) navigator.vibrate?.(25)
  })
  ev.on('player:enterBiome', ({ biome }) => {
    const def = biome === 'village' ? null : BIOME_DEFS[biome]
    transient(h('div', 'note biome', h('b', '', def?.name ?? T.village), def && h('span', '', def.welcome.replace(def.name + '. ', ''))), notes, 2500)
  })
  ev.on('day:phase', ({ phase }) => {
    const m = PHASE_MUT[phase]
    transient(h('div', 'phase-banner', `${PHASE_ICON[phase]} ${PHASE_NAME[phase]}${m ? `: ${m} eggs` : ''}`), root, 2700)
  })

  // ---- unlocks, dares, story beats
  ev.on('unlock', ({ label }) => {
    while (toasts.children.length >= 3) toasts.firstElementChild?.remove()
    const t = h('button', 'toast good tap hit', `New: ${label}`)
    t.addEventListener('click', () => { t.remove(); openPanel('wardrobe') })
    transient(t, toasts, 5200)
  })

  const rivalName = (id: RivalId) => Text.RIVAL_INFO[id].name
  const nameTag = (id: RivalId) => {
    const n = h('span', 'rname', rivalName(id))
    n.style.setProperty('--c', RIVAL_COL[id])
    return n
  }
  ev.on('dare:start', ({ by, eggId, biome }) => {
    dare = { by, eggId, biome }
    const where = `the ${biome}`
    const msg = h('span', '', `Dare: ${rivalName(by)}'s ribbon egg, ${where.replace('the ', '')}`)
    dareChip.replaceChildren(msg)
    dareChip.style.setProperty('--c', RIVAL_COL[by])
    dareArrow.style.setProperty('--c', RIVAL_COL[by])
    dareChip.hidden = false
    const b = transient(h('div', 'darebanner', h('b', '', `${rivalName(by)} dared you!`), h('span', '', `Ribbon egg in ${where}. Bank it first.`)), root, 4200)
    b.style.setProperty('--c', RIVAL_COL[by])
    if (st.settings.haptics) navigator.vibrate?.([30, 40, 30])
  })
  ev.on('dare:end', ({ by, playerWon }) => {
    dare = null
    dareChip.hidden = true
    const name = rivalName(by)
    const c = transient(h('div', `darecard ${playerWon ? 'win' : 'lose'}`,
      h('b', '', playerWon ? 'Dare won!' : `${name} got there first`),
      h('span', '', playerWon ? `${name} says it was practice. It was not.` : 'Nothing lost. She will bring it up later, nicely.')), root, 3800)
    c.style.setProperty('--c', RIVAL_COL[by])
    if (playerWon) confetti(c, 30)
  })

  const beats: GameEvents['story:beat'][] = []
  let beating = false
  const nextBeat = () => {
    const b = beats.shift()
    if (!b) { beating = false; return }
    beating = true
    let i = 0
    const col = RIVAL_COL[b.who]
    const av = h('span', 'avatar big', rivalName(b.who).charAt(0))
    av.style.setProperty('--c', col)
    const line = h('p', 'cline')
    const dots = h('div', 'pips')
    b.lines.forEach(() => dots.append(h('i')))
    const hint = h('div', 'small', 'Tap to go on')
    const card = h('div', 'panel narrow comic', h('div', 'cbar', av, h('div', '', nameTag(b.who), h('h3', '', b.title))), line, h('div', 'cfoot', dots, hint))
    const show = () => {
      line.replaceChildren(h('span', '', b.lines[i]))
      ;[...dots.children].forEach((d, k) => d.classList.toggle('on', k <= i))
      hint.textContent = i >= b.lines.length - 1 ? 'Tap to close' : 'Tap to go on'
    }
    overlays++; syncModal()
    const { close } = showCard(card, () => { overlays--; syncModal(); setTimeout(nextBeat, 200) }, false)
    card.addEventListener('click', () => { if (++i >= b.lines.length) close(); else show() })
    show()
  }
  ev.on('story:beat', (b) => { beats.push(b); if (!beating) nextBeat() })

  // ================= title / letter =================
  /** milestones row under the logo: biome postcards, Book, stamps, best friend */
  const progress = () => {
    const biomes = h('div', 'pbiomes')
    for (const b of BIOMES) {
      const proj = BIOME_PROJECT[b]
      const open = !proj || st.projects.includes(proj)
      const t = h('div', `pb-biome${open ? '' : ' locked'}`, img(`biomes/${b}.webp`, BIOME_DEFS[b].name), !open && h('span', 'lk', '🔒'))
      t.title = BIOME_DEFS[b].name
      biomes.append(t)
    }
    const defs = Object.values(CREATURE_BY_ID)
    const row = h('div', 'pstats',
      h('span', 'pill sm', `Book ${defs.filter((d) => hatched(d.id)).length}/${defs.length}`),
      h('span', 'pill sm', `Stamps ${st.stamps.length}`))
    const best = [...st.pens, ...st.porch].reduce<(typeof st.pens)[number] | null>((a, c) => (c.bond > 0 && (!a || c.bond > a.bond) ? c : a), null)
    const bdef = best && CREATURE_BY_ID[best.defId]
    if (best && bdef) {
      row.append(h('span', 'pill sm friend', h('span', 'fimg', img(`creatures/${bdef.id}.webp`, bdef.name)), `${best.nick ?? bdef.name}`, h('span', 'heart', `♥${bondLevel(best.bond)}`)))
    }
    return h('div', 'progress', biomes, row)
  }

  const title = (): Promise<void> =>
    new Promise((resolve) => {
      const logo = h('div', 'logo')
      'Nookhatch'.split('').forEach((ch, i) => {
        const s = h('span', '', ch)
        s.style.cssText = `--c:${COLORS[i % 5]};--i:${i};--r:${[-5, 3, -2, 5, -4, 2, -5, 4, -2][i]}deg`
        logo.append(s)
      })
      const play = h('button', 'btn tang play', T.play)
      play.dataset.testid = 'play'
      play.setAttribute('data-testid', 'play')
      const el = h('div', 'title', img('key_art.webp'), logo, progress(), play, h('div', 'credit', T.credit))
      root.append(el)
      play.addEventListener('click', () => {
        const finish = () => {
          el.classList.add('out')
          root.classList.remove('pre')
          setTimeout(() => el.remove(), 600)
          resolve()
        }
        if (ctx.state.tutorial === 0 && ctx.state.stats.hatches === 0) intro().then(finish)
        else finish()
      }, { once: true })
    })

  const STORY = [
    'Every egg in the valley ends up in a Guardian nest. Nobody asked them to. They just do, and they glare very well.',
    'The village kids have a plan: tiptoe past the big ones, borrow one egg, and be home before the porch light comes on.',
    'And when it hatches? Someone small and warm and button-shaped says hello. That is the whole heist. Be kind.',
  ]
  const intro = (): Promise<void> =>
    new Promise((resolve) => {
      let i = 0
      const pic = img('story/story_1.webp')
      const cap = h('p', 'cap')
      const skip = h('button', 'btn cream sm skip', 'Skip')
      const el = h('div', 'story', pic, cap, skip)
      root.append(el)
      const show = () => {
        pic.src = `${import.meta.env.BASE_URL}img/story/story_${i + 1}.webp`
        pic.style.animation = 'none'
        void pic.offsetWidth
        pic.style.animation = ''
        cap.textContent = STORY[i]
      }
      const end = () => {
        window.removeEventListener('keydown', onKey)
        el.classList.add('out')
        setTimeout(() => el.remove(), 400)
        resolve()
      }
      const next = () => { if (++i >= STORY.length) end(); else show() }
      const onKey = (e: KeyboardEvent) => { if (e.code === 'Space') { e.preventDefault(); next() } }
      window.addEventListener('keydown', onKey)
      el.addEventListener('click', next)
      skip.addEventListener('click', (e) => { e.stopPropagation(); end() })
      show()
    })

  const welcomeBack = (r: OfflineReport) => {
    const letter = Text.LETTER(r)
    const mins = Math.round(r.seconds / 60)
    const away = mins >= 90 ? `${Math.round(mins / 60)} h` : `${mins} min`
    const chips = h('div', 'chips', h('span', 'pill', '⏰ ' + away))
    if (r.coins > 0) chips.append(h('span', 'pill', icon('coin'), ` +${fmt(r.coins)}`))
    if (r.readyEggs > 0) chips.append(h('span', 'pill', '🥚 ' + r.readyEggs + ' ready'))
    const ok = h('button', 'btn leaf', r.readyEggs > 0 ? 'Hatch ready eggs' : "Let's go")
    const card = h('div', 'panel narrow', h('div', 'ph', h('h2', '', '✉️ ' + T.away)), h('div', 'letter', h('div', 'from', letter.from), h('div', '', letter.body), chips, ok))
    overlays++; syncModal()
    const { close } = showCard(card, () => { overlays--; syncModal() })
    ok.addEventListener('click', () => {
      if (r.readyEggs > 0) pointAt = YARDS.player.incubators[0]
      close()
    })
  }

  // ================= per frame =================
  let panelTimer = 0
  return {
    title,
    welcomeBack,
    update(dt: number) {
      updateHud(dt)
      updateArrow()
      updateBubbles(dt)
      if (panel) {
        setText(walletCoins, fmt(st.coins))
        setText(walletBerries, `${st.berries}/${home.berriesMax()}`)
        panelTimer -= dt
        if (panelTimer <= 0) { panelTimer = 0.3; if (panelSig() !== lastSig) renderPanel() }
      }
    },
  }
}

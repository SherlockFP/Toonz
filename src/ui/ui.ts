// DOM UI: title, HUD, panels, event feedback. Everything is plain DOM over the canvas (see ui.css).
import * as THREE from 'three'
import type { GameEvents } from '../core/events'
import { BIOME_DEFS, CREATURE_BY_ID, GUARDIANS, MUTATION_DEFS } from '../data/creatures'
import { BASE, PROJECTS, UPGRADES, bondLevel } from '../data/economy'
import * as Text from '../data/text'
import type { CreatureInstance, HatKind, Origin, MutationId, ProjectId, RivalId, UpgradeId } from '../data/types'
import { BIOMES, MUTATIONS } from '../data/types'
import type { Ctx, Interaction, Keeper, System } from '../game/context'
import { BIOME_LAYOUT, BOARD, YARDS } from '../game/layout'
import { SAVE_KEY, freshState } from '../game/state'
import { sprintState } from '../entities/player'
import { topPen } from '../world/statues'
import { MIGRATE_HATCHES, stampLabel, type Home, type OfflineReport } from '../systems/home'
import { MILESTONES, createMilestones, milestoneLabel, milestoneProgress } from '../systems/milestones'
import { trialState } from '../systems/trials'
import { APP_VERSION, clearSaveBackup, haptic } from '../native'
import { S } from './i18n'
import { fmt, initial, rate } from './format'
import { createQuest, questTarget } from './quest'
import { createWaveB } from './waveB'
import { createWaveC } from './waveC'
import { daysWith, farewellCast } from './memory'
import { toastQueue } from './toasts'
import { originLine, traitLine } from '../systems/book'
import './ui.css'

export interface UI extends System {
  /** show the title screen; resolves when the player taps Play (first user gesture: unlock audio there) */
  title(): Promise<void>
  welcomeBack(r: OfflineReport): void
}

// text.ts UI_TEXT (translated by the text agent) wins for the dialogs it covers
const UT = (Text as unknown as { UI_TEXT?: Record<string, unknown> }).UI_TEXT ?? {}
const T = S
const caughtLines = Array.isArray(UT.caught) ? (UT.caught as string[]) : T.caught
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
const laurelCol = (n: number) => (n <= 1 ? '#5fd04a' : n === 2 ? '#e8eef8' : '#ff9f0a')
/** small laurel wreath icon in the rank colour (leaf / silver / gold); static strings only */
function laurelIcon(n: number, px = 18): HTMLElement {
  const s = h('span', 'laurel')
  const leaf = (sx: number) => [[7, 16, -35], [5.5, 11.5, -10], [7.5, 7.5, 20]].map(([x, y, r]) => `<ellipse cx="${12 + sx * (12 - x)}" cy="${y}" rx="2" ry="3.6" transform="rotate(${sx * r} ${12 + sx * (12 - x)} ${y})" fill="${laurelCol(n)}"/>`).join('')
  s.innerHTML = `<svg viewBox="0 0 24 24" width="${px}" height="${px}" aria-hidden="true"><g stroke="#2b1d3a" stroke-width="1.6" stroke-linejoin="round">${leaf(-1)}${leaf(1)}</g></svg>`
  return s
}
// bold two-colour icons with the same dark outline as the logo; static strings only
const INK = '#2b1d3a'
const OUT = `stroke="${INK}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"`
const ICONS = {
  cap: `<g ${OUT}><path d="M5 15C5 8.5 8 5.5 12 5.5s7 3 7 9.5z" fill="#fff"/><path d="M3 15h18c1.6 0 2.6 1 2.6 2.2 0 1-1 1.8-2.3 1.8H6c-2 0-3-1.5-3-4z" fill="#ffc928"/><circle cx="12" cy="5.2" r="1.5" fill="#ffc928"/></g>`,
  board: `<g ${OUT}><rect x="4.5" y="4" width="15" height="17.5" rx="2.5" fill="#fff"/><rect x="8" y="2" width="8" height="4.5" rx="1.6" fill="#ffc928"/><path d="M8.5 11.5h7M8.5 15.5h5"/></g>`,
  book: `<g ${OUT}><path d="M12 6C9.5 4.5 6 4.4 2.8 5.5v13c3.2-1.1 6.7-1 9.2.5z" fill="#fff"/><path d="M12 6c2.5-1.5 6-1.6 9.2-.5v13c-3.2-1.1-6.7-1-9.2.5z" fill="#ff4d8d"/></g>`,
  cog: `<g ${OUT} fill="#8e44ec"><rect x="10" y="1.5" width="4" height="21" rx="1.4"/><rect x="10" y="1.5" width="4" height="21" rx="1.4" transform="rotate(60 12 12)"/><rect x="10" y="1.5" width="4" height="21" rx="1.4" transform="rotate(120 12 12)"/><circle cx="12" cy="12" r="7.6"/><circle cx="12" cy="12" r="2.8" fill="#fff8ec"/></g>`,
  cam: `<g ${OUT}><path d="M3 9c0-1.5 1-2.5 2.5-2.5H8L9.4 4.5h5.2L16 6.5h2.5C20 6.5 21 7.500 21 9v8.500c0 1.500-1 2.500-2.500 2.500h-13C4 20 3 19 3 17.500z" fill="#5ec8ff"/><circle cx="12" cy="13" r="4.200" fill="#fff"/><circle cx="12" cy="13" r="1.800" fill="#8e44ec"/></g>`,
  lock: `<g ${OUT}><path d="M7.5 11V8a4.5 4.5 0 019 0v3" fill="none"/><rect x="5" y="10.5" width="14" height="11" rx="3" fill="#ffc928"/><circle cx="12" cy="16" r="1.4" fill="${INK}"/></g>`,
  check: `<path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="#fff" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round"/>`,
} as const
const svgi = (k: keyof typeof ICONS, cls = '') => {
  const s = h('span', `svgi ${k}${cls ? ' ' + cls : ''}`)
  s.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[k]}</svg>`
  return s
}
const safeCol = (c: string) => (/^#[0-9a-f]{3,8}$/i.test(c) ? c : '#ffc928')
/** the hat alone, drawn around a head whose crown sits at y=44 */
const hatShapes = (kind: HatKind, col: string) => {
  const c = safeCol(col)
  const band = 'fill="rgba(43,29,58,.2)"'
  const o = `stroke="${INK}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"`
  switch (kind) {
    case 'bow': return `<g ${o}><path d="M50 32L25 19V45z" fill="${c}"/><path d="M50 32L75 19V45z" fill="${c}"/><circle cx="50" cy="32" r="7" fill="${c}"/></g>`
    case 'cap': return `<g ${o}><path d="M27 45C27 19 73 19 73 45z" fill="${c}"/><path d="M45 45h40c0 6-14 7-25 4l-15-1z" fill="${c}"/><path d="M45 45h40c0 6-14 7-25 4l-15-1z" ${band}/><circle cx="50" cy="22" r="3.4" fill="${c}"/></g>`
    case 'straw': return `<g ${o}><ellipse cx="50" cy="44" rx="38" ry="9" fill="#f3d27a"/><path d="M32 44C32 20 68 20 68 44z" fill="#f3d27a"/><path d="M32.5 40h35l.5 5h-36z" fill="${c}"/></g>`
    default: return `<g ${o}><circle cx="50" cy="16" r="7" fill="${c}"/><path d="M25 46C25 14 75 14 75 46z" fill="${c}"/><rect x="23" y="38" width="54" height="12" rx="6" fill="${c}"/><rect x="23" y="38" width="54" height="12" rx="6" ${band}/></g>`
  }
}
const hatIcon = (kind: HatKind, col: string) => {
  const s = h('span', 'hat-ic')
  s.innerHTML = `<svg viewBox="10 8 80 46" aria-hidden="true">${hatShapes(kind, col)}</svg>`
  return s
}
const keeperSvg = (kind: HatKind, col: string) => {
  const s = h('span', 'keeper')
  s.innerHTML = `<svg viewBox="0 0 100 124" aria-hidden="true"><g stroke="${INK}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"><ellipse cx="50" cy="118" rx="26" ry="5" fill="rgba(43,29,58,.2)" stroke="none"/><path d="M26 118V92c0-12 10-18 24-18s24 6 24 18v26z" fill="#7a55c8"/><path d="M38 76v-4h24v4" fill="#fff0dc"/><rect x="40" y="96" width="20" height="14" rx="4" fill="#9a78e0"/><circle cx="50" cy="58" r="23" fill="#f6cba2"/><path d="M27 56c0-8 6-13 12-14l-3 10z" fill="#7a4a2a"/><path d="M73 56c0-8-6-13-12-14l3 10z" fill="#7a4a2a"/><circle cx="41" cy="60" r="2.6" fill="${INK}" stroke="none"/><circle cx="59" cy="60" r="2.6" fill="${INK}" stroke="none"/><path d="M44 68q6 5 12 0" fill="none"/><circle cx="35" cy="66" r="4" fill="#ff9aa8" stroke="none" opacity=".7"/><circle cx="65" cy="66" r="4" fill="#ff9aa8" stroke="none" opacity=".7"/></g>${hatShapes(kind, col)}</svg>`
  return s
}
/** one-line goal pill text: 'Mend the Boardwalk: hatch 2 creatures (0/2)' -> 'Boardwalk 0/2 hatches' */
const shortGoal = (t: string) => t
  .replace(/^(?:Mend|Trim|Build|Light|Hang) (?:the |a )/, '')
  .replace(/: hatch \d+ creatures \((\d+\/\d+)\)/, ' $1 hatches')
  .replace(/: (\d+)\/(\d+) coins.*$/, (_m, a: string, b: string) => ` ${fmt(+a)}/${fmt(+b)}`)
const img = (path: string, alt = '') => {
  const i = document.createElement('img')
  i.src = `${import.meta.env.BASE_URL}img/${path}`
  i.alt = alt
  i.draggable = false
  if (path.startsWith('creatures/')) fallbackArt(i, path.slice(10, -5))
  return i
}
// no portrait file (yet): a silhouette in the creature's own colours instead of a broken image
function fallbackArt(i: HTMLImageElement, id: string) {
  i.onerror = () => {
    i.onerror = null
    const c = CREATURE_BY_ID[id]?.look.colors
    const m = c?.main ?? '#b8a4e8', b = c?.belly ?? '#fff', a = c?.accent ?? '#ffd23f'
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${m}"/><stop offset="1" stop-color="${a}"/></linearGradient></defs><g stroke="#2b1d3a" stroke-width="3" stroke-linejoin="round"><ellipse cx="50" cy="94" rx="26" ry="4" fill="rgba(43,29,58,.2)" stroke="none"/><path d="M30 40L26 18l16 12zM70 40l4-22-16 12z" fill="${m}"/><ellipse cx="50" cy="62" rx="30" ry="28" fill="url(#g)"/><ellipse cx="50" cy="70" rx="17" ry="15" fill="${b}"/><circle cx="40" cy="52" r="4" fill="#2b1d3a" stroke="none"/><circle cx="60" cy="52" r="4" fill="#2b1d3a" stroke="none"/></g></svg>`
    i.src = `data:image/svg+xml,${encodeURIComponent(svg)}`
  }
}
const COLORS = ['#ffc928', '#ff8a3d', '#ff4d8d', '#5ec8ff', '#4cc552', '#8e44ec']
const hue = (s: string) => COLORS[[...s].reduce((a, c) => a + c.charCodeAt(0), 0) % COLORS.length]
const pick = <A>(a: readonly A[]): A => a[Math.floor(Math.random() * a.length)]

const PHASE_ICON = { dawn: '🌅', day: '☀️', shower: '🌧️', dusk: '🌇', night: '🌙' } as const
const PHASE_MUT: Partial<Record<keyof typeof PHASE_ICON, string>> = { dawn: 'dewy', shower: 'mossy', night: 'starry' }
const phaseName = (p: string) => S.phases[p] ?? p
const mutWord = (m: string) => S.phaseMut[m] ?? m
const ACT_ICON: Record<string, string> = { Grab: '🥚', Tag: '👋', Pat: '💗', Hatch: '🐣', Board: '📋', Talk: '💬', Basket: '🧺', 'Pick up': '🤲' }

interface MigrationPreview { available: boolean; reason: string; feathersGain: number; keeps: string[]; resets: string[] }
type HomeMigration = { migrationPreview(): MigrationPreview; migrate(): void }
const MIGRATE_BIOME_PROJECTS: ProjectId[] = ['boardwalk', 'lanterns', 'ladder']
const FAREWELL_LINES = S.farewell

type PanelKind = 'board' | 'book' | 'settings' | 'wardrobe'

const BIOME_PROJECT: Partial<Record<string, ProjectId>> = { marsh: 'boardwalk', woods: 'lanterns', bluffs: 'ladder' }
// epics whose phase condition is `ph` and whose biome is already open
const epicsFor = (ph: string, projects: readonly string[]) => Object.values(CREATURE_BY_ID).filter((c) => c.only?.phase === ph && (!BIOME_PROJECT[c.biome] || projects.includes(BIOME_PROJECT[c.biome]!)))
const lockHint = (def: { only?: { phase?: string; festival?: boolean } }) => (def.only ? T.onlyHint[def.only.festival ? 'festival' : def.only.phase ?? ''] ?? '' : '')
// hat colours of the keeper models (src/entities/keeperModel.ts)
const RIVAL_COL: Record<RivalId, string> = { tansy: '#ff3d6b', bram: '#2f7bff', nell: '#8fe05a' }
const BUDDY_PERK = S.perks
const HATS: { kind: HatKind; name: string; hint: string }[] = (['beanie', 'bow', 'cap', 'straw'] as const).map((kind) => ({ kind, name: S.hatList[kind][0], hint: S.hatList[kind][1] }))
const TWINKLE = [[-2, 28], [97, 34], [-2, 64], [97, 70], [10, 92], [32, 94], [68, 94], [88, 92]]
const COLOURS: { c: string; name: string; hint: string }[] = Object.entries(S.colourList).map(([c, [name, hint]]) => ({ c, name, hint }))

export function createUI(ctx: Ctx, home: Home): UI {
  const st = ctx.state
  const ev = ctx.events
  // index.html ships lang="en": a Turkish session must say so (screen-reader voice, browser translate offer)
  document.documentElement.lang = Text.LANG
  const root = h('div', 'ui pre')
  ctx.hud.appendChild(root)
  const layer = (cls: string) => root.appendChild(h('div', cls))
  const applyLefty = () => root.classList.toggle('lefty', st.settings.leftHanded)
  applyLefty()
  // accessibility settings live next to the shared ones (shared GameState.settings type lacks them for now)
  const set = st.settings as typeof st.settings & { reduceMotion?: boolean; textSize?: 'normal' | 'large' }
  const motionQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)')
  const applyMotion = () => root.classList.toggle('rm', !!set.reduceMotion || !!motionQuery?.matches)
  const applyTextSize = () => root.style.setProperty('--fs', set.textSize === 'large' ? '1.2' : '1')
  applyMotion(); applyTextSize()
  motionQuery?.addEventListener?.('change', applyMotion)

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
  const dayChip = h('div', 'daychip hit')
const epicChip = h('div', 'pill sm epicsoon')
epicChip.hidden = true
  const dayIcon = h('span', 'em')
  dayChip.append(dayIcon)
  // touch has no hover tooltip: a tap says what the pulsing dot means
  dayChip.addEventListener('click', () => ev.emit('toast', { text: dayChip.title }))
  const goalChip = h('button', 'chip goal hit')
  const goalShort = h('span', 'gs')
  const goalFull = h('span', 'gf')
  const goalRing = h('span', 'ring', h('span', 'star', '★'))
  const fundPill = h('span', 'fundpill', '!')
  fundPill.title = T.fund
  fundPill.hidden = true
  goalChip.append(goalRing, goalShort, goalFull, fundPill)
  const topRow = h('div', 'row')
  const buddyImg = document.createElement('img')
  buddyImg.draggable = false
  const buddyChip = h('div', 'buddychip', buddyImg)
  buddyChip.hidden = true
  const featherNum = h('span', '', '0')
  const featherPill = h('div', 'pill sm feathers', h('span', 'em', '🪶'), featherNum)
  featherPill.hidden = true
  featherPill.title = T.feathers
  const collectBtn = h('button', 'pill sm collectall hit', icon('coin'), T.collectAll)
  collectBtn.hidden = true
  collectBtn.addEventListener('click', () => (home as { collectAll?: () => void }).collectAll?.())
  const rankChip = h('div', 'pill sm rankchip')
  rankChip.hidden = true
  let rankKey = -1
  topRow.append(coinPill, collectBtn, dayChip, featherPill, rankChip, buddyChip)
  tl.append(topRow, goalChip)
  const quest = createQuest(ctx, home, tl)
  tl.append(epicChip)
  const milestones = createMilestones(st, ev, home)

  const tr = h('div', 'tr hud-part')
  const mkRound = (ic: keyof typeof ICONS, label: string, kind: PanelKind, color: string) => {
    const b = h('button', `btn round ${color}`, svgi(ic))
    b.setAttribute('aria-label', label)
    b.addEventListener('click', () => openPanel(kind))
    return b
  }
  const camBtn = h('button', 'btn round sky', svgi('cam'))
  camBtn.setAttribute('aria-label', T.photo)
  camBtn.addEventListener('click', () => setPhoto(true))
  tr.append(camBtn, mkRound('cap', T.wardrobe, 'wardrobe', 'pink'), mkRound('board', T.board, 'board', 'sky'), mkRound('book', T.book, 'book', 'sun'), mkRound('cog', T.settings, 'settings', 'cream'))

  const tc = h('div', 'tc hud-part')
  const carryBan = h('div', 'bubble carry')
  const carryEgg = h('i', 'egg')
  const carryMut = h('span', 'badge')
  const carryQuirk = h('span', 'carryq')
  const carryTip = h('small', 'carrytip')
  const carryUnseen = h('b', 'carryunseen')
  carryBan.append(carryEgg, h('span', '', T.bringHome), carryMut, carryQuirk, carryUnseen, carryTip)
  const streakChip = h('div', 'bubble streakchip')
  const hintBan = h('div', 'bubble hint')
  const hintStep = h('span', 'step')
  const hintText = h('span')
  hintBan.append(hintStep, hintText)
  const dareChip = h('div', 'bubble darechip')
  // carry banner sits bottom-centre: top-centre collided with the top-right buttons and goal chip
  const cb = h('div', 'cb hud-part', carryBan)
  tc.append(dareChip, streakChip, hintBan)
  carryBan.hidden = hintBan.hidden = dareChip.hidden = streakChip.hidden = true

  const br = h('div', 'br hud-part')
  const actBtn = h('button', 'btn act off')
  const actIcon = h('span', 'big', '✨')
  const actLabel = h('span', '', T.action)
  actBtn.append(actIcon, actLabel)
  const berryBtn = h('button', 'btn berry-btn off')
  const berryCount = h('span', 'n', '0')
  berryBtn.append(icon('berry'), berryCount)
  berryBtn.style.fontSize = '24px'
  br.append(berryBtn, actBtn)
  actBtn.addEventListener('pointerdown', (e) => {
    e.preventDefault()
    if (!ctx.currentInteraction) return
    ctx.input.trigger('action')
    if (st.settings.haptics) haptic('light')
    actBtn.classList.remove('press'); void actBtn.offsetWidth; actBtn.classList.add('press')
  })
  berryBtn.addEventListener('pointerdown', (e) => {
    e.preventDefault()
    if (trialState.on) { ev.emit('toast', { text: T.trialNoBerries, tone: 'info' }); return } // player.ts: trials run a fixed loadout
    if (st.berries <= 0) return
    ctx.input.trigger('berry')
    berryBtn.classList.remove('press'); void berryBtn.offsetWidth; berryBtn.classList.add('press')
  })
  let goalFund: 'projects' | 'shop' | null = null
  let goalPanel: 'projects' | 'shop' | 'requests' | 'book' | null = null
  let goalRaw = ''
  let goalTimer = 0
  goalChip.addEventListener('click', () => {
    // first tap expands the pill, second tap opens the matching panel
    clearTimeout(goalTimer)
    if (!goalChip.classList.contains('open')) {
      goalChip.classList.add('open')
      goalTimer = window.setTimeout(() => goalChip.classList.remove('open'), 4500)
      return
    }
    goalChip.classList.remove('open')
    const t = goalRaw
    if (goalFund) openPanel('board', goalFund)
    else if (goalPanel) openPanel(goalPanel === 'book' ? 'book' : 'board', goalPanel)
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
  // first-run touch controls: the floating stick and the look drag are invisible until used
  const ctlHint = h('div', 'ctlhint', h('span', 'move', T.ctlMove), h('span', 'look', T.ctlLook))
  const coarse = matchMedia('(pointer: coarse)').matches
  root.append(tl, tr, tc, cb, br, arrow, dareArrow, arrowLbl, tutMark, ctlHint)
  // keep banners above hud parts but below panels
  root.append(worldLayer, toasts, notes)

  // ---------- HUD update
  let shownCoins = st.coins
  let incTimer = 0
  let buddyKey: string | null | undefined
  let lastKey = ''
  let tipUntil = 0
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
      default: return st.tutorial === -1 ? questTarget(st.quest) : null
    }
  }

  let shownCd = 0
  const updateHud = (dt: number) => {
    // coins count-up
    const diff = st.coins - shownCoins
    shownCoins = Math.abs(diff) < 0.5 ? st.coins : shownCoins + diff * Math.min(1, dt * 7)
    setText(coinNum, fmt(shownCoins))
    setText(berryCount, String(st.berries))
    featherPill.hidden = !(st.feathers > 0)
    setText(featherNum, String(st.feathers))
    if (st.season !== rankKey) {
      rankKey = st.season
      rankChip.hidden = rankKey < 1
      rankChip.replaceChildren(laurelIcon(rankKey), Text.SYS.rank.chip(rankKey))
    }
    berryBtn.classList.toggle('off', st.berries <= 0 || trialState.on)
    let holders = 0
    for (const c of st.pens) if ((c.held ?? 0) >= 1) holders++
    collectBtn.hidden = holders < 5 || st.tutorial >= 0

    if (st.buddy !== buddyKey) {
      buddyKey = st.buddy
      const b = st.pens.find((c) => c.uid === st.buddy)
      buddyChip.hidden = !b
      if (b) {
        buddyImg.src = `${import.meta.env.BASE_URL}img/creatures/${b.defId}.webp`
        fallbackArt(buddyImg, b.defId)
        buddyChip.title = `${T.buddyTitle}: ${b.nick ?? CREATURE_BY_ID[b.defId]?.name ?? ''}`
      }
    }

    incTimer -= dt
    if (incTimer <= 0) {
      incTimer = 0.4
      const inc = home.incomePerSecond()
      setText(incSpan, inc > 0 ? `+${rate(inc)}${T.perSec}` : '')
      const g = home.nextGoal()
      goalFund = g.fund ? (g.panel === 'shop' ? 'shop' : 'projects') : null
      goalPanel = g.panel ?? null
      fundPill.hidden = !goalFund
      goalChip.classList.toggle('fundable', !!goalFund)
      goalRaw = g.text
      setText(goalShort, g.short ?? shortGoal(goalRaw))
      setText(goalFull, goalRaw)
      goalChip.hidden = !g.text || ctx.state.tutorial >= 0
      goalRing.style.setProperty('--p', String(Math.round(Math.max(0, Math.min(1, g.progress)) * 100)))
      // day chip + forecast
      const d = ctx.day
      const soon = d.secondsLeft < 90
      const ph = soon ? d.next : d.phase
      const mut = PHASE_MUT[ph]
      const label = soon ? T.soon(phaseName(ph)) : phaseName(ph)
      setText(dayIcon, PHASE_ICON[ph])
      const ep = soon ? epicsFor(ph, ctx.state.projects)[0] : undefined
      setText(epicChip, ep ? T.epicSoon(phaseName(ph), ep.name, BIOME_DEFS[ep.biome].name) : '')
      epicChip.hidden = !ep
      dayChip.title = (mut ? `${label}: ${T.eggsOf(mutWord(mut))}` : label) + (ep ? `. ${epicChip.textContent}` : '')
      dayChip.classList.toggle('mut', !!mut)
    }

    // action button
    const it: Interaction | null = ctx.currentInteraction
    const raw = it?.label
    const label = raw ? (T.actions[raw] ?? raw) : T.action
    actBtn.classList.toggle('off', !it)
    const cd = Math.max(0, Math.min(1, sprintState.cooldown01))
    if (cd !== shownCd) {
      shownCd = cd
      actBtn.classList.toggle('cool', cd > 0)
      actBtn.style.setProperty('--cd', `${Math.round(cd * 360)}deg`)
    }
    setText(actLabel, label)
    setText(actIcon, it ? (ACT_ICON[raw ?? ''] ?? '✨') : '·')

    // carry banner
    const c = ctx.player.carrying
    const key = c ? c.id + (c.quirk ?? '') : ''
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
        const qc = wave.quirkChip(c)
        carryQuirk.replaceChildren(...(qc ? [qc] : []))
        setText(carryTip, (c.quirk && wave.tips[c.quirk]) || '')
        tipUntil = performance.now() + 4000
      }
    }
    // the quirk tip is a one-line read at pickup; left up for the whole carry it hid the keeper and the chase
    carryTip.hidden = !c?.quirk || performance.now() > tipUntil
    if (c) { const u = wave.unseenPct(); setText(carryUnseen, u > 0 ? Text.SYS.quirks.unseen(u) : ''); carryUnseen.hidden = u <= 0 }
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
    ctlHint.hidden = tut !== 0 || !coarse || ctx.modal
    const hint = tut >= 0 && (c ? T.hintCarry : tut === 2 ? T.hintDropped : Text.TUTORIAL[tut])
    hintBan.hidden = !hint
    if (hint) { setText(hintStep, `${tut + 1} / ${Text.TUTORIAL.length}`); setText(hintText, hint) }
  }

  // ---------- edge arrow
  const placeArrow = (arrow: HTMLElement, t: { x: number; z: number } | null, onNear?: () => void, hy = 1.6) => {
    const p = ctx.player.pos
    if (!t || ctx.modal || Math.hypot(t.x - p.x, t.z - p.z) < 3.5) {
      if (t && !ctx.modal) onNear?.()
      arrow.classList.remove('on')
      return null
    }
    const s = toScreen(t.x, hy, t.z)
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
      for (const el of [tc, tl, tr, br, cb]) {
        const r = el.getBoundingClientRect()
        if (r.width > 0 && x > r.left - 30 && x < r.right + 30 && y > r.top - 30 && y < r.bottom + 30) y = r.top < H / 2 ? r.bottom + 32 : r.top - 32
      }
    }
    arrow.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${rot.toFixed(0)}deg)`
    arrow.classList.add('on')
    return { x, y, rot }
  }
  const TUT_LABEL = T.tutLabels
  // world labels (incubator timer/HATCH!, pen name tag) reach ~3.7 up: tutorial pointers sit above them
  const ABOVE_LABELS = 3.9
  /** tutorial guide: bouncing world marker when the target is on screen, else a labelled edge arrow */
  const placeTutorial = (t: { x: number; z: number }) => {
    const p = ctx.player.pos
    const d = Math.hypot(t.x - p.x, t.z - p.z)
    const s = toScreen(t.x, 0, t.z)
    const mt = 78, mb = 60, mx = 40
    const inside = !s.behind && s.x > mx && s.x < W - mx && s.y > mt + 40 && s.y < H - mb
    if (inside && d >= 2.5) {
      arrow.classList.remove('on'); arrowLbl.classList.remove('on')
      const top = toScreen(t.x, ABOVE_LABELS, t.z)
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
    const a = placeArrow(arrow, t, undefined, ABOVE_LABELS)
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
    const m = !!panel || overlays > 0 || ctx.photo.on
    if (m !== ctx.modal) { ctx.modal = m; if (m) ctx.input.reset() }
  }

  /** generic backdrop + card; returns close fn */
  const showCard = (card: HTMLElement, onClose?: () => void, dismissOnBackdrop = true) => {
    if (ctx.photo.on) setPhoto(false) // cards are hidden in photo mode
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

  // ================= photo mode =================
  const photoUI = layer('photoui')
  photoUI.hidden = true
  const flash = h('div', 'pflash')
  const hint = h('div', 'phint', T.photoHint)
  const slider = document.createElement('input')
  slider.type = 'range'; slider.min = '0.45'; slider.max = '1.4'; slider.step = '0.01'
  slider.setAttribute('aria-label', T.zoomLabel)
  const shutter = h('button', 'shutter')
  shutter.setAttribute('aria-label', T.shutter)
  const xBtn = h('button', 'btn round cream pclose', '✕')
  xBtn.setAttribute('aria-label', T.close)
  photoUI.append(flash, hint, xBtn, h('div', 'pzoom', h('span', '', '−'), slider, h('span', '', '+')), shutter)
  const setZoom = (z: number) => { ctx.photo.zoom = Math.min(1.4, Math.max(0.45, z)); slider.value = String(ctx.photo.zoom) }
  function setPhoto(on: boolean) {
    ctx.photo.on = on
    if (on) { ctx.photo.yaw = 0; setZoom(1) } else { ctx.photo.yaw = 0; ctx.photo.zoom = 1 }
    photoUI.hidden = !on
    root.classList.toggle('photomode', on)
    hint.classList.remove('gone'); if (on) setTimeout(() => hint.classList.add('gone'), 3500)
    syncModal()
  }
  xBtn.addEventListener('click', () => setPhoto(false))
  slider.addEventListener('input', () => setZoom(+slider.value))
  // one finger orbits, two fingers pinch
  const ptrs = new Map<number, { x: number; y: number }>()
  let pinch = 0
  photoUI.addEventListener('pointerdown', (e) => { if (e.target === photoUI) { ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); photoUI.setPointerCapture(e.pointerId); pinch = 0 } })
  photoUI.addEventListener('pointermove', (e) => {
    const p = ptrs.get(e.pointerId)
    if (!p) return
    if (ptrs.size === 1) ctx.photo.yaw -= (e.clientX - p.x) * 0.008
    p.x = e.clientX; p.y = e.clientY
    if (ptrs.size === 2) {
      const [a, b] = [...ptrs.values()]
      const d = Math.hypot(a.x - b.x, a.y - b.y)
      if (pinch) setZoom(ctx.photo.zoom * pinch / d)
      pinch = d
    }
  })
  const endPtr = (e: PointerEvent) => { ptrs.delete(e.pointerId); pinch = 0 }
  photoUI.addEventListener('pointerup', endPtr); photoUI.addEventListener('pointercancel', endPtr)
  window.addEventListener('keydown', (e) => { if (e.code === 'Escape' && ctx.photo.on) setPhoto(false) })
  const shout = (text: string) => transient(h('div', 'toast info', text), photoUI, 2400)
  shutter.addEventListener('click', () => {
    // render + copy in the same task: the drawing buffer is only valid until we yield
    ctx.renderer.render(ctx.scene, ctx.camera)
    const src = ctx.renderer.domElement
    const c = document.createElement('canvas')
    c.width = src.width; c.height = src.height
    const g = c.getContext('2d')
    if (!g) return
    g.drawImage(src, 0, 0)
    const fs = Math.max(14, Math.round(c.height * 0.035))
    g.font = `800 ${fs}px ${getComputedStyle(document.documentElement).fontFamily}`
    g.textAlign = 'right'; g.textBaseline = 'bottom'
    g.lineJoin = 'round'; g.lineWidth = fs * 0.28
    const d = new Date().toLocaleDateString(Text.LANG === 'tr' ? 'tr-TR' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
    const x = c.width - fs, y = c.height - fs
    g.strokeStyle = 'rgba(43,29,58,.75)'; g.fillStyle = '#fff'
    g.font = `500 ${Math.round(fs * 0.6)}px system-ui, sans-serif`
    g.strokeText(d, x, y); g.fillText(d, x, y)
    g.font = `800 ${fs}px ${getComputedStyle(document.documentElement).fontFamily}`
    g.strokeText('Nookhatch', x, y - fs * 0.7); g.fillStyle = '#ffc928'; g.fillText('Nookhatch', x, y - fs * 0.7)
    st.counters.photos = (st.counters.photos ?? 0) + 1
    flash.classList.remove('go'); void flash.offsetWidth; flash.classList.add('go')
    shutter.classList.remove('press'); void shutter.offsetWidth; shutter.classList.add('press')
    if (st.settings.haptics) haptic('light')
    c.toBlob(async (blob) => {
      if (!blob) return
      const file = new File([blob], `nookhatch-${Date.now()}.png`, { type: 'image/png' })
      if (navigator.canShare?.({ files: [file] })) {
        try { await navigator.share({ files: [file] }); shout(T.photoSaved) } catch { /* share sheet dismissed */ }
        return
      }
      // a native WebView without Web Share (Android) drops <a download>: say so instead of a false 'saved'
      if ((window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.()) { shout(T.photoNoSave); return }
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob); a.download = file.name
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 4000)
      shout(T.photoDownloaded)
    }, 'image/png')
  })

  // ================= panels =================
  let kind: PanelKind = 'board'
  const tab: Record<PanelKind, string> = { board: 'requests', book: 'book', settings: '', wardrobe: '' }
  let bookDetail: string | null = null
  let editUid: string | null = null
  let resetStep = 0
  let body: HTMLElement
  let wallet: HTMLElement
  let walletCoins: HTMLElement, walletBerries: HTMLElement
  let tabsEl: HTMLElement
  let titleEl: HTMLElement
  let lastSig = ''
  let fade: HTMLElement
  const syncFade = () => fade.classList.toggle('on', body.scrollHeight - body.scrollTop - body.clientHeight > 8)
  let wardHint = ''

  const TABS: Record<PanelKind, [string, string][]> = {
    board: [['requests', T.requests], ['projects', T.projects], ['shop', T.shop], ['trials', T.trials], ['migration', T.migration]],
    book: [['book', T.book], ['stamps', T.stamps], ['milestones', T.milestones], ['finds', T.finds], ['yard', T.yard], ['sanctuary', T.sanctuary]],
    settings: [],
    wardrobe: [],
  }

  function openPanel(k: PanelKind, tb?: string) {
    if (panel) panel.close()
    kind = k
    if (tb) tab[k] = tb
    bookDetail = null; editUid = null; resetStep = 0; migConfirm = false
    const card = h('div', `panel${k === 'settings' ? ' narrow' : k === 'wardrobe' ? ' narrow wardpanel' : ' fixed'}`)
    titleEl = h('h2')
    tabsEl = h('div', 'tabs')
    walletCoins = h('span'); walletBerries = h('span')
    wallet = h('div', 'wallet', icon('coin'), walletCoins, icon('berry'), walletBerries)
    const x = h('button', 'btn x', '✕')
    x.setAttribute('aria-label', T.close)
    const head = h('div', 'ph', titleEl, tabsEl, wallet, x)
    body = h('div', 'pb')
    fade = h('div', 'pfade', h('span', '', '▾'))
    body.addEventListener('scroll', syncFade, { passive: true })
    card.append(head, body, fade)
    const { bd, close } = showCard(card, () => { panel = null; syncModal() })
    bd.classList.toggle('wr', k === 'wardrobe')
    wardHint = ''
    x.addEventListener('click', close)
    panel = { el: card, close }
    syncModal()
    renderPanel(true)
  }

  const goBook = (id: string | null) => { bookDetail = id; renderPanel(true) }
  /** tabs that do not fit beside the title (a season title, six Book tabs, longer Turkish labels) get their own row */
  const stackTabs = () => {
    const head = tabsEl.parentElement
    if (!head) return
    head.classList.remove('stack')
    head.classList.toggle('stack', tabsEl.scrollWidth > tabsEl.clientWidth + 1)
  }
  window.addEventListener('resize', () => { if (panel) stackTabs() })

  function renderPanel(resetScroll = false) {
    if (!panel) return
    const sc = body.scrollTop
    titleEl.textContent = { board: T.board, book: st.season > 0 ? Text.SYS.rank.title(st.season) : '', settings: T.settings, wardrobe: T.wardrobe }[kind]
    tabsEl.replaceChildren(
      ...TABS[kind].map(([id, label]) => {
        const b = h('button', `tab${tab[kind] === id ? ' on' : ''}`, label)
        b.addEventListener('click', () => { tab[kind] = id; bookDetail = null; migConfirm = false; renderPanel(true) })
        return b
      }),
    )
    stackTabs()
    wallet.hidden = kind === 'settings' || kind === 'wardrobe'
    const t = tab[kind]
    const content =
      kind === 'board' ? (t === 'requests' ? viewRequests() : t === 'projects' ? viewProjects() : t === 'migration' ? viewMigration() : t === 'trials' ? waveC.viewTrials() : viewShop())
      : kind === 'book' ? (t === 'book' ? (bookDetail ? viewDetail(bookDetail) : viewBook()) : t === 'stamps' ? viewStamps() : t === 'milestones' ? viewMilestones() : t === 'finds' ? wave.viewFinds() : t === 'sanctuary' ? viewSanctuary() : viewYard())
      : kind === 'wardrobe' ? viewWardrobe()
      : viewSettings()
    body.replaceChildren(content)
    body.scrollTop = resetScroll ? 0 : sc
    lastSig = panelSig()
    syncFade()
  }

  const panelSig = () => {
    const afford = Object.keys(UPGRADES).map((id) => (st.coins >= home.upgradeCost(id as UpgradeId) ? 1 : 0)).join('')
      + Object.keys(PROJECTS).map((id) => (home.canFund(id as ProjectId).ok ? 1 : 0)).join('')
      + (st.coins >= BASE.berryCost ? 1 : 0)
    return [
      afford, st.berries, st.projects.length, st.requests.map((r) => r.id + r.have).join(), JSON.stringify(st.upgrades),
      st.pens.map((p) => p.uid + p.bond).join(), st.porch.length, Object.keys(st.book).length, st.stamps.length, st.stats.hatches, st.milestones.length, st.stats.pats,
      st.feathers, st.season, st.buddy, Object.keys(st.finds).length, st.decor.owned.length, st.decor.placed.length, st.wardrobe.hat, st.wardrobe.colour, st.wardrobe.owned.length, st.album.length,
    ].join('|')
  }

  // ---- Board
  const avatar = (name: string) => {
    const a = h('span', 'avatar', initial(name))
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
    meadow.append(img('biomes/meadow.webp', 'Meadow'), h('h3', '', T.meadowName), h('p', 'grow', T.meadowBlurb), h('span', 'stamp', T.open))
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
        if (done) card.append(h('span', 'stamp', T.open))
        else if (locked) card.append(h('span', 'lock', svgi('lock')))
      }
      card.append(h('h3', '', p.name), h('div', 'who', avatar(p.by), h('span', '', p.by)), h('p', 'grow', p.blurb))
      if (done) { if (!biome) card.append(h('span', 'ribbon', T.done)) }
      else {
        card.append(h('div', 'small', T.hatchedOf(Math.min(st.stats.hatches, p.needsHatches), p.needsHatches)))
        if (locked) card.append(h('div', 'small', T.needs(PROJECTS[p.requires!].name)))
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
      const maxed = lvl >= u.maxLevel || !Number.isFinite(home.upgradeCost(u.id))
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
    const bb = h('button', `btn pink sm${st.coins >= BASE.berryCost && !full ? '' : ' off'}`, full ? T.full : T.buyBerry + ' ', !full && icon('coin'), !full && ` ${BASE.berryCost}`)
    bb.addEventListener('click', () => { if (home.buyBerry()) renderPanel() })
    g.append(h('div', 'card', h('h3', '', T.berries), h('p', 'grow', T.berryShop), h('div', 'small', `${st.berries} / ${home.berriesMax()}`), bb))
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
          h('h3', '', T.notYet),
          h('p', '', pv.reason || T.notReady),
          h('p', '', T.migIntro),
          migBar(T.biomesFunded, st.projects.filter((p) => MIGRATE_BIOME_PROJECTS.includes(p)).length, MIGRATE_BIOME_PROJECTS.length),
          migBar(T.hatches, st.stats.hatches, MIGRATE_HATCHES)))
      return wrap
    }
    wrap.append(h('p', 'miglead', T.migLead(st.season + 1)))
    wrap.append(h('div', 'migcols', list(T.youKeep, pv.keeps), list(T.startsOver, pv.resets)))
    wrap.append(h('div', 'card migcard feather', h('h3', '', T.feathersGain(pv.feathersGain)),
      h('p', '', T.featherNote)))
    const next = st.season + 1
    const lname = Text.SYS.rank.laurel[Math.min(next, 3) - 1]
    const top = topPen(st)
    const topDef = top && CREATURE_BY_ID[top.defId]
    const statueImg = topDef && img(`creatures/${topDef.id}.webp`)
    if (statueImg) statueImg.className = 'rankstatue'
    wrap.children[0].after(h('div', 'card migcard rankcard', laurelIcon(next, 44),
      h('div', 'ranktxt', h('h3', '', Text.SYS.rank.title(next)),
        h('p', '', Text.SYS.rank.sendoffLaurel(next, lname) + (next >= 4 ? ' ' + Text.SYS.rank.sendoffStar(Math.min(5, next - 3)) : '')),
        h('p', '', topDef ? Text.SYS.rank.statueNew(topDef.name) : Text.SYS.rank.statueNone)),
      statueImg))
    const go = h('button', 'btn pink big', migConfirm ? T.sendOff : T.startMig)
    go.addEventListener('click', () => {
      if (!migConfirm) { migConfirm = true; renderPanel(); return }
      migConfirm = false
      flock = farewellCast([...st.pens, ...st.porch], st.buddy)
      mig.migrate()
    })
    const no = h('button', 'btn cream sm', T.notYet)
    no.addEventListener('click', () => { migConfirm = false; renderPanel() })
    wrap.append(h('div', 'migact', go, migConfirm && no))
    return wrap
  }

  // ---- farewell
  let flock: CreatureInstance[] = []
  ev.on('migrate', ({ feathers, season }) => {
    panel?.close()
    const cast = flock.filter((c) => CREATURE_BY_ID[c.defId])
    flock = []
    const sky = h('div', 'farewell')
    cast.forEach((c, i) => {
      const def = CREATURE_BY_ID[c.defId]
      const el = h('div', 'fw-c', img(`creatures/${def.id}.webp`, def.name), h('span', '', c.nick ?? def.name))
      el.style.setProperty('--i', String(i))
      sky.append(el)
    })
    const lines = h('div', 'fw-lines', ...FAREWELL_LINES.map((l, i) => { const p = h('p', '', l); p.style.animationDelay = `${1.2 + i * 1.6}s`; return p }))
    const ok = h('button', 'btn sun', T.backToYard)
    const names = cast.map((c) => c.nick ?? CREATURE_BY_ID[c.defId].name).join(', ')
    const done = h('div', 'fw-card', h('h2', '', T.seasonBegins(season)), names && h('p', 'fw-names', names), h('p', '', T.featherPocket(feathers)), ok)
    sky.append(lines, done)
    overlays++; syncModal()
    root.append(sky)
    ok.addEventListener('click', () => { sky.classList.add('out'); setTimeout(() => sky.remove(), 400); overlays--; syncModal() }, { once: true })
  })

  // ---- Book
  // prism is a flex: it counts as a hatch and gets a stamp once earned, but is never a gap in the 5-variant rows
  const BOOK_MUTS: readonly MutationId[] = [...MUTATIONS, 'prism']
  const hatched = (id: string) => BOOK_MUTS.some((m) => (st.book[`${id}:${m}`] ?? 0) > 0)
  function viewBook() {
    const g = h('div', 'grid tiles')
    for (const def of Object.values(CREATURE_BY_ID)) {
      const got = hatched(def.id)
      const hint = !got && def.rarity === 'epic' ? lockHint(def) : ''
      const t = h('button', `tile${got ? '' : ' dark'}${hint ? ' epic' : ''}${(st.book[`${def.id}:prism`] ?? 0) > 0 ? ' prism' : ''}`, img(`creatures/${def.id}.webp`, got ? def.name : '?'), !got && h('span', 'q', '?'), (got || hint) && h('span', 'nm', got ? def.name : hint))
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
    const por = h('div', `portrait${got ? '' : ' tile dark'}${!got && def.rarity === 'epic' ? ' epic' : ''}`, img(`creatures/${id}.webp`))
    const stamps = h('div', 'stamps')
    for (const m of BOOK_MUTS) {
      const n = st.book[`${id}:${m}`] ?? 0
      if (m === 'prism' && !n) continue
      const s = h('div', `mstamp${n ? '' : ' no'}${m === 'prism' ? ' prism' : ''}`, n ? MUTATION_DEFS[m].name : '?')
      s.style.setProperty('--tint', MUTATION_DEFS[m].tint)
      stamps.append(s)
    }
    const back = h('button', 'btn sm cream', '← ' + T.book)
    back.addEventListener('click', () => goBook(null))
    const info = h('div', '')
    if (got) {
      info.append(
        h('h3', '', def.name),
        h('div', 'meta', h('span', `badge rar-${def.rarity}`, T.rarity[def.rarity] ?? def.rarity), ' ', h('span', 'badge', BIOME_DEFS[def.biome].name)),
        h('p', '', def.quirk),
        h('div', '', icon('coin'), ` ${fmt(def.income)}${T.perSec}`),
        h('div', 'small', T.mutationStamps),
        stamps)
    } else info.append(h('h3', '', T.unknown), h('p', '', T.foundIn(BIOME_DEFS[def.biome].name)), def.only ? h('p', 'small', lockHint(def)) : '')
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

  function viewMilestones() {
    const list = h('div', 'mslist', h('div', 'small mshead', `${st.milestones.length}/${MILESTONES.length}`))
    for (const m of MILESTONES) {
      const done = st.milestones.includes(m.id)
      const p = milestoneProgress(m, st)
      const bar = h('div', 'bar', h('i'))
      ;(bar.firstElementChild as HTMLElement).style.width = `${Math.round(p * 100)}%`
      list.append(h('div', `msrow${done ? ' done' : ''}`, h('b', '', done ? '✓' : ''), h('span', 'mslabel', milestoneLabel(m)), bar,
        h('small', '', `${fmt(Math.min(m.value(st), m.goal))}/${fmt(m.goal)}`)))
    }
    return list
  }

  // ---- Yard
  /** trimmed nickname, max 14 chars; empty clears it */
  const setNick = (c: { nick?: string }, v: string) => {
    const n = v.trim().slice(0, 14)
    if (n && !c.nick) st.counters.nicknames = (st.counters.nicknames ?? 0) + 1
    if (n) c.nick = n; else delete c.nick
    ev.emit('save', {})
  }
  const nickInput = (c: { nick?: string }, ph: string, done: () => void) => {
    const i = document.createElement('input')
    i.className = 'nickin'; i.maxLength = 14; i.placeholder = ph; i.value = c.nick ?? ''
    i.setAttribute('aria-label', ph)
    // keep typing away from the Space/Enter shortcuts on window
    i.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.code === 'Enter') done() })
    i.addEventListener('keyup', (e) => e.stopPropagation())
    return i
  }
  const incomeOf = (c: { defId: string; mutation: MutationId; bond: number }) =>
    CREATURE_BY_ID[c.defId].income * MUTATION_DEFS[c.mutation].mult * (1 + BASE.bondIncomePerLevel * bondLevel(c.bond))
  function yardRow(c: (typeof st.pens)[number], porch: boolean) {
    const def = CREATURE_BY_ID[c.defId]
    const lvl = bondLevel(c.bond)
    const hearts = h('div', '')
    for (let i = 0; i < 5; i++) hearts.append(h('span', `heart${i < lvl ? '' : ' dim'}`, '♥'))
    const inc = incomeOf(c)
    const isBuddy = st.buddy === c.uid
    const nameEl = h('b', '', c.nick ?? def.name)
    let nameKid: Node = nameEl
    if (editUid === c.uid) {
      const commit = () => { setNick(c, inp.value); editUid = null; renderPanel() }
      const inp = nickInput(c, def.name, commit)
      const ok = h('button', 'btn sm leaf', '✓')
      ok.setAttribute('aria-label', T.saveName)
      ok.addEventListener('click', commit)
      nameKid = h('span', 'nickrow', inp, ok)
      setTimeout(() => inp.focus(), 0)
    }
    const pen = !porch && editUid !== c.uid && h('button', 'pencil', '✎')
    if (pen) { pen.setAttribute('aria-label', T.renameIt); pen.addEventListener('click', () => { editUid = c.uid; renderPanel() }) }
    const info = h('div', 'info', nameKid, pen, ' ', isBuddy && h('span', 'badge buddy', T.buddy), ' ', c.mutation !== 'plain' && mutBadge(c.mutation),
      h('div', 'bondrow', hearts, h('span', 'small', `${T.bondN(lvl)} · ${T.withYou(daysWith(c.bornAt))}`)),
      ...memoryLines(c, 'div', 'small mem'),
      h('div', 'small', porch ? T.resting : `${rate(inc)}${T.perSec}`),
      !porch && h('div', 'small perk', lvl >= 2 ? BUDDY_PERK[def.biome] : T.needBond2))
    const row = h('div', 'yrow', h('div', 'portrait', img(`creatures/${def.id}.webp`)), info)
    if (!porch && (isBuddy || home.canBuddy(c.uid))) {
      const bb = h('button', `btn sm ${isBuddy ? 'cream' : 'leaf'}`, isBuddy ? T.leaveHome : T.makeBuddy)
      bb.addEventListener('click', () => { home.setBuddy(isBuddy ? null : c.uid); renderPanel() })
      row.append(bb)
    }
    const b = h('button', 'btn sm cream', T.retire)
    b.addEventListener('click', () => goodbye(c))
    row.append(b)
    return row
  }
  /** retiring is a goodbye: who they are, how long you had them, then the gift */
  function goodbye(c: CreatureInstance) {
    const def = CREATURE_BY_ID[c.defId]
    const yes = h('button', 'btn sm pink', T.sayGoodbye)
    const no = h('button', 'btn sm cream', T.notYet)
    const card = h('div', 'panel narrow meet bye',
      h('div', 'portrait', img(`creatures/${def.id}.webp`, def.name)),
      h('h2', '', c.nick ?? def.name),
      h('p', 'line', T.withYou(daysWith(c.bornAt))),
      c.origin && h('p', 'line small mem', originOf(c)),
      h('p', 'line small', T.goodbyeLead),
      h('div', 'gift small', T.giftOf + ' ', icon('coin'), ` ${fmt(Math.round(incomeOf(c) * BASE.retireIncomeSeconds))}`),
      h('div', 'meetact', yes, no))
    overlays++; syncModal()
    const { close } = showCard(card, () => { overlays--; syncModal() })
    yes.addEventListener('click', () => { home.retire(c.uid); close(); panel?.close() }) // the send-off walks across the yard: leave it in view
    no.addEventListener('click', close)
  }
  /** [trait, origin] lines a creature carries; missing ones are skipped */
  const memoryLines = (c: CreatureInstance, tag: string, cls: string) =>
    [traitLine(c), originOf(c)].filter(Boolean).map((t) => h(tag, cls, t))
  /** the run that brought it home, told with its own name; '' for starters, basket and bought eggs */
  const originOf = (c: { uid: string; defId: string; nick?: string; origin?: Origin }) =>
    c.origin ? originLine(c.origin, c.nick ?? CREATURE_BY_ID[c.defId].name, GUARDIANS.find((g) => g.biome === c.origin?.biome)?.name ?? '', c.uid) : ''
  function viewSanctuary() {
    const wrap = h('div', 'sanct')
    if (!st.album.length) { wrap.append(h('div', 'empty', T.sanctuaryEmpty)); return wrap }
    wrap.append(h('p', 'small sanctlead', T.sanctuaryLead))
    for (const a of st.album) {
      const def = CREATURE_BY_ID[a.defId]
      if (!def) continue
      wrap.append(h('div', 'yrow', h('div', 'portrait', img(`creatures/${def.id}.webp`, def.name)),
        h('div', 'info', h('b', '', a.nick ?? def.name), ' ', a.nick && h('span', 'small', def.name), ' ', a.mutation !== 'plain' && mutBadge(a.mutation),
          h('div', 'small', a.how === 'migration' ? T.howFlew(a.season + 1) : T.howRetired),
          h('div', 'small', T.together(a.days)),
          a.origin && h('div', 'small mem', originOf(a)))))
    }
    return wrap
  }
  function viewYard() {
    const wrap = h('div')
    if (!st.pens.length && !st.porch.length) wrap.append(h('div', 'empty', T.emptyYard))
    for (const c of st.pens) wrap.append(yardRow(c, false))
    if (st.porch.length) {
      wrap.append(h('h4', 'sec', T.porch))
      for (const c of st.porch) wrap.append(yardRow(c, true))
    }
    wrap.append(wave.viewDecor())
    return wrap
  }

  // ---- Wardrobe
  function viewWardrobe() {
    const w = st.wardrobe
    const wrap = h('div', 'wardrobe')
    const wear = (hat: HatKind, colour: string) => { wardHint = ''; if (home.setWardrobe(hat, colour)) renderPanel() }
    const badge = (own: boolean, on: boolean) => (on ? h('span', 'ck on', svgi('check')) : own ? h('span', 'ck', svgi('check')) : h('span', 'lk', svgi('lock')))
    const hatName = HATS.find((x) => x.kind === w.hat)?.name ?? ''
    const cur = COLOURS.find((c) => c.c === w.colour)?.name ?? T.special
    const col = h('div', 'wcol')
    col.append(h('h4', 'sec', T.hats))
    const hats = h('div', 'hatgrid')
    for (const hd of HATS) {
      const own = w.owned.includes('hat:' + hd.kind)
      const on = w.hat === hd.kind
      const b = h('button', 'wtile' + (own ? '' : ' locked') + (on ? ' on' : ''), hatIcon(hd.kind, w.colour), h('span', 'wt', h('b', '', hd.name), h('span', 'small', on ? T.wearing : own ? T.owned : T.locked)), badge(own, on))
      b.addEventListener('click', () => { if (own) wear(hd.kind, w.colour); else { wardHint = hd.name + ': ' + hd.hint; renderPanel() } })
      hats.append(b)
    }
    col.append(hats, h('h4', 'sec', T.colours))
    const sw = h('div', 'swatches')
    const known = new Set(COLOURS.map((c) => c.c))
    const all = [...COLOURS, ...w.owned.filter((o) => o.startsWith('colour:') && !known.has(o.slice(7))).map((o) => ({ c: o.slice(7), name: T.special, hint: '' }))]
    for (const co of all) {
      const own = w.owned.includes('colour:' + co.c)
      const on = w.colour === co.c
      const b = h('button', 'swatch' + (own ? '' : ' locked') + (on ? ' on' : '') + (co.c === '#ffd23f' ? ' shiny' : ''), badge(own, on))
      b.style.setProperty('--sw', safeCol(co.c))
      b.setAttribute('aria-label', co.name)
      b.addEventListener('click', () => {
        if (own && !on) wear(w.hat, co.c)
        else { wardHint = co.name + (own ? '' : ': ' + co.hint); renderPanel() }
      })
      sw.append(b)
    }
    col.append(sw)
    wrap.append(h('div', 'wleft', h('div', 'wpre', keeperSvg(w.hat, w.colour), h('b', '', hatName), h('span', 'small', cur)), h('div', 'small whint', wardHint || T.wardTip)), col)
    return wrap
  }

  // ---- Settings
  function viewSettings() {
    const wrap = h('div')
    const toggle = (key: 'sound' | 'music' | 'haptics' | 'lowQuality' | 'leftHanded' | 'reduceMotion', label: string, after?: () => void) => {
      const sw = h('span', `sw${set[key] ? ' on' : ''}`)
      const row = h('div', 'setrow', h('span', '', label), sw)
      row.addEventListener('click', () => {
        set[key] = !set[key]
        sw.classList.toggle('on', set[key])
        after?.()
        ctx.save()
      })
      wrap.append(row)
    }
    toggle('sound', T.sound)
    toggle('music', T.music)
    toggle('haptics', T.haptics, () => { if (st.settings.haptics) haptic('medium') })
    toggle('lowQuality', T.lowQuality, () => { ctx.quality = st.settings.lowQuality ? 'low' : 'high' })
    toggle('leftHanded', T.leftHanded, applyLefty)
    toggle('reduceMotion', T.reduceMotion, applyMotion)
    const choice = <V extends string>(label: string, opts: [V, string][], cur: V, pick: (v: V) => void) => {
      const bs = opts.map(([v, text]) => {
        const b = h('button', `btn sm ${v === cur ? 'leaf' : 'cream'}`, text)
        b.addEventListener('click', () => { if (v !== cur) pick(v) })
        return b
      })
      wrap.append(h('div', 'setrow choice', h('span', '', label), h('div', 'row', ...bs)))
    }
    choice(T.textSize, [['normal', T.textNormal], ['large', T.textLarge]], set.textSize ?? 'normal', (v) => {
      set.textSize = v; applyTextSize(); ctx.save(); renderPanel()
    })
    // copy is chosen at load; setLang reloads the page
    choice<'en' | 'tr'>(T.language, [['en', T.langEn], ['tr', T.langTr]], Text.LANG, (l) => {
      ctx.save(); Text.setLang(l)
    })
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
        try { for (const k of [SAVE_KEY, SAVE_KEY + '.prev', SAVE_KEY + '.corrupt']) localStorage.removeItem(k) } catch { /* storage blocked: nothing to remove */ }
        // the native Preferences backup would restore the old save on the next boot
        void clearSaveBackup().finally(() => location.reload())
      })
      no.addEventListener('click', () => { resetStep = 0; renderPanel() })
      const row = h('div', 'row', go, no)
      row.style.marginTop = '8px'
      wrap.append(row)
    }
    wrap.append(
      h('div', 'setinfo', h('b', '', T.privacy), h('div', 'small', T.privacyText)),
      h('div', 'setinfo', h('b', '', T.credits), ...T.creditList.map((c) => h('div', 'small', c))),
      h('div', 'small setver', T.version(APP_VERSION)),
    )
    return wrap
  }

  // register Board interaction
  ctx.addInteraction((pl: Keeper) => {
    const d = Math.hypot(pl.pos.x - BOARD.x, pl.pos.z - BOARD.z)
    return d < 2.5 ? { label: 'Board', priority: 2, dist: d, run: () => openPanel('board') } : null
  })
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Escape' && panel) panel.close()
    // keyboard players confirm the hatch reveal / letter / story beat with the same key they hatch with
    if ((e.code === 'Space' || e.code === 'Enter') && !e.repeat) document.querySelector<HTMLElement>('.reveal .btn, .letter .btn, .comic')?.click()
  })

  // ================= event feedback =================
  const GOLD = ['#ffd23f', '#fff3a0', '#ffb300', '#ffffff']
  const PRISM = ['#ff7ad9', '#ffd23f', '#7ee8a8', '#6cc8ff', '#b48cff', '#ffffff']
  const confetti = (parent: HTMLElement, n = 26, pal: readonly string[] = COLORS, stars = false) => {
    const c = h('div', 'confetti')
    for (let i = 0; i < n; i++) {
      const p = h('i', stars && i % 2 ? 'star' : '')
      const a = Math.random() * Math.PI * 2
      const d = 90 + Math.random() * 200
      p.style.cssText = `--c:${pick(pal)};--dx:${Math.cos(a) * d}px;--dy:${Math.sin(a) * d * 0.8 - 40}px;--rot:${Math.random() * 720 - 360}deg`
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

  const wave = createWaveB(ctx, {
    h, icon, fmt, root, worldLayer, toScreen, showCard, transient,
    syncModal: (d) => { overlays += d; syncModal() },
    rerender: () => renderPanel(),
  })
  const waveC = createWaveC(ctx, {
    h, icon, fmt, root, worldLayer, toScreen, showCard, transient,
    syncModal: (d) => { overlays += d; syncModal() },
    rerender: () => renderPanel(),
    placeArrow: (el, t) => placeArrow(el, t), berryBtn, top: tc, img, nameTag: (id) => nameTag(id),
  })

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
    const m = c.mutation
    const mut = m !== 'plain'
    const tint = MUTATION_DEFS[m].tint
    const RAR = { common: '#c8f3b8', uncommon: '#bfe6ff', rare: '#ffc4de', epic: '#c9a4ff' } as Record<string, string>
    const ok = h('button', 'btn leaf sm', T.welcomeHome)
    const nameIn = nickInput(c, T.nameIt, () => ok.click())
    nameIn.classList.add('rv-in')
    ok.classList.add('rv-in')
    const egg = h('i', 'hegg')
    const [ea, eb] = def.eggColors ?? ['#fff', '#ccc']
    egg.style.setProperty('--a', ea); egg.style.setProperty('--b', eb)
    egg.innerHTML = '<svg viewBox="0 0 40 50" aria-hidden="true"><path d="M8 20l6 5-3 6 7-1 3 8" fill="none" stroke="#2b1d3a" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>'
    const stage = h('div', 'stage', egg, h('div', 'flash'), h('div', 'portrait', img('creatures/' + def.id + '.webp', def.name)))
    const banner = h('div', 'rv-banner rv-in', mut ? S.up(MUTATION_DEFS[m].name) + '! ' : '', S.up(T.rarity[def.rarity] ?? def.rarity))
    banner.style.setProperty('--b', mut ? tint : (RAR[def.rarity] ?? '#fff'))
    const prism = m === 'prism'
    const text = h('div', 'rv-text', h('h2', 'rv-in', def.name), h('p', 'line rv-in', def.quirk), ...memoryLines(c, 'p', 'line small mem rv-in'), h('p', 'line small rv-in', prism ? T.prismLine : pick(Text.HATCH_LINES)), nameIn, ok)
    const card = h('div', 'panel narrow reveal' + (mut ? ' mut' : '') + (m === 'golden' ? ' gold' : '') + (prism ? ' prism' : '') + (def.rarity === 'epic' ? ' epic' : ''),
      h('div', 'rays'), banner, r.first && h('span', 'new rv-in', T.newInBook), h('div', 'rv-main', stage, text))
    card.style.setProperty('--tint', tint)
    // twinkles sit on the edges, clear of the banner and text
    if (mut || def.rarity === 'epic') TWINKLE.slice(0, m === 'golden' || prism || def.rarity === 'epic' ? 8 : 5).forEach(([x, y], i) => { const t = h('i', 'tw'); t.style.cssText = `left:${x}%;top:${y}%;--d:${i * 0.37}s`; card.append(t) })
    overlays++; syncModal()
    const { close } = showCard(card, () => { overlays--; syncModal(); setTimeout(nextReveal, 200) }, false)
    ok.addEventListener('click', () => { if (nameIn.value.trim()) setNick(c, nameIn.value); close() })
    // wobble -> crack -> flash (1s), then the pop and the bursts
    setTimeout(() => {
      confetti(stage, def.rarity === 'epic' || prism ? 50 : 34, m === 'golden' || def.rarity === 'epic' ? GOLD : prism ? PRISM : COLORS, mut || def.rarity === 'epic')
      if (mut) setTimeout(() => confetti(stage, 26, m === 'golden' ? GOLD : prism ? PRISM : [tint, '#ffffff'], true), 380)
      if (st.settings.haptics) haptic(m === 'golden' || prism ? 'heavy' : 'medium')
    }, 1000)
  }
  ev.on('hatch', (r) => {
    if (r.first) { reveals.push(r); if (!revealing) nextReveal(); return }
    // duplicate: compact card, never blocks play
    const def = CREATURE_BY_ID[r.creature.defId]
    if (!def) return
    const m = r.creature.mutation
    const where = st.porch.some((x) => x.uid === r.creature.uid) ? T.wherePorch : T.wherePen
    const n = transient(h('button', 'note dup tap', img(`creatures/${def.id}.webp`, def.name), h('span', '', T.another(m === 'plain' ? '' : MUTATION_DEFS[m].name, def.name, where), h('small', '', T.meet))), notes, 5000)
    n.style.animationDuration = '5s'
    n.addEventListener('click', () => { n.remove(); meet(r.creature) }, { once: true })
  })
  /** light card for a duplicate hatch: still someone, still gets a name */
  const meet = (c: CreatureInstance) => {
    const def = CREATURE_BY_ID[c.defId]
    const ok = h('button', 'btn leaf sm', T.welcomeHome)
    const later = h('button', 'btn cream sm', T.later)
    const nameIn = nickInput(c, T.nameIt, () => ok.click())
    const card = h('div', 'panel narrow meet',
      h('div', 'portrait', img(`creatures/${def.id}.webp`, def.name)),
      h('h2', '', c.mutation === 'plain' ? def.name : `${MUTATION_DEFS[c.mutation].name} ${def.name}`),
      ...memoryLines(c, 'p', 'line small mem'),
      h('p', 'line small', pick(Text.HATCH_LINES)),
      nameIn, h('div', 'meetact', ok, later))
    overlays++; syncModal()
    const { close } = showCard(card, () => { overlays--; syncModal() })
    ok.addEventListener('click', () => { if (nameIn.value.trim()) setNick(c, nameIn.value); close() })
    later.addEventListener('click', close)
    setTimeout(() => nameIn.focus(), 0)
  }
  const queueToast = toastQueue<HTMLElement>((el, ms) => transient(el, toasts, ms))
  ev.on('toast', ({ text, tone }) => queueToast(h('div', `toast ${tone ?? 'info'}`, text), 2900))

  const bumpPill = () => { coinPill.classList.remove('bump'); void coinPill.offsetWidth; coinPill.classList.add('bump') }
  /** floater sized by amount: <100 white, >=100 gold 1.25x, >=1000 outlined 1.5x */
  const popCoins = (amount: number, x: number, y: number) => {
    if (worldLayer.children.length > 40) return
    const f = h('div', `float ${amount >= 1000 ? 'c2' : amount >= 100 ? 'c1' : 'c0'}`, h('span', '', `+${fmt(amount)}`))
    f.style.transform = `translate(${x}px, ${y}px)`
    transient(f, worldLayer, 1150)
  }
  let lastCollect = -1e9
  ev.on('coin:collect', ({ amount, at }) => {
    lastCollect = performance.now()
    bumpPill()
    const s = at ? toScreen(at.x, 1.5, at.z) : { x: W / 2, y: H * 0.55, behind: false }
    if (s.behind) return
    popCoins(amount, s.x, s.y)
    if (st.settings.reduceMotion || worldLayer.children.length > 40) return
    const to = coinPill.getBoundingClientRect()
    const dx = to.left + 20 - s.x, dy = to.top + to.height / 2 - s.y
    for (let i = 0; i < Math.min(8, Math.max(1, Math.ceil(amount / 10))); i++) {
      const c = h('div', 'flycoin', icon('coin'))
      worldLayer.append(c)
      const a = c.animate([
        { transform: `translate(${s.x}px, ${s.y}px) scale(1)`, opacity: 1 },
        { transform: `translate(${s.x + dx}px, ${s.y + dy}px) scale(.6)`, opacity: 0.9 },
      ], { duration: 500, delay: i * 30, easing: 'cubic-bezier(.4,0,.8,.6)', fill: 'both' })
      a.onfinish = () => c.remove()
    }
  })
  ev.on('coins', ({ delta, at }) => {
    bumpPill()
    if (!at || delta <= 0) return
    // a coin:collect for the same payout draws its own floater
    setTimeout(() => {
      if (performance.now() - lastCollect < 250) return
      const s = toScreen(at.x, 1.5, at.z)
      if (!s.behind) popCoins(delta, s.x, s.y)
    }, 0)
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

  // Lantern Night
  const lanternChip = h('div', 'pill sm lantern hit', h('span', 'em', '🏮'), h('span', '', T.festivalChip))
  lanternChip.hidden = true
  topRow.append(lanternChip)
  ev.on('festival', ({ on }) => {
    lanternChip.hidden = !on
    const n = transient(h('div', 'note festival', h('span', 'em', '🏮'), h('b', '', on ? T.festivalOn : T.festivalOff)), notes, on ? 6000 : 4000)
    n.style.animationDuration = on ? '6s' : '4s'
  })
  ev.on('stamp', ({ label }) => transient(h('div', 'stampup', label), root, 2700))
  ev.on('request:done', ({ request }) => {
    const bits: string[] = []
    if (request.reward.coins) bits.push(T.coinsN(fmt(request.reward.coins)))
    if (request.reward.berries) bits.push(T.berriesN(request.reward.berries))
    const c = transient(h('div', 'celebrate', h('b', '', T.reqDone), h('span', '', `${request.by}: ${bits.join('  ')}`)), root, 3300)
    confetti(c, 30)
  })
  ev.on('guardian:catch', ({ target }) => {
    if (target !== 'player') return
    transient(h('div', 'vignette'), root, 1000)
    transient(h('div', 'caught', pick(caughtLines)), root, 1700)
    if (st.settings.haptics) haptic('heavy')
  })
  ev.on('egg:bank', ({ who, clean }) => {
    if (who !== 'player') return
    const s = transient(h('div', 'safe', h('b', '', T.safe), clean && h('span', '', T.clean)), root, 2100)
    confetti(s, 22)
    if (st.settings.haptics) haptic('medium')
  })
  ev.on('player:enterBiome', ({ biome }) => {
    const def = biome === 'village' ? null : BIOME_DEFS[biome]
    transient(h('div', 'note biome', h('b', '', def?.name ?? T.village), def && h('span', '', def.welcome.replace(def.name + '. ', ''))), notes, 2500)
  })
  ev.on('day:phase', ({ phase }) => {
    const m = PHASE_MUT[phase]
    const ep = epicsFor(phase, st.projects)[0]
    transient(h('div', 'phase-banner', `${PHASE_ICON[phase]} ${phaseName(phase)}${m ? `: ${T.eggsOf(mutWord(m))}` : ''}${ep ? ` · ${ep.name}!` : ''}`), root, 2000)
  })

  // ---- unlocks, dares, story beats
  ev.on('unlock', ({ label }) => {
    const t = h('button', 'toast good tap hit', T.newUnlock(label))
    t.addEventListener('click', () => { t.remove(); openPanel('wardrobe') })
    queueToast(t, 5200)
  })

  const rivalName = (id: RivalId) => Text.RIVAL_INFO[id].name
  const nameTag = (id: RivalId) => {
    const n = h('span', 'rname', rivalName(id))
    n.style.setProperty('--c', RIVAL_COL[id])
    return n
  }
  ev.on('dare:start', ({ by, eggId, biome }) => {
    dare = { by, eggId, biome }
    const where = BIOME_DEFS[biome]?.name ?? biome
    const msg = h('span', '', T.dareChip(rivalName(by), where))
    dareChip.replaceChildren(msg)
    dareChip.style.setProperty('--c', RIVAL_COL[by])
    dareArrow.style.setProperty('--c', RIVAL_COL[by])
    dareChip.hidden = false
    const b = transient(h('div', 'darebanner', h('b', '', T.dareDared(rivalName(by))), h('span', '', T.dareBanner(where))), root, 4200)
    b.style.setProperty('--c', RIVAL_COL[by])
    if (st.settings.haptics) haptic('medium')
  })
  ev.on('dare:end', ({ by, playerWon }) => {
    dare = null
    dareChip.hidden = true
    const name = rivalName(by)
    const c = transient(h('div', `darecard ${playerWon ? 'win' : 'lose'}`,
      h('b', '', playerWon ? T.dareWon : T.dareLost(name)),
      h('span', '', playerWon ? T.dareWonSub(name) : T.dareLostSub(name))), root, 3800)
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
    const hint = h('div', 'small', T.tapOn)
    const card = h('div', 'panel narrow comic', h('div', 'cbar', av, h('div', '', nameTag(b.who), h('h3', '', b.title))), line, h('div', 'cfoot', dots, hint))
    const show = () => {
      line.replaceChildren(h('span', '', b.lines[i]))
      ;[...dots.children].forEach((d, k) => d.classList.toggle('on', k <= i))
      hint.textContent = i >= b.lines.length - 1 ? T.tapClose : T.tapOn
    }
    overlays++; syncModal()
    const { close } = showCard(card, () => { overlays--; syncModal(); setTimeout(nextBeat, 200) }, false)
    card.addEventListener('click', () => { if (++i >= b.lines.length) close(); else show() })
    show()
  }
  ev.on('story:beat', (b) => { beats.push(b); if (!beating) nextBeat() })

  // ================= title / letter =================
  /** footer strip: biome postcards, Book, stamps, best friend */
  const progress = () => {
    const biomes = h('div', 'pbiomes')
    for (const b of BIOMES) {
      const proj = BIOME_PROJECT[b]
      const open = !proj || st.projects.includes(proj)
      const t = h('div', `pb-biome${open ? '' : ' locked'}`, img(`biomes/${b}.webp`, BIOME_DEFS[b].name), !open && h('span', 'lk', svgi('lock')))
      t.title = BIOME_DEFS[b].name
      biomes.append(t)
    }
    const defs = Object.values(CREATURE_BY_ID)
    const row = h('div', 'pstats',
      h('span', 'pill sm', T.bookCount(defs.filter((d) => hatched(d.id)).length, defs.length)),
      h('span', 'pill sm', T.stampCount(st.stamps.length)))
    const best = [...st.pens, ...st.porch].reduce<(typeof st.pens)[number] | null>((a, c) => (c.bond > 0 && (!a || c.bond > a.bond) ? c : a), null)
    const bdef = best && CREATURE_BY_ID[best.defId]
    if (best && bdef) {
      row.append(h('span', 'pill sm friend', h('span', 'fimg', img(`creatures/${bdef.id}.webp`, bdef.name)), `${best.nick ?? bdef.name}`, h('span', 'heart', `♥${bondLevel(best.bond)}`)))
    }
    return h('div', 'tfoot', biomes, row)
  }

  const title = (): Promise<void> =>
    new Promise((resolve) => {
      const logo = h('div', 'logo')
      'Nookhatch'.split('').forEach((ch, i) => {
        const s = h('span', '', ch)
        s.style.cssText = `--c:${COLORS[i % 5]};--i:${i};--r:${[-5, 3, -2, 5, -4, 2, -5, 4, -2][i]}deg`
        logo.append(s)
      })
      const play = h('button', 'btn tang play', h('span', 'pl', T.play))
      play.dataset.testid = 'play'
      play.setAttribute('data-testid', 'play')
      // art layer: kenburns drift plus a few clouds drifting across the sky
      const art = h('div', 'art', img('key_art.webp'), ...[0, 1, 2].map((i) => { const c = h('i', 'cloud'); c.style.setProperty('--i', String(i)); return c }))
      const foot = progress()
      foot.append(h('div', 'credit', T.credit))
      const el = h('div', 'title', art, logo, play, foot)
      root.append(el)
      play.addEventListener('click', () => {
        const finish = () => {
          el.classList.add('out')
          root.classList.remove('pre')
          setTimeout(() => el.remove(), 600)
          resolve()
        }
        const fresh = !st.counters.introSeen && st.tutorial === 0 && st.stats.hatches === 0
        st.counters.introSeen = 1
        ev.emit('save', {})
        if (fresh) intro().then(finish)
        else finish()
      }, { once: true })
    })

  const STORY = S.story
  const intro = (): Promise<void> =>
    new Promise((resolve) => {
      let i = 0
      const pic = img('story/story_1.webp')
      const cap = h('p', 'cap')
      const skip = h('button', 'btn cream sm skip', T.skip)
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
    const letter = Text.LETTER(r, st.pens.map((c) => ({ name: c.nick ?? CREATURE_BY_ID[c.defId]?.name ?? '', defId: c.defId })))
    const mins = Math.round(r.seconds / 60)
    const away = mins >= 90 ? `${Math.round(mins / 60)} ${T.perUnit.hour}` : `${mins} ${T.perUnit.min}`
    const chips = h('div', 'chips', h('span', 'pill', '⏰ ' + away))
    if (r.coins > 0) chips.append(h('span', 'pill', icon('coin'), ` +${fmt(r.coins)}`))
    if (r.readyEggs > 0) chips.append(h('span', 'pill', '🥚 ' + T.readyN(r.readyEggs)))
    const ok = h('button', 'btn leaf', r.readyEggs > 0 ? T.hatchReady : T.letsGo)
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
      quest.update()
      milestones.update(dt)
      updateArrow()
      updateBubbles(dt)
      wave.update(dt)
      waveC.update(dt)
      if (panel) {
        setText(walletCoins, fmt(st.coins))
        setText(walletBerries, `${st.berries}/${home.berriesMax()}`)
        panelTimer -= dt
        if (panelTimer <= 0) { panelTimer = 0.3; if (editUid === null && panelSig() !== lastSig) renderPanel(); else syncFade() }
      }
    },
  }
}

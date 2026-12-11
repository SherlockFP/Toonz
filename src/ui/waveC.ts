// Wave C UI: taught escape coach (quest step 0), Egg Stand panel, Trials tab, trial timer chip and result card.
import { BIOME_DEFS, CREATURE_BY_ID } from '../data/creatures'
import { RIVAL_INFO, SYS } from '../data/text'
import { BIOMES, RIVALS, type BiomeId, type RivalId } from '../data/types'
import type { Ctx } from '../game/context'
import type { GameState } from '../game/state'
import { ALL_COVERS, BIOME_GATE, type Pt } from '../game/layout'
import { STAND_CAP, buyStandEgg, standOffers, standUi, type StandOffer } from '../systems/stand'
import { RIVAL_MS, trialState } from '../systems/trials'
import { S } from './i18n'
import type { Kit } from './waveB'

/** nearest walk-through cover (tall grass / reeds / ferns) within maxD metres, else null */
export const nearestCover = (x: number, z: number, maxD = 18): Pt | null => {
  let best: Pt | null = null
  let bd = maxD
  for (const c of ALL_COVERS) {
    if (!c.hides) continue
    const d = Math.hypot(c.x - x, c.z - z) - c.r
    if (d < bd) { bd = d; best = { x: c.x, z: c.z } }
  }
  return best
}

/** the escape lesson: during quest step 0, when a guardian notices the player carrying, until it has been seen through once.
 *  Never in a trial: berries are off there. */
export const shouldCoach = (st: Pick<GameState, 'tutorial' | 'quest' | 'counters'>, target: string, carrying: boolean, trial: boolean) =>
  st.tutorial === -1 && st.quest === 0 && target === 'player' && carrying && !trial && !st.counters.escapeCoach

/** why an Egg Stand offer can't be bought right now (stock first: an empty counter is the honest reason), or null */
export const standBlock = (st: Pick<GameState, 'stand' | 'coins'>, o: Pick<StandOffer, 'price'>): string | null =>
  st.stand.stock <= 0 ? SYS.stand.empty : st.coins < o.price ? S.standNoCoins : null

export type KitC = Kit & {
  placeArrow(el: HTMLElement, t: Pt | null): unknown
  berryBtn: HTMLElement
  top: HTMLElement
  img(path: string, alt?: string): HTMLImageElement
  nameTag(id: RivalId): HTMLElement
}

export function createWaveC(ctx: Ctx, k: KitC) {
  const { h, icon, fmt } = k
  const st = ctx.state
  const ev = ctx.events

  // ---------- taught escape: one coach bubble, an arrow to the nearest tall cover, the berry button pulses
  const coach = h('div', 'bubble coach')
  coach.hidden = true
  k.top.append(coach)
  const coverArrow = h('div', 'edge-arrow coach')
  coverArrow.append(h('i', '', '▶'))
  k.root.append(coverArrow)
  let coaching = 0 // seconds left on the lesson bubble
  let cover: Pt | null = null
  // spent only once it worked or ran its course; a catch before it could be read keeps it for the next notice
  const endCoach = (spent: boolean) => {
    if (spent) { st.counters.escapeCoach = 1; ctx.save() }
    coaching = 0; cover = null
    coach.hidden = true
    k.berryBtn.classList.remove('coachpulse')
    k.placeArrow(coverArrow, null)
  }
  ev.on('guardian:notice', ({ target }) => {
    if (coaching > 0 || !shouldCoach(st, target, !!ctx.player.carrying, trialState.on)) return
    const p = ctx.player.pos
    cover = nearestCover(p.x, p.z)
    const gift = st.berries <= 0
    if (gift) st.berries = 1 // the lesson needs something to throw
    coach.replaceChildren(h('span', '', S.coachEscape), ...(gift ? [h('b', 'coachgift', S.berriesN(1))] : []))
    coach.hidden = false
    k.berryBtn.classList.add('coachpulse')
    coaching = 9
  })
  // a berry distracts without a 'lost': both count as getting away
  const escaped = () => {
    if (coaching <= 0) return
    endCoach(true)
    k.transient(h('div', 'bubble coach done', S.coachDone), k.top, 2600)
  }
  ev.on('guardian:lost', escaped)
  ev.on('guardian:distracted', escaped)
  ev.on('guardian:catch', ({ target }) => { if (target === 'player' && coaching > 0) endCoach(false) })
  ev.on('egg:bank', ({ who }) => { if (who === 'player' && coaching > 0) endCoach(true) })

  // ---------- Egg Stand: two offers, stock pips, buy with the reason it can't be bought
  // open card: its render, and the block reasons it was drawn with (coins keep ticking under the card)
  let stand: { render(): void; sig: string } | null = null
  const standSig = () => standOffers(st).map((o) => standBlock(st, o)).join('|')
  const openStand = () => {
    if (stand) return
    const card = h('div', 'panel narrow standcard')
    let bought: string | null = null // the egg just bought: offers re-roll after a buy, so the card says where it went
    const render = () => {
      if (stand) stand.sig = standSig()
      const offers = h('div', 'stoffers')
      standOffers(st).forEach((o, i) => {
        const def = CREATURE_BY_ID[o.creatureId]
        const why = standBlock(st, o)
        const buy = h('button', `btn sm ${why ? 'cream off' : 'leaf'}`, icon('coin'), ` ${fmt(o.price)}`)
        buy.setAttribute('aria-disabled', String(!!why))
        buy.addEventListener('click', () => {
          const now = standBlock(st, o)
          if (now) { ev.emit('toast', { text: now, tone: 'warn' }); return }
          if (!buyStandEgg(st, ev, i)) return
          bought = def.id
          render()
        })
        offers.append(h('div', 'stoffer',
          h('div', 'portrait', k.img(`creatures/${def.id}.webp`, def.name)),
          h('b', '', def.name),
          h('span', 'small', BIOME_DEFS[o.biome].name),
          o.fresh && h('span', 'badge stfresh', SYS.stand.fresh),
          buy,
          why && h('span', 'small stwhy', why)))
      })
      const pips = h('span', 'stpips', ...Array.from({ length: STAND_CAP }, (_, i) => h('i', i < st.stand.stock ? 'on' : '')))
      const got = bought && CREATURE_BY_ID[bought]
      const note = got && h('div', 'stbought', k.img(`creatures/${got.id}.webp`, got.name), h('span', '', SYS.stand.bought(got.name)))
      if (note) note.setAttribute('role', 'status')
      card.replaceChildren(
        h('h2', '', SYS.stand.title), h('p', 'small', SYS.stand.sub), ...(note ? [note] : []), offers,
        h('div', 'ststock', pips, h('b', '', S.standStock(st.stand.stock)), h('span', 'small', S.standRestock)),
        h('p', 'small stnote', SYS.stand.note), x)
    }
    const x = h('button', 'btn x', '✕')
    x.setAttribute('aria-label', S.close)
    stand = { render, sig: '' }
    render()
    k.syncModal(1)
    const { close } = k.showCard(card, () => { stand = null; k.syncModal(-1) })
    x.addEventListener('click', close)
  }
  standUi.open = openStand

  // ---------- Trials: Board tab, HUD clock while running, result card at the end
  const tOpen = (b: BiomeId) => { const g = BIOME_GATE[b]; return !g || st.projects.includes(g) }
  const viewTrials = () => {
    const wrap = h('div', 'trials', h('p', 'line', S.trialsLead), h('p', 'small', S.trialKit))
    for (const b of BIOMES) {
      if (!tOpen(b)) continue
      const best = st.trials[b]
      const rows = h('div', 'trrivals')
      for (const r of [...RIVALS].sort((a, c) => RIVAL_MS[b][a] - RIVAL_MS[b][c])) {
        const beaten = best !== undefined && best < RIVAL_MS[b][r]
        rows.append(h('div', `trrow${beaten ? ' won' : ''}`, k.nameTag(r), h('span', 'trtime', SYS.trials.time(RIVAL_MS[b][r])), h('span', 'small', beaten ? `✓ ${S.trialBeaten}` : S.trialNotYet)))
      }
      wrap.append(h('div', 'yrow trcard',
        h('div', 'info', h('b', '', BIOME_DEFS[b].name), h('div', 'small', best !== undefined ? S.trialBest(SYS.trials.time(best)) : S.trialNone)),
        rows))
    }
    return wrap
  }
  const clock = h('div', 'bubble trialchip')
  clock.hidden = true
  k.top.prepend(clock)
  ev.on('trial:start', () => { clock.hidden = false })
  ev.on('trial:end', ({ ms, beat, best }) => {
    clock.hidden = true
    const names = beat.map((r) => RIVAL_INFO[r as RivalId]?.name ?? r)
    const c = k.transient(h('div', `trialcard${beat.length ? ' win' : ''}`,
      h('b', '', S.trialDone, ' ', SYS.trials.time(ms)),
      best && h('span', 'trbest', S.trialNewBest),
      h('span', '', beat.length ? S.trialBeat(names.join(', ')) : S.trialBeatNone)), k.root, 4200)
    c.setAttribute('role', 'status')
  })

  const update = (dt: number) => {
    if (stand && standSig() !== stand.sig) stand.render()
    if (!clock.hidden) {
      if (!trialState.on) clock.hidden = true // caught or the egg went missing: no trial:end
      else { const t = SYS.trials.time(trialState.ms); if (clock.textContent !== t) clock.textContent = t }
    }
    if (coaching <= 0) return
    coaching -= dt
    if (coaching <= 0) { endCoach(true); return }
    k.placeArrow(coverArrow, ctx.player.hidden ? null : cover)
  }

  return { update, viewTrials }
}

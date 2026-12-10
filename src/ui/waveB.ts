// Wave B UI: villager speech, daily basket card, Pocket Finds tab, yard decor mode, egg quirk chip.
// systems/villagers lands separately, so it is picked up with a glob and guarded; without it the bubble sits by the player.
import type { Ctx } from '../game/context'
import { BIOME_DEFS } from '../data/creatures'
import { SYS } from '../data/text'
import { BIOMES } from '../data/types'
import { findsOf } from '../systems/finds'
import { DAILY_CAP, berriesCap, claimDaily, coinBasket, dailyLine, type DailyChoice } from '../systems/daily'
import { DECOR_SLOTS, buyDecor, decorDefs, placeDecor, priceOf, removeDecor } from '../systems/decor'
import { unseenBonus } from '../systems/home'
import { S } from './i18n'

type Any = Record<string, any>

/** decor rot is radians (the yard Action places items a little off square): snap to the next quarter turn */
export const quarterTurn = (rot: number) => ((Math.round(rot / (Math.PI / 2)) + 1) % 4) * (Math.PI / 2)

type Kid = string | Node | null | false | undefined
export type Kit = {
  h(tag: string, cls?: string, ...kids: Kid[]): HTMLElement
  icon(k: 'coin' | 'berry'): HTMLElement
  fmt(n: number): string
  root: HTMLElement
  worldLayer: HTMLElement
  toScreen(x: number, y: number, z: number): { x: number; y: number; behind: boolean }
  showCard(card: HTMLElement, onClose?: () => void, dismissOnBackdrop?: boolean): { close(): void }
  transient(el: HTMLElement, host: HTMLElement, ms: number): HTMLElement
  syncModal(delta: number): void
  rerender(): void
}

/** name for an id from SYS.<bucket> (string or { name }) else the id with a capital */
const label = (bucket: string, id: string): string => {
  const v = (SYS as Any)[bucket]?.[id]
  const n = typeof v === 'string' ? v : v?.name
  return n ?? id.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase())
}

export function createWaveB(ctx: Ctx, k: Kit) {
  const { h, icon, fmt } = k
  // game copy prints raw digits; show coin amounts in the HUD's compact style
  const fmtIn = (line: string, n: number) => (n >= 1000 ? line.replace(String(n), fmt(n)) : line)
  const st = ctx.state
  const ev = ctx.events

  // ---------- villager speech bubble + name chip, anchored above the villager (else beside the player)
  let talk: { el: HTMLElement; id: string; t: number; at: { x: number; z: number } } | null = null
  ev.on('villager:talk', ({ id, line, at }) => {
    talk?.el.remove()
    talk = { el: h('div', 'say vsay', h('b', 'vname', label('villagers', id)), h('span', '', line)), id, t: 4.5, at }
    k.worldLayer.append(talk.el)
  })

  // ---------- daily basket card: three baskets, or "come back tomorrow" when no pick is stored
  const CH: DailyChoice[] = ['coins', 'berries', 'egg']
  const chIcon = (c: DailyChoice) => (c === 'egg' ? h('i', 'egg mini') : icon(c === 'coins' ? 'coin' : 'berry'))
  let dailyOpen = false
  const openDaily = () => {
    if (dailyOpen) return
    dailyOpen = true
    const stored = Math.min(DAILY_CAP, st.daily.stored)
    const D = SYS.daily
    const card = h('div', 'panel narrow dailycard')
    const note = h('div', 'small dstored', S.dailyStored(stored), '. ', S.dailyStoredNote)
    const x = h('button', 'btn sm cream', S.close)
    if (stored <= 0) card.append(h('h2', '', S.dailyTomorrow), h('p', 'line', D.empty), note)
    else {
      const row = h('div', 'baskets')
      const amt: Record<DailyChoice, string> = {
        coins: `+${fmt(coinBasket(st))}`,
        berries: `+${Math.min(2, berriesCap(st) - st.berries)}`, // BERRIES in daily.ts; overflow becomes coins
        egg: 'x1',
      }
      for (const c of CH) {
        const blurb = c === 'coins' ? fmtIn(D.choices.coins.blurb(coinBasket(st)), coinBasket(st)) : D.choices[c].blurb(0)
        const b = h('button', `basket b-${c}`, h('span', 'bk-ic', chIcon(c)), h('b', '', D.choices[c].name), h('span', 'amt', amt[c]), h('span', 'small', blurb))
        b.addEventListener('click', () => {
          const r = claimDaily(ctx, c)
          if (!r) return
          close()
          ev.emit('toast', { text: fmtIn(dailyLine(r), r.coins), tone: 'good' })
        })
        row.append(b)
      }
      card.append(h('h2', '', D.title), h('p', 'small', D.sub), row, note)
    }
    card.append(x)
    k.syncModal(1)
    const { close } = k.showCard(card, () => { dailyOpen = false; k.syncModal(-1) })
    x.addEventListener('click', close)
  }
  ev.on('daily', ({ reward }) => { if (reward === 'open') openDaily() })

  // ---------- 'New decoration' toast
  let lastOwned = st.decor.owned.length
  ev.on('decor', ({ owned }) => {
    if (owned.length > lastOwned) ev.emit('toast', { text: S.decorNew, tone: 'good' })
    lastOwned = owned.length
  })

  // ---------- Pocket Finds tab: 4 biome rows x 6 finds; ids are 'biome:name' (SYS.finds.names)
  const viewFinds = () => {
    const wrap = h('div', 'finds', h('p', 'small', S.findsLead))
    for (const b of BIOMES) {
      const defs = findsOf(b)
      const ids = defs.map((d) => d.id)
      const got = ids.filter((id) => (st.finds[id] ?? 0) > 0).length
      const row = h('div', 'fgrid')
      for (const { id, phase } of defs) {
        const n = st.finds[id] ?? 0
        const hint = phase ? S.onlyHint[phase] : ''
        row.append(h('div', `ftile${n ? '' : ' no'}`,
          h('span', 'fglyph', n ? '●' : '?'),
          h('b', '', n ? SYS.finds.names[id] : '???'),
          h('span', 'small', n ? S.foundTimes(n) : hint || S.findMissing)))
      }
      wrap.append(h('h4', 'sec', BIOME_DEFS[b].name, ' ', h('span', 'small', SYS.finds.count(got, ids.length))), row)
      if (ids.length && got >= ids.length) wrap.append(h('div', 'small fset', '✓ ', SYS.finds.setDone(BIOME_DEFS[b].name), ' ', S.setReward, ': ', SYS.finds.decor[b]))
    }
    return wrap
  }

  // ---------- Decor mode (Yard tab): pick an owned item, then a slot; tap a filled slot with nothing picked to put it away
  let pick: string | null = null
  const decName = (id: string) => SYS.decor.names[id] ?? id
  const viewDecor = () => {
    const wrap = h('div', 'decor')
    const placedAt = (slot: number) => st.decor.placed.find((p) => p.slot === slot)
    const done = () => { ctx.save(); k.rerender() }
    wrap.append(h('h4', 'sec', S.decor), h('p', 'small', S.decorTip))
    const owned = h('div', 'downed')
    for (const id of st.decor.owned) {
      const b = h('button', `dtile${pick === id ? ' on' : ''}`, h('b', '', decName(id)), h('span', 'small', st.decor.placed.some((p) => p.item === id) ? S.decorPlaced : S.decorOwned))
      b.addEventListener('click', () => { pick = pick === id ? null : id; k.rerender() })
      owned.append(b)
    }
    if (!st.decor.owned.length) owned.append(h('div', 'small', S.decorEmpty))
    wrap.append(owned)
    if (pick) wrap.append(h('p', 'line dpick', S.decorPicked(decName(pick))))
    const grid = h('div', 'slotgrid')
    for (let i = 0; i < DECOR_SLOTS.length; i++) {
      const p = placedAt(i)
      const cell = h('button', `slot${p ? ' full' : ''}${pick ? ' ready' : ''}`, h('span', 'small', S.decorSlot(i + 1)), p && h('b', '', decName(p.item)))
      cell.addEventListener('click', () => {
        if (pick) {
          // tapping the item's own slot again turns it a quarter
          placeDecor(st, pick, i, p?.item === pick ? quarterTurn(p.rot) : 0)
          pick = null
          done()
        } else if (p) { removeDecor(st, i); done() }
      })
      grid.append(cell)
    }
    wrap.append(h('h4', 'sec', S.decorLawn), grid, h('h4', 'sec', S.decorShop))
    const shop = decorDefs.filter((d) => priceOf(d.id) !== null && !st.decor.owned.includes(d.id))
    if (!shop.length) wrap.append(h('div', 'small', S.decorNone))
    for (const d of shop) {
      const cost = priceOf(d.id)!
      const b = h('button', `btn sm ${st.coins >= cost ? 'leaf' : 'cream'}`, icon('coin'), ` ${fmt(cost)}`)
      b.addEventListener('click', () => {
        if (!buyDecor(st, d.id)) { ev.emit('toast', { text: S.decorNeedCoins, tone: 'warn' }); return }
        ev.emit('decor', { owned: st.decor.owned })
        done()
      })
      wrap.append(h('div', 'yrow drow', h('div', 'info', h('b', '', decName(d.id))), b))
    }
    return wrap
  }

  // ---------- carry chip: egg quirk and the growing unseen value
  const quirkChip = (egg: { quirk?: string } | null): HTMLElement | null => {
    const q = egg?.quirk
    if (!q || !S.quirkName[q]) return null
    return h('span', `badge quirk ${q}`, S.quirkName[q])
  }
  /** unseen bonus in percent for the egg being carried */
  const unseenPct = (): number => (ctx.player.carrying && unseenBonus.eggId === ctx.player.carrying.id ? Math.round(unseenBonus.pct * 100) : 0)

  const update = (dt: number) => {
    if (!talk) return
    talk.t -= dt
    if (talk.t <= 0) { talk.el.remove(); talk = null; return }
    const v = talk.at
    const s = k.toScreen(v.x, 2.4, v.z)
    talk.el.style.display = s.behind ? 'none' : ''
    talk.el.style.transform = `translate(${s.x.toFixed(1)}px, ${s.y.toFixed(1)}px) translate(-50%, -100%)`
  }

  return { update, viewFinds, viewDecor, quirkChip, unseenPct, tips: { heavy: SYS.quirks.heavyHint, shiny: SYS.quirks.shinyHint, wobbly: SYS.quirks.wobblyHint } as Record<string, string> }
}

// First-10-minutes quest strip: six steps, driven by game events; progress lives in state.quest (0..6, -1 = done).
import type { Ctx } from '../game/context'
import { SYS } from '../data/text'
import { BIOME_LAYOUT } from '../game/layout'
import type { Home } from '../systems/home'
import { S } from './i18n'

const COINS = [40, 60, 90, 150, 300, 500]
const BERRY_STEPS = new Set([2, 4, 5])
const COLOUR = 'colour:#ffb020'
export const QUEST_TOTAL = 6

/** where the HUD arrow points for a quest step: only the marsh step needs it, the plaza has three roads and only north was taught */
export const questTarget = (quest: number) => (quest === QUEST_TOTAL - 1 ? BIOME_LAYOUT.marsh.nest : null)

/** berries a berry step grants: one only while below the cap, so the toast never lies and a full pouch is never trimmed */
export const questBerry = (berries: number, max: number) => (berries < max ? 1 : 0)

export function createQuest(ctx: Ctx, home: Home, mount: HTMLElement) {
  const st = ctx.state
  const ev = ctx.events
  const el = document.createElement('div')
  el.className = 'queststrip hit'
  el.hidden = true
  const dots = document.createElement('span')
  dots.className = 'qdots'
  const txt = document.createElement('span')
  txt.className = 'qtxt'
  el.append(dots, txt)
  mount.append(el)
  const pips = Array.from({ length: QUEST_TOTAL }, () => dots.appendChild(document.createElement('i')))

  let shown = -2
  const advance = (from: number) => {
    if (st.quest !== from) return
    const coins = COINS[from]
    home.grant(coins)
    ctx.fx.burst('confetti', ctx.player.pos, 16)
    const bits = [S.coinsN(String(coins))]
    const berry = BERRY_STEPS.has(from) ? questBerry(st.berries, home.berriesMax()) : 0
    if (berry) { st.berries += berry; bits.push(S.berriesN(berry)) }
    if (from === QUEST_TOTAL - 1) {
      if (!st.wardrobe.owned.includes(COLOUR)) {
        st.wardrobe.owned.push(COLOUR)
        ev.emit('unlock', { item: COLOUR, label: SYS.unlock['quest:colour:#ffb020'] })
      }
      st.quest = -1
      txt.textContent = `✓ ${S.questDone}`
      pips.forEach((p) => p.classList.add('on'))
      setTimeout(() => { el.hidden = true }, 2500)
    } else {
      st.quest = from + 1
    }
    ev.emit('toast', { text: `${S.questReward} ${bits.join(' ')}`, tone: 'good' })
    ev.emit('quest:step', { step: from + 1, total: QUEST_TOTAL })
    ev.emit('save', {})
  }
  ev.on('hatch', () => advance(1))
  ev.on('creature:pat', () => advance(2))
  ev.on('upgrade', () => advance(3))
  ev.on('project:funded', ({ id }) => { if (id === 'boardwalk') advance(4) })
  ev.on('egg:bank', ({ who, egg }) => { if (who === 'player' && egg.biome === 'marsh') advance(5) })

  return {
    update() {
      const q = st.quest
      if (q === 0 && (st.counters.banked ?? 0) >= 2) advance(0)
      else if (q === 3 && Object.values(st.upgrades).some((n) => n > 0)) advance(3)
      else if (q === 4 && st.projects.includes('boardwalk')) advance(4)
      if (st.quest < 0) return
      el.hidden = st.tutorial !== -1
      // a skipped tutorial banks no first egg, so 'second' would be wrong
      const key = st.quest === 0 && !(st.counters.banked ?? 0) ? -3 : st.quest
      if (shown === key) return
      shown = key
      txt.textContent = key === -3 ? S.questTwo : S.quest[st.quest]
      pips.forEach((p, i) => p.classList.toggle('on', i < st.quest))
    },
  }
}

import './style.css'
import { startGame } from './game/Game'
import { registerSW } from './pwa'
import { LANG } from './data/text'
import { hydrateSave } from './native'

registerSW()

// Block pinch-zoom / double-tap zoom / pull-to-refresh on mobile browsers.
document.addEventListener('gesturestart', (e) => e.preventDefault())
document.addEventListener('touchmove', (e) => { if (e.touches.length > 1) e.preventDefault() }, { passive: false })
document.addEventListener('dblclick', (e) => e.preventDefault())

const root = document.getElementById('app')!
const FATAL = LANG === 'tr' ? 'Nookhatch başlatılırken bir sorun oluştu.' : 'Something went wrong starting Nookhatch.'
hydrateSave().then(() => startGame(root)).catch((err) => {
  console.error(err)
  root.innerHTML = `<div class="fatal">${FATAL}<br><small>${String(err?.message ?? err)}</small></div>`
})

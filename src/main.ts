import './style.css'
import { startGame } from './game/Game'
import { registerSW } from './pwa'

registerSW()

// Block pinch-zoom / double-tap zoom / pull-to-refresh on mobile browsers.
document.addEventListener('gesturestart', (e) => e.preventDefault())
document.addEventListener('touchmove', (e) => { if (e.touches.length > 1) e.preventDefault() }, { passive: false })
document.addEventListener('dblclick', (e) => e.preventDefault())

const root = document.getElementById('app')!
startGame(root).catch((err) => {
  console.error(err)
  root.innerHTML = `<div class="fatal">Something went wrong starting Nookhatch.<br><small>${String(err?.message ?? err)}</small></div>`
})

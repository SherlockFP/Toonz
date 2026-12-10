// Visual check helper: boots the game in headless Chromium and saves screenshots.
// Usage: node scripts/shot.mjs <out.png> [--w 844 --h 390] [--wait 1500] [--eval "js run after Play"] [--keys "KeyW:1200,KeyD:400"]
// The page exposes window.__nook (dev only) = { ctx, home, eggs, guardians } for teleporting/inspection.
import { createServer } from 'vite'
import { chromium } from 'playwright'

const args = process.argv.slice(2)
const out = args[0] ?? 'shot.png'
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d }
const w = +opt('w', 844), h = +opt('h', 390), wait = +opt('wait', 1500)
const evalJs = opt('eval', ''), keys = opt('keys', '')

const server = await createServer({ server: { port: 0, host: '127.0.0.1' }, logLevel: 'error' })
await server.listen()
const url = server.resolvedUrls.local[0]
const browser = await chromium.launch({ args: ['--use-gl=angle', '--enable-unsafe-swiftshader'] })
const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: true, isMobile: true })
const logs = []
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') logs.push(`[${m.type()}] ${m.text()}`) })
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`))
try {
  await page.goto(url, { waitUntil: 'load' })
  await page.waitForTimeout(800)
  const play = page.locator('[data-testid="play"]')
  if (await play.count()) await play.first().click({ timeout: 3000 }).catch(() => {})
  await page.waitForTimeout(400)
  if (evalJs) console.log('eval ->', JSON.stringify(await page.evaluate(evalJs)).slice(0, 500))
  for (const part of keys.split(',').filter(Boolean)) {
    const [code, ms] = part.split(':')
    await page.keyboard.down(code); await page.waitForTimeout(+ms || 300); await page.keyboard.up(code)
  }
  await page.waitForTimeout(wait)
  await page.screenshot({ path: out })
  console.log('saved', out)
} finally {
  if (logs.length) console.log(logs.slice(0, 30).join('\n'))
  await browser.close()
  await server.close()
}

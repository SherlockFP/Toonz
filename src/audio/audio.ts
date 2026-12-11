// Everything is synthesized with WebAudio: SFX, procedural music, ambience. No asset files.
import type { Ctx, System } from '../game/context'
import type { OwnerId } from '../data/types'
import { CREATURE_BY_ID, GUARDIAN_BY_ID } from '../data/creatures'
import { ALL_ROUTES, ALL_WATER, BIOME_LAYOUT, biomeAt } from '../game/layout'
import { AREAS, coinMidi, heartbeatGapByDist, midiToFreq, musicStep, rateLimiter, rivalWarns, snoreVolume, stepSeconds, tierSting } from './theory'
import type { AreaId, Inst, Voice } from './theory'
import { prismSpots, shimmerVolume } from '../render/prism'
import { KNOCKS, knockLead } from '../world/yardMoments'

export interface Audio extends System {
  /** call from a user gesture (Play button) to unlock WebAudio on iOS */
  unlock(): void
}

interface ToneOpts { type?: OscillatorType; vol?: number; to?: number; a?: number; bus?: AudioNode }
interface NoiseOpts { type?: BiquadFilterType; f?: number; to?: number; q?: number; vol?: number; a?: number; bus?: AudioNode }

const MUSIC_LEVEL = 0.5
const vibrate = (ctx: Ctx, p: number | number[]) => {
  if (ctx.state.settings.haptics && typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(p)
}

export function createAudio(ctx: Ctx): Audio {
  const AC: typeof AudioContext | undefined =
    (globalThis as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext ??
    (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext

  let ac: AudioContext | null = null
  let paused = false
  let sfx!: GainNode, musicBus!: GainNode, duck!: GainNode, rainGain!: GainNode
  let noiseBuf!: AudioBuffer
  let areaBus: GainNode | null = null
  let area: AreaId = 'village'
  let step = 0
  let nextT = 0
  let lastSound: boolean | null = null
  let lastMusic: boolean | null = null

  // ---------- gameplay state mirrored from events
  const chasing = new Map<string, number>()
  let noticeUntil = 0
  let noticeId = '', noticeAt = -1
  const napping = new Map<string, { x: number; z: number; next: number }>()
  let beatT = 0
  let streak = 0
  let lastCollect = -9
  let stepDist = 0
  let wasWet = false
  let cricketT = 0
  let shimmerT = 0
  /** the prism ceremony's rising chord: its own gain so the reveal (or a skip) can fade it */
  let riseBus: GainNode | null = null
  let lastPhase = ''
  const stats = { started: 0, ended: 0 }
  const coinGate = rateLimiter(0.07)
  const warnGate = rateLimiter(3)
  const splashGate = rateLimiter(0.4)
  const stepGate = rateLimiter(0.12)
  /** a pat that levels up and its 'bond:up' arrive together: one rising run, not two */
  const upGate = rateLimiter(0.5)
  /** set while a retirement is being paid out, so its coins get the goodbye and not the chime */
  let retiring = false

  // ---------- synth primitives
  const tone = (f: number, t: number, d: number, o: ToneOpts = {}) => {
    const osc = ac!.createOscillator()
    const g = ac!.createGain()
    osc.type = o.type ?? 'sine'
    osc.frequency.setValueAtTime(f, t)
    if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t + d)
    g.gain.setValueAtTime(0.0001, t)
    g.gain.linearRampToValueAtTime(o.vol ?? 0.3, t + (o.a ?? 0.005))
    g.gain.exponentialRampToValueAtTime(0.0001, t + d)
    osc.connect(g).connect(o.bus ?? sfx)
    osc.start(t)
    osc.stop(t + d + 0.05)
    stats.started++
    osc.onended = () => { stats.ended++; osc.disconnect(); g.disconnect() }
  }
  const noise = (t: number, d: number, o: NoiseOpts = {}) => {
    const src = ac!.createBufferSource()
    src.buffer = noiseBuf
    const flt = ac!.createBiquadFilter()
    flt.type = o.type ?? 'bandpass'
    flt.frequency.setValueAtTime(o.f ?? 2000, t)
    if (o.to) flt.frequency.exponentialRampToValueAtTime(o.to, t + d)
    flt.Q.value = o.q ?? 0.8
    const g = ac!.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.linearRampToValueAtTime(o.vol ?? 0.3, t + (o.a ?? 0.005))
    g.gain.exponentialRampToValueAtTime(0.0001, t + d)
    src.connect(flt).connect(g).connect(o.bus ?? sfx)
    src.start(t, Math.random() * 0.8)
    src.stop(t + d + 0.05)
    stats.started++
    src.onended = () => { stats.ended++; src.disconnect(); flt.disconnect(); g.disconnect() }
  }
  const mallet = (m: number, t: number, v = 0.5, kind: Inst = 'marimba', bus: AudioNode = sfx) => {
    const f = midiToFreq(m)
    if (kind === 'bell') {
      tone(f, t, 1.3, { vol: v * 0.35, bus, a: 0.003 })
      tone(f * 2.76, t, 0.5, { vol: v * 0.12, bus })
      tone(f * 5.4, t, 0.2, { vol: v * 0.05, bus })
    } else if (kind === 'pluck') {
      tone(f, t, 0.4, { type: 'triangle', vol: v * 0.4, bus })
      tone(f * 2, t, 0.15, { vol: v * 0.08, bus })
    } else {
      tone(f, t, 0.45, { vol: v * 0.45, bus })
      tone(f * 4, t, 0.07, { vol: v * 0.18, bus })
    }
  }
  const run = (notes: number[], t: number, gap: number, v = 0.5, kind: Inst = 'marimba') =>
    notes.forEach((m, i) => mallet(m, t + i * gap, v, kind))

  // ---------- SFX
  const sfxOn = () => !!ac && !paused && ac.state === 'running' && ctx.state.settings.sound
  const now = () => ac!.currentTime
  const isPlayer = (o: OwnerId) => o === 'player'

  const fx = {
    grab(t: number) {
      tone(150, t, 0.07, { to: 55, vol: 0.4 })
      noise(t, 0.03, { type: 'highpass', f: 3500, vol: 0.25 })
      tone(320, t + 0.02, 0.05, { type: 'triangle', to: 800, vol: 0.35 })
      tone(240, t + 0.05, 0.18, { type: 'triangle', to: 700, vol: 0.3 })
      tone(700, t + 0.17, 0.09, { to: 520, vol: 0.12 })
    },
    notice(t: number) {
      tone(330, t, 0.1, { type: 'square', to: 560, vol: 0.12 })
      tone(660, t + 0.09, 0.12, { type: 'triangle', to: 880, vol: 0.18 })
      tone(110, t + 0.1, 0.35, { type: 'sawtooth', to: 98, vol: 0.14 })
      tone(116, t + 0.1, 0.35, { type: 'sawtooth', to: 104, vol: 0.1 })
    },
    chase(t: number) {
      tone(494, t, 0.2, { type: 'sawtooth', to: 440, vol: 0.12 })
      tone(740, t, 0.2, { type: 'square', to: 660, vol: 0.06 })
      noise(t, 0.08, { type: 'highpass', f: 3000, vol: 0.12 })
    },
    heartbeat(t: number) {
      tone(80, t, 0.14, { to: 48, vol: 0.5 })
      tone(70, t + 0.17, 0.16, { to: 42, vol: 0.38 })
    },
    catch(t: number) {
      tone(190, t, 0.28, { to: 55, vol: 0.6 })
      noise(t, 0.12, { type: 'lowpass', f: 700, vol: 0.4 })
      ;[300, 240, 190, 160].forEach((f, i) => tone(f, t + 0.12 + i * 0.09, 0.14, { type: 'triangle', to: f * 0.85, vol: 0.2 - i * 0.03 }))
    },
    tag(t: number) {
      noise(t, 0.2, { f: 500, to: 3000, q: 1.2, vol: 0.28, a: 0.06 })
      noise(t + 0.17, 0.05, { type: 'highpass', f: 2500, vol: 0.35 })
      tone(420, t + 0.17, 0.08, { to: 150, vol: 0.35 })
    },
    bank(t: number, clean: boolean) {
      run([72, 79, 84], t, 0.09, 0.6)
      if (clean) run([88, 91, 96, 100, 103], t + 0.3, 0.05, 0.3, 'bell')
    },
    wobble(t: number) {
      for (let i = 0; i < 4; i++) tone(300 + i * 90, t + i * 0.25, 0.07, { type: 'triangle', to: 260 + i * 80, vol: 0.2 })
      noise(t + 1, 0.06, { type: 'highpass', f: 3000, vol: 0.35 })
      tone(500, t + 1, 0.08, { to: 150, vol: 0.3 })
    },
    tier(t: number, rarity: string) {
      const r = tierSting(rarity)
      run(r.notes, t, 0.1, 0.55, r.inst)
      if (r.drop) { tone(110, t, 0.6, { to: 38, vol: 0.55 }); noise(t, 0.3, { type: 'lowpass', f: 400, vol: 0.3 }) }
      for (const m of r.pad) tone(midiToFreq(m), t + 0.1, 1.6, { type: 'triangle', vol: 0.08, a: 0.25 })
      if (r.sparkle) for (let i = 0; i < 6; i++) mallet(91 + (i % 4) * 3 + Math.floor(i / 4) * 12, t + 0.6 + i * 0.06, 0.25, 'bell')
    },
    collect(t: number, n: number) {
      mallet(coinMidi(n), t, 0.4, 'bell')
      mallet(coinMidi(n) + 7, t + 0.05, 0.2, 'bell')
    },
    whoosh(t: number, heavy: boolean) {
      noise(t, 0.3, { f: heavy ? 500 : 800, to: heavy ? 1800 : 3000, q: 0.5, vol: 0.18, a: 0.1 })
    },
    milestone(t: number) {
      run([67, 72, 76, 79], t, 0.1, 0.5, 'bell')
      for (const m of [55, 64, 67]) tone(midiToFreq(m), t, 1.5, { type: 'triangle', vol: 0.09, a: 0.2 })
    },
    quest(t: number, step: number) {
      const b = 67 + (step % 6)
      run([b, b + 4, b + 7], t, 0.09, 0.5, 'pluck')
      mallet(b + 12, t + 0.3, 0.55, 'bell')
    },
    phew(t: number) { run([84, 79], t, 0.2, 0.28, 'bell') },
    rivalWarn(t: number) { run([81, 88], t, 0.09, 0.3, 'bell') },
    hatch(t: number, first: boolean) {
      ;[0, 0.1, 0.19].forEach((d) => noise(t + d, 0.04, { type: 'highpass', f: 3500, vol: 0.35 }))
      mallet(79, t + 0.32, 0.6, 'bell')
      run([72, 76, 79, 84], t + 0.5, 0.11, 0.6, 'pluck')
      if (first) run([88, 91, 96], t + 1.0, 0.12, 0.55, 'bell')
    },
    pat(t: number, up: boolean) {
      tone(900, t, 0.05, { to: 1500, vol: 0.2 })
      tone(1500, t + 0.05, 0.08, { to: 1100, vol: 0.18 })
      mallet(88, t + 0.1, 0.35, 'bell')
      if (up && upGate(t)) run([79, 84, 88, 91], t + 0.3, 0.09, 0.5, 'bell')
    },
    bondUp(t: number) { if (upGate(t)) run([79, 84, 88, 91], t + 0.3, 0.09, 0.5, 'bell') },
    /** a hidden egg knocking from inside: soft, woody, low */
    knock(t: number) {
      tone(210, t, 0.08, { type: 'triangle', to: 140, vol: 0.32 })
      noise(t, 0.035, { f: 1100, q: 2.5, vol: 0.18 })
    },
    /** retirement: two falling bells over a warm low note */
    goodbye(t: number) {
      run([84, 79, 76], t, 0.24, 0.3, 'bell')
      tone(midiToFreq(60), t + 0.1, 1.6, { type: 'triangle', vol: 0.07, a: 0.3 })
    },
    coins(t: number) {
      const p = [91, 95, 98, 103]
      mallet(p[Math.floor(Math.random() * 4)], t, 0.3, 'bell')
      mallet(p[Math.floor(Math.random() * 4)], t + 0.06, 0.22, 'bell')
    },
    throw(t: number) {
      noise(t, 0.16, { f: 700, to: 2200, vol: 0.2, a: 0.04 })
      tone(500, t, 0.12, { to: 300, vol: 0.12 })
    },
    land(t: number) {
      tone(320, t, 0.12, { to: 110, vol: 0.4 })
      noise(t, 0.08, { f: 1200, vol: 0.2 })
    },
    nearMiss(t: number) { noise(t, 0.14, { f: 1800, to: 700, vol: 0.15, a: 0.03 }) },
    splash(t: number) {
      noise(t, 0.3, { f: 1500, to: 600, q: 0.6, vol: 0.28, a: 0.02 })
      tone(500, t, 0.1, { to: 900, vol: 0.1 })
    },
    snore(t: number, v: number) {
      noise(t, 0.8, { type: 'lowpass', f: 260, q: 0.7, vol: 0.5 * v, a: 0.5 })
      tone(95, t + 0.8, 0.9, { to: 62, vol: 0.18 * v, a: 0.15 })
    },
    click(t: number) { tone(700, t, 0.05, { type: 'triangle', to: 520, vol: 0.18 }) },
    /** prism build-up: a chord stacking upward over ~3 s with an airy swell */
    prismRise(t: number) {
      const bus = ac!.createGain()
      bus.connect(sfx)
      riseBus = bus
      setTimeout(() => bus.disconnect(), 9000)
      ;[60, 64, 67, 71, 74, 79, 83].forEach((m, i) => tone(midiToFreq(m), t + i * 0.4, 3.6 - i * 0.4, { type: 'triangle', vol: 0.07, a: 0.3, bus }))
      noise(t, 3.2, { type: 'highpass', f: 5000, to: 9000, vol: 0.05, a: 2.6, bus })
    },
    /** prism reveal: one soft bell and its octave */
    prismBell(t: number) {
      mallet(84, t, 0.5, 'bell')
      mallet(96, t + 0.35, 0.25, 'bell')
    },
    good(t: number) { run([79, 84, 88], t, 0.08, 0.45, 'bell') },
    ding(t: number) { mallet(91, t, 0.5, 'bell') },
    relief(t: number) { run([79, 74, 71], t, 0.12, 0.35) },
    phase(t: number, p: string) {
      const seq: Record<string, number[]> = {
        dawn: [67, 71, 74], day: [72, 76, 79], shower: [79, 76, 72], dusk: [76, 72, 67], night: [64, 59],
      }
      run(seq[p] ?? [72], t, 0.22, 0.25, 'bell')
    },
    step(t: number, a: string, v: number) {
      switch (a) {
        case 'meadow': noise(t, 0.08, { type: 'bandpass', f: 3500, q: 0.7, vol: 0.14 * v, a: 0.02 }); break
        case 'marsh': tone(210, t, 0.1, { to: 95, vol: 0.2 * v }); noise(t, 0.07, { type: 'lowpass', f: 600, vol: 0.12 * v }); break
        case 'woods': noise(t, 0.06, { type: 'highpass', f: 4200, vol: 0.14 * v }); noise(t + 0.03, 0.05, { f: 2500, vol: 0.08 * v }); break
        case 'bluffs': tone(950, t, 0.04, { type: 'triangle', to: 700, vol: 0.14 * v }); noise(t, 0.03, { type: 'highpass', f: 3000, vol: 0.1 * v }); break
        case 'wet': noise(t, 0.16, { f: 1400, to: 700, vol: 0.2 * v, a: 0.01 }); break
        default: tone(180, t, 0.05, { type: 'triangle', to: 110, vol: 0.22 * v }); noise(t, 0.03, { f: 1800, vol: 0.1 * v })
      }
    },
  }
  const S = (f: (t: number) => void) => { if (sfxOn()) f(now()) }

  // ---------- music
  const stepDur = () => stepSeconds(AREAS[area], ctx.day.phase === 'night')
  const tensionOn = () => chasing.size > 0 || (ctx.time ?? 0) < noticeUntil

  const playVoice = (v: Voice, midi: number, vel: number, dur: number, t: number, bus: GainNode) => {
    const a = AREAS[area]
    const f = midiToFreq(midi)
    switch (v) {
      case 'lead': mallet(midi, t, vel, a.lead, bus); break
      case 'chime': mallet(midi, t, vel, 'bell', bus); break
      case 'bass':
        tone(f, t, Math.max(0.2, dur * stepDur() * 0.9), { type: 'triangle', vol: 0.34 * vel, a: 0.012, bus })
        tone(f * 2, t, 0.18, { vol: 0.1 * vel, bus })
        break
      case 'kick': tone(125, t, 0.16, { to: 45, vol: 0.4 * vel, bus }); break
      case 'hat': noise(t, 0.05, { type: 'highpass', f: 7000, vol: 0.09 * vel, bus }); break
      case 'pulse': tone(f, t, 0.3, { vol: 0.3 * vel, a: 0.01, bus }); break
    }
  }

  const schedStep = (t: number) => {
    if (!areaBus) return
    if (ctx.state.settings.music) {
      const night = ctx.day.phase === 'night'
      const swing = step % 2 ? stepDur() * 0.14 : 0
      for (const n of musicStep(area, step, { tension: tensionOn(), night })) playVoice(n.voice, n.midi, n.vel, n.dur, t + swing, areaBus)
    }
    step++
  }

  const tick = () => {
    if (!ac || paused || ac.state !== 'running') return
    const t = ac.currentTime
    if (nextT < t - 0.1) nextT = t + 0.05
    while (nextT < t + 0.12) {
      schedStep(nextT)
      nextT += stepDur()
    }
  }

  const setArea = (a: AreaId) => {
    if (!ac || (a === area && areaBus)) return
    area = a
    const t = ac.currentTime
    if (areaBus) {
      const old = areaBus
      old.gain.cancelScheduledValues(t)
      old.gain.setTargetAtTime(0, t, 0.4)
      setTimeout(() => old.disconnect(), 3000)
    }
    areaBus = ac.createGain()
    areaBus.gain.setValueAtTime(0, t)
    areaBus.gain.setTargetAtTime(1, t, 0.5)
    areaBus.connect(duck)
    step = 0
  }

  const duckMusic = () => {
    if (!ac) return
    const t = ac.currentTime
    duck.gain.cancelScheduledValues(t)
    duck.gain.setTargetAtTime(0.04, t, 0.04)
    duck.gain.setTargetAtTime(1, t + 2.4, 0.7)
  }

  // ---------- setup
  const build = () => {
    const a = ac!
    const comp = a.createDynamicsCompressor()
    comp.threshold.value = -14
    comp.ratio.value = 5
    comp.attack.value = 0.005
    comp.release.value = 0.2
    const master = a.createGain()
    master.gain.value = 0.9
    // safety limiter: stacked SFX bursts overshot 0 dBFS through the soft compressor alone
    const lim = a.createDynamicsCompressor()
    lim.threshold.value = -4
    lim.knee.value = 0
    lim.ratio.value = 20
    lim.attack.value = 0.001
    lim.release.value = 0.1
    master.connect(comp).connect(lim).connect(a.destination)
    sfx = a.createGain()
    sfx.connect(master)
    musicBus = a.createGain()
    musicBus.gain.value = MUSIC_LEVEL
    musicBus.connect(master)
    duck = a.createGain()
    duck.connect(musicBus)
    noiseBuf = a.createBuffer(1, a.sampleRate, a.sampleRate)
    const d = noiseBuf.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    // rain bed: always running, silent until a shower
    const rain = a.createBufferSource()
    rain.buffer = noiseBuf
    rain.loop = true
    const bp = a.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.value = 1500
    bp.Q.value = 0.4
    rainGain = a.createGain()
    rainGain.gain.value = 0
    rain.connect(bp).connect(rainGain).connect(sfx)
    rain.start()
    const p = ctx.player.pos
    setArea(biomeAt(p.x, p.z))
    setInterval(tick, 25)
    if (import.meta.env.DEV) (window as unknown as { __audio: unknown }).__audio = { ctx: a, master, comp: lim, sfx, musicBus, stats }
  }

  const resume = () => {
    if (ac && !paused && (ac.state as string) !== 'running') ac.resume().catch(() => {})
  }

  const unlock = () => {
    try {
      if (!ac) {
        if (!AC) return
        ac = new AC({ latencyHint: 'interactive' })
        build()
      }
      resume()
    } catch {
      ac = null
    }
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('pointerdown', (e) => {
      resume()
      const el = e.target as Element | null
      if (el?.closest?.('.btn,[data-sfx]')) S(fx.click)
    }, true)
  }

  // ---------- events
  const on = <K extends keyof import('../core/events').GameEvents>(k: K, fn: (p: import('../core/events').GameEvents[K]) => void) =>
    ctx.events.on(k, (p) => { try { fn(p) } catch { /* audio must never break the game */ } })

  on('egg:grab', (e) => { if (isPlayer(e.who)) S(fx.grab) })
  on('hatch:begin', (e) => {
    // an egg that hid on the way home knocks twice before the usual wobble
    const lead = knockLead(ctx.state.incubators[e.slot]?.egg)
    S((t) => {
      if (lead) for (const k of KNOCKS) fx.knock(t + k)
      fx.wobble(t + lead)
    })
    if (e.mutation === 'prism') { S((t) => fx.prismRise(t + lead)); duckMusic() }
  })
  on('coin:collect', () => {
    if (!ac) return
    const t = ac.currentTime
    streak = t - lastCollect < 0.7 ? streak + 1 : 1
    lastCollect = t
    S((tt) => fx.collect(tt, streak))
  })
  on('sprint', (e) => S((t) => fx.whoosh(t, e.carrying)))
  on('milestone', () => S(fx.milestone))
  on('quest:step', (e) => S((t) => fx.quest(t, e.step)))
  on('egg:returned', () => S(fx.ding))
  on('egg:bank', (e) => { if (isPlayer(e.who)) { S((t) => fx.bank(t, e.clean)); vibrate(ctx, 25) } })
  on('guardian:notice', (e) => {
    if (!isPlayer(e.target)) return
    noticeUntil = (ctx.time ?? 0) + 2.5
    noticeId = e.guardianId; noticeAt = ctx.time ?? 0
    S(fx.notice)
  })
  on('guardian:chase', (e) => {
    if (!isPlayer(e.target)) return
    if (!chasing.size) beatT = 0
    chasing.set(e.guardianId, ctx.time ?? 0)
    napping.delete(e.guardianId)
    // after a startle, notice and chase land in the same frame: let the sting finish its first beat
    const late = noticeId === e.guardianId && (ctx.time ?? 0) - noticeAt < 0.05 ? 0.12 : 0
    S((t) => fx.chase(t + late))
  })
  on('villager:talk', (e) => { if (e.bell) S((t) => run([84, 88, 84], t, 0.35, 0.5, 'bell')) })
  on('guardian:lost', (e) => { if (chasing.delete(e.guardianId)) S(fx.phew) })
  on('guardian:catch', (e) => {
    chasing.delete(e.guardianId)
    if (!isPlayer(e.target)) return
    noticeUntil = 0
    S(fx.catch)
    duckMusic()
    vibrate(ctx, [60, 40, 90])
  })
  on('guardian:nap', (e) => {
    if (!e.asleep) return void napping.delete(e.guardianId)
    const def = GUARDIAN_BY_ID[e.guardianId]
    if (!def) return
    const n = BIOME_LAYOUT[def.biome].nest
    napping.set(e.guardianId, { x: n.x, z: n.z, next: 0 })
  })
  on('guardian:distracted', () => S(fx.land))
  on('keeper:tag', (e) => {
    if (!isPlayer(e.by) && !isPlayer(e.target)) return
    S(fx.tag)
    vibrate(ctx, 40)
  })
  on('rival:say', (e) => {
    const p = ctx.player
    const r = ctx.keepers.find((k) => k.id === e.who)
    if (r && rivalWarns(!!p.carrying, p.pos.x, p.pos.z, r.pos.x, r.pos.z) && ac && warnGate(ac.currentTime)) S(fx.rivalWarn)
  })
  on('player:nearMiss', () => S(fx.nearMiss))
  on('berry:throw', () => S(fx.throw))
  on('hatch', (e) => {
    S((t) => {
      if (e.creature.mutation === 'prism') { riseBus?.gain.setTargetAtTime(0, t, 0.08); riseBus = null; fx.prismBell(t) }
      else fx.tier(t, CREATURE_BY_ID[e.creature.defId]?.rarity ?? 'common')
      if (e.first) run([88, 91, 96], t + 1.0, 0.12, 0.55, 'bell')
    })
    vibrate(ctx, [30, 40, 30, 40, 70])
  })
  on('creature:pat', (e) => S((t) => fx.pat(t, e.bondLevelUp)))
  // decided a microtask later: a retirement pays its coins just before 'creature:retire' says so
  on('coins', (e) => { if (e.delta > 0) queueMicrotask(() => { if (!retiring && ac && ac.currentTime - lastCollect > 0.15 && coinGate(ac.currentTime)) S(fx.coins) }) })
  on('creature:retire', () => {
    retiring = true
    queueMicrotask(() => { retiring = false })
    S(fx.goodbye)
  })
  on('bond:up', () => S(fx.bondUp))
  on('incubator:ready', () => S(fx.ding))
  on('upgrade', () => S(fx.good))
  on('project:funded', () => S((t) => fx.hatch(t, false)))
  on('request:done', () => S(fx.good))
  on('stamp', () => S(fx.good))
  on('day:phase', (e) => S((t) => fx.phase(t, e.phase)))
  on('player:enterBiome', (e) => setArea(e.biome))
  on('pause', (e) => {
    paused = e.paused
    if (!ac) return
    if (paused) ac.suspend().catch(() => {})
    else resume()
  })

  // ---------- per frame
  const update = (dt: number) => {
    if (!ac || paused || ac.state !== 'running') return
    const t = ac.currentTime
    const s = ctx.state.settings
    if (s.sound !== lastSound) { sfx.gain.setTargetAtTime(s.sound ? 0.9 : 0, t, 0.05); lastSound = s.sound }
    if (s.music !== lastMusic) { musicBus.gain.setTargetAtTime(s.music ? MUSIC_LEVEL : 0, t, 0.08); lastMusic = s.music }
    if (!s.sound) return

    const ph = ctx.day.phase
    if (ph !== lastPhase) { rainGain.gain.setTargetAtTime(ph === 'shower' ? 0.2 : 0, t, 1.2); lastPhase = ph }

    // heartbeat while chased
    if (chasing.size) {
      beatT -= dt
      if (beatT <= 0) {
        // no guardian positions in ctx: estimate the gap closing from time since the chase began
        const since = Math.max(0, (ctx.time ?? 0) - Math.min(...chasing.values()))
        fx.heartbeat(t)
        beatT = heartbeatGapByDist(18 - since * 2)
      }
    }

    // footsteps + water
    const p = ctx.player
    const sp = p.speed
    const wet = inWet(p.pos.x, p.pos.z)
    if (wet && !wasWet && sp > 0.8 && splashGate(t)) fx.splash(t)
    wasWet = wet
    if (sp > 0.6) {
      stepDist += sp * dt
      if (stepDist > 1.9) {
        stepDist = 0
        if (stepGate(t)) {
          const v = (0.45 + Math.min(1, sp / 7) * 0.55) * (p.hidden ? 0.5 : 1)
          fx.step(t, wet ? 'wet' : biomeAt(p.pos.x, p.pos.z), v)
        }
      }
    } else stepDist = 0

    // snoring guardians, louder when close
    for (const n of napping.values()) {
      if (t < n.next) continue
      n.next = t + 2.8
      const v = snoreVolume(Math.hypot(n.x - p.pos.x, n.z - p.pos.z))
      if (v > 0.02) fx.snore(t, v)
    }

    // prism beams: a faint high twinkle, only when standing near one
    if (prismSpots.length && (shimmerT -= dt) <= 0) {
      shimmerT = 0.4 + Math.random() * 0.5
      const v = shimmerVolume(Math.min(...prismSpots.map((s) => Math.hypot(s.x - p.pos.x, s.z - p.pos.z))))
      if (v > 0) {
        const m = [96, 100, 103, 108][Math.floor(Math.random() * 4)]
        tone(midiToFreq(m), t, 0.6, { vol: v, a: 0.05 })
        tone(midiToFreq(m + 7), t + 0.08, 0.4, { vol: v * 0.5, a: 0.05 })
      }
    }

    // night crickets
    if (ph === 'night') {
      cricketT -= dt
      if (cricketT <= 0) {
        cricketT = 0.3 + Math.random() * 0.9
        const f = 4300 + Math.random() * 500
        for (let i = 0; i < 3; i++) tone(f, t + i * 0.07, 0.035, { vol: 0.035 })
      }
    }
  }

  return { update, unlock }
}

/** Standing in water without a bridge / boardwalk under you (stepping stones and wading splash). */
function inWet(x: number, z: number): boolean {
  const w = ALL_WATER.find((r) => Math.abs(x - r.x) <= r.w / 2 && Math.abs(z - r.z) <= r.d / 2)
  if (!w) return false
  const c = ALL_ROUTES.find((r) => r.crossing && Math.hypot(r.crossing.at.x - x, r.crossing.at.z - z) < 6)
  return !c || c.crossing!.kind === 'stones'
}

// Pure music/audio helpers (no WebAudio): note maths, rate limiter, step generator. Unit-tested.

export const midiToFreq = (m: number): number => 440 * 2 ** ((m - 69) / 12)

/** MIDI note of scale degree `deg` (may be negative or past the octave) above `root`. */
export function scaleNote(scale: readonly number[], root: number, deg: number): number {
  const n = scale.length
  const oct = Math.floor(deg / n)
  return root + oct * 12 + scale[((deg % n) + n) % n]
}

/** Returns a gate: true if at least `gap` seconds passed since the last accepted call. */
export function rateLimiter(gap: number): (now: number) => boolean {
  let last = -Infinity
  return (now) => {
    if (now - last < gap) return false
    last = now
    return true
  }
}

/** Deterministic 0..1 hash so loops are stable and testable. */
export function hash01(n: number): number {
  let x = (n | 0) ^ 0x9e3779b9
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b)
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35)
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296
}

export type AreaId = 'village' | 'meadow' | 'marsh' | 'woods' | 'bluffs'
export type Voice = 'lead' | 'bass' | 'kick' | 'hat' | 'pulse' | 'chime'
export type Inst = 'marimba' | 'pluck' | 'bell'

export interface Area {
  scale: readonly number[]
  root: number
  bpm: number
  /** chord root degree per bar (4-bar loop) */
  prog: readonly number[]
  lead: Inst
  /** extra high chime layer (woods / bluffs) */
  chime: boolean
  /** lead octave jitter strength */
  density: number
}

export const AREAS: Record<AreaId, Area> = {
  village: { scale: [0, 2, 4, 5, 7, 9, 11], root: 60, bpm: 104, prog: [0, 5, 3, 4], lead: 'marimba', chime: false, density: 0.55 },
  meadow: { scale: [0, 2, 4, 7, 9], root: 62, bpm: 118, prog: [0, 2, 3, 1], lead: 'pluck', chime: false, density: 0.6 },
  marsh: { scale: [0, 2, 3, 5, 7, 9, 10], root: 57, bpm: 92, prog: [0, 3, 0, 4], lead: 'marimba', chime: false, density: 0.45 },
  woods: { scale: [0, 2, 4, 5, 7, 9, 10], root: 55, bpm: 100, prog: [0, 6, 3, 0], lead: 'pluck', chime: true, density: 0.5 },
  bluffs: { scale: [0, 2, 4, 6, 7, 9, 11], root: 65, bpm: 110, prog: [0, 1, 4, 3], lead: 'bell', chime: true, density: 0.5 },
}

export interface MusicNote {
  voice: Voice
  midi: number
  /** in steps (eighth notes) */
  dur: number
  vel: number
}
export interface MusicOpts { tension: boolean; night: boolean }

const STEPS_PER_BAR = 16
export const stepSeconds = (area: Area, night: boolean): number => 60 / (night ? area.bpm * 0.82 : area.bpm) / 4

/** Notes to play on global step `step` (16 steps per bar, 4-bar loop). */
export function musicStep(areaId: AreaId, step: number, o: MusicOpts): MusicNote[] {
  const a = AREAS[areaId]
  const out: MusicNote[] = []
  const bar = Math.floor(step / STEPS_PER_BAR)
  const s = step % STEPS_PER_BAR
  const chord = a.prog[bar % a.prog.length]
  const seed = areaId.length * 977 + bar * 31 + s

  // bass: root on 1, fifth-ish bounce on the 3rd beat
  if (s === 0 || s === 8) out.push({ voice: 'bass', midi: scaleNote(a.scale, a.root - 24, chord + (s === 8 ? 2 : 0)), dur: 6, vel: o.night ? 0.5 : 0.7 })
  else if (s === 6 && !o.night) out.push({ voice: 'bass', midi: scaleNote(a.scale, a.root - 24, chord), dur: 2, vel: 0.4 })

  // lead: chord-tone melody, strong beats more likely; sparse + lower at night
  const beat = s % 4 === 0 ? 0.9 : s % 2 === 0 ? 0.55 : 0.22
  const chance = beat * a.density * (o.night ? 0.55 : 1) * (o.tension ? 0.8 : 1)
  if (hash01(seed) < chance) {
    const pick = [0, 2, 4, 1, 3, 5, 2, 4][Math.floor(hash01(seed + 7777) * 8)]
    const deg = chord + pick + (o.night ? 0 : 7)
    out.push({ voice: 'lead', midi: scaleNote(a.scale, a.root, deg), dur: s % 4 === 0 ? 3 : 2, vel: (o.night ? 0.4 : 0.6) + hash01(seed + 5) * 0.2 })
  }

  // soft kick on 1 and 3 (not at night)
  if (!o.night && (s === 0 || s === 8)) out.push({ voice: 'kick', midi: 0, dur: 1, vel: 0.5 })
  // shaker: offbeats normally, every 8th under tension
  if (!o.night && (o.tension ? s % 2 === 0 : s % 4 === 2)) out.push({ voice: 'hat', midi: 0, dur: 1, vel: o.tension ? 0.5 : 0.3 })
  // tension: low pulse every beat
  if (o.tension && s % 4 === 0) out.push({ voice: 'pulse', midi: scaleNote(a.scale, a.root - 24, chord), dur: 2, vel: 0.8 })
  // chime sparkle once per 2 bars
  if (a.chime && s === 0 && bar % 2 === 0) out.push({ voice: 'chime', midi: scaleNote(a.scale, a.root + 12, chord + 4), dur: 8, vel: o.night ? 0.3 : 0.45 })
  return out
}

/** Heartbeat interval (s): quickens the longer the chase lasts. */
export const heartbeatGap = (chaseSeconds: number): number => Math.max(0.38, 0.7 - chaseSeconds * 0.03)

/** 0..1 snore loudness from distance (m). */
export const snoreVolume = (dist: number, maxDist = 30): number => {
  const k = Math.max(0, 1 - dist / maxDist)
  return k * k
}

/** Heartbeat gap (s) from guardian distance (m): 60 bpm at 20 m+, 140 bpm at 2 m. */
export const heartbeatGapByDist = (dist: number): number => {
  const k = Math.min(1, Math.max(0, (20 - dist) / 18))
  return 60 / (60 + k * 80)
}

export interface Tier { inst: Inst; notes: number[]; pad: number[]; drop: boolean; sparkle: boolean }
/** Hatch stinger recipe per rarity: pluck -> chime -> bell+pad -> bass drop+pad+sparkle. */
export const tierSting = (rarity: string): Tier => {
  switch (rarity) {
    case 'uncommon': return { inst: 'bell', notes: [76, 79, 84], pad: [], drop: false, sparkle: false }
    case 'rare': return { inst: 'bell', notes: [72, 76, 79, 84], pad: [60, 64, 67], drop: false, sparkle: false }
    case 'epic': return { inst: 'bell', notes: [72, 76, 79, 84, 88], pad: [48, 60, 64, 67], drop: true, sparkle: true }
    default: return { inst: 'pluck', notes: [72, 76, 79], pad: [], drop: false, sparkle: false }
  }
}

/** Coin pickup pitch (midi): steps up a whole-tone-ish scale per coin in a streak, capped at 8. */
export const coinMidi = (streak: number): number => 84 + [0, 2, 4, 5, 7, 9, 11, 12][Math.min(7, Math.max(0, streak - 1))]

/** A rival line warns the player when they carry an egg and the rival is within 8 m (the event carries no line key). */
export const rivalWarns = (carrying: boolean, px: number, pz: number, rx: number, rz: number): boolean =>
  carrying && Math.hypot(px - rx, pz - rz) <= 8

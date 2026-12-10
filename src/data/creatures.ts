import type { BiomeDef, CreatureDef, GuardianDef, MutationDef } from './types'
import { LANG } from './text'
import { QUIRK_TR, SYS as SYS_TR, WELCOME_TR } from './text.tr'

// Palette is bright and saturated on purpose: readable on a phone in sunlight.
export const CREATURES: CreatureDef[] = [
  // ---------------- Cloverbank Meadow
  { id: 'buttonback', name: 'Buttonback', biome: 'meadow', rarity: 'common', income: 1, hatchSeconds: 15,
    quirk: 'Pushes fallen petals into one tidy pile, then sits on it.', idle: 'tidy',
    eggPattern: 'spots', eggColors: ['#fff6e0', '#ff9a3c'],
    look: { body: 'disc', size: 0.75, colors: { main: '#ff9a3c', belly: '#ffd36b', accent: '#7a4a2a' }, eyes: 'big', legs: 6,
      extras: ['buttonShell', 'antennae'], gait: 'scoot' } },
  { id: 'tasselhop', name: 'Tasselhop', biome: 'meadow', rarity: 'uncommon', income: 3, hatchSeconds: 35,
    quirk: 'Pats its sleeping spot twice before lying down. Three times if it is nervous.', idle: 'pat',
    eggPattern: 'stripes', eggColors: ['#fff1c9', '#ff7eb6'],
    look: { body: 'bean', size: 0.85, colors: { main: '#f5c24c', belly: '#fff1c9', accent: '#ff7eb6' }, ears: 'tassel', eyes: 'big', legs: 4,
      extras: ['tail'], gait: 'hop' } },
  { id: 'cloverhorn', name: 'Cloverhorn', biome: 'meadow', rarity: 'rare', income: 9, hatchSeconds: 70,
    quirk: 'Stops to smell the clover on the way to every single thing.', idle: 'sniff',
    eggPattern: 'leaves', eggColors: ['#f4ffe8', '#5ccf4a'],
    look: { body: 'long', size: 1.05, colors: { main: '#7ed957', belly: '#f4ffe8', accent: '#2f9e44' }, ears: 'pointy', eyes: 'big', legs: 4,
      extras: ['cloverAntlers'], gait: 'trot' } },
  // ---------------- Glassreed Marsh
  { id: 'siltpuff', name: 'Siltpuff', biome: 'marsh', rarity: 'common', income: 8, hatchSeconds: 30,
    quirk: 'Answers every water drip with a tiny croak, in case it was a question.', idle: 'croak',
    eggPattern: 'speckle', eggColors: ['#e6f7ff', '#3d8bff'],
    look: { body: 'blob', size: 0.85, colors: { main: '#3d8bff', belly: '#ffc9a8', accent: '#1f5fd1' }, eyes: 'big', legs: 4,
      extras: ['throatPouch'], gait: 'hop' } },
  { id: 'cupbill', name: 'Cupbill', biome: 'marsh', rarity: 'uncommon', income: 22, hatchSeconds: 60,
    quirk: 'Rinses every pebble it finds. Keeps the cleanest one under its wing.', idle: 'rinse',
    eggPattern: 'rings', eggColors: ['#fff3e6', '#ff7a2f'],
    look: { body: 'pear', size: 0.9, colors: { main: '#ff7a2f', belly: '#ffe3c2', accent: '#ffcc33' }, eyes: 'dot', legs: 2,
      extras: ['bowlBill'], gait: 'waddle' } },
  { id: 'lanternfin', name: 'Lanternfin', biome: 'marsh', rarity: 'rare', income: 60, hatchSeconds: 120,
    quirk: 'Dims its sail when a pen mate dozes off. Forgets to turn it back on.', idle: 'glow',
    eggPattern: 'zigzag', eggColors: ['#f3e6ff', '#9b51e0'],
    look: { body: 'long', size: 1.0, colors: { main: '#9b51e0', belly: '#e9d5ff', accent: '#ffb020' }, eyes: 'big', legs: 4,
      extras: ['sail', 'tail'], gait: 'scoot' } },
  // ---------------- Moonpine Woods
  { id: 'spooltail', name: 'Spooltail', biome: 'woods', rarity: 'common', income: 50, hatchSeconds: 45,
    quirk: 'Wraps its tail around itself like a blanket, even when it is warm.', idle: 'blanket',
    eggPattern: 'rings', eggColors: ['#fff0e0', '#c8642b'],
    look: { body: 'bean', size: 0.85, colors: { main: '#c8642b', belly: '#ffe1bf', accent: '#8a3d14' }, ears: 'round', eyes: 'big', legs: 4,
      extras: ['spiralTail'], gait: 'hop' } },
  { id: 'needleowl', name: 'Needleowl', biome: 'woods', rarity: 'uncommon', income: 140, hatchSeconds: 90,
    quirk: 'Tilts its head at every fern rustle. Has never once found out what it was.', idle: 'tilt',
    eggPattern: 'speckle', eggColors: ['#eaffef', '#1fbf6a'],
    look: { body: 'egg', size: 0.85, colors: { main: '#1fbf6a', belly: '#fff3c4', accent: '#ff9f1c' }, eyes: 'big', legs: 2,
      extras: ['featherTufts', 'beak'], gait: 'waddle' } },
  { id: 'duskloom', name: 'Duskloom', biome: 'woods', rarity: 'rare', income: 400, hatchSeconds: 180,
    quirk: 'Folds its wings over its face at sunrise, as if the morning said something rude.', idle: 'fold',
    eggPattern: 'zigzag', eggColors: ['#ffe6f6', '#e0359b'],
    look: { body: 'bean', size: 0.95, colors: { main: '#e0359b', belly: '#ffd6f0', accent: '#ffd23f' }, eyes: 'big', legs: 0,
      extras: ['petalWings', 'antennae'], gait: 'float' } },
  // ---------------- Cinderstep Bluffs
  { id: 'pebbletoe', name: 'Pebbletoe', biome: 'bluffs', rarity: 'common', income: 350, hatchSeconds: 60,
    quirk: 'Tests two rocks before every nap and always picks the warmer one.', idle: 'warm',
    eggPattern: 'spots', eggColors: ['#fff0ea', '#ff5a4e'],
    look: { body: 'long', size: 0.85, colors: { main: '#ff5a4e', belly: '#ffd2c2', accent: '#8d99ae' }, eyes: 'big', legs: 4,
      extras: ['stonePads', 'tail'], gait: 'scoot' } },
  { id: 'fanram', name: 'Fanram', biome: 'bluffs', rarity: 'uncommon', income: 1000, hatchSeconds: 120,
    quirk: 'Leans into the wind to scratch its chin. Waits for wind if there is none.', idle: 'lean',
    eggPattern: 'stripes', eggColors: ['#eef3ff', '#5b7bd5'],
    look: { body: 'blob', size: 1.05, colors: { main: '#7d8fb3', belly: '#f1f4ff', accent: '#ffc83d' }, ears: 'floppy', eyes: 'dot', legs: 4,
      extras: ['fanHorns', 'wool'], gait: 'trot' } },
  { id: 'kitecrest', name: 'Kitecrest', biome: 'bluffs', rarity: 'rare', income: 3000, hatchSeconds: 240,
    quirk: 'Rehearses three little hops before every glide. Sometimes only does the hops.', idle: 'practice',
    eggPattern: 'leaves', eggColors: ['#fff4ec', '#e63946'],
    look: { body: 'pear', size: 0.95, colors: { main: '#e63946', belly: '#fff1e6', accent: '#ffb703' }, eyes: 'big', legs: 2,
      extras: ['diamondWings', 'beak'], gait: 'hop' } },
  // ---------------- Epics: only appear under one condition (see `only`), about 1 in 12 eggs while it holds
  { id: 'mistlewick', name: 'Mistlewick', biome: 'meadow', rarity: 'epic', income: 30, hatchSeconds: 150, only: { phase: 'dawn' },
    quirk: 'Only comes out at dawn. Shakes the dew off its wings onto whoever is nearest, then looks proud.', idle: 'practice',
    eggPattern: 'speckle', eggColors: ['#fffbe6', '#7fd8ff'],
    look: { body: 'blob', size: 0.75, colors: { main: '#ffe27a', belly: '#fff8dc', accent: '#7fd8ff' }, ears: 'round', eyes: 'big', legs: 4,
      extras: ['dewWings', 'wool'], gait: 'hop' } },
  { id: 'puddlequill', name: 'Puddlequill', biome: 'marsh', rarity: 'epic', income: 200, hatchSeconds: 240, only: { phase: 'shower' },
    quirk: 'Its quills are shaped like raindrops. It stands in the rain on purpose and calls it a bath.', idle: 'rinse',
    eggPattern: 'stripes', eggColors: ['#e6fbff', '#18b6c9'],
    look: { body: 'bean', size: 0.8, colors: { main: '#18b6c9', belly: '#f2fffd', accent: '#ffd23f' }, ears: 'round', eyes: 'big', legs: 4,
      extras: ['raindropQuills'], gait: 'scoot' } },
  { id: 'lanterncub', name: 'Lanterncub', biome: 'woods', rarity: 'epic', income: 1500, hatchSeconds: 360, only: { festival: true },
    quirk: 'Born on Lantern Night with a glowing tail tip. Follows any light, including the moon, which is far.', idle: 'glow',
    eggPattern: 'rings', eggColors: ['#fff1de', '#ff8a1f'],
    look: { body: 'bean', size: 0.85, colors: { main: '#ff8a1f', belly: '#fff3e0', accent: '#ffe066' }, ears: 'pointy', eyes: 'big', legs: 4,
      extras: ['lanternTail'], gait: 'trot' } },
  { id: 'starhoof', name: 'Starhoof', biome: 'bluffs', rarity: 'epic', income: 9000, hatchSeconds: 480, only: { phase: 'night' },
    quirk: 'Its spots match the sky over the bluffs. It checks, every night, and they still do.', idle: 'lean',
    eggPattern: 'speckle', eggColors: ['#1d1b4a', '#c9b8ff'],
    look: { body: 'long', size: 0.95, colors: { main: '#2b2a6b', belly: '#c9b8ff', accent: '#ffe066' }, ears: 'floppy', eyes: 'big', legs: 4,
      extras: ['starSpots', 'curlHorns'], gait: 'trot' } },
]

export const CREATURE_BY_ID: Record<string, CreatureDef> = Object.fromEntries(CREATURES.map((c) => [c.id, c]))

export const GUARDIANS: GuardianDef[] = [
  { id: 'motherClover', name: 'Mother Clover', biome: 'meadow', speed: 8.0, viewRange: 11, viewAngleDeg: 100,
    noticeSeconds: 0.8, napSeconds: [5, 9], napEvery: [8, 14], leash: 25, trait: 'drowsy',
    quirk: 'Counts her eggs out loud. Loses count at four, starts again.',
    look: { body: 'blob', size: 3.2, colors: { main: '#ffffff', belly: '#ffe3ec', accent: '#ff8a3d' }, eyes: 'sleepy', legs: 2,
      extras: ['beak', 'wool', 'cloverSprig'], gait: 'waddle' } },
  { id: 'oldPondmaw', name: 'Old Pondmaw', biome: 'marsh', speed: 10.0, viewRange: 16, viewAngleDeg: 80,
    noticeSeconds: 0.75, napSeconds: [4, 7], napEvery: [12, 18], leash: 24, trait: 'farsighted',
    quirk: 'Has worn the same lily pad hat for eleven summers. It has a name. He will not say it.',
    look: { body: 'blob', size: 3.4, colors: { main: '#2bb5a0', belly: '#e9ffd1', accent: '#ff6fae' }, eyes: 'sleepy', legs: 4,
      extras: ['lilyHat', 'throatPouch'], gait: 'hop' } },
  { id: 'hushwing', name: 'Hushwing', biome: 'woods', speed: 7.9, viewRange: 18, viewAngleDeg: 70,
    noticeSeconds: 0.7, napSeconds: [6, 10], napEvery: [6, 10], leash: 24, trait: 'nocturnal',
    quirk: 'Sleeps all day and still says she was "resting her eyes".',
    look: { body: 'egg', size: 3.4, colors: { main: '#8e44ec', belly: '#f3e1ff', accent: '#1fbf6a' }, eyes: 'big', legs: 2,
      extras: ['featherTufts', 'needleCape', 'beak'], gait: 'waddle' } },
  { id: 'grumbleram', name: 'Grumbleram', biome: 'bluffs', speed: 13.5, viewRange: 14, viewAngleDeg: 90,
    noticeSeconds: 0.75, napSeconds: [3, 6], napEvery: [14, 20], leash: 26, trait: 'charger',
    quirk: 'Charges in perfectly straight lines and apologises to every rock he meets.',
    look: { body: 'blob', size: 3.4, colors: { main: '#6b7fa8', belly: '#e8ecf7', accent: '#ff6b35' }, ears: 'floppy', eyes: 'sleepy', legs: 4,
      extras: ['curlHorns', 'scarf', 'wool'], gait: 'trot' } },
]

export const GUARDIAN_BY_ID: Record<string, GuardianDef> = Object.fromEntries(GUARDIANS.map((g) => [g.id, g]))

export const BIOME_DEFS: Record<string, BiomeDef> = {
  meadow: { id: 'meadow', name: 'Cloverbank Meadow', ground: '#6fd65a', ground2: '#a6eb6a', accent: '#ffd23f', fog: '#bfe9ff',
    rarityWeights: { common: 70, uncommon: 25, rare: 5, epic: 0 }, guardianId: 'motherClover', requires: null,
    welcome: 'Cloverbank Meadow. Mind the snoring.' },
  marsh: { id: 'marsh', name: 'Glassreed Marsh', ground: '#4ccf9a', ground2: '#8fe8c0', accent: '#ff6fae', fog: '#c4f1ff',
    rarityWeights: { common: 68, uncommon: 26, rare: 6, epic: 0 }, guardianId: 'oldPondmaw', requires: 'boardwalk',
    welcome: 'Glassreed Marsh. Pondmaw can see clear across the water.' },
  woods: { id: 'woods', name: 'Moonpine Woods', ground: '#3fae6b', ground2: '#6fd08f', accent: '#b57cff', fog: '#d9ccff',
    rarityWeights: { common: 66, uncommon: 27, rare: 7, epic: 0 }, guardianId: 'hushwing', requires: 'lanterns',
    welcome: 'Moonpine Woods. Hushwing naps by day. Mostly.' },
  bluffs: { id: 'bluffs', name: 'Cinderstep Bluffs', ground: '#ffb36b', ground2: '#ffd29a', accent: '#ff4d4d', fog: '#ffe2c4',
    rarityWeights: { common: 64, uncommon: 28, rare: 8, epic: 0 }, guardianId: 'grumbleram', requires: 'ladder',
    welcome: 'Cinderstep Bluffs. Grumbleram only charges in straight lines.' },
}

export const MUTATION_DEFS: Record<string, MutationDef> = {
  plain: { id: 'plain', name: 'Plain', mult: 1, chance: 1, phase: null, tint: '#ffffff' },
  dewy: { id: 'dewy', name: 'Dewy', mult: 1.5, chance: 0.35, phase: 'dawn', tint: '#8be9ff' },
  mossy: { id: 'mossy', name: 'Mossy', mult: 2, chance: 0.35, phase: 'shower', tint: '#7ee06a' },
  starry: { id: 'starry', name: 'Starry', mult: 3, chance: 0.3, phase: 'night', tint: '#b9a6ff' },
  golden: { id: 'golden', name: 'Golden', mult: 5, chance: 0.02, phase: null, tint: '#ffd23f' },
  // the one players chase: ~1 in 250 wild eggs; a flex, not a payday (income capped at golden so it never skips biome gates)
  prism: { id: 'prism', name: 'Prism', mult: 5, chance: 0.004, phase: null, tint: '#ff7ad9' },
}

// Turkish quirk/welcome copy replaces the English at load; creature and biome names stay proper names, mutation names are words
if (LANG === 'tr') {
  for (const d of [...CREATURES, ...GUARDIANS]) d.quirk = QUIRK_TR[d.id] ?? d.quirk
  for (const b of Object.values(BIOME_DEFS)) b.welcome = WELCOME_TR[b.id] ?? b.welcome
  for (const m of Object.values(MUTATION_DEFS)) m.name = SYS_TR.mutation[m.id] ?? m.name
}

import { LANG } from './text'
import { PROJECT_TR, UPGRADE_TR } from './text.tr'
import type { ProjectDef, ProjectId, UpgradeDef, UpgradeId } from './types'

// Movement (m/s). Guardians are tuned against CARRY speed: most are a little faster than a carrying keeper,
// so you escape by breaking line of sight, using cover, berries, or reaching the leash edge.
export const MOVE = {
  walk: 3.6,
  run: 7,
  carryFactor: 0.82,
  accel: 30,
  tagRange: 1.6,
  grabRange: 1.6,
  tagGrace: 2,
  looseEggReturnSeconds: 20,
  berryDistractSeconds: 4,
  berryThrowRange: 9,
}

export const BASE = {
  pens: 3,
  incubators: 1,
  berriesMax: 2,
  berryCost: 15,
  offlineRate: 0.5,
  offlineCapHours: 4,
  cleanRunBonus: 0.5,
  retireIncomeSeconds: 30,
  bondPerPat: 1,
  /** first pat of the local day, per creature; bond only ever grows */
  bondFirstPat: 5,
  /** banking an egg with this creature as your buddy */
  bondBank: 2,
  /** accepting its gift in the yard */
  bondGift: 2,
  /** points needed for bond level 1..5 */
  bondLevels: [3, 8, 16, 30, 50],
  bondIncomePerLevel: 0.05,
  dayLengthSeconds: 480,
}

export const UPGRADES: Record<UpgradeId, UpgradeDef> = {
  pens: { id: 'pens', name: 'Another Pen', blurb: 'Room for one more creature in your yard.', maxLevel: 9,
    cost: (l) => Math.round(60 * Math.pow(2.6, l)) },
  nursery: { id: 'nursery', name: 'Second-hand Incubator', blurb: 'Hatch two eggs at once. Then three.', maxLevel: 2,
    cost: (l) => [150, 2500][l] ?? Infinity },
  lamp: { id: 'lamp', name: 'Warm Lamp', blurb: 'Eggs hatch 12% faster per level.', maxLevel: 5,
    cost: (l) => Math.round(100 * Math.pow(3, l)) },
  paws: { id: 'paws', name: 'Quiet Paws', blurb: 'Guardians take longer to notice you.', maxLevel: 5,
    cost: (l) => Math.round(120 * Math.pow(3, l)) },
  sneakers: { id: 'sneakers', name: 'Swift Sneakers', blurb: 'Run 2% faster per level. Guardians still run faster.', maxLevel: 5,
    cost: (l) => Math.round(400 * Math.pow(4.5, l)) },
  pockets: { id: 'pockets', name: 'Deeper Pockets', blurb: 'Carry one more berry.', maxLevel: 3,
    cost: (l) => Math.round(80 * Math.pow(4, l)) },
}

export const PROJECTS: Record<ProjectId, ProjectDef> = {
  hedgeGap: { id: 'hedgeGap', name: 'Trim the Hedge Gap', by: 'Tansy', cost: 120, needsHatches: 2,
    blurb: 'Tansy swears there is a shortcut through the hedge. There is. It is just very prickly.' },
  boardwalk: { id: 'boardwalk', name: 'Mend the Boardwalk', by: 'Wren the ferry-keeper', cost: 120, needsHatches: 2,
    blurb: 'Three planks are missing and one is a door. Fix it and the marsh opens up.' },
  porchSwing: { id: 'porchSwing', name: 'Build a Porch Swing', by: 'Grandpa Hollis', cost: 800, needsHatches: 5,
    blurb: 'Creatures waiting for a pen get somewhere nice to sit. Hollis has opinions on swings.' },
  lanterns: { id: 'lanterns', name: 'Light the Lantern Path', by: 'Nell', cost: 40000, needsHatches: 14, requires: 'boardwalk',
    blurb: 'Nell has been collecting jam jars for this since spring. The woods open up.' },
  bigBell: { id: 'bigBell', name: 'Hang the Big Bell', by: 'Mayor Pim', cost: 500000, needsHatches: 22, requires: 'lanterns',
    blurb: 'Ring it and runaway golden eggs start turning up. Nobody knows why. Pim says tradition.' },
  ladder: { id: 'ladder', name: 'Hang the Rope Ladder', by: 'Bram', cost: 2500000, needsHatches: 34, requires: 'lanterns',
    blurb: 'Bram measured the cliff twice and the rope three times. The bluffs open up.' },
}

if (LANG === 'tr') {
  for (const [id, t] of Object.entries(PROJECT_TR)) Object.assign(PROJECTS[id as ProjectId], t)
  for (const [id, t] of Object.entries(UPGRADE_TR)) Object.assign(UPGRADES[id as UpgradeId], t)
}

export function bondLevel(points: number): number {
  let lvl = 0
  for (const need of BASE.bondLevels) if (points >= need) lvl++
  return lvl
}

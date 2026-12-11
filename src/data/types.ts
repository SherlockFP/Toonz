// Shared content contracts. Every module codes against these; change them only in the director pass.

export type BiomeId = 'meadow' | 'marsh' | 'woods' | 'bluffs'
export const BIOMES: readonly BiomeId[] = ['meadow', 'marsh', 'woods', 'bluffs']

export type Rarity = 'common' | 'uncommon' | 'rare' | 'epic'
export const RARITIES: readonly Rarity[] = ['common', 'uncommon', 'rare', 'epic']

export type MutationId = 'plain' | 'dewy' | 'mossy' | 'starry' | 'golden' | 'prism'
export const MUTATIONS: readonly MutationId[] = ['plain', 'dewy', 'mossy', 'starry', 'golden']

export type RivalId = 'tansy' | 'bram' | 'nell'
export const RIVALS: readonly RivalId[] = ['tansy', 'bram', 'nell']
export type OwnerId = 'player' | RivalId

/** In-game time of day / weather phase. One full day ≈ 8 real minutes. */
export type DayPhase = 'dawn' | 'day' | 'shower' | 'dusk' | 'night'

/** Recipe for a procedural low-poly toon creature (built by src/entities/creatureModel.ts). */
export interface CreatureLook {
  body: 'blob' | 'bean' | 'pear' | 'disc' | 'egg' | 'long'
  /** overall scale, ~0.6 (tiny) .. 1.6 (chunky). Guardians use 3..4. */
  size: number
  colors: { main: string; belly: string; accent: string }
  ears?: 'round' | 'pointy' | 'floppy' | 'tassel' | 'none'
  eyes?: 'dot' | 'sleepy' | 'big'
  legs?: 0 | 2 | 4 | 6
  extras?: CreaturePart[]
  gait: 'hop' | 'waddle' | 'float' | 'scoot' | 'trot'
}
export type CreaturePart =
  | 'buttonShell' | 'cloverAntlers' | 'throatPouch' | 'bowlBill' | 'sail' | 'stonePads'
  | 'fanHorns' | 'diamondWings' | 'spiralTail' | 'featherTufts' | 'petalWings' | 'antennae'
  | 'beak' | 'lilyHat' | 'needleCape' | 'curlHorns' | 'scarf' | 'cloverSprig' | 'wool' | 'tail'
  | 'dewWings' | 'raindropQuills' | 'lanternTail' | 'starSpots'

export interface CreatureDef {
  id: string
  name: string
  biome: BiomeId
  rarity: Rarity
  /** coins per second while sitting in a pen (before mutation / bond multipliers) */
  income: number
  /** seconds in an incubator at Warm Lamp level 0 */
  hatchSeconds: number
  /** one short, specific, warm line shown in the Book */
  quirk: string
  /** what it does in the yard when idle (drives the yard idle animation choice) */
  idle: 'tidy' | 'pat' | 'sniff' | 'croak' | 'rinse' | 'glow' | 'warm' | 'lean' | 'practice' | 'blanket' | 'tilt' | 'fold'
  /** shell pattern of its egg (a clue players learn) */
  eggPattern: 'spots' | 'stripes' | 'leaves' | 'speckle' | 'rings' | 'zigzag'
  eggColors: [string, string]
  /** epic only: the condition its eggs need to appear (they never roll otherwise) */
  only?: { phase?: DayPhase; festival?: boolean }
  /** portrait in public/img/creatures/<id>.webp */
  look: CreatureLook
}

export interface GuardianDef {
  id: string
  name: string
  biome: BiomeId
  /** chase speed, m/s (player run speed is 7, carrying 5.75) */
  speed: number
  viewRange: number
  viewAngleDeg: number
  /** seconds of notice wind-up before a chase (Quiet Paws lengthens it) */
  noticeSeconds: number
  /** range [min,max] seconds of a nap; how often it naps is in napEvery */
  napSeconds: [number, number]
  napEvery: [number, number]
  /** max distance from its nest it will chase */
  leash: number
  /** special behaviour hook */
  trait: 'drowsy' | 'farsighted' | 'nocturnal' | 'charger'
  quirk: string
  look: CreatureLook
}

export interface BiomeDef {
  id: BiomeId
  name: string
  ground: string
  ground2: string
  accent: string
  fog: string
  /** odds per rarity for eggs spawned here */
  rarityWeights: Record<Rarity, number>
  guardianId: string
  /** project that opens this biome (null = open from start) */
  requires: ProjectId | null
  welcome: string
}

export interface MutationDef {
  id: MutationId
  name: string
  /** income multiplier */
  mult: number
  /** chance per spawned egg when its phase is active (golden: any phase) */
  chance: number
  phase: DayPhase | null
  tint: string
}

export type UpgradeId = 'pens' | 'nursery' | 'lamp' | 'paws' | 'pockets' | 'sneakers'

export interface UpgradeDef {
  id: UpgradeId
  name: string
  blurb: string
  maxLevel: number
  /** cost of buying level L+1 when at level L */
  cost: (level: number) => number
}

export type ProjectId = 'boardwalk' | 'lanterns' | 'ladder' | 'hedgeGap' | 'porchSwing' | 'bigBell'

export interface ProjectDef {
  id: ProjectId
  name: string
  /** who in the village asked for it */
  by: string
  blurb: string
  cost: number
  /** hatches needed before it can be funded */
  needsHatches: number
  requires?: ProjectId
}

// ---------- Runtime records (persisted) ----------

export interface EggData {
  id: string
  creatureId: string
  biome: BiomeId
  rarity: Rarity
  mutation: MutationId
  /** risk dial: heavy (x3 hatch coins, slower carry, louder), shiny (seen from twice as far), wobbly (drops on a full-tilt dash) */
  quirk?: 'heavy' | 'shiny' | 'wobbly'
  /** bought at the Egg Stand: never counts toward project hatch gates or wild-run goals */
  bought?: boolean
  /** how this egg came home, filled at bank by the player's run; carried onto the creature at hatch */
  origin?: Origin
  /** dare egg: a ribbon tied by this rival; banking it first wins the dare */
  ribbon?: RivalId
}

export type HatKind = 'beanie' | 'straw' | 'cap' | 'bow'

export interface CreatureInstance {
  uid: string
  defId: string
  /** coins waiting in this creature's bubble, collected by walking over / tapping it */
  held?: number
  mutation: MutationId
  /** epoch ms */
  bornAt: number
  /** bond points; level = bondLevel(points) */
  bond: number
  nick?: string
  /** the run that brought it home (missing for starter, basket, bought and pre-0.3 creatures) */
  origin?: Origin
  /** index into its species' trait pool, rolled once at hatch */
  trait?: number
  /** local date (YYYY-MM-DD) of the last 'first pat of the day' bond bonus */
  patDay?: string
}

/** the story of one heist, remembered by the creature it brought home */
export interface Origin {
  biome: BiomeId
  phase: DayPhase
  /** in-game day index */
  day: number
  clean: boolean
  chased: boolean
  berry: boolean
  hid: boolean
  /** rival who tagged you on this run, if any */
  tagged?: RivalId
}

/** a creature you said goodbye to (retired to the Sanctuary or flew off on Migration) */
export interface AlbumEntry {
  uid: string
  defId: string
  mutation: MutationId
  nick?: string
  bond: number
  origin?: Origin
  /** days it lived in your yard */
  days: number
  season: number
  how: 'sanctuary' | 'migration'
  /** epoch ms of the goodbye */
  at: number
}

export type RequestKind = 'bringBiome' | 'bringMutation' | 'cleanRun' | 'hatchSpecies' | 'tagRival' | 'patTimes' | 'earnCoins'

export interface RequestState {
  id: string
  kind: RequestKind
  /** villager who asks */
  by: string
  text: string
  target: string
  need: number
  have: number
  reward: { coins?: number; berries?: number; stamp?: string }
}

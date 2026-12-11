// Tiny typed event bus. Systems talk through this instead of importing each other.
import type { BiomeId, CreatureInstance, DayPhase, EggData, OwnerId, ProjectId, RequestState, RivalId, UpgradeId } from '../data/types'

type Handler<T> = (payload: T) => void

export class Events<M extends object> {
  private map = new Map<keyof M, Set<Handler<any>>>()

  on<K extends keyof M>(type: K, fn: Handler<M[K]>): () => void {
    let set = this.map.get(type)
    if (!set) this.map.set(type, (set = new Set()))
    set.add(fn)
    return () => set!.delete(fn)
  }

  emit<K extends keyof M>(type: K, payload: M[K]): void {
    this.map.get(type)?.forEach((fn) => fn(payload))
  }
}

export type Vec2 = { x: number; z: number }

/** Everything gameplay can announce. Payloads are plain data; UI/audio/FX listen. */
export interface GameEvents {
  // --- run ---
  'egg:grab': { who: OwnerId; egg: EggData; nestId: string; at: Vec2 }
  'egg:drop': { who: OwnerId; egg: EggData; at: Vec2; reason: 'tagged' | 'caught' }
  'egg:returned': { egg: EggData; nestId: string }
  'egg:bank': { who: OwnerId; egg: EggData; clean: boolean }
  'guardian:notice': { guardianId: string; target: OwnerId; at: Vec2 }
  'guardian:chase': { guardianId: string; target: OwnerId }
  'guardian:lost': { guardianId: string }
  'guardian:catch': { guardianId: string; target: OwnerId; at: Vec2 }
  'guardian:nap': { guardianId: string; asleep: boolean }
  'guardian:distracted': { guardianId: string; at: Vec2 }
  'keeper:tag': { by: OwnerId; target: OwnerId; at: Vec2 }
  'player:respawn': { at: Vec2; biome: BiomeId }
  'player:nearMiss': { guardianId: string }
  'player:hidden': { hidden: boolean }
  'player:enterBiome': { biome: BiomeId | 'village' }
  'berry:throw': { at: Vec2 }
  'runaway:start': { biome: BiomeId }
  'runaway:caught': { egg: EggData }
  // --- home ---
  'incubator:ready': { slot: number; egg: EggData }
  'hatch': { creature: CreatureInstance; first: boolean }
  'creature:pat': { uid: string; bondLevelUp: boolean }
  'creature:retire': { uid: string; coins: number }
  'coins': { delta: number; total: number; at?: Vec2 }
  'upgrade': { id: UpgradeId; level: number }
  'project:funded': { id: ProjectId }
  'request:progress': { request: RequestState }
  'request:done': { request: RequestState }
  'stamp': { id: string; label: string }
  'migrate': { feathers: number; season: number }
  'hatch:begin': { slot: number; rarity: string; mutation: string }
  'coin:collect': { amount: number; at?: Vec2 }
  'sprint': { carrying: boolean }
  'quest:step': { step: number; total: number }
  'milestone': { id: string; label: string }
  'find': { id: string; label: string; at: Vec2 }
  'decor': { owned: string[] }
  'daily': { reward: string }
  'villager:talk': { id: string; line: string; at: Vec2; bell?: boolean }
  'stand:buy': { tier: string; cost: number }
  'trial:start': { biome: string }
  'trial:end': { biome: string; ms: number; beat: string[]; best: boolean }
  'bond:up': { uid: string; level: number }
  'goodbye': { uid: string; how: 'sanctuary' | 'migration' }
  'buddy:set': { uid: string | null }
  'wardrobe': { hat: string; colour: string }
  'unlock': { item: string; label: string }
  'dare:start': { by: RivalId; eggId: string; biome: BiomeId }
  'dare:end': { by: RivalId; playerWon: boolean }
  'story:beat': { who: RivalId; beat: number; title: string; lines: string[] }
  // --- world ---
  /** Lantern Night: every third in-game night the village throws a small festival */
  'festival': { on: boolean }
  'day:phase': { phase: DayPhase; next: DayPhase; secondsLeft: number }
  'rival:say': { who: OwnerId; line: string }
  // --- meta ---
  'toast': { text: string; tone?: 'info' | 'good' | 'warn' }
  'pause': { paused: boolean }
  'save': {}
}

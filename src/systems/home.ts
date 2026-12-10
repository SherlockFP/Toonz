// STUB — owned by the "home logic" agent. Keep the public API (add more methods if needed).
import type { Events, GameEvents } from '../core/events'
import type { Rng } from '../core/rng'
import type { CreatureInstance, EggData, ProjectId, UpgradeId } from '../data/types'
import type { GameState } from '../game/state'

export interface OfflineReport { seconds: number; coins: number; readyEggs: number }
export interface Goal { text: string; progress: number }

export class Home {
  readonly state: GameState
  readonly events: Events<GameEvents>
  readonly rng: Rng
  constructor(state: GameState, events: Events<GameEvents>, rng: Rng) {
    this.state = state
    this.events = events
    this.rng = rng
  }
  applyOffline(_now: number): OfflineReport { return { seconds: 0, coins: 0, readyEggs: 0 } }
  tick(_dt: number, _now: number): void {}
  incomePerSecond(): number { return 0 }
  penCapacity(): number { return 3 }
  incubatorCount(): number { return 1 }
  berriesMax(): number { return 2 }
  hatchMs(_egg: EggData): number { return 15000 }
  isReady(_slot: number, _now: number): boolean { return false }
  hatch(_slot: number, _now: number): CreatureInstance | null { return null }
  pat(_uid: string): void {}
  retire(_uid: string): void {}
  upgradeCost(_id: UpgradeId): number { return 0 }
  buyUpgrade(_id: UpgradeId): boolean { return false }
  canFund(_id: ProjectId): { ok: boolean; reason?: string } { return { ok: false } }
  fundProject(_id: ProjectId): boolean { return false }
  buyBerry(): boolean { return false }
  nextGoal(): Goal { return { text: '', progress: 0 } }
}

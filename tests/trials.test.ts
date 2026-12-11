import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { Events, type GameEvents } from '../src/core/events'
import { MOVE } from '../src/data/economy'
import { BIOMES, type EggData } from '../src/data/types'
import type { Ctx, InteractionProvider, Keeper } from '../src/game/context'
import { BIOME_LAYOUT, YARDS } from '../src/game/layout'
import { freshState } from '../src/game/state'
import type { EggSystem } from '../src/systems/eggs'
import { createTrials, recordTrial, RIVAL_MS, TRIAL_COLOUR, trialRemark, trialState } from '../src/systems/trials'

const egg = (id: string, extra: Partial<EggData> = {}): EggData => ({ id, creatureId: 'buttonback', biome: 'meadow', rarity: 'common', mutation: 'plain', ...extra } as EggData)

function setup() {
  const events = new Events<GameEvents>()
  const state = freshState(0)
  state.tutorial = -1
  const providers: InteractionProvider[] = []
  const log: { type: string; p: any }[] = []
  const emit = events.emit.bind(events)
  events.emit = (type, p) => { log.push({ type, p }); emit(type, p) }
  const fork = BIOME_LAYOUT.meadow.fork
  const player = { id: 'player', pos: new THREE.Vector3(fork.x - 2.6, 0, fork.z), carrying: null, stunned: 0 } as unknown as Keeper
  const ctx = { events, state, scene: new THREE.Scene(), player, addInteraction: (p: InteractionProvider) => { providers.push(p); return () => {} }, save() {} } as unknown as Ctx
  const nestEggs = [egg('heavy1', { quirk: 'heavy' }), egg('plain1')]
  const meshes = new Map(nestEggs.map((e) => [e.id, new THREE.Object3D()]))
  const eggs = { nests: [{ id: 'meadow', biome: 'meadow', pos: new THREE.Vector3(), eggs: nestEggs }], meshOf: (id: string) => meshes.get(id) ?? null } as unknown as EggSystem
  const sys = createTrials(ctx, eggs)
  const press = () => providers.map((p) => p(player)).find((i) => i?.label === 'Trial')
  return { events, state, log, sys, press, nestEggs, player, meshes }
}

describe('rival time trials', () => {
  it('benchmarks are beatable: above a straight-line ideal at fixed loadout, Nell < Tansy < Bram', () => {
    const mat = YARDS.player.mat
    for (const b of BIOMES) {
      const { fork, nest } = BIOME_LAYOUT[b]
      const ideal = (Math.hypot(nest.x - fork.x, nest.z - fork.z) / MOVE.run + Math.hypot(mat.x - nest.x, mat.z - nest.z) / (MOVE.run * MOVE.carryFactor)) * 1000
      const r = RIVAL_MS[b]
      expect(r.nell).toBeGreaterThan(ideal)
      expect(r.nell).toBeLessThan(r.tansy)
      expect(r.tansy).toBeLessThan(r.bram)
    }
  })

  it('times a run from the flag to the bank, with the fixed loadout on only while it runs', () => {
    const t = setup()
    const it0 = t.press()!
    expect(it0).toBeTruthy()
    it0.run()
    expect(trialState.on).toBe(true)
    expect(t.log.find((e) => e.type === 'trial:start')?.p).toEqual({ biome: 'meadow' })
    for (let i = 0; i < 100; i++) t.sys.update(0.25) // 25 s
    expect(t.press()).toBeUndefined() // no second trial while one runs
    t.events.emit('egg:bank', { who: 'player', egg: t.nestEggs[1], clean: true })
    expect(trialState.on).toBe(false)
    const end = t.log.find((e) => e.type === 'trial:end')!.p
    expect(end).toEqual({ biome: 'meadow', ms: 25000, beat: ['tansy', 'bram'], best: true })
    expect(t.state.trials.meadow).toBe(25000)
    expect(t.log.find((e) => e.type === 'rival:say')?.p.who).toBe('tansy')
  })

  it('skips quirky eggs and ignores other banks', () => {
    const t = setup()
    t.press()!.run()
    t.events.emit('egg:bank', { who: 'player', egg: t.nestEggs[0], clean: true })
    expect(trialState.on).toBe(true)
    t.events.emit('guardian:catch', { guardianId: 'motherClover', target: 'player', at: { x: 0, z: 0 } })
    expect(trialState.on).toBe(false)
    expect(t.log.some((e) => e.type === 'trial:end')).toBe(false) // caught: no result, no penalty
    expect(t.state.trials.meadow).toBeUndefined()
  })

  it('grabbing the flagged egg keeps the clock running through the grab hop', () => {
    const t = setup()
    t.press()!.run()
    const flagged = t.nestEggs[1]
    t.nestEggs.splice(1, 1) // out of the nest
    t.meshes.delete(flagged.id) // eggs.meshOf is null while the egg hops into your hands
    t.player.carrying = flagged
    t.events.emit('egg:grab', { who: 'player', egg: flagged, nestId: 'meadow', at: { x: 0, z: 0 } })
    t.sys.update(0.1)
    expect(trialState.on).toBe(true)
    t.events.emit('egg:bank', { who: 'player', egg: flagged, clean: true })
    expect(t.log.some((e) => e.type === 'trial:end')).toBe(true)
  })

  it('any egg grabbed from the trial nest becomes the one to bring home', () => {
    const t = setup()
    t.press()!.run()
    t.events.emit('egg:grab', { who: 'player', egg: t.nestEggs[0], nestId: 'meadow', at: { x: 0, z: 0 } })
    t.events.emit('egg:bank', { who: 'player', egg: t.nestEggs[0], clean: true })
    expect(t.log.some((e) => e.type === 'trial:end')).toBe(true)
  })

  it('walking off to another biome or leaving it far too long ends the run quietly', () => {
    const t = setup()
    t.press()!.run()
    t.events.emit('player:enterBiome', { biome: 'village' }) // the way home
    expect(trialState.on).toBe(true)
    t.events.emit('player:enterBiome', { biome: 'marsh' })
    expect(trialState.on).toBe(false)
    t.press()!.run()
    for (let i = 0; i < 4 * RIVAL_MS.meadow.bram / 1000; i++) t.sys.update(1)
    expect(trialState.on).toBe(false)
    expect(t.log.some((e) => e.type === 'trial:end')).toBe(false)
  })

  it('keeps the personal best and lists beaten rivals', () => {
    const s = freshState(0)
    expect(recordTrial(s, 'marsh', 40000)).toEqual({ beat: [], best: true, unlock: null })
    expect(recordTrial(s, 'marsh', 45000).best).toBe(false)
    expect(s.trials.marsh).toBe(40000)
    expect(recordTrial(s, 'marsh', 30000)).toEqual({ beat: ['tansy', 'bram'], best: true, unlock: null })
    const all = recordTrial(s, 'marsh', 20000)
    expect(all.beat).toEqual(['tansy', 'bram', 'nell'])
    expect(all.unlock).toBe(`colour:${TRIAL_COLOUR.marsh}`)
    expect(s.wardrobe.owned).toContain(all.unlock)
    expect(recordTrial(s, 'marsh', 19000).unlock).toBeNull() // once
  })

  it('remarks: fastest beaten rival talks about the route, Bram when nobody was beaten', () => {
    const none = { hid: false, chased: false, dashed: false }
    expect(trialRemark('meadow', [], none).who).toBe('bram')
    expect(trialRemark('meadow', ['tansy', 'bram', 'nell'], { ...none, hid: true }).who).toBe('nell')
    expect(trialRemark('meadow', ['bram'], { ...none, hid: true }).line).toMatch(/reeds/)
  })
})

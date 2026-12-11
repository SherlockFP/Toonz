import { describe, expect, it } from 'vitest'
import { GUARDIANS } from '../src/data/creatures'
import { angleDiff, effectiveRange, forward, inCone, napScale, noticeRate, STARTLE, startles, startleSeconds, stepNotice, turnToward, visibleGeom, yawOf } from '../src/entities/aiCore'
import * as THREE from 'three'
import { SYS as EN } from '../src/data/text.en'
import { SYS as TR } from '../src/data/text.tr'
import { dareReady, inView, rivalMayTag } from '../src/entities/rival'
import { buildKeeper, KEEPER_STYLES } from '../src/entities/keeperModel'

const O = { x: 0, z: 0 }
const nocturnal = GUARDIANS.find((g) => g.trait === 'nocturnal')!

describe('facing', () => {
  it('forward and yawOf agree', () => {
    for (const yaw of [0, 1, -2, 3]) {
      const f = forward(yaw)
      expect(angleDiff(yaw, yawOf(f.x, f.z))).toBeCloseTo(0, 6)
    }
    expect(forward(0).z).toBeCloseTo(-1)
  })
  it('angleDiff wraps and turnToward never overshoots', () => {
    expect(angleDiff(3, -3)).toBeCloseTo(2 * Math.PI - 6, 6)
    expect(turnToward(0, 1, 0.3)).toBeCloseTo(0.3)
    expect(turnToward(0, 0.1, 0.3)).toBe(0.1)
  })
})

describe('cone visibility', () => {
  it('sees ahead in range, not behind or beyond', () => {
    expect(inCone(O, 0, { x: 0, z: -5 }, 10, 90)).toBe(true)
    expect(inCone(O, 0, { x: 0, z: 5 }, 10, 90)).toBe(false)
    expect(inCone(O, 0, { x: 0, z: -11 }, 10, 90)).toBe(false)
  })
  it('respects the half angle', () => {
    expect(inCone(O, 0, { x: 4, z: -5 }, 10, 90)).toBe(true) // ~39 deg
    expect(inCone(O, 0, { x: 5, z: -3 }, 10, 90)).toBe(false) // ~59 deg
  })
  it('hidden keepers are only seen up close', () => {
    expect(visibleGeom(O, 0, { x: 0, z: -6 }, 10, 90, true)).toBe(false)
    expect(visibleGeom(O, 0, { x: 0, z: -2 }, 10, 90, true)).toBe(true)
    expect(visibleGeom(O, 0, { x: 0, z: -6 }, 10, 90, false)).toBe(true)
  })
  it('nocturnal range follows the clock', () => {
    expect(effectiveRange(nocturnal, 'night')).toBeGreaterThan(effectiveRange(nocturnal, 'day'))
  })
})

describe('notice meter', () => {
  it('fills in about noticeSeconds when walking at range edge-ish', () => {
    const rate = noticeRate(0.8, 0, false, 11, 11)
    expect(rate).toBeCloseTo(1.25)
    let n = 0
    for (let i = 0; i < 60; i++) n = stepNotice(n, 1 / 60, true, rate)
    expect(n).toBe(1)
  })
  it('Quiet Paws slows it, running and closeness speed it', () => {
    const base = noticeRate(0.8, 0, false, 8, 11)
    expect(noticeRate(0.8, 5, false, 8, 11)).toBeLessThan(base)
    expect(noticeRate(0.8, 0, true, 8, 11)).toBeGreaterThan(base)
    expect(noticeRate(0.8, 0, false, 2, 11)).toBeGreaterThan(base)
  })
  it('drains when not visible and clamps to 0..1', () => {
    expect(stepNotice(0.5, 0.5, false, 3)).toBeCloseTo(0.2)
    expect(stepNotice(0.1, 5, false, 3)).toBe(0)
    expect(stepNotice(0.9, 5, true, 3)).toBe(1)
  })
})

describe('naps', () => {
  it('nocturnal naps more by day than at night', () => {
    expect(napScale(nocturnal, 'day').every).toBeLessThan(napScale(nocturnal, 'night').every)
    expect(napScale(nocturnal, 'day').len).toBeGreaterThan(napScale(nocturnal, 'night').len)
  })
})

describe('grab startle', () => {
  it('startles an awake or napping guardian under the grab, or one already watching', () => {
    for (const st of ['patrol', 'return', 'search', 'notice', 'shoo']) expect(startles(st, false, 2, 1)).toBe(true)
    expect(startles('nap', false, 2, 1)).toBe(false) // quiet grab from a sleeper
    expect(startles('patrol', false, 6, 1)).toBe(false)
    expect(startles('notice', true, 9, 1)).toBe(true) // the double-take from across the clearing
  })
  it('never for a loose egg far from the nest, mid-chase, mid-berry or twice per grab', () => {
    expect(startles('patrol', true, 1, STARTLE.r + 1)).toBe(false)
    for (const st of ['chase', 'distracted', 'startled']) expect(startles(st, true, 1, 1)).toBe(false)
  })
  it('is shorter for slow guardians, so a close grab is never the safe one', () => {
    const slow = GUARDIANS.reduce((a, g) => (g.speed < a.speed ? g : a))
    const fast = GUARDIANS.reduce((a, g) => (g.speed > a.speed ? g : a))
    expect(startleSeconds(slow)).toBeLessThan(startleSeconds(fast))
    for (const g of GUARDIANS) expect(startleSeconds(g)).toBeGreaterThan(0.5)
  })
  it('every guardian has startle and comfort lines, every buddy biome a save line, in both languages', () => {
    for (const sys of [EN, TR]) {
      for (const g of GUARDIANS) {
        expect(sys.heist.startle[g.id].length).toBeGreaterThan(0)
        expect(sys.heist.comfort[g.id].length).toBeGreaterThan(0)
      }
      for (const lines of Object.values(sys.heist.buddy)) for (const f of lines) expect(f('Pip', 'Mother Clover')).toMatch(/Pip.*Mother Clover/)
    }
  })
})

describe('rival tagging gate', () => {
  it('needs empty hands, no grace and no stun', () => {
    expect(rivalMayTag({ carrying: null, grace: 0, stunned: 0 })).toBe(true)
    expect(rivalMayTag({ carrying: null, grace: 1, stunned: 0 })).toBe(false)
    expect(rivalMayTag({ carrying: null, grace: 0, stunned: 0.4 })).toBe(false)
    expect(rivalMayTag({ carrying: {} as never, grace: 0, stunned: 0 })).toBe(false)
  })
})

describe('dare offer gate', () => {
  const ok = { tutorial: -1, now: 500, last: -999, dist: 5, inVillage: true, rivalFree: true, playerFree: true, running: false }
  it('offers only when everything lines up', () => {
    expect(dareReady(ok)).toBe(true)
    for (const bad of [{ tutorial: 3 }, { dist: 8.5 }, { inVillage: false }, { rivalFree: false }, { playerFree: false }, { running: true }]) {
      expect(dareReady({ ...ok, ...bad })).toBe(false)
    }
  })
  it('waits 4 minutes between dares', () => {
    expect(dareReady({ ...ok, last: 300 })).toBe(false)
    expect(dareReady({ ...ok, last: 260 })).toBe(true)
  })
})

describe('tag view gate', () => {
  // the game camera: fov 50, landscape phone, offset (0, 9.5, 10.5) from a target 2 m north of the keeper at the origin
  const cam = new THREE.PerspectiveCamera(50, 844 / 390, 0.1, 200)
  cam.position.set(0, 9.5, 10.5 - 2)
  cam.lookAt(0, 0.6, -3.5)
  cam.updateMatrixWorld()
  it('lets a rival in front of the camera start a tag', () => {
    expect(inView(cam, 0, -5)).toBe(true)
    expect(inView(cam, 3, 0)).toBe(true)
  })
  it('never starts one from below the screen edge or behind the camera', () => {
    expect(inView(cam, 0, 5.5)).toBe(false)
    expect(inView(cam, 0, 20)).toBe(false)
  })
})

describe('keeper rig', () => {
  const drawn = (root: THREE.Object3D) => {
    let n = 0
    root.traverseVisible((o) => { if ((o as THREE.Mesh).isMesh) n++ })
    return n
  }
  it('draws as one skinned body plus its shadow, laurel merged in', () => {
    const rig = buildKeeper(KEEPER_STYLES.player)
    expect(drawn(rig.root)).toBe(2)
    let body: THREE.SkinnedMesh | null = null
    rig.root.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) body = o as THREE.SkinnedMesh })
    const base = body!.geometry.attributes.position.count
    rig.setRank(4)
    expect(drawn(rig.root)).toBe(2)
    expect(body!.geometry.attributes.position.count).toBeGreaterThan(base)
    rig.setRank(0)
    expect(body!.geometry.attributes.position.count).toBe(base)
    rig.emote('flop')
    for (let i = 0; i < 20; i++) rig.update(0.02, { speed: 0, running: false, carrying: false, stunned: true, hidden: false })
    expect(drawn(rig.root)).toBe(2)
    rig.dispose()
  })
})

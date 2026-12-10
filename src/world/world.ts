// World root: ground, water, structures, plants, gates, sky and ambient life. Static things merge into a handful of meshes.
import * as THREE from 'three'
import type { Ctx } from '../game/context'
import { buildGates } from './gates'
import { U, makeChunkCuller, merge, radialTexture, wmat } from './gfx'
import { buildScatter, oakGeo } from './scatter'
import { buildSky } from './sky'
import { buildStructures } from './structures'
import { buildTerrain, type Shadow } from './terrain'
import { buildWater } from './water'

export interface WorldView {
  update(dt: number): void
  /** re-check project gates (biome gates / hedge) after a project is funded */
  refreshGates(): void
}

const HALO_V = /* glsl */ `
uniform float uScale; uniform float uGlow;
attribute float aOn;
varying float vA;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = 3.6 * uScale / -mv.z;
  vA = aOn * uGlow;
}`
const HALO_F = /* glsl */ `
varying float vA;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = pow(max(0.0, 1.0 - d), 2.2) * vA;
  gl_FragColor = vec4(1.0, 0.8, 0.4, a * 0.85);
}`

export function buildWorld(ctx: Ctx): WorldView {
  const root = new THREE.Group()
  root.name = 'world'
  ctx.scene.add(root)

  const built = buildStructures()
  const gates = buildGates(ctx, built.lamps, (o) => root.add(o))

  // plaza landmark: a big old oak on the rim (merged with the static scenery)
  {
    const t = oakGeo()
    t.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(-16.8, 0, 9.5), new THREE.Quaternion(), new THREE.Vector3(1.7, 1.7, 1.7)))
    built.parts.push(t)
    built.blockers.push({ x: -16.8, z: 9.5, r: 3.4 })
  }
  const staticMesh = new THREE.Mesh(merge([...built.parts, ...gates.staticParts]), wmat({ sway: 0.07, lift: 0.24, rim: 1 }))
  staticMesh.name = 'static'
  root.add(staticMesh)
  if (built.flags.length) {
    const f = new THREE.Mesh(merge(built.flags), wmat({ sway: 0.2, side: THREE.DoubleSide, lift: 0.3 }))
    f.name = 'bunting'
    root.add(f)
  }
  root.add(built.windmill)

  const water = buildWater(U.time)
  root.add(water.mesh, ...water.pads)

  // contact shadows come from every prop (scatter) and every landmark (blockers); the ground texture bakes them in
  const shadows: Shadow[] = built.blockers.filter((b) => b.r < 6).map((b) => ({ x: b.x, z: b.z, r: b.r * 0.95 }))
  const plants = buildScatter(ctx.quality, built.blockers, shadows)
  for (const o of plants) root.add(o)
  const terrain = buildTerrain(ctx, shadows)
  root.add(terrain.mesh)
  const cull = makeChunkCuller(plants)

  // ---- lamps + halos + windows (dim by day, glowing at night)
  const lamps = built.lamps
  const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.22, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }), lamps.length)
  bulbs.frustumCulled = false
  const m4 = new THREE.Matrix4()
  lamps.forEach((l, i) => {
    m4.makeTranslation(l.x, l.y, l.z)
    bulbs.setMatrixAt(i, m4)
    bulbs.setColorAt(i, new THREE.Color('#fff3c0'))
  })
  root.add(bulbs)
  const haloG = new THREE.BufferGeometry()
  haloG.setAttribute('position', new THREE.Float32BufferAttribute(lamps.flatMap((l) => [l.x, l.y, l.z]), 3))
  const aOn = new THREE.Float32BufferAttribute(new Float32Array(lamps.length), 1)
  haloG.setAttribute('aOn', aOn)
  const haloU = { uScale: { value: 600 }, uGlow: { value: 0 } }
  const halos = new THREE.Points(haloG, new THREE.ShaderMaterial({ uniforms: haloU, vertexShader: HALO_V, fragmentShader: HALO_F, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }))
  halos.frustumCulled = false
  halos.renderOrder = 9
  root.add(halos)

  // warm light pools on the ground under every lit lamp (additive, so they glow instead of greying)
  const onLamps = lamps.filter((l) => l.on)
  const poolMat = new THREE.MeshBasicMaterial({ map: radialTexture(128, 0.05, '255,150,40'), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })
  const pools = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), poolMat, onLamps.length)
  pools.frustumCulled = false
  pools.renderOrder = 4
  onLamps.forEach((l, i) => {
    m4.compose(new THREE.Vector3(l.x, 0.03, l.z), new THREE.Quaternion(), new THREE.Vector3(7, 1, 7))
    pools.setMatrixAt(i, m4)
  })
  root.add(pools)

  const winMat = new THREE.MeshBasicMaterial({ color: '#9fd8ff' })
  const wins = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), winMat, built.windows.length)
  wins.frustumCulled = false
  const q = new THREE.Quaternion()
  built.windows.forEach((w, i) => {
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), w.ry)
    m4.compose(new THREE.Vector3(w.x, w.y, w.z), q, new THREE.Vector3(w.w, w.h, 1))
    wins.setMatrixAt(i, m4)
  })
  root.add(wins)

  const sky = buildSky(ctx, root)

  const dayGlass = new THREE.Color('#9fd8ff')
  const nightGlass = new THREE.Color('#ffc65a')
  const lampOn = new THREE.Color('#fff3c0')
  const lampNight = new THREE.Color('#ffd25a')
  const lampOff = new THREE.Color('#6b6580')
  const c = new THREE.Color()
  const size = new THREE.Vector2()
  let lastNight = -1
  let lampsDirty = true
  const blades = built.windmill.children[0]

  const paintLamps = (night: number) => {
    lamps.forEach((l, i) => {
      if (l.on) c.copy(lampOn).lerp(lampNight, night)
      else c.copy(lampOff)
      bulbs.setColorAt(i, c)
      aOn.setX(i, l.on ? 1 : 0)
    })
    bulbs.instanceColor!.needsUpdate = true
    aOn.needsUpdate = true
  }

  return {
    update(dt) {
      U.time.value = ctx.time
      ctx.camera.updateMatrixWorld()
      cull(ctx.camera)
      sky.update(dt)
      gates.update(dt)
      blades.rotation.z -= dt * 0.55
      water.setGrade(sky.night, sky.waterBright, sky.waterSky)
      terrain.setGrade(sky.wet, sky.night)

      const n = sky.night
      if (Math.abs(n - lastNight) > 0.004 || lampsDirty) {
        lastNight = n
        lampsDirty = false
        paintLamps(n)
        const glow = Math.min(1, n * 1.5)
        winMat.color.copy(dayGlass).lerp(nightGlass, glow)
        haloU.uGlow.value = Math.min(1, n * 1.3)
        poolMat.opacity = Math.min(1, n * 1.25) * 0.55
        pools.visible = poolMat.opacity > 0.01
      }
      ctx.renderer.getDrawingBufferSize(size)
      haloU.uScale.value = size.y / (2 * Math.tan((ctx.camera.fov * Math.PI) / 360))
    },
    refreshGates() {
      gates.refresh()
      lampsDirty = true
    },
  }
}

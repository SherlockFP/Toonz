// Signposts: empty-handed fast travel between the player yard and the forks of biomes entered this session.
import * as THREE from 'three'
import { BIOME_DEFS } from '../data/creatures'
import { SYS } from '../data/text'
import { BIOMES, type BiomeId } from '../data/types'
import type { Ctx } from '../game/context'
import { BIOME_GATE, BIOME_LAYOUT } from '../game/layout'
import { addOutline, toon } from '../render/toon'

const REACH = 2
const YARD_POST = { x: 2.6, z: 12 }
const HOME_AT = { x: 0, z: 18.4 } // just north of the yard mat
const wood = () => toon('#b9803f')
const plank = () => toon('#e2b36a')

function buildPost(): THREE.Group {
  const g = new THREE.Group()
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.13, 1.7, 7), wood())
  post.position.y = 0.85
  g.add(post)
  for (const [y, rot, w] of [[1.5, 0.12, 1.0], [1.15, -0.1, 0.85]] as const) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, 0.28, 0.07), plank())
    b.position.set(0.1, y, 0.1)
    b.rotation.z = rot
    g.add(b)
  }
  addOutline(g)
  return g
}

export function installSignposts(ctx: Ctx, teleport: (x: number, z: number) => void) {
  const visited = new Set<BiomeId>()
  const isOpen = (b: BiomeId) => {
    const g = BIOME_GATE[b]
    return !g || ctx.state.projects.includes(g)
  }
  ctx.events.on('player:enterBiome', ({ biome }) => { if (biome !== 'village') visited.add(biome) })

  const posts: { mesh: THREE.Group; x: number; z: number; biome: BiomeId | null }[] = []
  const place = (x: number, z: number, biome: BiomeId | null) => {
    const mesh = buildPost()
    mesh.position.set(x, 0, z)
    mesh.rotation.y = biome ? 0.5 : -0.4
    mesh.scale.setScalar(1.35)
    ctx.scene.add(mesh)
    posts.push({ mesh, x, z, biome })
  }
  place(YARD_POST.x, YARD_POST.z, null)
  for (const b of BIOMES) place(BIOME_LAYOUT[b].fork.x + 2.6, BIOME_LAYOUT[b].fork.z, b)

  const poof = (x: number, z: number) => {
    const p = new THREE.Vector3(x, 0, z)
    ctx.fx.burst('dust', p, 8)
    ctx.fx.burst('leaves', p, 6)
  }
  const go = (x: number, z: number, biome: BiomeId, toast: string) => {
    poof(ctx.player.pos.x, ctx.player.pos.z)
    teleport(x, z)
    poof(x, z)
    ctx.events.emit('player:respawn', { at: { x, z }, biome })
    ctx.events.emit('toast', { text: toast, tone: 'info' })
  }

  let last = -1
  ctx.addInteraction((p) => {
    if (p.carrying || p.stunned > 0) return null
    for (const s of posts) {
      if (s.biome && !isOpen(s.biome)) continue
      const d = Math.hypot(p.pos.x - s.x, p.pos.z - s.z)
      if (d > REACH) continue
      if (s.biome) return { label: 'Home', priority: 1, dist: d, run: () => go(HOME_AT.x, HOME_AT.z, s.biome!, SYS.homeSweet) }
      const dests = BIOMES.filter((b) => visited.has(b) && isOpen(b))
      if (!dests.length) return null
      return {
        label: 'Travel', priority: 1, dist: d,
        run: () => {
          // meadow first; each press moves to the next visited biome
          const b = dests[(dests.indexOf(BIOMES[last]) + 1) % dests.length]
          last = BIOMES.indexOf(b)
          go(BIOME_LAYOUT[b].fork.x, BIOME_LAYOUT[b].fork.z, b, BIOME_DEFS[b].name)
        },
      }
    }
    return null
  })

  return { update() { for (const s of posts) if (s.biome) s.mesh.visible = isOpen(s.biome) } }
}

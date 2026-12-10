// Shared toon look: one gradient map, cached materials per colour, cheap inverted-hull outlines, blob shadows.
import * as THREE from 'three'

let gradient: THREE.DataTexture | null = null
/** 3-step ramp; NearestFilter keeps the bands crisp. */
export function gradientMap(): THREE.DataTexture {
  if (gradient) return gradient
  const data = new Uint8Array([110, 110, 110, 255, 200, 200, 200, 255, 255, 255, 255, 255])
  gradient = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat)
  gradient.minFilter = THREE.NearestFilter
  gradient.magFilter = THREE.NearestFilter
  gradient.generateMipmaps = false
  gradient.needsUpdate = true
  return gradient
}

const matCache = new Map<string, THREE.Material>()

/** Cached toon material. `emissive` lifts dark sides so shadows stay colourful. */
export function toon(color: THREE.ColorRepresentation, opts: { emissive?: number; transparent?: boolean; opacity?: number; side?: THREE.Side } = {}): THREE.MeshToonMaterial {
  const c = new THREE.Color(color)
  const key = `t:${c.getHexString()}:${opts.emissive ?? 0.12}:${opts.opacity ?? 1}:${opts.side ?? 0}`
  let m = matCache.get(key) as THREE.MeshToonMaterial | undefined
  if (!m) {
    m = new THREE.MeshToonMaterial({
      color: c,
      gradientMap: gradientMap(),
      emissive: c.clone().multiplyScalar(opts.emissive ?? 0.12),
      transparent: opts.transparent ?? (opts.opacity !== undefined && opts.opacity < 1),
      opacity: opts.opacity ?? 1,
      side: opts.side ?? THREE.FrontSide,
    })
    matCache.set(key, m)
  }
  return m
}

/** Unlit flat colour (water highlights, UI-ish world markers). */
export function flat(color: THREE.ColorRepresentation, opacity = 1): THREE.MeshBasicMaterial {
  const c = new THREE.Color(color)
  const key = `b:${c.getHexString()}:${opacity}`
  let m = matCache.get(key) as THREE.MeshBasicMaterial | undefined
  if (!m) {
    m = new THREE.MeshBasicMaterial({ color: c, transparent: opacity < 1, opacity, depthWrite: opacity >= 1 })
    matCache.set(key, m)
  }
  return m
}

const outlineMat = new THREE.MeshBasicMaterial({ color: 0x2b1d3a, side: THREE.BackSide })

/**
 * Inverted-hull outline: a back-face clone scaled out along normals. Use on characters only (draw call cost).
 * Works on any mesh with normals; skips meshes flagged `userData.noOutline`.
 */
export function addOutline(root: THREE.Object3D, thickness = 0.04): void {
  const meshes: THREE.Mesh[] = []
  root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh && !o.userData.noOutline && !o.userData.isOutline) meshes.push(o as THREE.Mesh)
  })
  for (const m of meshes) {
    const hull = new THREE.Mesh(m.geometry, outlineMat)
    hull.userData.isOutline = true
    hull.userData.noOutline = true
    // scale relative to the mesh's own size so small parts don't balloon
    m.geometry.computeBoundingSphere()
    const r = m.geometry.boundingSphere?.radius || 1
    const s = 1 + thickness / Math.max(r, 0.05)
    hull.scale.setScalar(s)
    hull.renderOrder = -1
    m.add(hull)
  }
}

let shadowGeo: THREE.CircleGeometry | null = null
const shadowMat = new THREE.MeshBasicMaterial({ color: 0x3a2a55, transparent: true, opacity: 0.22, depthWrite: false })

/** Soft-looking round shadow decal; add to a character root, it stays on the ground (y = 0.02). */
export function blobShadow(radius: number): THREE.Mesh {
  shadowGeo ??= new THREE.CircleGeometry(1, 20)
  const m = new THREE.Mesh(shadowGeo, shadowMat)
  m.rotation.x = -Math.PI / 2
  m.scale.setScalar(radius)
  m.position.y = 0.02
  m.userData.noOutline = true
  m.renderOrder = 1
  return m
}

/** Jitter vertices a little so shapes look hand-made instead of CAD-perfect. Returns a non-indexed flat-shaded geometry. */
export function wobble(geo: THREE.BufferGeometry, amount = 0.04, seed = 1): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo
  const pos = g.attributes.position as THREE.BufferAttribute
  const v = new THREE.Vector3()
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i)
    // hash the rounded position so shared corners move together (no cracks)
    const h = Math.sin(Math.round(v.x * 97) * 12.9898 + Math.round(v.y * 97) * 78.233 + Math.round(v.z * 97) * 37.719 + seed) * 43758.5453
    const f = (h - Math.floor(h)) - 0.5
    pos.setXYZ(i, v.x + f * amount, v.y + f * amount * 0.7, v.z - f * amount)
  }
  g.computeVertexNormals()
  return g
}

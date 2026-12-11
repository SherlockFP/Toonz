// Prism mutation spectacle: numbers shared by the yard (ceremony, beams) and audio (near-only shimmer).

/** hatch ceremony for a prism egg, seconds: build-up before the crack, then the reveal (4-6 s with the slow-mo) */
export const PRISM_PRE = 3
export const PRISM_AFTER = 2
/** taps earlier than this into the ceremony are the hatch tap itself, not a skip */
export const PRISM_SKIP_AFTER = 0.3

/** reduce-motion mirror for shaders that have no ctx (set by the yard view each frame): freezes moving bands */
export const prismCalm = { on: false }

/** world xz of every prism creature in the player's yard, rewritten by the yard view each frame */
export const prismSpots: { x: number; z: number }[] = []

const SHIMMER_R = 14
/** beam shimmer loudness by distance in metres: faint, and silent beyond SHIMMER_R */
export const shimmerVolume = (d: number): number => (d >= SHIMMER_R ? 0 : 0.05 * (1 - d / SHIMMER_R) ** 2)

/** sky tint and light column strength 0..1 at ceremony time t: rises over the build-up, fades over the reveal */
export function prismGlow(t: number): number {
  if (t < PRISM_PRE) return Math.min(1, t / PRISM_PRE) ** 2
  return Math.max(0, 1 - (t - PRISM_PRE) / PRISM_AFTER)
}

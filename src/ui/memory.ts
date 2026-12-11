// Pure helpers for the memory UI (yard card, goodbye card, Migration farewell).

/** whole days a creature has lived in the yard; 0 on its first day */
export const daysWith = (bornAt: number, now = Date.now()): number => Math.max(0, Math.floor((now - bornAt) / 864e5))

/** who waves on the Migration farewell: the buddy first, then everyone else in yard order */
export const farewellCast = <C extends { uid: string }>(all: readonly C[], buddy: string | null, max = 12): C[] =>
  [...all.filter((c) => c.uid === buddy), ...all.filter((c) => c.uid !== buddy)].slice(0, max)

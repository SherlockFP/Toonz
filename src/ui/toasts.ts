// Toast pacing: a bank can raise an unlock, a pet gift, a bond line and a milestone in the same second.
// A strictly serial queue showed the last of them 9-15 s later, on top of the next moment, so a few share the screen.

/** returns push(item, ms): shows up to `max` items at once; beyond that they wait, and a long backlog drops its oldest */
export const toastQueue = <T>(show: (item: T, ms: number) => void, max = 3, backlog = 4) => {
  let live = 0
  const q: { item: T; ms: number }[] = []
  const pump = () => {
    while (live < max && q.length) {
      const { item, ms } = q.shift()!
      live++
      show(item, ms)
      setTimeout(() => { live--; pump() }, ms + 50)
    }
  }
  return (item: T, ms: number) => {
    if (q.length >= backlog) q.shift()
    q.push({ item, ms })
    pump()
  }
}

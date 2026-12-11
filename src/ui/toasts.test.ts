import { afterEach, describe, expect, it, vi } from 'vitest'
import { toastQueue } from './toasts'

describe('toastQueue', () => {
  afterEach(() => { vi.useRealTimers() })
  it('shows a burst together instead of one after another', () => {
    vi.useFakeTimers()
    const shown: string[] = []
    const push = toastQueue<string>((s) => shown.push(s))
    push('unlock', 5200); push('gift', 2900); push('bond', 2900); push('milestone', 2900)
    expect(shown).toEqual(['unlock', 'gift', 'bond'])
    vi.advanceTimersByTime(2950)
    expect(shown).toEqual(['unlock', 'gift', 'bond', 'milestone'])
  })
  it('drops the oldest waiting line when the backlog is full', () => {
    vi.useFakeTimers()
    const shown: number[] = []
    const push = toastQueue<number>((n) => shown.push(n), 1, 2)
    for (let i = 0; i < 5; i++) push(i, 1000)
    expect(shown).toEqual([0])
    vi.advanceTimersByTime(3200)
    expect(shown).toEqual([0, 3, 4])
  })
})

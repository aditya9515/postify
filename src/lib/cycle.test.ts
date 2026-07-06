import { describe, expect, it } from 'vitest'
import { getCycleEndDate, isCycleEndingSoon, resolveNextStreak } from '@/lib/cycle'

describe('cycle utilities', () => {
  it('calculates fixed cadence end dates', () => {
    const start = new Date('2026-06-01T00:00:00.000Z')

    expect(getCycleEndDate('2_days', start).toISOString()).toBe('2026-06-03T00:00:00.000Z')
    expect(getCycleEndDate('5_days', start).toISOString()).toBe('2026-06-06T00:00:00.000Z')
    expect(getCycleEndDate('weekly', start).toISOString()).toBe('2026-06-08T00:00:00.000Z')
    expect(getCycleEndDate('monthly', start).toISOString()).toBe('2026-07-01T00:00:00.000Z')
  })

  it('rejects invalid custom cycle dates', () => {
    const start = new Date('2026-06-01T00:00:00.000Z')

    expect(() => getCycleEndDate('custom', start)).toThrow('Custom cycle end date')
    expect(() => getCycleEndDate('custom', start, new Date('2026-05-31T00:00:00.000Z'))).toThrow(
      'Custom cycle end date',
    )
  })

  it('detects cycles ending within twenty four hours', () => {
    const now = new Date('2026-06-01T00:00:00.000Z')

    expect(isCycleEndingSoon('2026-06-01T12:00:00.000Z', now)).toBe(true)
    expect(isCycleEndingSoon('2026-06-03T00:00:00.000Z', now)).toBe(false)
  })

  it('increments and resets streaks based on review window', () => {
    expect(resolveNextStreak(2, 4, '2026-06-01T00:00:00.000Z', '2026-06-02T00:00:00.000Z')).toEqual({
      currentStreak: 3,
      longestStreak: 4,
    })

    expect(resolveNextStreak(2, 4, '2026-06-01T00:00:00.000Z', '2026-06-06T00:00:00.000Z')).toEqual({
      currentStreak: 0,
      longestStreak: 4,
    })
  })
})

import type { CycleCadence } from '@/types/postify'

const dayMs = 24 * 60 * 60 * 1000

export function getCycleEndDate(cadence: CycleCadence, startAt: Date, customEndAt?: Date) {
  if (cadence === 'custom') {
    if (!customEndAt || customEndAt <= startAt) {
      throw new Error('Custom cycle end date must be after the start date.')
    }

    return customEndAt
  }

  const daysByCadence: Record<Exclude<CycleCadence, 'custom'>, number> = {
    '2_days': 2,
    '5_days': 5,
    weekly: 7,
    monthly: 30,
  }

  return new Date(startAt.getTime() + daysByCadence[cadence] * dayMs)
}

export function formatCycleLabel(cadence: CycleCadence) {
  const labels: Record<CycleCadence, string> = {
    '2_days': '2 days',
    '5_days': '5 days',
    weekly: 'Weekly',
    monthly: 'Monthly',
    custom: 'Custom',
  }

  return labels[cadence]
}

export function isCycleEndingSoon(endAt: string, now = new Date()) {
  const remainingMs = new Date(endAt).getTime() - now.getTime()
  return remainingMs > 0 && remainingMs <= dayMs
}

export function resolveNextStreak(
  currentStreak: number,
  longestStreak: number,
  cycleEndAt: string,
  publishedAt?: string,
  reviewWindowDays = 3,
) {
  if (!publishedAt) {
    return { currentStreak: 0, longestStreak }
  }

  const reviewDeadline = new Date(cycleEndAt).getTime() + reviewWindowDays * dayMs
  const wasOnTime = new Date(publishedAt).getTime() <= reviewDeadline
  const nextCurrent = wasOnTime ? currentStreak + 1 : 0

  return {
    currentStreak: nextCurrent,
    longestStreak: Math.max(longestStreak, nextCurrent),
  }
}

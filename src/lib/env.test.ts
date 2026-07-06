import { describe, expect, it } from 'vitest'
import { shouldEnableDemoMode } from '@/lib/env'

describe('environment helpers', () => {
  it('allows demo mode in local development', () => {
    expect(shouldEnableDemoMode(true)).toBe(true)
  })

  it('keeps demo mode disabled in production by default', () => {
    expect(shouldEnableDemoMode(false)).toBe(false)
  })

  it('allows explicitly opted-in demo builds', () => {
    expect(shouldEnableDemoMode(false, 'true')).toBe(true)
    expect(shouldEnableDemoMode(false, true)).toBe(true)
  })
})

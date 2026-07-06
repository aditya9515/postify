import { describe, expect, it } from 'vitest'
import { demoWorkItems } from '@/data/demo-data'
import { buildCodexAutomationPrompt, canPublishInstagram, generateDraftVariants, getSelectedPublishTargets } from '@/lib/postify'

describe('postify helpers', () => {
  it('builds a Codex bridge prompt with webhook and signing details', () => {
    const prompt = buildCodexAutomationPrompt('https://example.com/webhook', 'secret hint')

    expect(prompt).toContain('https://example.com/webhook')
    expect(prompt).toContain('secret hint')
    expect(prompt).toContain('HMAC-SHA256')
    expect(prompt).toContain('x-postify-signature')
    expect(prompt).toContain('project-agnostic and location-agnostic')
    expect(prompt).toContain('Do not assume the current workspace is the only project')
    expect(prompt).toContain('Find all the recent major works performed, projects, repo, app, company, research, or product')
    expect(prompt).toContain('Do not create, read, or write automation memory files')
    expect(prompt).toContain('Do not POST an empty workItems array')
    expect(prompt).toContain('Return the exact raw JSON body only')
    expect(prompt).toContain('Do not scan unrelated personal folders')
    expect(prompt).toContain('Do not write LinkedIn/social media post copy')
    expect(prompt).toContain('"evidence"')
    expect(prompt).toContain('"impact"')
    expect(prompt).toContain('"workItems"')
    expect(prompt).toContain('Return 1-8 major evidence-backed workItems')
    expect(prompt).toContain('deploy logs')
    expect(prompt).toContain('research')
    expect(prompt).toContain('Do not invent metrics')
    expect(prompt).toContain('outbound HTTPS POST or signing is blocked')
    expect(prompt).toContain('Return valid JSON only')
    expect(prompt).not.toContain('Time period:')
    expect(prompt).not.toContain('last-run timestamp')
    expect(prompt).not.toContain('multiple recent Codex workspaces contain finished work')
  })

  it('generates platform-specific draft variants from selected work', () => {
    const variants = generateDraftVariants(demoWorkItems.slice(0, 1))

    expect(variants).toHaveLength(3)
    expect(getSelectedPublishTargets(variants)).toEqual([])
    expect(variants.every((variant) => !variant.selected)).toBe(true)
    expect(variants.some((variant) => variant.tone === 'story')).toBe(true)
    expect(variants.every((variant) => variant.platform === 'linkedin')).toBe(true)
  })

  it('generates one cycle-level draft set in cycle mode', () => {
    const variants = generateDraftVariants(demoWorkItems.slice(0, 2), 'cycle')

    expect(variants).toHaveLength(3)
    expect(variants.every((variant) => variant.sourceWorkItemIds?.length === 2)).toBe(true)
    expect(variants.every((variant) => !variant.selected)).toBe(true)
    expect(variants.map((variant) => variant.tone)).toEqual(['concise', 'story', 'technical'])
  })

  it('requires media for Instagram publishing', () => {
    expect(canPublishInstagram({ id: '1', platform: 'instagram', tone: 'caption', body: 'hello', hashtags: [], selected: true })).toBe(
      false,
    )
    expect(
      canPublishInstagram({
        id: '2',
        platform: 'instagram',
        tone: 'caption',
        body: 'hello',
        hashtags: [],
        imageAssetId: 'asset',
        selected: true,
      }),
    ).toBe(true)
  })
})

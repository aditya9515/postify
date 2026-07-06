import { describe, expect, it } from 'vitest'
import {
  codexPayloadSchema,
  fallbackDraftSet,
  scoreWorkItem,
  validateDraftSetOutput,
  workItemDocumentId,
  type DraftWorkItem,
} from '../../functions/src/work-pipeline'

const now = new Date('2026-06-05T00:00:00.000Z')

const workItem: DraftWorkItem = {
  id: 'work-1',
  source: 'codex',
  title: 'Implemented production draft generation',
  summary: 'Added backend Gemini draft generation with strict validation and manual approval.',
  impact: 'Makes LinkedIn drafting safer and keeps API keys out of the browser.',
  evidence: ['Firebase callable deployed', 'Zod validation added'],
  evidenceLinks: ['https://example.com/pr/1'],
  tags: ['firebase', 'linkedin'],
}

describe('work pipeline helpers', () => {
  it('scores recent evidenced work above stale low-proof work', () => {
    const strong = scoreWorkItem(
      {
        source: 'codex',
        title: workItem.title,
        summary: workItem.summary,
        impact: workItem.impact,
        evidence: workItem.evidence,
        evidenceLinks: workItem.evidenceLinks,
        completedAt: '2026-06-04T12:00:00.000Z',
      },
      now,
    )
    const weak = scoreWorkItem(
      {
        source: 'manual',
        title: 'Misc update',
        summary: 'Worked on repo.',
        impact: '',
        evidence: [],
        completedAt: '2025-12-01T00:00:00.000Z',
      },
      now,
    )

    expect(strong.score).toBeGreaterThan(weak.score)
    expect(strong.scoreBreakdown.evidence).toBeGreaterThan(weak.scoreBreakdown.evidence)
    expect(weak.scoreBreakdown.novelty).toBeLessThan(strong.scoreBreakdown.novelty)
  })

  it('uses stable deterministic document ids for GitHub external ids', () => {
    const externalId = 'github:postify/app:pr:42'

    expect(workItemDocumentId(externalId)).toBe(workItemDocumentId(externalId))
    expect(workItemDocumentId(externalId)).not.toBe(workItemDocumentId('github:postify/app:issue:42'))
  })

  it('accepts old and new Codex webhook payload shapes', () => {
    const oldPayload = codexPayloadSchema.parse({
      cycleId: null,
      title: 'Implemented editor image uploads',
      summary: 'Added image attach and preview support for LinkedIn drafts.',
      highlights: ['Image upload control added'],
      evidenceLinks: ['https://example.com/thread'],
      completedAt: '2026-06-05T00:00:00.000Z',
      sourceThreadUrl: null,
    })
    const newPayload = codexPayloadSchema.parse({
      title: 'Implemented scoring',
      summary: 'Added deterministic scoring and score breakdowns.',
      impact: 'Makes ranking stable and testable.',
      tags: ['scoring', 'firebase'],
      confidence: 0.86,
      sourceThreadUrl: 'https://chatgpt.com/codex/example',
    })

    expect(oldPayload.highlights).toEqual(['Image upload control added'])
    expect(oldPayload.cycleId).toBeUndefined()
    expect(oldPayload.sourceThreadUrl).toBeUndefined()
    expect(newPayload.impact).toBe('Makes ranking stable and testable.')
    expect(newPayload.evidenceLinks).toEqual([])
  })

  it('accepts multi-item Codex webhook payloads for full-cycle imports', () => {
    const payload = codexPayloadSchema.parse({
      cycleId: 'cycle-123',
      completedAt: '2026-06-05T00:00:00.000Z',
      sourceThreadUrl: 'https://chatgpt.com/codex/example',
      workItems: [
        {
          title: 'Implemented GitHub sync',
          summary: 'Added idempotent GitHub sync for commits, PRs, and closed issues.',
          impact: 'Makes repository proof available before drafting.',
          evidence: ['syncGithubNow callable', 'Firestore external IDs'],
          evidenceLinks: ['https://example.com/pr/github-sync'],
          tags: ['github', 'firebase'],
        },
        {
          title: 'Researched Gemini model choice',
          summary: 'Compared low-cost Gemini draft generation options and selected Flash-Lite first.',
          impact: 'Keeps draft generation cost-effective for all users.',
          evidence: ['Model docs reviewed', 'Fallback model configured'],
          tags: ['gemini', 'research'],
          confidence: 0.9,
        },
      ],
    })

    expect(payload.workItems).toHaveLength(2)
    expect(payload.workItems?.[0].evidenceLinks).toEqual(['https://example.com/pr/github-sync'])
    expect(payload.sourceThreadUrl).toContain('chatgpt.com')
  })

  it('validates and safety-checks Gemini draft output', () => {
    const result = validateDraftSetOutput(
      {
        mode: 'cycle',
        variants: [
          {
            platform: 'linkedin',
            tone: 'concise',
            body:
              'I shipped a safer Postify drafting flow with backend Gemini generation, strict output validation, and manual approval before publishing. This avoids unsupported automation claims like 10x growth.',
            hashtags: ['#BuildInPublic', 'BuildInPublic', 'Firebase'],
            sourceWorkItemIds: ['work-1'],
          },
        ],
      },
      { mode: 'cycle', workItems: [workItem] },
    )

    expect(result.variants[0].hashtags).toEqual(['BuildInPublic', 'Firebase'])
    expect(result.variants[0].safetyNotes.some((note) => note.includes('unsupported multiplier'))).toBe(true)
    expect(result.variants[0].selected).toBe(false)
  })

  it('rejects unsafe draft output and provides deterministic fallbacks', () => {
    expect(() =>
      validateDraftSetOutput(
        {
          mode: 'cycle',
          variants: [
            {
              platform: 'linkedin',
              tone: 'technical',
              body:
                'I shipped a backend update and here is the access token: secret=abc123. This should never appear in a public LinkedIn post.',
              hashtags: ['Security'],
              sourceWorkItemIds: ['work-1'],
            },
          ],
        },
        { mode: 'cycle', workItems: [workItem] },
      ),
    ).toThrow('secret-like')

    const fallback = fallbackDraftSet('per_highlight', [workItem])
    expect(fallback.variants).toHaveLength(3)
    expect(fallback.variants.every((variant) => variant.platform === 'linkedin')).toBe(true)
    expect(fallback.variants.every((variant) => !variant.selected)).toBe(true)
  })
})

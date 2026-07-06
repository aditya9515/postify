import { createHash } from 'node:crypto'
import { z } from 'zod'

export const draftModeSchema = z.enum(['cycle', 'per_highlight'])
export const draftToneSchema = z.enum(['concise', 'story', 'technical'])

const optionalString = z.preprocess((value) => (value === null ? undefined : value), z.string().optional())
const optionalUrl = z.preprocess((value) => (value === null || value === '' ? undefined : value), z.string().url().optional())

export const codexWorkItemSchema = z.object({
  title: z.string().min(1),
  summary: z.string().min(1),
  impact: optionalString,
  highlights: z.array(z.string()).default([]),
  evidenceLinks: z.array(z.string()).default([]),
  evidence: z.array(z.string()).optional(),
  tags: z.array(z.string()).default([]),
  confidence: z.number().min(0).max(1).optional(),
  completedAt: optionalString,
  externalId: optionalString,
  sourceUrl: optionalUrl,
  sourceThreadUrl: optionalUrl,
})
export const codexPayloadSchema = z
  .object({
    uid: optionalString,
    cycleId: optionalString,
    title: optionalString,
    summary: optionalString,
    impact: optionalString,
    highlights: z.array(z.string()).default([]),
    evidenceLinks: z.array(z.string()).default([]),
    evidence: z.array(z.string()).optional(),
    tags: z.array(z.string()).default([]),
    confidence: z.number().min(0).max(1).optional(),
    completedAt: optionalString,
    externalId: optionalString,
    sourceUrl: optionalUrl,
    sourceThreadUrl: optionalUrl,
    workItems: z.array(codexWorkItemSchema).min(1).max(12).optional(),
  })
  .superRefine((value, context) => {
    if (value.workItems?.length) {
      return
    }

    if (!value.title) {
      context.addIssue({
        code: 'custom',
        path: ['title'],
        message: 'Single-item Codex payloads require title.',
      })
    }

    if (!value.summary) {
      context.addIssue({
        code: 'custom',
        path: ['summary'],
        message: 'Single-item Codex payloads require summary.',
      })
    }
  })

export type CodexPayload = z.infer<typeof codexPayloadSchema>
export type CodexWorkItemPayload = z.infer<typeof codexWorkItemSchema>

export type DraftMode = z.infer<typeof draftModeSchema>
export type DraftTone = z.infer<typeof draftToneSchema>
export type WorkSource = 'codex' | 'github' | 'manual'

export interface ScoreBreakdown {
  impact: number
  evidence: number
  recency: number
  novelty: number
  source: number
}

export interface WorkItemInput {
  id?: string
  source?: WorkSource | string
  title?: string
  summary?: string
  impact?: string
  evidence?: unknown
  evidenceLinks?: unknown
  tags?: unknown
  completedAt?: unknown
  createdAt?: unknown
  sourceUrl?: string | null
  sourceThreadUrl?: string | null
  externalId?: string | null
}

export interface ScoredWorkItem {
  score: number
  scoreBreakdown: ScoreBreakdown
  suggestionReason: string
}

export interface DraftWorkItem {
  id: string
  source?: WorkSource | string
  title: string
  summary: string
  impact?: string
  evidence?: string[]
  evidenceLinks?: string[]
  tags?: string[]
}

export interface ValidatedDraftVariant {
  id: string
  workItemId?: string
  sourceWorkItemIds: string[]
  platform: 'linkedin'
  tone: DraftTone
  body: string
  hashtags: string[]
  safetyNotes: string[]
  selected: boolean
}

export interface ValidatedDraftSet {
  mode: DraftMode
  variants: ValidatedDraftVariant[]
  safetyNotes: string[]
}

function asStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0) : []
}

function boundedScore(value: number) {
  return Math.max(0, Math.min(100, Math.round(value)))
}

function parseDate(value: unknown) {
  if (!value) return undefined
  if (typeof value === 'string') {
    const date = new Date(value)
    return Number.isNaN(date.getTime()) ? undefined : date
  }
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value
  if (typeof value === 'object' && value && 'toDate' in value && typeof value.toDate === 'function') {
    const date = value.toDate()
    return date instanceof Date && !Number.isNaN(date.getTime()) ? date : undefined
  }
  if (typeof value === 'object' && value && 'seconds' in value && typeof value.seconds === 'number') {
    return new Date(value.seconds * 1000)
  }
  return undefined
}

function scoreImpact(item: WorkItemInput) {
  const text = `${item.impact || ''} ${item.summary || ''} ${item.title || ''}`.trim()
  let score = text.length >= 180 ? 94 : text.length >= 100 ? 86 : text.length >= 50 ? 72 : text.length >= 20 ? 58 : 40

  if (/\b(shipped|fixed|implemented|launched|reduced|improved|added|deployed|published|connected|automated)\b/i.test(text)) {
    score += 6
  }

  return boundedScore(score)
}

function scoreEvidence(item: WorkItemInput) {
  const evidence = [...asStringArray(item.evidence), ...asStringArray(item.evidenceLinks)]
  let score = evidence.length >= 3 ? 94 : evidence.length === 2 ? 86 : evidence.length === 1 ? 68 : 30

  if (item.sourceUrl || item.sourceThreadUrl) {
    score += 6
  }

  return boundedScore(score)
}

function scoreRecency(item: WorkItemInput, now: Date) {
  const date = parseDate(item.completedAt) || parseDate(item.createdAt)
  if (!date) return 60

  const days = (now.getTime() - date.getTime()) / (24 * 60 * 60 * 1000)
  if (days <= 2) return 96
  if (days <= 7) return 86
  if (days <= 30) return 72
  if (days <= 90) return 54
  return 38
}

function scoreNovelty(item: WorkItemInput) {
  const text = `${item.title || ''} ${item.summary || ''}`.toLowerCase()
  let score = 82

  if (/\b(misc|minor|small update|worked on repo|general cleanup|various fixes)\b/.test(text)) {
    score -= 30
  }

  if (/\b(flow|pipeline|integration|automation|approval|webhook|oauth|firebase|linkedin|github|codex|scoring|draft)\b/.test(text)) {
    score += 8
  }

  return boundedScore(score)
}

function scoreSource(source: WorkItemInput['source']) {
  if (source === 'codex') return 85
  if (source === 'github') return 82
  return 65
}

function suggestionReason(scoreBreakdown: ScoreBreakdown) {
  const entries = Object.entries(scoreBreakdown).sort(([, a], [, b]) => b - a)
  const [best] = entries
  const low = entries.find(([, value]) => value < 60)

  if (low) {
    return `Strong ${best[0]} signal, but ${low[0]} support is weaker.`
  }

  return `Strong ${best[0]} signal with enough recency and proof to draft from.`
}

export function scoreWorkItem(item: WorkItemInput, now = new Date()): ScoredWorkItem {
  const scoreBreakdown = {
    impact: scoreImpact(item),
    evidence: scoreEvidence(item),
    recency: scoreRecency(item, now),
    novelty: scoreNovelty(item),
    source: scoreSource(item.source),
  }
  const score = boundedScore(
    scoreBreakdown.impact * 0.35 +
      scoreBreakdown.evidence * 0.25 +
      scoreBreakdown.recency * 0.2 +
      scoreBreakdown.novelty * 0.1 +
      scoreBreakdown.source * 0.1,
  )

  return {
    score,
    scoreBreakdown,
    suggestionReason: suggestionReason(scoreBreakdown),
  }
}

export function stableHash(value: string, length = 32) {
  return createHash('sha256').update(value).digest('hex').slice(0, length)
}

export function workItemDocumentId(externalId: string) {
  return `work_${stableHash(externalId)}`
}

function cleanHashtag(value: string) {
  return value.replace(/^#/, '').replace(/[^A-Za-z0-9]/g, '').trim()
}

function uniqueHashtags(values: string[]) {
  const seen = new Set<string>()
  const next: string[] = []

  for (const value of values) {
    const clean = cleanHashtag(value)
    const key = clean.toLowerCase()

    if (!clean || seen.has(key)) {
      continue
    }

    seen.add(key)
    next.push(clean)
  }

  return next.slice(0, 8)
}

const hashtagSchema = z
  .string()
  .transform(cleanHashtag)
  .refine((value) => /^[A-Za-z0-9]+$/.test(value), 'Hashtags must be alphanumeric.')

const rawDraftVariantSchema = z.object({
  platform: z.literal('linkedin'),
  tone: draftToneSchema,
  body: z.string().min(80).max(2800),
  hashtags: z.array(hashtagSchema).max(8).default([]),
  sourceWorkItemIds: z.array(z.string()).min(1),
  safetyNotes: z.array(z.string()).default([]),
})

const rawDraftSetSchema = z.object({
  mode: draftModeSchema,
  variants: z.array(rawDraftVariantSchema).min(1),
})

function normalizeText(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim()
}

function bodyCopiesSummary(body: string, workItems: DraftWorkItem[]) {
  const cleanBody = normalizeText(body)

  return workItems.some((item) => {
    const summary = normalizeText(item.summary)
    return summary.length >= 80 && cleanBody.includes(summary)
  })
}

function evidenceText(workItems: DraftWorkItem[]) {
  return normalizeText(
    workItems
      .flatMap((item) => [item.title, item.summary, item.impact || '', ...(item.evidence || []), ...(item.evidenceLinks || [])])
      .join(' '),
  )
}

function safetyNotesFor(body: string, workItems: DraftWorkItem[]) {
  const notes: string[] = []
  const evidence = evidenceText(workItems)

  if (/\b\d+\s*x\b/i.test(body) && !/\b\d+\s*x\b/i.test(evidence)) {
    notes.push('Review unsupported multiplier claim before publishing.')
  }

  if (/\b\d{3,}\s+users?\b/i.test(body) && !/\b\d{3,}\s+users?\b/i.test(evidence)) {
    notes.push('Review unsupported user-count claim before publishing.')
  }

  if (/\bproduction-ready\b/i.test(body) && !/\bproduction-ready\b/i.test(evidence)) {
    notes.push('Review unsupported production-readiness claim before publishing.')
  }

  if (/\bwe\b/i.test(body)) {
    notes.push('Review voice: default Postify drafts should use first-person singular unless the user prefers team voice.')
  }

  if (bodyCopiesSummary(body, workItems)) {
    notes.push('Draft closely repeats source summary; consider rewriting before publishing.')
  }

  return notes
}

function assertNoPrivateContent(body: string) {
  if (/(api[_ -]?key|secret|access[_ -]?token|refresh[_ -]?token|password)\s*[:=]/i.test(body)) {
    throw new Error('Draft contains secret-like text.')
  }

  if (/https?:\/\/(localhost|127\.0\.0\.1|10\.|192\.168\.|172\.(1[6-9]|2\d|3[0-1])\.)/i.test(body)) {
    throw new Error('Draft contains a private URL.')
  }
}

export function validateDraftSetOutput(input: unknown, options: { mode: DraftMode; workItems: DraftWorkItem[] }): ValidatedDraftSet {
  const parsed = rawDraftSetSchema.parse(input)
  const allowedIds = new Set(options.workItems.map((item) => item.id))
  const workItemsById = new Map(options.workItems.map((item) => [item.id, item]))
  const safetyNotes = new Set<string>()

  if (parsed.mode !== options.mode) {
    throw new Error('Generated draft mode did not match the request.')
  }

  const variants = parsed.variants.map((variant) => {
    const sourceWorkItemIds = variant.sourceWorkItemIds.filter((id) => allowedIds.has(id))

    if (sourceWorkItemIds.length === 0) {
      throw new Error('Generated draft references unknown work items.')
    }

    const body = variant.body.trim()
    assertNoPrivateContent(body)

    const sourceItems = sourceWorkItemIds.map((id) => workItemsById.get(id)).filter((item): item is DraftWorkItem => Boolean(item))
    const notes = [...variant.safetyNotes, ...safetyNotesFor(body, sourceItems)]
    notes.forEach((note) => safetyNotes.add(note))

    return {
      id: `draft_${variant.tone}_${stableHash(`${options.mode}:${sourceWorkItemIds.join(':')}:${body}`, 12)}`,
      workItemId: sourceWorkItemIds.length === 1 ? sourceWorkItemIds[0] : undefined,
      sourceWorkItemIds,
      platform: 'linkedin' as const,
      tone: variant.tone,
      body,
      hashtags: uniqueHashtags(variant.hashtags),
      safetyNotes: [...new Set(notes)],
      selected: false,
    }
  })

  return {
    mode: parsed.mode,
    variants,
    safetyNotes: [...safetyNotes],
  }
}

function tagsFor(workItems: DraftWorkItem[]) {
  return uniqueHashtags(['BuildInPublic', 'SoftwareEngineering', ...workItems.flatMap((item) => item.tags || [])])
}

function cycleBody(workItems: DraftWorkItem[], tone: DraftTone) {
  const titles = workItems.map((item) => item.title).join('; ')
  const impacts = workItems.map((item) => item.impact || item.summary).join(' ')

  if (tone === 'story') {
    return `This cycle, I turned a few finished pieces of work into a clearer product milestone: ${titles}. The useful part was connecting the implementation details back to why they matter for people reviewing and publishing updates. ${impacts}`
  }

  if (tone === 'technical') {
    return `Technical cycle update: I shipped ${titles}. The work is supported by concrete implementation proof and keeps the publishing flow reviewable before anything goes live. Impact: ${impacts}`
  }

  return `This cycle I shipped ${titles}. The strongest outcome is that the work is now easier to review, explain, and turn into approved LinkedIn updates without inventing metrics or skipping manual approval. ${impacts}`
}

function highlightBody(item: DraftWorkItem, tone: DraftTone) {
  if (tone === 'story') {
    return `A useful milestone from this cycle: ${item.title}. I started with the implementation details, pulled out the public-facing signal, and ended with a clearer update. Why it matters: ${item.impact || item.summary}`
  }

  if (tone === 'technical') {
    return `Shipped: ${item.title}\n\nWhat changed: ${item.summary}\n\nWhy it matters: ${item.impact || item.summary}\n\nI kept the workflow reviewable before anything is published.`
  }

  return `I shipped ${item.title}. ${item.summary} The biggest win: ${item.impact || item.summary}. This is ready to review as a LinkedIn update before publishing.`
}

export function fallbackDraftSet(mode: DraftMode, workItems: DraftWorkItem[]): ValidatedDraftSet {
  const tones: DraftTone[] = ['concise', 'story', 'technical']
  const variants =
    mode === 'cycle'
      ? tones.map((tone) => ({
          platform: 'linkedin' as const,
          tone,
          body: cycleBody(workItems, tone),
          hashtags: tagsFor(workItems),
          sourceWorkItemIds: workItems.map((item) => item.id),
          safetyNotes: [] as string[],
        }))
      : workItems.flatMap((item) =>
          tones.map((tone) => ({
            platform: 'linkedin' as const,
            tone,
            body: highlightBody(item, tone),
            hashtags: tagsFor([item]),
            sourceWorkItemIds: [item.id],
            safetyNotes: [] as string[],
          })),
        )

  return validateDraftSetOutput({ mode, variants }, { mode, workItems })
}

export function buildDraftPrompt(workItems: DraftWorkItem[], mode: DraftMode, tonePreference?: string) {
  return [
    'You are generating LinkedIn post drafts for a software/project builder.',
    '',
    `Mode: ${mode}`,
    mode === 'cycle'
      ? 'Create one coherent cycle-level LinkedIn post with exactly three variants.'
      : 'Create exactly three variants per selected highlight.',
    tonePreference ? `User tone preference: ${tonePreference}` : 'Default voice: first-person singular, natural, direct.',
    '',
    'Return strict JSON only with this shape:',
    '{"mode":"cycle|per_highlight","variants":[{"platform":"linkedin","tone":"concise|story|technical","body":"...","hashtags":["AI"],"sourceWorkItemIds":["..."],"safetyNotes":[]}]}',
    '',
    'Constraints:',
    '- Do not invent metrics, user counts, production usage, or business outcomes.',
    '- Do not claim production-ready unless the provided evidence says so.',
    '- Do not include secrets, tokens, local URLs, private URLs, or code credentials.',
    '- Keep each body natural, human, and between 80 and 2800 characters.',
    '- Use alphanumeric hashtags only, max 8.',
    '- Use platform "linkedin" only.',
    '- Each variant must include sourceWorkItemIds from the input.',
    '',
    `Selected work items: ${JSON.stringify(workItems)}`,
  ].join('\n')
}

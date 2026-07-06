import { initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { FieldValue, Timestamp, getFirestore } from 'firebase-admin/firestore'
import { getStorage } from 'firebase-admin/storage'
import { logger } from 'firebase-functions'
import { setGlobalOptions } from 'firebase-functions/v2'
import { HttpsError, onCall, onRequest, type CallableRequest } from 'firebase-functions/v2/https'
import { onSchedule } from 'firebase-functions/v2/scheduler'
import { GoogleAuth } from 'google-auth-library'
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto'
import { z } from 'zod'
import {
  buildDraftPrompt,
  codexPayloadSchema,
  draftModeSchema,
  fallbackDraftSet,
  scoreWorkItem,
  stableHash,
  validateDraftSetOutput,
  workItemDocumentId,
  type DraftMode,
  type DraftWorkItem,
  type CodexPayload,
  type CodexWorkItemPayload,
  type WorkItemInput,
} from './work-pipeline.js'

initializeApp()

const region = 'us-central1'
const projectId = process.env.GCLOUD_PROJECT || process.env.GOOGLE_CLOUD_PROJECT || 'postify-498112'
const appBaseUrl = (process.env.APP_BASE_URL || 'https://postify.adityakosuru.online').replace(/\/$/, '')
const db = getFirestore()
const storage = getStorage()
const supportedLinkedInImageTypes = new Set(['image/jpeg', 'image/png', 'image/gif'])

setGlobalOptions({ region, maxInstances: 10 })

const cycleCadenceSchema = z.enum(['2_days', '5_days', 'weekly', 'monthly', 'custom'])
const createCycleSchema = z.object({
  cadence: cycleCadenceSchema,
  customEndAt: z.preprocess((value) => (value === null ? undefined : value), z.string().datetime().optional()),
  timezone: z.string().min(1).max(100).optional(),
})

const generateSuggestionsSchema = z.object({
  cycleId: z.string().optional(),
})

const scoreWorkItemsSchema = z.object({
  cycleId: z.string().optional(),
  workItemIds: z.array(z.string()).optional(),
})

const generateDraftsSchema = z.object({
  workItemIds: z.array(z.string()).min(1),
  mode: draftModeSchema.default('cycle'),
  tonePreference: z.string().max(240).optional(),
})

const syncGithubSchema = z.object({
  cycleId: z.string().optional(),
})

const publishSchema = z.object({
  draftSetId: z.string(),
  variantIds: z.array(z.string()).min(1),
  acceptedTerms: z.literal(true),
})

const retryPublishSchema = z.object({
  jobId: z.string(),
})

const disconnectProviderSchema = z.object({
  provider: z.enum(['linkedin', 'instagram', 'github', 'codex']),
})

const oauthProviders = {
  linkedin: {
    authorizationUrl: 'https://www.linkedin.com/oauth/v2/authorization',
    tokenUrl: 'https://www.linkedin.com/oauth/v2/accessToken',
    scope: 'openid profile w_member_social',
    clientIdEnv: 'LINKEDIN_CLIENT_ID',
    clientSecretEnv: 'LINKEDIN_CLIENT_SECRET',
    callbackName: 'linkedinOAuthCallback',
  },
  instagram: {
    authorizationUrl: 'https://www.facebook.com/v20.0/dialog/oauth',
    tokenUrl: 'https://graph.facebook.com/v20.0/oauth/access_token',
    scope: 'instagram_basic instagram_content_publish pages_show_list pages_read_engagement',
    clientIdEnv: 'META_CLIENT_ID',
    clientSecretEnv: 'META_CLIENT_SECRET',
    callbackName: 'instagramOAuthCallback',
  },
  github: {
    authorizationUrl: 'https://github.com/login/oauth/authorize',
    tokenUrl: 'https://github.com/login/oauth/access_token',
    scope: 'read:user repo',
    clientIdEnv: 'GITHUB_CLIENT_ID',
    clientSecretEnv: 'GITHUB_CLIENT_SECRET',
    callbackName: 'githubOAuthCallback',
  },
} as const

type OAuthProvider = keyof typeof oauthProviders

interface PublishVariant {
  id: string
  platform: 'linkedin' | 'instagram'
  workItemId?: string
  sourceWorkItemIds?: string[]
  body: string
  imagePath?: string
  imageUrl?: string
  imageContentType?: string
  imageAltText?: string
  hashtags?: string[]
}

function requireAuth(request: CallableRequest) {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Sign in before calling this function.')
  }

  return request.auth.uid
}

function compact<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => compact(item)).filter((item) => item !== undefined) as T
  }

  if (value && typeof value === 'object' && !(value instanceof Date) && !(value instanceof Timestamp)) {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([, item]) => item !== undefined)
        .map(([key, item]) => [key, compact(item)]),
    ) as T
  }

  return value
}

function audit(uid: string, action: string, metadata: Record<string, unknown> = {}) {
  return db.collection('auditLogs').add({
    uid,
    action,
    metadata: compact(metadata),
    createdAt: FieldValue.serverTimestamp(),
  })
}

async function saveUserStage(uid: string, stage: string, metadata: Record<string, unknown> = {}) {
  const cleanMetadata = compact(metadata)
  const batch = db.batch()

  batch.set(
    db.doc(`users/${uid}/workspace/state`),
    {
      currentStage: stage,
      ...cleanMetadata,
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true },
  )
  batch.set(db.collection(`users/${uid}/stageEvents`).doc(), {
    stage,
    metadata: cleanMetadata,
    createdAt: FieldValue.serverTimestamp(),
  })

  await batch.commit()
}

async function queueCycleEmail(uid: string, to: unknown, subject: string, text: string) {
  if (typeof to !== 'string' || !to.includes('@')) {
    logger.warn('Skipping cycle warning email because user email is missing', { uid })
    return false
  }

  await db.collection('mail').add({
    to,
    message: {
      subject,
      text,
      html: `<p>${text}</p>`,
    },
    createdAt: FieldValue.serverTimestamp(),
  })

  return true
}

function addDays(date: Date, days: number) {
  return new Date(date.getTime() + days * 24 * 60 * 60 * 1000)
}

function cycleEnd(cadence: z.infer<typeof cycleCadenceSchema>, customEndAt?: string) {
  const start = new Date()

  if (cadence === 'custom') {
    if (!customEndAt) {
      throw new HttpsError('invalid-argument', 'Custom cycles require customEndAt.')
    }

    const customEnd = new Date(customEndAt)
    if (Number.isNaN(customEnd.getTime()) || customEnd <= start) {
      throw new HttpsError('invalid-argument', 'Custom cycle end must be a valid future date.')
    }

    return { start, end: customEnd }
  }

  const days = cadence === '2_days' ? 2 : cadence === '5_days' ? 5 : cadence === 'weekly' ? 7 : 30
  return { start, end: addDays(start, days) }
}

function encryptionKey() {
  const configured = process.env.TOKEN_ENCRYPTION_KEY || 'postify-local-development-token-key'
  const base64 = Buffer.from(configured, 'base64')

  if (base64.length === 32) {
    return base64
  }

  return createHash('sha256').update(configured).digest()
}

function encrypt(value: string) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv)
  const ciphertext = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return Buffer.concat([iv, tag, ciphertext]).toString('base64')
}

function decrypt(value: string) {
  const buffer = Buffer.from(value, 'base64')
  const iv = buffer.subarray(0, 12)
  const tag = buffer.subarray(12, 28)
  const ciphertext = buffer.subarray(28)
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), iv)
  decipher.setAuthTag(tag)
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8')
}

function callbackUrl(provider: OAuthProvider) {
  return `${appBaseUrl}/oauth/${provider}/callback`
}

function codexWebhookUrl(bridgeId: string) {
  const url = new URL('/codex/intake', appBaseUrl)
  url.searchParams.set('bridgeId', bridgeId)
  return url.toString()
}

async function startOAuth(provider: OAuthProvider, uid: string, res: { redirect: (url: string) => void }) {
  const config = oauthProviders[provider]
  const clientId = process.env[config.clientIdEnv]

  if (!clientId) {
    throw new HttpsError('failed-precondition', `${config.clientIdEnv} is not configured.`)
  }

  const state = randomBytes(24).toString('hex')
  await db.collection('oauthStates').doc(state).set({
    provider,
    uid,
    createdAt: FieldValue.serverTimestamp(),
    expiresAt: Timestamp.fromDate(addDays(new Date(), 1)),
  })

  const url = new URL(config.authorizationUrl)
  url.searchParams.set('client_id', clientId)
  url.searchParams.set('redirect_uri', callbackUrl(provider))
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('scope', config.scope)
  url.searchParams.set('state', state)
  res.redirect(url.toString())
}

async function finishOAuth(provider: OAuthProvider, query: Record<string, unknown>) {
  const code = String(query.code || '')
  const state = String(query.state || '')

  if (!code || !state) {
    throw new HttpsError('invalid-argument', 'OAuth callback requires code and state.')
  }

  const stateRef = db.collection('oauthStates').doc(state)
  const stateSnap = await stateRef.get()

  if (!stateSnap.exists || stateSnap.get('provider') !== provider) {
    throw new HttpsError('permission-denied', 'Invalid OAuth state.')
  }

  const config = oauthProviders[provider]
  const uid = String(stateSnap.get('uid'))
  const clientId = process.env[config.clientIdEnv]
  const clientSecret = process.env[config.clientSecretEnv]

  if (!clientId || !clientSecret) {
    throw new HttpsError('failed-precondition', 'OAuth credentials are not configured.')
  }

  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    redirect_uri: callbackUrl(provider),
    client_id: clientId,
    client_secret: clientSecret,
  })

  const tokenResponse = await fetch(config.tokenUrl, {
    method: 'POST',
    headers: provider === 'github' ? { Accept: 'application/json' } : { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  })

  if (!tokenResponse.ok) {
    throw new HttpsError('internal', `Token exchange failed for ${provider}.`)
  }

  const token = (await tokenResponse.json()) as {
    access_token?: string
    refresh_token?: string
    expires_in?: number
    scope?: string
  }

  if (!token.access_token) {
    throw new HttpsError('internal', `No access token returned for ${provider}.`)
  }

  const providerSecrets: Record<string, unknown> = {}
  let accountName = `${provider} account`

  if (provider === 'linkedin') {
    const profileResponse = await fetch('https://api.linkedin.com/v2/userinfo', {
      headers: { Authorization: `Bearer ${token.access_token}` },
    })

    if (profileResponse.ok) {
      const profile = (await profileResponse.json()) as { sub?: string; name?: string; email?: string }

      if (profile.sub) {
        providerSecrets.memberUrn = `urn:li:person:${profile.sub}`
      }

      accountName = profile.name || profile.email || 'LinkedIn profile'
    }
  }

  if (provider === 'github') {
    const profileResponse = await fetch('https://api.github.com/user', {
      headers: {
        Authorization: `Bearer ${token.access_token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
      },
    })

    if (profileResponse.ok) {
      const profile = (await profileResponse.json()) as { login?: string; name?: string }
      accountName = profile.login || profile.name || 'GitHub account'
    }
  }

  await db.doc(`userSecrets/${uid}/providers/${provider}`).set({
    accessToken: encrypt(token.access_token),
    refreshToken: token.refresh_token ? encrypt(token.refresh_token) : null,
    expiresAt: token.expires_in ? Timestamp.fromDate(new Date(Date.now() + token.expires_in * 1000)) : null,
    scope: token.scope || config.scope,
    ...providerSecrets,
    updatedAt: FieldValue.serverTimestamp(),
  })

  await db.doc(`users/${uid}/connections/${provider}`).set(
    {
      provider,
      label: provider,
      status: 'connected',
      accountName,
      lastSyncAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true },
  )

  await stateRef.delete()
  await audit(uid, 'connect', { provider })

  return uid
}

async function readAccessToken(uid: string, provider: OAuthProvider) {
  const snap = await db.doc(`userSecrets/${uid}/providers/${provider}`).get()
  const encrypted = snap.get('accessToken') as string | undefined
  return encrypted ? decrypt(encrypted) : undefined
}

async function callGeminiJson(prompt: string, model: string): Promise<unknown> {
  const location = process.env.GEMINI_LOCATION || process.env.VERTEX_LOCATION || region

  const auth = new GoogleAuth({ scopes: ['https://www.googleapis.com/auth/cloud-platform'] })
  const client = await auth.getClient()
  const accessTokenResponse = await client.getAccessToken()
  const accessToken = typeof accessTokenResponse === 'string' ? accessTokenResponse : accessTokenResponse?.token

  if (!accessToken) {
    throw new Error('Vertex AI access token was not available.')
  }

  const endpoint = `https://${location}-aiplatform.googleapis.com/v1/projects/${projectId}/locations/${location}/publishers/google/models/${model}:generateContent`
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: {
        responseMimeType: 'application/json',
        temperature: 0.55,
        maxOutputTokens: 4096,
      },
    }),
  })

  if (!response.ok) {
    const bodyPreview = await response.text()
    throw new Error(`Gemini request failed with ${response.status}: ${bodyPreview.slice(0, 300)}`)
  }

  const json = (await response.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>
  }
  const text = json.candidates?.[0]?.content?.parts?.map((part) => part.text || '').join('') || ''
  return JSON.parse(text)
}

async function generateGeminiDraftSet(workItems: DraftWorkItem[], mode: DraftMode, tonePreference?: string) {
  const prompt = buildDraftPrompt(workItems, mode, tonePreference)
  const primaryModel = process.env.GEMINI_PRIMARY_MODEL || 'gemini-2.5-flash-lite'
  const fallbackModel = process.env.GEMINI_FALLBACK_MODEL || 'gemini-2.5-flash'
  const deterministicFallback = fallbackDraftSet(mode, workItems)

  for (const model of [primaryModel, fallbackModel]) {
    try {
      const generated = await callGeminiJson(prompt, model)
      return {
        draftSet: validateDraftSetOutput(generated, { mode, workItems }),
        model,
        usedFallback: false,
      }
    } catch (error) {
      logger.warn('Gemini draft generation failed for model, trying fallback path', {
        model,
        message: error instanceof Error ? error.message : String(error),
      })
    }
  }

  return {
    draftSet: deterministicFallback,
    model: 'deterministic-fallback',
    usedFallback: true,
  }
}

export const createCycle = onCall(async (request) => {
  const uid = requireAuth(request)
  const input = createCycleSchema.parse(request.data)
  const timezone = input.timezone || request.auth?.token.firebase?.sign_in_provider || 'user-default'
  let createdCycle: { id: string; start: Date; end: Date } | undefined

  await db.runTransaction(async (transaction) => {
    const stateRef = db.doc(`users/${uid}/workspace/state`)
    const stateSnap = await transaction.get(stateRef)
    const activeCycleId = stateSnap.get('activeCycleId') as string | undefined

    if (activeCycleId) {
      const activeCycleSnap = await transaction.get(db.doc(`users/${uid}/cycles/${activeCycleId}`))
      const activeStatus = activeCycleSnap.get('status')

      if (activeCycleSnap.exists && (activeStatus === 'active' || activeStatus === 'ending_soon')) {
        throw new HttpsError('failed-precondition', 'Finish the active cycle before creating another one.')
      }
    }

    const existingCycles = await transaction.get(db.collection(`users/${uid}/cycles`))
    const existingActiveCycle = existingCycles.docs.find((cycleSnap) => {
      const status = cycleSnap.get('status')
      return status === 'active' || status === 'ending_soon'
    })

    if (existingActiveCycle) {
      throw new HttpsError('failed-precondition', 'Finish the active cycle before creating another one.')
    }

    const { start, end } = cycleEnd(input.cadence, input.customEndAt)
    const ref = db.collection(`users/${uid}/cycles`).doc()
    const stageMetadata = {
      activeCycleId: ref.id,
      cadence: input.cadence,
      cycleStartAt: start.toISOString(),
      cycleEndAt: end.toISOString(),
      timezone,
    }

    transaction.set(ref, {
      cadence: input.cadence,
      startAt: Timestamp.fromDate(start),
      endAt: Timestamp.fromDate(end),
      status: 'active',
      timezone,
      createdAt: FieldValue.serverTimestamp(),
    })
    transaction.set(
      stateRef,
      {
        currentStage: 'cycle_created',
        ...stageMetadata,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    )
    transaction.set(db.collection(`users/${uid}/stageEvents`).doc(), {
      stage: 'cycle_created',
      metadata: compact(stageMetadata),
      createdAt: FieldValue.serverTimestamp(),
    })

    createdCycle = { id: ref.id, start, end }
  })

  if (!createdCycle) {
    throw new HttpsError('internal', 'Could not create cycle.')
  }

  await audit(uid, 'cycle.create', { cycleId: createdCycle.id, cadence: input.cadence, timezone })

  return { cycleId: createdCycle.id, startAt: createdCycle.start.toISOString(), endAt: createdCycle.end.toISOString() }
})

async function loadWorkItemSnapshots(uid: string, input: z.infer<typeof scoreWorkItemsSchema>) {
  if (input.workItemIds?.length) {
    const snapshots = await Promise.all(input.workItemIds.map((workItemId) => db.doc(`users/${uid}/workItems/${workItemId}`).get()))
    return snapshots.filter((snapshot) => snapshot.exists)
  }

  let query: FirebaseFirestore.Query = db.collection(`users/${uid}/workItems`)

  if (input.cycleId) {
    query = query.where('cycleId', '==', input.cycleId)
  }

  const snapshot = await query.get()
  return snapshot.docs
}

async function scoreWorkItemsForUser(uid: string, input: z.infer<typeof scoreWorkItemsSchema>) {
  const snapshots = await loadWorkItemSnapshots(uid, input)
  const batch = db.batch()
  const suggestions = snapshots.map((docSnap) => {
    const data = docSnap.data() || {}
    const scored = scoreWorkItem({ id: docSnap.id, ...data } as WorkItemInput)

    batch.set(
      docSnap.ref,
      {
        score: scored.score,
        scoreBreakdown: scored.scoreBreakdown,
        suggestionReason: scored.suggestionReason,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    )

    return {
      id: docSnap.id,
      score: scored.score,
      reason: scored.suggestionReason,
      scoreBreakdown: scored.scoreBreakdown,
    }
  })

  if (suggestions.length) {
    await batch.commit()
  }

  await saveUserStage(uid, 'suggestions_ready', {
    cycleId: input.cycleId || null,
    suggestedWorkItemIds: suggestions.map((suggestion) => suggestion.id),
  })

  return { suggestions }
}

export const scoreWorkItems = onCall(async (request) => {
  const uid = requireAuth(request)
  const input = scoreWorkItemsSchema.parse(request.data)
  const result = await scoreWorkItemsForUser(uid, input)
  await audit(uid, 'workItems.score', {
    cycleId: input.cycleId,
    workItemIds: input.workItemIds || null,
    count: result.suggestions.length,
  })

  return result
})

export const generateSuggestions = onCall(async (request) => {
  const uid = requireAuth(request)
  const input = generateSuggestionsSchema.parse(request.data)
  const result = await scoreWorkItemsForUser(uid, input)
  await audit(uid, 'suggestions.generate', { cycleId: input.cycleId, count: result.suggestions.length })

  return result
})

export const generateDrafts = onCall(async (request) => {
  const uid = requireAuth(request)
  const input = generateDraftsSchema.parse(request.data)
  const workSnaps = await Promise.all(input.workItemIds.map((workItemId) => db.doc(`users/${uid}/workItems/${workItemId}`).get()))
  const workItems = workSnaps
    .filter((snap) => snap.exists)
    .map((snap) => {
      const data = snap.data() as Record<string, unknown>
      return {
        id: snap.id,
        source: typeof data.source === 'string' ? data.source : 'manual',
        title: typeof data.title === 'string' ? data.title : 'Untitled work',
        summary: typeof data.summary === 'string' ? data.summary : '',
        impact: typeof data.impact === 'string' ? data.impact : undefined,
        evidence: Array.isArray(data.evidence) ? data.evidence.filter((item): item is string => typeof item === 'string') : [],
        evidenceLinks: Array.isArray(data.evidenceLinks) ? data.evidenceLinks.filter((item): item is string => typeof item === 'string') : [],
        tags: Array.isArray(data.tags) ? data.tags.filter((item): item is string => typeof item === 'string') : [],
      }
    }) satisfies DraftWorkItem[]

  if (workItems.length === 0) {
    throw new HttpsError('invalid-argument', 'Select at least one valid highlight before generating drafts.')
  }

  const generated = await generateGeminiDraftSet(workItems, input.mode, input.tonePreference)
  const variants = generated.draftSet.variants
  const ref = db.collection(`users/${uid}/draftSets`).doc()

  await ref.set({
    workItemIds: input.workItemIds,
    mode: input.mode,
    variants,
    model: generated.model,
    safetyNotes: generated.draftSet.safetyNotes,
    usedFallback: generated.usedFallback,
    createdAt: FieldValue.serverTimestamp(),
  })
  await saveUserStage(uid, 'drafts_ready', {
    draftSetId: ref.id,
    selectedWorkItemIds: input.workItemIds,
  })
  await audit(uid, 'drafts.generate', {
    draftSetId: ref.id,
    workItemIds: input.workItemIds,
    mode: input.mode,
    model: generated.model,
    usedFallback: generated.usedFallback,
  })

  return { draftSetId: ref.id, mode: input.mode, variants, model: generated.model, safetyNotes: generated.draftSet.safetyNotes }
})

export const publishSelectedDrafts = onCall(async (request) => {
  const uid = requireAuth(request)
  const input = publishSchema.parse(request.data)
  const draftSnap = await db.doc(`users/${uid}/draftSets/${input.draftSetId}`).get()

  if (!draftSnap.exists) {
    throw new HttpsError('not-found', 'Draft set not found.')
  }

  const variants = (draftSnap.get('variants') || []) as PublishVariant[]
  const selected = variants.filter((variant) => input.variantIds.includes(variant.id) && variant.platform === 'linkedin')

  if (selected.length === 0) {
    throw new HttpsError('invalid-argument', 'Choose at least one LinkedIn draft to publish.')
  }

  const workItemIds = (draftSnap.get('workItemIds') || []) as string[]
  const workItemSnaps = await Promise.all(workItemIds.map((workItemId) => db.doc(`users/${uid}/workItems/${workItemId}`).get()))
  const workTitles = new Map(workItemSnaps.filter((snap) => snap.exists).map((snap) => [snap.id, snap.get('title') || 'Selected work']))
  const jobs = []

  for (const variant of selected) {
    const jobRef = db.collection(`users/${uid}/publishJobs`).doc()
    let status = 'published'
    let publishedUrl: string | undefined
    let error: string | undefined
    const workItemId = variant.workItemId || workItemIds.find((id) => variant.id.startsWith(id))
    const sourceWorkItemIds = variant.sourceWorkItemIds?.length ? variant.sourceWorkItemIds : workItemId ? [workItemId] : []
    const workTitle =
      sourceWorkItemIds.length > 1
        ? `${sourceWorkItemIds.length} selected highlights`
        : sourceWorkItemIds[0]
          ? String(workTitles.get(sourceWorkItemIds[0]) || 'Selected work')
          : 'Selected work'

    try {
      publishedUrl = await publishLinkedIn(uid, variant)
    } catch (cause) {
      status = cause instanceof HttpsError && cause.code === 'failed-precondition' ? 'needs_reauth' : 'failed'
      error = cause instanceof Error ? cause.message : 'Publish failed.'
    }

    const job = {
      id: jobRef.id,
      target: variant.platform,
      draftVariantId: variant.id,
      workTitle,
      status,
      publishedUrl,
      error,
      createdAt: FieldValue.serverTimestamp(),
    }
    const savedJob = compact(job)
    await jobRef.set(savedJob)
    jobs.push({ ...savedJob, createdAt: new Date().toISOString() })
  }

  const publishedJobs = jobs.filter((job) => job.status === 'published')
  const stateSnap = await db.doc(`users/${uid}/workspace/state`).get()
  const activeCycleId = stateSnap.get('activeCycleId') as string | null | undefined

  if (publishedJobs.length && activeCycleId) {
    await db.doc(`users/${uid}/cycles/${activeCycleId}`).set(
      {
        status: 'published',
        completedAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    )
  }

  await saveUserStage(uid, 'published', {
    activeCycleId: publishedJobs.length ? null : activeCycleId || null,
    publishedCycleId: publishedJobs.length ? activeCycleId || null : null,
    draftSetId: input.draftSetId,
    publishJobIds: jobs.map((job) => job.id),
  })
  await audit(uid, 'publish.create', { draftSetId: input.draftSetId, count: jobs.length })
  return { jobs }
})

export const retryPublishJob = onCall(async (request) => {
  const uid = requireAuth(request)
  const input = retryPublishSchema.parse(request.data)
  await db.doc(`users/${uid}/publishJobs/${input.jobId}`).set(
    {
      status: 'queued',
      error: null,
      retriedAt: FieldValue.serverTimestamp(),
    },
    { merge: true },
  )
  await audit(uid, 'publish.retry', { jobId: input.jobId })
  return { ok: true }
})

export const createCodexBridge = onCall(async (request) => {
  const uid = requireAuth(request)
  const bridgeId = randomBytes(16).toString('hex')
  const bridgeSecret = randomBytes(32).toString('base64')
  const secretRef = db.doc(`userSecrets/${uid}/providers/codex`)
  const previousSecretSnap = await secretRef.get()
  const previousBridgeId = previousSecretSnap.get('bridgeId') as string | undefined
  const batch = db.batch()

  if (previousBridgeId) {
    batch.delete(db.doc(`codexBridges/${previousBridgeId}`))
  }

  batch.set(db.doc(`codexBridges/${bridgeId}`), {
    uid,
    secret: encrypt(bridgeSecret),
    status: 'active',
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  })
  batch.set(secretRef, {
    provider: 'codex',
    bridgeId,
    updatedAt: FieldValue.serverTimestamp(),
  })
  batch.set(
    db.doc(`users/${uid}/connections/codex`),
    {
      provider: 'codex',
      label: 'Codex bridge',
      status: 'connected',
      accountName: 'Codex automation bridge',
      bridgeId,
      lastSyncAt: null,
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true },
  )

  await batch.commit()
  await saveUserStage(uid, 'connections_ready', {
    provider: 'codex',
    bridgeId,
  })
  await audit(uid, 'codex.bridge.create', { bridgeId })

  return {
    bridgeId,
    webhookUrl: codexWebhookUrl(bridgeId),
    secret: bridgeSecret,
    signatureHeader: 'x-postify-signature',
  }
})

export const disconnectProvider = onCall(async (request) => {
  const uid = requireAuth(request)
  const input = disconnectProviderSchema.parse(request.data)
  const secretRef = db.doc(`userSecrets/${uid}/providers/${input.provider}`)
  const secretSnap = await secretRef.get()
  const bridgeId = input.provider === 'codex' ? (secretSnap.get('bridgeId') as string | undefined) : undefined

  if (bridgeId) {
    await db.doc(`codexBridges/${bridgeId}`).delete()
  }

  await secretRef.delete()
  await db.doc(`users/${uid}/connections/${input.provider}`).set(
    {
      status: 'not_connected',
      accountName: null,
      lastSyncAt: null,
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true },
  )
  await audit(uid, 'disconnect', { provider: input.provider })
  return { ok: true }
})

export const deleteAccount = onCall(async (request) => {
  const uid = requireAuth(request)
  const bridgeSnaps = await db.collection('codexBridges').where('uid', '==', uid).get()
  let storageDeleted = true

  await Promise.all([
    ...bridgeSnaps.docs.map((snap) => snap.ref.delete()),
    db.recursiveDelete(db.doc(`users/${uid}`)),
    db.recursiveDelete(db.doc(`userSecrets/${uid}`)),
    storage.bucket().deleteFiles({ prefix: `users/${uid}/` }).catch((error) => {
      storageDeleted = false
      logger.warn('Could not delete all user storage files during account deletion', { uid, error })
    }),
  ])

  await audit(uid, 'account.delete', {
    bridgeCount: bridgeSnaps.size,
    storageDeleted,
  })

  try {
    await getAuth().deleteUser(uid)
  } catch (error) {
    if ((error as { code?: string }).code !== 'auth/user-not-found') {
      throw error
    }
  }

  logger.info('Deleted Postify account', { uid, bridgeCount: bridgeSnaps.size, storageDeleted })
  return { ok: true }
})

async function readDraftImage(variant: PublishVariant) {
  if (variant.imagePath) {
    const file = storage.bucket().file(variant.imagePath)
    const [buffer] = await file.download()
    const [metadata] = await file.getMetadata()

    return {
      buffer,
      contentType: variant.imageContentType || metadata.contentType || 'image/jpeg',
    }
  }

  if (variant.imageUrl) {
    const response = await fetch(variant.imageUrl)

    if (!response.ok) {
      throw new HttpsError('internal', 'Could not read the draft image.')
    }

    return {
      buffer: Buffer.from(await response.arrayBuffer()),
      contentType: variant.imageContentType || response.headers.get('content-type') || 'image/jpeg',
    }
  }

  return null
}

async function uploadLinkedInImage(token: string, owner: string, variant: PublishVariant) {
  const image = await readDraftImage(variant)

  if (!image) {
    return undefined
  }

  if (!supportedLinkedInImageTypes.has(image.contentType)) {
    throw new HttpsError('invalid-argument', 'LinkedIn image posts require a JPG, PNG, or GIF image.')
  }

  const initializeResponse = await fetch('https://api.linkedin.com/rest/images?action=initializeUpload', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'LinkedIn-Version': '202604',
      'X-Restli-Protocol-Version': '2.0.0',
    },
    body: JSON.stringify({
      initializeUploadRequest: {
        owner,
      },
    }),
  })

  if (!initializeResponse.ok) {
    const responseText = await initializeResponse.text()
    logger.warn('LinkedIn image initialize failed', {
      status: initializeResponse.status,
      bodyPreview: responseText.slice(0, 500),
    })

    if (initializeResponse.status === 401 || initializeResponse.status === 403) {
      throw new HttpsError('failed-precondition', 'LinkedIn needs reconnecting or approved image posting permissions.')
    }

    throw new HttpsError('internal', 'LinkedIn image upload could not be initialized.')
  }

  const initialize = (await initializeResponse.json()) as {
    value?: {
      uploadUrl?: string
      image?: string
    }
  }
  const uploadUrl = initialize.value?.uploadUrl
  const imageUrn = initialize.value?.image

  if (!uploadUrl || !imageUrn) {
    throw new HttpsError('internal', 'LinkedIn image upload did not return an upload URL.')
  }

  const uploadResponse = await fetch(uploadUrl, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': image.contentType,
    },
    body: image.buffer,
  })

  if (!uploadResponse.ok) {
    const responseText = await uploadResponse.text()
    logger.warn('LinkedIn image upload failed', {
      status: uploadResponse.status,
      bodyPreview: responseText.slice(0, 500),
    })

    throw new HttpsError('internal', 'LinkedIn image upload failed.')
  }

  logger.info('LinkedIn image uploaded', { imageUrn })
  return imageUrn
}

async function publishLinkedIn(uid: string, variant: PublishVariant) {
  const token = await readAccessToken(uid, 'linkedin')

  if (!token) {
    throw new HttpsError('failed-precondition', 'LinkedIn needs reconnecting.')
  }

  const secretSnap = await db.doc(`userSecrets/${uid}/providers/linkedin`).get()
  const memberUrn = secretSnap.get('memberUrn') || `urn:li:person:${uid}`
  const imageUrn = await uploadLinkedInImage(token, memberUrn, variant)
  const body: Record<string, unknown> = {
    author: memberUrn,
    commentary: variant.body,
    visibility: 'PUBLIC',
    distribution: { feedDistribution: 'MAIN_FEED' },
    lifecycleState: 'PUBLISHED',
    isReshareDisabledByAuthor: false,
  }

  if (imageUrn) {
    body.content = {
      media: {
        id: imageUrn,
        altText: variant.imageAltText || 'Postify draft image',
      },
    }
  }

  const response = await fetch('https://api.linkedin.com/rest/posts', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'LinkedIn-Version': '202604',
      'X-Restli-Protocol-Version': '2.0.0',
    },
    body: JSON.stringify(body),
  })

  if (!response.ok) {
    const responseText = await response.text()
    logger.warn('LinkedIn publish failed', {
      status: response.status,
      bodyPreview: responseText.slice(0, 500),
    })

    if (response.status === 401 || response.status === 403) {
      throw new HttpsError('failed-precondition', 'LinkedIn needs reconnecting or approved posting permissions.')
    }

    throw new HttpsError('internal', 'LinkedIn publish failed.')
  }

  const postId = response.headers.get('x-restli-id')
  logger.info('LinkedIn publish accepted', { postId: postId || null })

  return postId ? `https://www.linkedin.com/feed/update/${postId}` : 'https://www.linkedin.com/feed/'
}

async function getCodexBridge(bridgeId: string) {
  if (!bridgeId) {
    return null
  }

  const bridgeSnap = await db.doc(`codexBridges/${bridgeId}`).get()

  if (!bridgeSnap.exists || bridgeSnap.get('status') !== 'active') {
    return null
  }

  const uid = bridgeSnap.get('uid') as string | undefined
  const encryptedSecret = bridgeSnap.get('secret') as string | undefined

  if (!uid || !encryptedSecret) {
    return null
  }

  return {
    bridgeId,
    uid,
    secret: decrypt(encryptedSecret),
  }
}

function codexWorkItemsFromPayload(payload: CodexPayload): CodexWorkItemPayload[] {
  if (payload.workItems?.length) {
    return payload.workItems.map((item) => ({
      ...item,
      completedAt: item.completedAt || payload.completedAt,
      sourceThreadUrl: item.sourceThreadUrl || payload.sourceThreadUrl,
    }))
  }

  return [
    {
      title: payload.title || 'Codex finished work',
      summary: payload.summary || 'Codex imported a finished-work summary.',
      impact: payload.impact,
      highlights: payload.highlights,
      evidenceLinks: payload.evidenceLinks,
      evidence: payload.evidence,
      tags: payload.tags,
      confidence: payload.confidence,
      completedAt: payload.completedAt,
      externalId: payload.externalId,
      sourceUrl: payload.sourceUrl,
      sourceThreadUrl: payload.sourceThreadUrl,
    },
  ]
}

export const linkedinOAuthStart = onRequest(async (req, res) => {
  try {
    await startOAuth('linkedin', String(req.query.uid || ''), res)
  } catch (error) {
    logger.error(error)
    res.status(400).send(error instanceof Error ? error.message : 'OAuth start failed')
  }
})

export const instagramOAuthStart = onRequest(async (req, res) => {
  try {
    await startOAuth('instagram', String(req.query.uid || ''), res)
  } catch (error) {
    logger.error(error)
    res.status(400).send(error instanceof Error ? error.message : 'OAuth start failed')
  }
})

export const githubOAuthStart = onRequest(async (req, res) => {
  try {
    await startOAuth('github', String(req.query.uid || ''), res)
  } catch (error) {
    logger.error(error)
    res.status(400).send(error instanceof Error ? error.message : 'OAuth start failed')
  }
})

export const linkedinOAuthCallback = onRequest(async (req, res) => {
  try {
    await finishOAuth('linkedin', req.query)
    res.redirect(`${appBaseUrl}/app/connections?connected=linkedin`)
  } catch (error) {
    logger.error(error)
    res.redirect(`${appBaseUrl}/app/connections?error=linkedin`)
  }
})

export const instagramOAuthCallback = onRequest(async (req, res) => {
  try {
    await finishOAuth('instagram', req.query)
    res.redirect(`${appBaseUrl}/app/connections?connected=instagram`)
  } catch (error) {
    logger.error(error)
    res.redirect(`${appBaseUrl}/app/connections?error=instagram`)
  }
})

export const githubOAuthCallback = onRequest(async (req, res) => {
  try {
    await finishOAuth('github', req.query)
    res.redirect(`${appBaseUrl}/app/connections?connected=github`)
  } catch (error) {
    logger.error(error)
    res.redirect(`${appBaseUrl}/app/connections?error=github`)
  }
})

export const codexIntakeWebhook = onRequest(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.status(204).send('')
    return
  }

  if (req.method !== 'POST') {
    res.status(405).send('Method not allowed')
    return
  }

  const rawBody = Buffer.isBuffer(req.rawBody) ? req.rawBody : Buffer.from(JSON.stringify(req.body || {}))
  const signature = String(req.header('x-postify-signature') || '')
  const bridge = await getCodexBridge(String(req.query.bridgeId || ''))
  let verifiedUid = bridge?.uid

  if (bridge) {
    if (!verifyHmac(rawBody, signature, bridge.secret)) {
      res.status(401).send('Invalid signature')
      return
    }
  } else {
    const secret = process.env.CODEX_WEBHOOK_SECRET || ''

    if (!verifyHmac(rawBody, signature, secret)) {
      res.status(401).send('Invalid signature')
      return
    }
  }

  try {
    const payload = codexPayloadSchema.parse(req.body)
    verifiedUid = verifiedUid || payload.uid

    if (!verifiedUid) {
      res.status(400).send('Webhook needs a bridgeId or uid.')
      return
    }

    const importedWorkItems = codexWorkItemsFromPayload(payload).map((item, index) => {
      const completedAt = item.completedAt && !Number.isNaN(new Date(item.completedAt).getTime()) ? item.completedAt : new Date().toISOString()
      const evidence = item.evidence?.length ? item.evidence : item.highlights.length ? item.highlights : ['Codex summary']
      const evidenceLinks = item.evidenceLinks
      const impact = item.impact || item.highlights[0] || item.summary
      const externalId =
        item.externalId ||
        `codex:${bridge?.bridgeId || verifiedUid}:${payload.cycleId || 'no-cycle'}:${stableHash(
          `${item.title}:${completedAt}:${item.sourceThreadUrl || item.sourceUrl || ''}:${index}`,
          16,
        )}`
      const ref = db.doc(`users/${verifiedUid}/workItems/${workItemDocumentId(externalId)}`)
      const tags = [...new Set(['codex', 'automation', ...item.tags])].slice(0, 8)
      const scored = scoreWorkItem({
        source: 'codex',
        title: item.title,
        summary: item.summary,
        impact,
        evidence,
        evidenceLinks,
        tags,
        completedAt,
        sourceUrl: item.sourceUrl || item.sourceThreadUrl || null,
        sourceThreadUrl: item.sourceThreadUrl || null,
        externalId,
      })

      return {
        ref,
        id: ref.id,
        data: {
          source: 'codex',
          title: item.title,
          summary: item.summary,
          impact,
          evidence,
          evidenceLinks,
          tags,
          score: scored.score,
          scoreBreakdown: scored.scoreBreakdown,
          suggestionReason: scored.suggestionReason,
          cycleId: payload.cycleId || null,
          externalId,
          sourceUrl: item.sourceUrl || item.sourceThreadUrl || null,
          sourceThreadUrl: item.sourceThreadUrl || null,
          confidence: item.confidence ?? null,
          completedAt,
          selected: scored.score >= 75,
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        },
      }
    })

    const batch = db.batch()
    importedWorkItems.forEach((item) => batch.set(item.ref, item.data, { merge: true }))
    await batch.commit()

    if (bridge) {
      await db.doc(`codexBridges/${bridge.bridgeId}`).set({ lastUsedAt: FieldValue.serverTimestamp() }, { merge: true })
      await db.doc(`users/${verifiedUid}/connections/codex`).set(
        {
          status: 'connected',
          lastSyncAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true },
      )
    }

    await saveUserStage(verifiedUid, 'highlights_ready', {
      latestWorkItemId: importedWorkItems[0]?.id || null,
      importedWorkItemIds: importedWorkItems.map((item) => item.id),
      cycleId: payload.cycleId || null,
      source: 'codex',
      bridgeId: bridge?.bridgeId || null,
    })
    await audit(verifiedUid, 'codex.webhook', {
      workItemIds: importedWorkItems.map((item) => item.id),
      cycleId: payload.cycleId || null,
      bridgeId: bridge?.bridgeId || null,
      count: importedWorkItems.length,
    })
    logger.info('Codex webhook imported work items', {
      uid: verifiedUid,
      workItemIds: importedWorkItems.map((item) => item.id),
      bridgeId: bridge?.bridgeId || null,
    })
    res.status(201).json({ workItemIds: importedWorkItems.map((item) => item.id), count: importedWorkItems.length })
  } catch (error) {
    logger.error(error)
    res.status(400).send(error instanceof Error ? error.message : 'Invalid payload')
  }
})

function verifyHmac(rawBody: Buffer, signatureHeader: string, secret: string) {
  if (!signatureHeader || !secret) {
    return false
  }

  const received = signatureHeader.replace(/^sha256=/, '')
  const expected = createHmac('sha256', secret).update(rawBody).digest('hex')
  const receivedBuffer = Buffer.from(received, 'hex')
  const expectedBuffer = Buffer.from(expected, 'hex')
  return receivedBuffer.length === expectedBuffer.length && timingSafeEqual(receivedBuffer, expectedBuffer)
}

export const runCycleChecks = onSchedule('every 60 minutes', async () => {
  const now = new Date()
  const activeCycles = await db.collectionGroup('cycles').where('status', 'in', ['active', 'ending_soon']).get()

  await Promise.all(
    activeCycles.docs.map(async (cycleSnap) => {
      const uid = cycleSnap.ref.parent.parent?.id
      const userSnap = uid ? await db.doc(`users/${uid}`).get() : undefined

      if (!uid || !userSnap?.exists) {
        return
      }

      const endAt = cycleSnap.get('endAt')?.toDate?.() as Date | undefined
      if (!endAt) {
        return
      }

      const hoursRemaining = (endAt.getTime() - now.getTime()) / (60 * 60 * 1000)
      const userEmail = userSnap.get('email')

      if (hoursRemaining <= 24 && hoursRemaining > 0 && !cycleSnap.get('reminderSentAt')) {
        await cycleSnap.ref.set({ status: 'ending_soon', reminderSentAt: FieldValue.serverTimestamp() }, { merge: true })
        await queueCycleEmail(
          uid,
          userEmail,
          'Your Postify cycle is finishing soon',
          'Open Postify to review highlights and approve your next posts.',
        )
      }

      if (hoursRemaining <= 0) {
        await cycleSnap.ref.set({ status: 'suggestions_ready', completedAt: FieldValue.serverTimestamp() }, { merge: true })
        await queueCycleEmail(
          uid,
          userEmail,
          'Your Postify suggestions are ready',
          'Your cycle closed. Review the ranked highlights and approve the posts you like.',
        )
      }
    }),
  )
})

interface GitHubRepo {
  full_name: string
  name: string
  html_url: string
  pushed_at?: string
  fork?: boolean
}

interface GitHubCommit {
  sha: string
  html_url: string
  commit?: {
    message?: string
    author?: {
      date?: string
    }
  }
}

interface GitHubPullRequest {
  number: number
  title: string
  body?: string | null
  html_url: string
  merged_at?: string | null
}

interface GitHubIssue {
  number: number
  title: string
  body?: string | null
  html_url: string
  closed_at?: string | null
  pull_request?: unknown
}

function timestampToDate(value: unknown) {
  if (!value) return undefined
  if (value instanceof Date) return value
  if (typeof value === 'string') {
    const date = new Date(value)
    return Number.isNaN(date.getTime()) ? undefined : date
  }
  if (typeof value === 'object' && 'toDate' in value && typeof value.toDate === 'function') {
    return value.toDate() as Date
  }
  if (typeof value === 'object' && 'seconds' in value && typeof value.seconds === 'number') {
    return new Date(value.seconds * 1000)
  }
  return undefined
}

async function resolveGithubCycleWindow(uid: string, cycleId?: string) {
  const now = new Date()
  let cycleSnap = cycleId ? await db.doc(`users/${uid}/cycles/${cycleId}`).get() : undefined

  if (!cycleSnap?.exists) {
    const stateSnap = await db.doc(`users/${uid}/workspace/state`).get()
    const activeCycleId = stateSnap.get('activeCycleId') as string | undefined
    cycleSnap = activeCycleId ? await db.doc(`users/${uid}/cycles/${activeCycleId}`).get() : undefined
  }

  if (!cycleSnap?.exists) {
    const cycles = await db.collection(`users/${uid}/cycles`).get()
    cycleSnap = cycles.docs.find((snap) => {
      const status = snap.get('status')
      return status === 'active' || status === 'ending_soon'
    })
  }

  if (!cycleSnap?.exists) {
    return {
      cycleId: cycleId || null,
      start: addDays(now, -14),
      end: now,
      cycleKey: cycleId || `rolling-${now.toISOString().slice(0, 10)}`,
    }
  }

  const start = timestampToDate(cycleSnap.get('startAt')) || addDays(now, -14)
  const end = timestampToDate(cycleSnap.get('endAt')) || now
  return {
    cycleId: cycleSnap.id,
    start,
    end: end > now ? now : end,
    cycleKey: cycleSnap.id,
  }
}

async function githubJson<T>(token: string, url: string): Promise<T> {
  const response = await fetch(url, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
    },
  })

  if (response.status === 401 || response.status === 403) {
    throw new HttpsError('failed-precondition', 'GitHub needs reconnecting or broader repository permissions.')
  }

  if (!response.ok) {
    const bodyPreview = await response.text()
    throw new Error(`GitHub request failed with ${response.status}: ${bodyPreview.slice(0, 300)}`)
  }

  return (await response.json()) as T
}

function githubUrl(path: string, params: Record<string, string | number | undefined> = {}) {
  const url = new URL(path, 'https://api.github.com')

  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined) {
      url.searchParams.set(key, String(value))
    }
  })

  return url.toString()
}

function cleanGithubBody(value: string | null | undefined) {
  return (value || '').replace(/\s+/g, ' ').trim().slice(0, 260)
}

function githubTheme(messages: string[]) {
  const text = messages.join(' ').toLowerCase()
  if (/\b(draft|linkedin|post|publish|approval|editor)\b/.test(text)) return 'draft and publishing workflow'
  if (/\b(firebase|function|firestore|storage|oauth|webhook)\b/.test(text)) return 'backend integration'
  if (/\b(ui|page|dashboard|settings|layout|frontend)\b/.test(text)) return 'frontend experience'
  if (/\b(test|spec|validation|schema|zod)\b/.test(text)) return 'validation and test coverage'
  return 'project workflow'
}

function completedWithin(value: string | null | undefined, start: Date, end: Date) {
  if (!value) return false
  const date = new Date(value)
  return !Number.isNaN(date.getTime()) && date >= start && date <= end
}

async function syncGithubForUser(uid: string, cycleId?: string) {
  const token = await readAccessToken(uid, 'github')

  if (!token) {
    await db.doc(`users/${uid}/connections/github`).set({ status: 'expired', updatedAt: FieldValue.serverTimestamp() }, { merge: true })
    throw new HttpsError('failed-precondition', 'Connect GitHub before syncing repository activity.')
  }

  const cycle = await resolveGithubCycleWindow(uid, cycleId)
  const repos = await githubJson<GitHubRepo[]>(
    token,
    githubUrl('/user/repos', {
      sort: 'pushed',
      direction: 'desc',
      per_page: 20,
      type: 'owner',
    }),
  )
  const activeRepos = repos
    .filter((repo) => repo.full_name && repo.html_url)
    .filter((repo) => !repo.pushed_at || new Date(repo.pushed_at) >= addDays(cycle.start, -7))
    .slice(0, 10)
  const writes: Array<{ externalId: string; data: Record<string, unknown> }> = []

  for (const repo of activeRepos) {
    const [commits, pulls, issues] = await Promise.all([
      githubJson<GitHubCommit[]>(
        token,
        githubUrl(`/repos/${repo.full_name}/commits`, {
          since: cycle.start.toISOString(),
          until: cycle.end.toISOString(),
          per_page: 30,
        }),
      ).catch(() => []),
      githubJson<GitHubPullRequest[]>(
        token,
        githubUrl(`/repos/${repo.full_name}/pulls`, {
          state: 'closed',
          sort: 'updated',
          direction: 'desc',
          per_page: 20,
        }),
      ).catch(() => []),
      githubJson<GitHubIssue[]>(
        token,
        githubUrl(`/repos/${repo.full_name}/issues`, {
          state: 'closed',
          since: cycle.start.toISOString(),
          per_page: 20,
        }),
      ).catch(() => []),
    ])

    const mergedPulls = pulls.filter((pull) => completedWithin(pull.merged_at, cycle.start, cycle.end))
    const closedIssues = issues.filter((issue) => !issue.pull_request && completedWithin(issue.closed_at, cycle.start, cycle.end))
    const cycleCommits = commits.filter((commit) => completedWithin(commit.commit?.author?.date, cycle.start, cycle.end))

    mergedPulls.forEach((pull) => {
      const externalId = `github:${repo.full_name}:pr:${pull.number}`
      const completedAt = pull.merged_at || cycle.end.toISOString()
      const data = {
        source: 'github',
        title: `Merged PR #${pull.number}: ${pull.title}`,
        summary: cleanGithubBody(pull.body) || `Merged pull request #${pull.number} in ${repo.full_name}.`,
        impact: `Moves ${repo.name} forward with a merged, reviewable repository change.`,
        evidence: [`Merged PR #${pull.number}`, repo.full_name],
        evidenceLinks: [pull.html_url],
        tags: ['github', 'pull-request', repo.name],
        sourceUrl: pull.html_url,
        externalId,
        cycleId: cycle.cycleId,
        completedAt,
        sourceMetadata: { repoFullName: repo.full_name, itemType: 'pull_request', number: pull.number },
      }
      writes.push({ externalId, data })
    })

    closedIssues.forEach((issue) => {
      const externalId = `github:${repo.full_name}:issue:${issue.number}`
      const completedAt = issue.closed_at || cycle.end.toISOString()
      const data = {
        source: 'github',
        title: `Closed issue #${issue.number}: ${issue.title}`,
        summary: cleanGithubBody(issue.body) || `Closed issue #${issue.number} in ${repo.full_name}.`,
        impact: `Converts a tracked GitHub issue into completed project progress.`,
        evidence: [`Closed issue #${issue.number}`, repo.full_name],
        evidenceLinks: [issue.html_url],
        tags: ['github', 'issue', repo.name],
        sourceUrl: issue.html_url,
        externalId,
        cycleId: cycle.cycleId,
        completedAt,
        sourceMetadata: { repoFullName: repo.full_name, itemType: 'issue', number: issue.number },
      }
      writes.push({ externalId, data })
    })

    if (cycleCommits.length) {
      const messages = cycleCommits
        .map((commit) => commit.commit?.message?.split('\n')[0]?.trim())
        .filter((message): message is string => Boolean(message))
      const theme = githubTheme(messages)
      const externalId = `github:${repo.full_name}:commit-group:${cycle.cycleKey}:general`
      const completedAt = cycleCommits
        .map((commit) => commit.commit?.author?.date)
        .filter((value): value is string => Boolean(value))
        .sort()
        .at(-1) || cycle.end.toISOString()
      const data = {
        source: 'github',
        title: `Updated ${repo.name} ${theme}`,
        summary: `Grouped ${cycleCommits.length} commit${cycleCommits.length === 1 ? '' : 's'} from ${repo.full_name}: ${messages
          .slice(0, 3)
          .join('; ')}.`,
        impact: `Turns recent repository activity into one reviewable work highlight instead of noisy per-commit updates.`,
        evidence: [`${cycleCommits.length} commit${cycleCommits.length === 1 ? '' : 's'}`, repo.full_name],
        evidenceLinks: [repo.html_url],
        tags: ['github', 'commits', repo.name, ...theme.split(' ').slice(0, 2)],
        sourceUrl: repo.html_url,
        externalId,
        cycleId: cycle.cycleId,
        completedAt,
        sourceMetadata: {
          repoFullName: repo.full_name,
          itemType: 'commit_group',
          commitShas: cycleCommits.map((commit) => commit.sha),
        },
      }
      writes.push({ externalId, data })
    }
  }

  const batch = db.batch()
  const importedIds: string[] = []

  writes.forEach(({ externalId, data }) => {
    const ref = db.doc(`users/${uid}/workItems/${workItemDocumentId(externalId)}`)
    const scored = scoreWorkItem(data as WorkItemInput)

    importedIds.push(ref.id)
    batch.set(
      ref,
      {
        ...data,
        score: scored.score,
        scoreBreakdown: scored.scoreBreakdown,
        suggestionReason: scored.suggestionReason,
        selected: scored.score >= 80,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    )
  })

  if (writes.length) {
    await batch.commit()
  }

  await db.doc(`users/${uid}/connections/github`).set(
    {
      provider: 'github',
      label: 'github',
      status: 'connected',
      lastSyncAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true },
  )
  await saveUserStage(uid, writes.length ? 'highlights_ready' : 'connections_ready', {
    source: 'github',
    cycleId: cycle.cycleId,
    importedWorkItemIds: importedIds,
  })
  await audit(uid, 'github.sync', {
    cycleId: cycle.cycleId,
    importedCount: writes.length,
    repoCount: activeRepos.length,
  })

  return { importedCount: writes.length, workItemIds: importedIds, repoCount: activeRepos.length }
}

export const syncGithubNow = onCall(async (request) => {
  const uid = requireAuth(request)
  const input = syncGithubSchema.parse(request.data)
  return syncGithubForUser(uid, input.cycleId)
})

export const syncGithubActivity = onSchedule('every 6 hours', async () => {
  const connections = await db.collectionGroup('connections').where('provider', '==', 'github').where('status', '==', 'connected').get()

  await Promise.all(
    connections.docs.map(async (connectionSnap) => {
      const uid = connectionSnap.ref.parent.parent?.id
      if (!uid) return

      try {
        await syncGithubForUser(uid)
      } catch (error) {
        logger.warn('Scheduled GitHub sync failed', {
          uid,
          message: error instanceof Error ? error.message : String(error),
        })
      }
    }),
  )
})

export const refreshExpiringTokens = onSchedule('every 24 hours', async () => {
  logger.info('Token refresh placeholder: refresh providers that expose refresh tokens before expiry.')
})

export const cleanupOldOAuthStates = onSchedule('every 24 hours', async () => {
  const expired = await db.collection('oauthStates').where('expiresAt', '<=', Timestamp.now()).get()
  await Promise.all(expired.docs.map((docSnap) => docSnap.ref.delete()))
})

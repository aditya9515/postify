import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
  type DocumentData,
} from 'firebase/firestore'
import { httpsCallable } from 'firebase/functions'
import { deleteObject, getDownloadURL, ref as storageRef, uploadBytes } from 'firebase/storage'
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import { demoConnections, demoCycles, demoWorkItems } from '@/data/demo-data'
import { useAuth } from '@/features/auth/auth-context'
import { getCycleEndDate } from '@/lib/cycle'
import { firebaseFunctions, firebaseStorage, firestore, isDemoModeAllowed, isFirebaseConfigured } from '@/lib/firebase'
import { generateDraftVariants } from '@/lib/postify'
import type {
  Cycle,
  CycleCadence,
  DraftMode,
  DraftSet,
  DraftVariant,
  PublishJob,
  SocialConnection,
  SocialConnectionStatus,
  SocialProvider,
  WorkItem,
  WorkspaceState,
  WorkspaceStage,
} from '@/types/postify'

interface PostifyContextValue {
  loading: boolean
  connections: SocialConnection[]
  cycles: Cycle[]
  workItems: WorkItem[]
  draftSet: DraftSet | null
  publishJobs: PublishJob[]
  workspaceState: WorkspaceState | null
  activeCycle?: Cycle
  selectedWorkItems: WorkItem[]
  connectProvider: (provider: SocialProvider) => Promise<void>
  disconnectProvider: (provider: SocialProvider) => Promise<void>
  createCycle: (cadence: CycleCadence, customEndAt?: Date) => Promise<Cycle>
  toggleWorkItem: (id: string) => Promise<void>
  removeWorkItem: (id: string) => Promise<void>
  addManualWorkItem: (workItem: Pick<WorkItem, 'title' | 'summary' | 'impact'>) => Promise<void>
  importCodexSummary: () => Promise<void>
  generateDrafts: (mode?: DraftMode) => Promise<DraftSet>
  syncGithubNow: () => Promise<{ importedCount: number; workItemIds: string[]; repoCount: number }>
  updateDraftBody: (variantId: string, body: string) => Promise<void>
  toggleDraft: (variantId: string) => Promise<void>
  removeDraft: (variantId: string) => Promise<void>
  updateDraftImage: (variantId: string, file: File | null) => Promise<void>
  updateDraftImageAltText: (variantId: string, altText: string) => Promise<void>
  publishSelected: (acceptedTerms: boolean) => Promise<PublishJob[]>
  retryPublishJob: (jobId: string) => Promise<void>
}

const PostifyContext = createContext<PostifyContextValue | undefined>(undefined)

const publicConnections: SocialConnection[] = [
  {
    provider: 'linkedin',
    label: 'LinkedIn',
    status: 'not_connected',
    description: 'OAuth-backed profile posting after user consent.',
    nextAction: 'Connect LinkedIn',
  },
  {
    provider: 'instagram',
    label: 'Instagram',
    status: 'not_connected',
    description: 'Meta OAuth connection for future image-led publishing support.',
    nextAction: 'Connect Instagram',
  },
  {
    provider: 'codex',
    label: 'Codex bridge',
    status: 'not_connected',
    description: 'Signed webhook intake for finished-work summaries.',
    nextAction: 'Create bridge',
  },
  {
    provider: 'github',
    label: 'GitHub',
    status: 'not_connected',
    description: 'Optional OAuth connection for repository proof and future imports.',
    nextAction: 'Connect GitHub',
  },
]

const publicProviderSet = new Set<SocialProvider>(publicConnections.map((connection) => connection.provider))
const supportedDraftImageTypes = new Set(['image/jpeg', 'image/png', 'image/gif'])

function id(prefix: string) {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}`
}

function toIso(value: unknown, fallback?: string) {
  if (!value) return fallback
  if (typeof value === 'string') return value
  if (value instanceof Date) return value.toISOString()
  if (typeof value === 'object' && 'toDate' in value && typeof value.toDate === 'function') {
    return value.toDate().toISOString()
  }
  if (typeof value === 'object' && 'seconds' in value && typeof value.seconds === 'number') {
    return new Date(value.seconds * 1000).toISOString()
  }
  return fallback
}

function asStringArray(value: unknown, fallback: string[] = []) {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : fallback
}

function parseScoreBreakdown(value: unknown): WorkItem['scoreBreakdown'] {
  if (!value || typeof value !== 'object') return undefined

  const breakdown = value as Record<string, unknown>
  const keys = ['impact', 'evidence', 'recency', 'novelty', 'source'] as const

  if (!keys.every((key) => typeof breakdown[key] === 'number')) {
    return undefined
  }

  return Object.fromEntries(keys.map((key) => [key, breakdown[key] as number])) as NonNullable<WorkItem['scoreBreakdown']>
}

function parseConnection(id: string, data: DocumentData): SocialConnection | null {
  const provider = id as SocialProvider
  if (!publicProviderSet.has(provider)) return null

  const defaults = publicConnections.find((connection) => connection.provider === provider)
  if (!defaults) return null

  const status = (data.status as SocialConnectionStatus | undefined) || defaults.status
  return {
    ...defaults,
    status,
    accountName: typeof data.accountName === 'string' ? data.accountName : defaults.accountName,
    bridgeId: typeof data.bridgeId === 'string' ? data.bridgeId : defaults.bridgeId,
    lastSyncAt: toIso(data.lastSyncAt),
    nextAction: status === 'connected' && provider !== 'codex' ? 'Refresh token' : defaults.nextAction,
  } satisfies SocialConnection
}

function parseCycle(id: string, data: DocumentData): Cycle {
  const now = new Date().toISOString()
  return {
    id,
    cadence: (data.cadence as CycleCadence) || 'weekly',
    startAt: toIso(data.startAt, now) || now,
    endAt: toIso(data.endAt, now) || now,
    status: data.status || 'active',
    reminderSentAt: toIso(data.reminderSentAt),
    completedAt: toIso(data.completedAt),
  }
}

function parseWorkItem(id: string, data: DocumentData): WorkItem {
  return {
    id,
    source: data.source || 'manual',
    title: data.title || 'Untitled work',
    summary: data.summary || '',
    impact: data.impact || data.summary || '',
    evidence: asStringArray(data.evidence, ['Postify entry']),
    evidenceLinks: asStringArray(data.evidenceLinks),
    tags: asStringArray(data.tags, ['work']),
    score: typeof data.score === 'number' ? data.score : 74,
    scoreBreakdown: parseScoreBreakdown(data.scoreBreakdown),
    suggestionReason: typeof data.suggestionReason === 'string' ? data.suggestionReason : undefined,
    externalId: typeof data.externalId === 'string' ? data.externalId : undefined,
    sourceUrl: typeof data.sourceUrl === 'string' ? data.sourceUrl : undefined,
    cycleId: typeof data.cycleId === 'string' ? data.cycleId : undefined,
    sourceThreadUrl: typeof data.sourceThreadUrl === 'string' ? data.sourceThreadUrl : undefined,
    completedAt: toIso(data.completedAt),
    sourceMetadata: data.sourceMetadata && typeof data.sourceMetadata === 'object' ? (data.sourceMetadata as Record<string, unknown>) : undefined,
    selected: Boolean(data.selected),
  }
}

function parseDraftSet(id: string, data: DocumentData): DraftSet {
  const variants = Array.isArray(data.variants) ? (data.variants as DraftVariant[]) : []
  return {
    id,
    workItemIds: asStringArray(data.workItemIds),
    mode: data.mode === 'cycle' || data.mode === 'per_highlight' ? data.mode : undefined,
    model: typeof data.model === 'string' ? data.model : undefined,
    safetyNotes: asStringArray(data.safetyNotes),
    createdAt: toIso(data.createdAt, new Date(0).toISOString()) || new Date(0).toISOString(),
    variants: variants.filter((variant) => variant.platform === 'linkedin'),
  }
}

function parsePublishJob(id: string, data: DocumentData): PublishJob {
  return {
    id,
    target: data.target || 'linkedin',
    draftVariantId: data.draftVariantId || '',
    workTitle: data.workTitle || 'Selected work',
    status: data.status || 'queued',
    createdAt: toIso(data.createdAt, new Date().toISOString()) || new Date().toISOString(),
    publishedUrl: typeof data.publishedUrl === 'string' ? data.publishedUrl : undefined,
    error: typeof data.error === 'string' ? data.error : undefined,
  }
}

function parseWorkspaceState(data: DocumentData): WorkspaceState {
  return {
    currentStage: typeof data.currentStage === 'string' ? (data.currentStage as WorkspaceStage) : undefined,
    activeCycleId: typeof data.activeCycleId === 'string' ? data.activeCycleId : undefined,
    latestWorkItemId: typeof data.latestWorkItemId === 'string' ? data.latestWorkItemId : undefined,
    draftSetId: typeof data.draftSetId === 'string' ? data.draftSetId : undefined,
    selectedWorkItemIds: asStringArray(data.selectedWorkItemIds),
    publishJobIds: asStringArray(data.publishJobIds),
    updatedAt: toIso(data.updatedAt),
  }
}

function sortByDateDesc<T>(items: T[], getDate: (item: T) => string | undefined) {
  return [...items].sort((a, b) => new Date(getDate(b) || 0).getTime() - new Date(getDate(a) || 0).getTime())
}

function mergeConnectionDefaults(connections: SocialConnection[]) {
  const byProvider = new Map(connections.map((connection) => [connection.provider, connection]))
  return publicConnections.map((connection) => byProvider.get(connection.provider) || connection)
}

function callable<TInput, TOutput>(name: string) {
  if (!firebaseFunctions) {
    throw new Error('Firebase Functions are not configured.')
  }

  return httpsCallable<TInput, TOutput>(firebaseFunctions, name)
}

function compactMetadata(metadata: Record<string, unknown>) {
  return Object.fromEntries(Object.entries(metadata).filter(([, value]) => value !== undefined))
}

function cleanFileName(fileName: string) {
  return fileName.replace(/[^a-z0-9._-]/gi, '-').replace(/-+/g, '-').toLowerCase()
}

function stripDraftImage(variant: DraftVariant): DraftVariant {
  const next = { ...variant }
  delete next.imageAssetId
  delete next.imagePath
  delete next.imageUrl
  delete next.imageName
  delete next.imageContentType
  delete next.imageAltText
  return next
}

function withDraftImageAlt(variant: DraftVariant) {
  return variant.imageAltText || `Image for ${variant.tone}`
}

function draftBelongsToWorkItem(variant: DraftVariant, workItemId: string) {
  return variant.workItemId === workItemId || variant.sourceWorkItemIds?.includes(workItemId) || variant.id.startsWith(workItemId)
}

async function deleteStoredDraftImage(variant: DraftVariant) {
  if (!variant.imagePath || !firebaseStorage) {
    return
  }

  try {
    await deleteObject(storageRef(firebaseStorage, variant.imagePath))
  } catch (error) {
    console.warn('Could not delete draft image from storage', error)
  }
}

async function saveClientStage(uid: string, stage: WorkspaceStage, metadata: Record<string, unknown> = {}) {
  if (!firestore) {
    return
  }

  const cleanMetadata = compactMetadata(metadata)
  await Promise.all([
    setDoc(
      doc(firestore, 'users', uid, 'workspace', 'state'),
      {
        currentStage: stage,
        ...cleanMetadata,
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    ),
    addDoc(collection(firestore, 'users', uid, 'stageEvents'), {
      stage,
      metadata: cleanMetadata,
      createdAt: serverTimestamp(),
    }),
  ])
}

export function PostifyProvider({ children }: { children: ReactNode }) {
  const { user, isDemoMode } = useAuth()
  const realMode = isFirebaseConfigured && !isDemoMode && Boolean(user) && Boolean(firestore)
  const [loading, setLoading] = useState(realMode)
  const [connections, setConnections] = useState<SocialConnection[]>(
    isFirebaseConfigured || !isDemoModeAllowed
      ? publicConnections
      : demoConnections.filter((connection) => publicProviderSet.has(connection.provider)),
  )
  const [cycles, setCycles] = useState<Cycle[]>(isFirebaseConfigured || !isDemoModeAllowed ? [] : demoCycles)
  const [workItems, setWorkItems] = useState<WorkItem[]>(isFirebaseConfigured || !isDemoModeAllowed ? [] : demoWorkItems)
  const [draftSet, setDraftSet] = useState<DraftSet | null>(null)
  const [publishJobs, setPublishJobs] = useState<PublishJob[]>([])
  const [workspaceState, setWorkspaceState] = useState<WorkspaceState | null>(null)

  useEffect(() => {
    if (!realMode || !user || !firestore) {
      if (isFirebaseConfigured) {
        queueMicrotask(() => {
          setConnections(publicConnections)
          setCycles([])
          setWorkItems([])
          setDraftSet(null)
          setPublishJobs([])
          setWorkspaceState(null)
          setLoading(false)
        })
      }
      return
    }

    queueMicrotask(() => setLoading(true))
    const pending = new Set(['connections', 'cycles', 'workItems', 'draftSets', 'publishJobs', 'workspaceState'])
    const markReady = (key: string) => {
      pending.delete(key)
      if (pending.size === 0) setLoading(false)
    }

    const unsubscribeConnections = onSnapshot(collection(firestore, 'users', user.uid, 'connections'), (snapshot) => {
      setConnections(
        mergeConnectionDefaults(
          snapshot.docs
            .map((item) => parseConnection(item.id, item.data()))
            .filter((connection): connection is SocialConnection => Boolean(connection)),
        ),
      )
      markReady('connections')
    })

    const unsubscribeCycles = onSnapshot(collection(firestore, 'users', user.uid, 'cycles'), (snapshot) => {
      setCycles(sortByDateDesc(snapshot.docs.map((item) => parseCycle(item.id, item.data())), (cycle) => cycle.startAt))
      markReady('cycles')
    })

    const unsubscribeWorkItems = onSnapshot(collection(firestore, 'users', user.uid, 'workItems'), (snapshot) => {
      setWorkItems(
        snapshot.docs
          .map((item) => parseWorkItem(item.id, item.data()))
          .sort((a, b) => b.score - a.score || a.title.localeCompare(b.title)),
      )
      markReady('workItems')
    })

    const unsubscribeDraftSets = onSnapshot(collection(firestore, 'users', user.uid, 'draftSets'), (snapshot) => {
      const draftSets = sortByDateDesc(snapshot.docs.map((item) => parseDraftSet(item.id, item.data())), (item) => item.createdAt)
      setDraftSet(draftSets[0] || null)
      markReady('draftSets')
    })

    const unsubscribePublishJobs = onSnapshot(collection(firestore, 'users', user.uid, 'publishJobs'), (snapshot) => {
      setPublishJobs(
        sortByDateDesc(
          snapshot.docs
            .map((item) => parsePublishJob(item.id, item.data()))
            .filter((job) => job.target === 'linkedin'),
          (job) => job.createdAt,
        ),
      )
      markReady('publishJobs')
    })

    const unsubscribeWorkspaceState = onSnapshot(doc(firestore, 'users', user.uid, 'workspace', 'state'), (snapshot) => {
      setWorkspaceState(snapshot.exists() ? parseWorkspaceState(snapshot.data()) : null)
      markReady('workspaceState')
    })

    return () => {
      unsubscribeConnections()
      unsubscribeCycles()
      unsubscribeWorkItems()
      unsubscribeDraftSets()
      unsubscribePublishJobs()
      unsubscribeWorkspaceState()
    }
  }, [realMode, user])

  const activeCycle = cycles.find((cycle) => cycle.status === 'active' || cycle.status === 'ending_soon')
  const selectedWorkItems = workItems.filter((item) => item.selected)

  const value = useMemo<PostifyContextValue>(
    () => ({
      loading,
      connections,
      cycles,
      workItems,
      draftSet,
      publishJobs,
      workspaceState,
      activeCycle,
      selectedWorkItems,
      connectProvider: async (provider) => {
        if (realMode) {
          toast.message(`${provider} connection updates when OAuth finishes.`)
          return
        }

        if (!isDemoMode) {
          throw new Error('Firebase is required to update production connections.')
        }

        setConnections((current) =>
          current.map((connection) =>
            connection.provider === provider
              ? {
                  ...connection,
                  status: 'connected',
                  accountName: connection.accountName || `${connection.label} account`,
                  lastSyncAt: new Date().toISOString(),
                  nextAction: provider === 'codex' ? 'Copy prompt' : 'Refresh token',
                }
              : connection,
          ),
        )
        toast.success(`${provider} connection marked ready`)
      },
      disconnectProvider: async (provider) => {
        if (realMode) {
          await callable<{ provider: SocialProvider }, { ok: boolean }>('disconnectProvider')({ provider })
        }

        if (!realMode && !isDemoMode) {
          throw new Error('Firebase is required to update production connections.')
        }

        setConnections((current) =>
          current.map((connection) =>
            connection.provider === provider
              ? { ...connection, status: 'not_connected', accountName: undefined, lastSyncAt: undefined }
              : connection,
          ),
        )
        toast.message(`${provider} disconnected`)
      },
      createCycle: async (cadence, customEndAt) => {
        if (activeCycle) {
          throw new Error('Finish the active cycle before creating another one.')
        }

        const start = new Date()
        const end = getCycleEndDate(cadence, start, customEndAt)

        if (realMode) {
          const payload: { cadence: CycleCadence; customEndAt?: string; timezone?: string } = {
            cadence,
            timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          }

          if (customEndAt) {
            payload.customEndAt = customEndAt.toISOString()
          }

          const result = await callable<
            { cadence: CycleCadence; customEndAt?: string; timezone?: string },
            { cycleId: string; startAt: string; endAt: string }
          >('createCycle')(payload)
          return {
            id: result.data.cycleId,
            cadence,
            startAt: result.data.startAt,
            endAt: result.data.endAt,
            status: 'active',
          }
        }

        const cycle: Cycle = {
          id: id('cycle'),
          cadence,
          startAt: start.toISOString(),
          endAt: end.toISOString(),
          status: 'active',
        }

        setCycles((current) => [cycle, ...current])
        return cycle
      },
      toggleWorkItem: async (workItemId) => {
        const item = workItems.find((workItem) => workItem.id === workItemId)
        if (!item) return

        if (realMode && user && firestore) {
          await updateDoc(doc(firestore, 'users', user.uid, 'workItems', workItemId), {
            selected: !item.selected,
            updatedAt: serverTimestamp(),
          })
          return
        }

        setWorkItems((current) =>
          current.map((workItem) => (workItem.id === workItemId ? { ...workItem, selected: !workItem.selected } : workItem)),
        )
      },
      removeWorkItem: async (workItemId) => {
        const relatedVariants = draftSet?.variants.filter((variant) => draftBelongsToWorkItem(variant, workItemId)) || []
        const nextDraftSet = draftSet
          ? {
              ...draftSet,
              workItemIds: draftSet.workItemIds.filter((id) => id !== workItemId),
              variants: draftSet.variants.filter((variant) => !draftBelongsToWorkItem(variant, workItemId)),
            }
          : null

        setWorkItems((current) => current.filter((workItem) => workItem.id !== workItemId))
        if (nextDraftSet) {
          setDraftSet(nextDraftSet)
        }

        if (realMode && user && firestore) {
          await Promise.all([
            deleteDoc(doc(firestore, 'users', user.uid, 'workItems', workItemId)),
            nextDraftSet
              ? updateDoc(doc(firestore, 'users', user.uid, 'draftSets', nextDraftSet.id), {
                  workItemIds: nextDraftSet.workItemIds,
                  variants: nextDraftSet.variants,
                  updatedAt: serverTimestamp(),
                })
              : Promise.resolve(),
            ...relatedVariants.map((variant) => deleteStoredDraftImage(variant)),
          ])
          await saveClientStage(user.uid, 'highlights_ready', {
            removedWorkItemId: workItemId,
            draftSetId: nextDraftSet?.id,
            selectedWorkItemIds: nextDraftSet?.workItemIds,
          })
        }

        toast.success('Highlight removed')
      },
      addManualWorkItem: async (workItem) => {
        if (realMode && user && firestore) {
          const ref = await addDoc(collection(firestore, 'users', user.uid, 'workItems'), {
            source: 'manual',
            title: workItem.title,
            summary: workItem.summary,
            impact: workItem.impact,
            evidence: ['Manual entry'],
            evidenceLinks: [],
            tags: ['manual', 'work'],
            cycleId: activeCycle?.id || null,
            completedAt: new Date().toISOString(),
            selected: true,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
          await callable<{ workItemIds: string[] }, { suggestions: Array<{ id: string; score: number }> }>('scoreWorkItems')({
            workItemIds: [ref.id],
          })
          await saveClientStage(user.uid, 'highlights_ready', {
            latestWorkItemId: ref.id,
            source: 'manual',
            cycleId: activeCycle?.id || null,
          })
          toast.success('Manual highlight added')
          return
        }

        setWorkItems((current) => [
          {
            id: id('manual'),
            source: 'manual',
            title: workItem.title,
            summary: workItem.summary,
            impact: workItem.impact,
            evidence: ['Manual entry'],
            evidenceLinks: [],
            tags: ['manual', 'cycle'],
            score: 74,
            cycleId: activeCycle?.id,
            completedAt: new Date().toISOString(),
            selected: true,
          },
          ...current,
        ])
        toast.success('Manual highlight added')
      },
      importCodexSummary: async () => {
        toast.message('Create a Codex bridge in Connections, then send a signed summary webhook.')
      },
      syncGithubNow: async () => {
        if (realMode) {
          const result = await callable<{ cycleId?: string }, { importedCount: number; workItemIds: string[]; repoCount: number }>(
            'syncGithubNow',
          )({ cycleId: activeCycle?.id })
          toast.success(
            result.data.importedCount
              ? `GitHub synced ${result.data.importedCount} highlight${result.data.importedCount === 1 ? '' : 's'}`
              : 'GitHub synced, no new cycle activity found',
          )
          return result.data
        }

        const now = new Date().toISOString()
        const githubItem: WorkItem = {
          id: id('github-sync'),
          source: 'github',
          title: 'Synced GitHub activity into ranked highlights',
          summary: 'Grouped recent repository commits, pull requests, and issues into one reviewable work highlight.',
          impact: 'Makes repository proof visible before LinkedIn draft generation.',
          evidence: ['Demo GitHub sync', '1 commit group'],
          evidenceLinks: [],
          tags: ['github', 'sync'],
          score: 84,
          scoreBreakdown: { impact: 82, evidence: 86, recency: 96, novelty: 78, source: 82 },
          suggestionReason: 'Strong recency signal with enough GitHub proof to draft from.',
          cycleId: activeCycle?.id,
          completedAt: now,
          selected: true,
        }
        setWorkItems((current) => [githubItem, ...current.filter((item) => item.id !== githubItem.id)])
        toast.success('GitHub demo activity synced')
        return { importedCount: 1, workItemIds: [githubItem.id], repoCount: 1 }
      },
      generateDrafts: async (mode = 'per_highlight') => {
        if (selectedWorkItems.length === 0) {
          throw new Error('Select at least one highlight before generating drafts.')
        }

        if (realMode) {
          const result = await callable<
            { workItemIds: string[]; mode: DraftMode },
            { draftSetId: string; mode: DraftMode; variants: DraftVariant[]; model?: string; safetyNotes?: string[] }
          >('generateDrafts')({
            workItemIds: selectedWorkItems.map((item) => item.id),
            mode,
          })
          const nextDraftSet = {
            id: result.data.draftSetId,
            workItemIds: selectedWorkItems.map((item) => item.id),
            mode: result.data.mode,
            model: result.data.model,
            safetyNotes: result.data.safetyNotes,
            createdAt: new Date().toISOString(),
            variants: result.data.variants.filter((variant) => variant.platform === 'linkedin'),
          }
          setDraftSet(nextDraftSet)
          toast.success('LinkedIn draft variants generated')
          return nextDraftSet
        }

        const nextDraftSet: DraftSet = {
          id: id('draft-set'),
          workItemIds: selectedWorkItems.map((item) => item.id),
          mode,
          model: 'demo-fallback',
          safetyNotes: [],
          createdAt: new Date().toISOString(),
          variants: generateDraftVariants(selectedWorkItems, mode).filter((variant) => variant.platform === 'linkedin'),
        }

        setDraftSet(nextDraftSet)
        toast.success('LinkedIn draft variants generated')
        return nextDraftSet
      },
      updateDraftBody: async (variantId, body) => {
        if (!draftSet) return

        const variants = draftSet.variants.map((variant) => (variant.id === variantId ? { ...variant, body } : variant))
        setDraftSet({ ...draftSet, variants })

        if (realMode && user && firestore) {
          await updateDoc(doc(firestore, 'users', user.uid, 'draftSets', draftSet.id), {
            variants,
            updatedAt: serverTimestamp(),
          })
          await saveClientStage(user.uid, 'drafts_editing', {
            draftSetId: draftSet.id,
            selectedWorkItemIds: draftSet.workItemIds,
          })
        }
      },
      toggleDraft: async (variantId) => {
        if (!draftSet) return

        const variants = draftSet.variants.map((variant) =>
          variant.id === variantId ? { ...variant, selected: !variant.selected } : variant,
        )
        setDraftSet({ ...draftSet, variants })

        if (realMode && user && firestore) {
          await updateDoc(doc(firestore, 'users', user.uid, 'draftSets', draftSet.id), {
            variants,
            updatedAt: serverTimestamp(),
          })
          await saveClientStage(user.uid, 'drafts_editing', {
            draftSetId: draftSet.id,
            selectedWorkItemIds: draftSet.workItemIds,
          })
        }
      },
      removeDraft: async (variantId) => {
        if (!draftSet) return

        const removedVariant = draftSet.variants.find((variant) => variant.id === variantId)
        if (!removedVariant) return

        const variants = draftSet.variants.filter((variant) => variant.id !== variantId)
        const nextDraftSet = { ...draftSet, variants }
        setDraftSet(nextDraftSet)

        if (realMode && user && firestore) {
          await Promise.all([
            updateDoc(doc(firestore, 'users', user.uid, 'draftSets', draftSet.id), {
              variants,
              updatedAt: serverTimestamp(),
            }),
            deleteStoredDraftImage(removedVariant),
          ])
          await saveClientStage(user.uid, 'drafts_editing', {
            draftSetId: draftSet.id,
            selectedWorkItemIds: draftSet.workItemIds,
            removedDraftVariantId: variantId,
          })
        }

        toast.success('Draft removed')
      },
      updateDraftImage: async (variantId, file) => {
        if (!draftSet) return

        const currentVariant = draftSet.variants.find((variant) => variant.id === variantId)
        if (!currentVariant) return

        let nextVariant: DraftVariant

        if (!file) {
          nextVariant = stripDraftImage(currentVariant)
        } else {
          if (!supportedDraftImageTypes.has(file.type)) {
            throw new Error('Choose a JPG, PNG, or GIF image.')
          }

          if (file.size > 10 * 1024 * 1024) {
            throw new Error('Images must be smaller than 10 MB.')
          }

          if (realMode) {
            if (!user || !firebaseStorage) {
              throw new Error('Firebase Storage is required for production image uploads.')
            }

            const path = `users/${user.uid}/draft-images/${draftSet.id}/${variantId}/${Date.now()}-${cleanFileName(file.name)}`
            const imageRef = storageRef(firebaseStorage, path)
            const upload = await uploadBytes(imageRef, file, { contentType: file.type })
            const imageUrl = await getDownloadURL(upload.ref)

            nextVariant = {
              ...currentVariant,
              imageAssetId: path,
              imagePath: path,
              imageUrl,
              imageName: file.name,
              imageContentType: file.type,
              imageAltText: withDraftImageAlt(currentVariant),
            }
          } else {
            nextVariant = {
              ...currentVariant,
              imageAssetId: `demo-${variantId}`,
              imageUrl: URL.createObjectURL(file),
              imageName: file.name,
              imageContentType: file.type,
              imageAltText: withDraftImageAlt(currentVariant),
            }
          }
        }

        const variants = draftSet.variants.map((variant) => (variant.id === variantId ? nextVariant : variant))
        setDraftSet({ ...draftSet, variants })

        if (realMode && user && firestore) {
          await updateDoc(doc(firestore, 'users', user.uid, 'draftSets', draftSet.id), {
            variants,
            updatedAt: serverTimestamp(),
          })
          if (currentVariant.imagePath && currentVariant.imagePath !== nextVariant.imagePath) {
            await deleteStoredDraftImage(currentVariant)
          }
          await saveClientStage(user.uid, 'drafts_editing', {
            draftSetId: draftSet.id,
            selectedWorkItemIds: draftSet.workItemIds,
          })
        }

        toast.success(file ? 'Image attached to draft' : 'Image removed from draft')
      },
      updateDraftImageAltText: async (variantId, altText) => {
        if (!draftSet) return

        const variants = draftSet.variants.map((variant) =>
          variant.id === variantId ? { ...variant, imageAltText: altText } : variant,
        )
        setDraftSet({ ...draftSet, variants })

        if (realMode && user && firestore) {
          await updateDoc(doc(firestore, 'users', user.uid, 'draftSets', draftSet.id), {
            variants,
            updatedAt: serverTimestamp(),
          })
          await saveClientStage(user.uid, 'drafts_editing', {
            draftSetId: draftSet.id,
            selectedWorkItemIds: draftSet.workItemIds,
          })
        }
      },
      publishSelected: async (acceptedTerms) => {
        if (!acceptedTerms) {
          throw new Error('Accept posting consent before publishing.')
        }

        const variants = draftSet?.variants.filter((variant) => variant.selected && variant.platform === 'linkedin') || []

        if (variants.length === 0) {
          throw new Error('Choose at least one LinkedIn draft to publish.')
        }

        if (realMode) {
          const result = await callable<{ draftSetId: string; variantIds: string[]; acceptedTerms: true }, { jobs: PublishJob[] }>(
            'publishSelectedDrafts',
          )({
            draftSetId: draftSet?.id || '',
            variantIds: variants.map((variant) => variant.id),
            acceptedTerms: true,
          })
          toast.success('LinkedIn publish job created')
          return result.data.jobs
        }

        const jobs = variants.map<PublishJob>((variant) => {
          const sourceWorkItemId = variant.workItemId || variant.sourceWorkItemIds?.[0] || workItems.find((item) => variant.id.startsWith(item.id))?.id
          const workItem = workItems.find((item) => item.id === sourceWorkItemId)
          const shouldFail = connections.find((item) => item.provider === 'linkedin')?.status !== 'connected'

          return {
            id: id('publish'),
            target: 'linkedin',
            draftVariantId: variant.id,
            workTitle: workItem?.title || 'Selected work',
            status: shouldFail ? 'needs_reauth' : 'published',
            createdAt: new Date().toISOString(),
            publishedUrl: shouldFail ? undefined : `https://www.linkedin.com/feed/update/${variant.id}`,
            error: shouldFail ? 'Reconnect LinkedIn before retrying.' : undefined,
          }
        })

        setPublishJobs((current) => [...jobs, ...current])
        setCycles((current) =>
          current.map((cycle) =>
            cycle.id === activeCycle?.id ? { ...cycle, status: 'published', completedAt: new Date().toISOString() } : cycle,
          ),
        )
        toast.success('LinkedIn publish job created')
        return jobs
      },
      retryPublishJob: async (jobId) => {
        if (realMode) {
          await callable<{ jobId: string }, { ok: boolean }>('retryPublishJob')({ jobId })
          toast.success('Publish job queued for retry')
          return
        }

        setPublishJobs((current) =>
          current.map((job) =>
            job.id === jobId
              ? { ...job, status: 'published', publishedUrl: `https://www.linkedin.com/feed/update/${job.id}`, error: undefined }
              : job,
          ),
        )
        toast.success('Publish job retried')
      },
    }),
    [
      activeCycle,
      connections,
      cycles,
      draftSet,
      loading,
      isDemoMode,
      publishJobs,
      realMode,
      selectedWorkItems,
      user,
      workspaceState,
      workItems,
    ],
  )

  return <PostifyContext.Provider value={value}>{children}</PostifyContext.Provider>
}

export function usePostify() {
  const context = useContext(PostifyContext)

  if (!context) {
    throw new Error('usePostify must be used inside PostifyProvider')
  }

  return context
}

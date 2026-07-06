export type CycleCadence = '2_days' | '5_days' | 'weekly' | 'monthly' | 'custom'

export type CycleStatus =
  | 'active'
  | 'ending_soon'
  | 'suggestions_ready'
  | 'reviewing'
  | 'published'
  | 'missed'

export type WorkSource = 'codex' | 'github' | 'manual'

export type PublishTarget = 'linkedin' | 'instagram'

export type DraftMode = 'cycle' | 'per_highlight'

export type SocialProvider = 'linkedin' | 'instagram' | 'github' | 'codex'

export type SocialConnectionStatus = 'not_connected' | 'connected' | 'expired' | 'error'

export type PublishStatus = 'queued' | 'publishing' | 'published' | 'failed' | 'needs_reauth'

export type WorkspaceStage =
  | 'connections_ready'
  | 'cycle_created'
  | 'highlights_ready'
  | 'suggestions_ready'
  | 'drafts_ready'
  | 'drafts_editing'
  | 'published'

export interface UserProfile {
  uid: string
  displayName: string
  email: string
  photoURL?: string
  timezone: string
  onboardingComplete: boolean
  currentStreak: number
  longestStreak: number
}

export interface SocialConnection {
  provider: SocialProvider
  label: string
  status: SocialConnectionStatus
  description: string
  lastSyncAt?: string
  accountName?: string
  bridgeId?: string
  nextAction: string
}

export interface Cycle {
  id: string
  cadence: CycleCadence
  startAt: string
  endAt: string
  status: CycleStatus
  reminderSentAt?: string
  completedAt?: string
}

export interface WorkItem {
  id: string
  source: WorkSource
  title: string
  summary: string
  impact: string
  evidence: string[]
  evidenceLinks?: string[]
  tags: string[]
  score: number
  scoreBreakdown?: {
    impact: number
    evidence: number
    recency: number
    novelty: number
    source: number
  }
  suggestionReason?: string
  externalId?: string
  sourceUrl?: string
  cycleId?: string
  sourceThreadUrl?: string
  completedAt?: string
  sourceMetadata?: Record<string, unknown>
  selected: boolean
}

export interface DraftVariant {
  id: string
  workItemId?: string
  sourceWorkItemIds?: string[]
  platform: PublishTarget
  tone: string
  body: string
  hashtags: string[]
  safetyNotes?: string[]
  imageAssetId?: string
  imagePath?: string
  imageUrl?: string
  imageName?: string
  imageContentType?: string
  imageAltText?: string
  selected: boolean
}

export interface DraftSet {
  id: string
  workItemIds: string[]
  mode?: DraftMode
  model?: string
  safetyNotes?: string[]
  createdAt: string
  variants: DraftVariant[]
}

export interface PublishJob {
  id: string
  target: PublishTarget
  draftVariantId: string
  workTitle: string
  status: PublishStatus
  createdAt: string
  publishedUrl?: string
  error?: string
}

export interface WorkspaceState {
  currentStage?: WorkspaceStage
  activeCycleId?: string
  latestWorkItemId?: string
  draftSetId?: string
  selectedWorkItemIds?: string[]
  publishJobIds?: string[]
  updatedAt?: string
}

export interface CodexIntakePayload {
  cycleId?: string
  title: string
  summary: string
  impact?: string
  highlights: string[]
  evidenceLinks: string[]
  evidence?: string[]
  tags?: string[]
  confidence?: number
  completedAt: string
  externalId?: string
  sourceUrl?: string
  sourceThreadUrl?: string
  signature: string
}

export interface CodexBridgeSetup {
  bridgeId: string
  webhookUrl: string
  secret: string
  signatureHeader: string
}

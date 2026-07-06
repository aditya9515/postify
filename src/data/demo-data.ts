import type { Cycle, SocialConnection, UserProfile, WorkItem } from '@/types/postify'

const now = new Date()
const iso = (offsetDays: number) => new Date(now.getTime() + offsetDays * 24 * 60 * 60 * 1000).toISOString()

export const demoProfile: UserProfile = {
  uid: 'demo-user',
  displayName: 'Postify Maker',
  email: 'maker@postify.local',
  timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  onboardingComplete: true,
  currentStreak: 4,
  longestStreak: 9,
}

export const demoConnections: SocialConnection[] = [
  {
    provider: 'linkedin',
    label: 'LinkedIn',
    status: 'connected',
    description: 'OAuth ready for profile publishing with w_member_social.',
    accountName: 'Postify Maker',
    lastSyncAt: iso(-1),
    nextAction: 'Refresh token',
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
    status: 'connected',
    description: 'Webhook intake is ready for automation summaries.',
    accountName: 'Cycle summary webhook',
    lastSyncAt: iso(-0.5),
    nextAction: 'Copy prompt',
  },
  {
    provider: 'github',
    label: 'GitHub',
    status: 'expired',
    description: 'Repo import needs reauthorization before the next sync.',
    accountName: 'postify/postify',
    lastSyncAt: iso(-8),
    nextAction: 'Reconnect',
  },
]

export const demoCycles: Cycle[] = [
  {
    id: 'cycle-week-21',
    cadence: 'weekly',
    startAt: iso(-6),
    endAt: iso(1),
    status: 'ending_soon',
    reminderSentAt: iso(-0.2),
  },
  {
    id: 'cycle-week-20',
    cadence: 'weekly',
    startAt: iso(-13),
    endAt: iso(-6),
    status: 'published',
    completedAt: iso(-5),
  },
]

export const demoWorkItems: WorkItem[] = [
  {
    id: 'codex-cycle-brief',
    source: 'codex',
    title: 'Turned Codex work logs into reusable post highlights',
    summary: 'Codex summarized the cycle, grouped finished work, and exposed the strongest public-facing outcomes.',
    impact: 'Reduced post planning from a blank page to a ranked shortlist.',
    evidence: ['Codex cycle summary', 'Draft generation trace', 'Automation webhook payload'],
    tags: ['codex', 'automation', 'content'],
    score: 94,
    cycleId: 'cycle-week-21',
    sourceThreadUrl: 'https://chatgpt.com/codex/example',
    selected: true,
  },
  {
    id: 'github-readme-import',
    source: 'github',
    title: 'Converted GitHub activity into a rough product story',
    summary: 'Pulled commits, README context, and merged work into one clear explanation of what changed.',
    impact: 'Made technical updates understandable for a LinkedIn audience.',
    evidence: ['README diff', '3 merged PRs', 'Issue #42 closed'],
    tags: ['github', 'readme', 'shipping'],
    score: 88,
    cycleId: 'cycle-week-21',
    selected: true,
  },
  {
    id: 'manual-founder-note',
    source: 'manual',
    title: 'Wrote a founder note for the first Postify demo',
    summary: 'Added a short human explanation of why cycle-based posting feels less stressful than constant posting.',
    impact: 'Gives the launch post a personal angle instead of only listing features.',
    evidence: ['Manual note', 'Launch checklist'],
    tags: ['story', 'launch', 'founder'],
    score: 82,
    cycleId: 'cycle-week-21',
    selected: false,
  },
]

import {
  BriefcaseBusiness,
  Bot,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  Copy,
  GitPullRequest,
  History,
  Home,
  ImagePlus,
  Loader2,
  LogOut,
  Menu,
  PencilLine,
  Plus,
  RefreshCw,
  Send,
  Share2,
  Settings,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import { format } from 'date-fns'
import { httpsCallable } from 'firebase/functions'
import { useRef, useState } from 'react'
import { Link, Navigate, NavLink, Outlet, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Progress } from '@/components/ui/progress'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import { Sheet, SheetContent, SheetTrigger } from '@/components/ui/sheet'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useAuth } from '@/features/auth/auth-context'
import { usePostify } from '@/features/postify/postify-store'
import { formatCycleLabel } from '@/lib/cycle'
import { getCodexWebhookUrl, getOAuthStartUrl } from '@/lib/env'
import { firebaseFunctions } from '@/lib/firebase'
import { buildCodexAutomationPrompt } from '@/lib/postify'
import type { CodexBridgeSetup, CycleCadence, DraftMode, DraftVariant, SocialConnection, WorkItem } from '@/types/postify'

const navItems: Array<{ to: string; label: string; icon: typeof Home; end?: boolean }> = [
  { to: '/app/dashboard', label: 'Dashboard', icon: Home },
  { to: '/app/connections', label: 'Connections', icon: ShieldCheck },
  { to: '/app/cycles', label: 'Cycles', icon: CalendarClock },
  { to: '/app/highlights', label: 'Highlights', icon: Sparkles },
  { to: '/app/editor', label: 'Draft editor', icon: PencilLine },
  { to: '/app/history', label: 'History', icon: History },
  { to: '/app/settings', label: 'Settings', icon: Settings },
]

function connectionIcon(provider: SocialConnection['provider']) {
  if (provider === 'linkedin') return Share2
  if (provider === 'instagram') return Share2
  if (provider === 'github') return GitPullRequest
  return Bot
}

function statusBadge(status: SocialConnection['status']) {
  if (status === 'connected') return <Badge className="rounded-md bg-accent text-accent-foreground">Connected</Badge>
  if (status === 'expired') return <Badge variant="secondary" className="rounded-md">Expired</Badge>
  if (status === 'error') return <Badge variant="destructive" className="rounded-md">Error</Badge>
  return <Badge variant="outline" className="rounded-md">Not connected</Badge>
}

function sourceBadge(source: WorkItem['source']) {
  const label = source === 'codex' ? 'Codex' : source === 'github' ? 'GitHub' : 'Manual'
  return <Badge variant="outline" className="rounded-md">{label}</Badge>
}

function connectionSyncText(connection: SocialConnection) {
  const label = connection.provider === 'codex' ? 'Last webhook' : 'Last sync'
  const timestamp = connection.lastSyncAt ? format(new Date(connection.lastSyncAt), 'MMM d, h:mm a') : 'never'
  return `${label} ${timestamp}`
}

const guidedSteps = [
  {
    title: 'Connect accounts',
    copy: 'Start with LinkedIn for publishing, Codex for finished-work imports, and GitHub when you want repository proof.',
    icon: ShieldCheck,
    to: '/app/connections',
    action: 'Connections',
  },
  {
    title: 'Start a cycle',
    copy: 'Create one active cycle so incoming Codex, GitHub, and manual highlights stay attached to the right work window.',
    icon: CalendarClock,
    to: '/app/cycles',
    action: 'Cycles',
  },
  {
    title: 'Pick draft mode',
    copy: 'Per highlight drafts separate each selected item into its own variants. Cycle post drafts combine selected highlights into one broader update.',
    icon: Sparkles,
    to: '/app/highlights',
    action: 'Highlights',
  },
  {
    title: 'Approve publish',
    copy: 'Edit the generated variants, add images when useful, then approve only the LinkedIn drafts you want to publish.',
    icon: Send,
    to: '/app/editor',
    action: 'Draft editor',
  },
]

function GuidedSteps() {
  return (
    <section className="grid min-w-0 gap-4 rounded-lg border bg-muted/30 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-lg font-semibold">Workflow guide</h3>
          <p className="text-sm text-muted-foreground">Move through the workspace in this order when setting up a posting cycle.</p>
        </div>
        <Badge variant="secondary" className="rounded-md">Start here</Badge>
      </div>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {guidedSteps.map((step, index) => (
          <div key={step.title} className="grid min-w-0 gap-3 rounded-md border bg-background p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="grid size-9 place-items-center rounded-md bg-primary text-primary-foreground">
                <step.icon className="size-4" />
              </span>
              <span className="text-xs font-medium text-muted-foreground">Step {index + 1}</span>
            </div>
            <div className="grid gap-1">
              <h4 className="font-medium">{step.title}</h4>
              <p className="text-sm leading-6 text-muted-foreground">{step.copy}</p>
            </div>
            <Button variant="outline" size="sm" className="w-fit" asChild>
              <Link to={step.to}>
                {step.action}
                <ChevronRight className="size-4" />
              </Link>
            </Button>
          </div>
        ))}
      </div>
    </section>
  )
}

function demoSecret() {
  const bytes = new Uint8Array(32)
  window.crypto.getRandomValues(bytes)
  return btoa(String.fromCharCode(...bytes))
}

function toDateTimeLocalValue(date: Date) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60 * 1000)
  return local.toISOString().slice(0, 16)
}

function parseLocalDateTime(value: string) {
  if (!value) {
    return undefined
  }

  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? undefined : parsed
}

function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <nav className="grid gap-1">
      {navItems.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          end={item.end}
          onClick={onNavigate}
          className={({ isActive }) =>
            [
              'flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors',
              isActive ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
            ].join(' ')
          }
        >
          <item.icon className="size-4" />
          {item.label}
        </NavLink>
      ))}
    </nav>
  )
}

export function AppLayout() {
  const { user, signOut, loading } = useAuth()
  const [open, setOpen] = useState(false)

  if (loading) {
    return (
      <main className="grid min-h-screen place-items-center">
        <Loader2 className="size-6 animate-spin" />
      </main>
    )
  }

  if (!user) {
    return <Navigate to="/login" replace />
  }

  return (
    <div className="min-h-screen overflow-x-clip bg-background">
      <aside className="fixed inset-y-0 left-0 hidden w-72 border-r bg-card px-4 py-5 lg:block">
        <Link to="/app/connections" className="mb-8 flex items-center gap-3 font-semibold">
          <span className="grid size-9 place-items-center rounded-md bg-primary text-primary-foreground">P</span>
          Postify
        </Link>
        <NavLinks />
      </aside>

      <div className="min-w-0 lg:pl-72">
        <header className="sticky top-0 z-20 flex h-16 min-w-0 items-center justify-between gap-2 border-b bg-background/95 px-4 backdrop-blur sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <Sheet open={open} onOpenChange={setOpen}>
              <SheetTrigger asChild>
                <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Open navigation">
                  <Menu className="size-5" />
                </Button>
              </SheetTrigger>
              <SheetContent side="left" className="w-72">
                <div className="mb-8 flex items-center gap-3 font-semibold">
                  <span className="grid size-9 place-items-center rounded-md bg-primary text-primary-foreground">P</span>
                  Postify
                </div>
                <NavLinks onNavigate={() => setOpen(false)} />
              </SheetContent>
            </Sheet>
            <div className="min-w-0">
              <p className="text-sm text-muted-foreground">Workspace</p>
              <h1 className="truncate text-lg font-semibold sm:text-xl">Cycle publishing dashboard</h1>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="ghost" size="icon" asChild>
                  <Link to="/app/settings" aria-label="Open settings">
                    <Avatar className="size-9">
                      <AvatarImage src={user.photoURL} alt="" />
                      <AvatarFallback>{user.displayName.slice(0, 2).toUpperCase()}</AvatarFallback>
                    </Avatar>
                  </Link>
                </Button>
              </TooltipTrigger>
              <TooltipContent>Open settings</TooltipContent>
            </Tooltip>
            <Button variant="ghost" size="icon" onClick={signOut} aria-label="Sign out">
              <LogOut className="size-4" />
            </Button>
          </div>
        </header>
        <Outlet />
      </div>
    </div>
  )
}

export function DashboardPage() {
  const { user } = useAuth()
  const { activeCycle, connections, draftSet, loading, selectedWorkItems, workItems, publishJobs, workspaceState } = usePostify()
  const connected = connections.filter((connection) => connection.status === 'connected').length
  const draftVariants = draftSet?.variants || []
  const selectedDrafts = draftVariants.filter((variant) => variant.selected)
  const draftImages = draftVariants.filter((variant) => variant.imageUrl || variant.imagePath)
  const topScore = workItems.length ? Math.max(...workItems.map((item) => item.score)) : 0
  const latestJob = publishJobs[0]
  const linkedin = connections.find((connection) => connection.provider === 'linkedin')
  const instagram = connections.find((connection) => connection.provider === 'instagram')
  const cycleStart = activeCycle ? new Date(activeCycle.startAt).getTime() : 0
  const cycleEnd = activeCycle ? new Date(activeCycle.endAt).getTime() : 0
  const [now] = useState(() => Date.now())
  const cycleProgress =
    activeCycle && cycleEnd > cycleStart
      ? Math.min(100, Math.max(0, Math.round(((now - cycleStart) / (cycleEnd - cycleStart)) * 100)))
      : 0
  const hoursRemaining = activeCycle ? Math.max(0, Math.ceil((cycleEnd - now) / (60 * 60 * 1000))) : 0
  const sourceSummaries: Array<{ source: WorkItem['source']; label: string; icon: typeof Bot; detail: string }> = [
    { source: 'codex', label: 'Codex', icon: Bot, detail: 'Signed finished-work summaries' },
    { source: 'github', label: 'GitHub', icon: GitPullRequest, detail: 'Repository proof and activity' },
    { source: 'manual', label: 'Manual', icon: PencilLine, detail: 'User-added context and notes' },
  ]
  const platformDetails = [
    {
      provider: 'linkedin' as const,
      label: 'LinkedIn',
      icon: Share2,
      connection: linkedin,
      mode: 'Active publishing target',
      detail: linkedin?.status === 'connected' ? 'Ready for approved draft publishing.' : 'Connect OAuth before publishing.',
      proof: latestJob ? `Latest job: ${latestJob.status.replace('_', ' ')}` : 'No publish jobs yet.',
    },
    {
      provider: 'instagram' as const,
      label: 'Instagram',
      icon: Share2,
      connection: instagram,
      mode: 'Media channel readiness',
      detail:
        instagram?.status === 'connected'
          ? 'OAuth is connected; publishing remains disabled until Instagram posting is enabled.'
          : 'Connect Meta OAuth when Instagram publishing is ready.',
      proof: `${draftImages.length} draft image${draftImages.length === 1 ? '' : 's'} available for media testing.`,
    },
  ]

  return (
    <main className="grid gap-6 p-4 sm:p-6">
      <PageHeader
        label="Dashboard"
        title="Workspace health, source coverage, and publishing readiness."
        copy="Track whether Codex, GitHub, LinkedIn, and Instagram are ready, then move through highlights and drafts with the current cycle context."
      />

      <GuidedSteps />

      {loading ? (
        <Alert>
          <Loader2 className="size-4 animate-spin" />
          <AlertTitle>Loading workspace</AlertTitle>
          <AlertDescription>Postify is reading your private Firebase workspace.</AlertDescription>
        </Alert>
      ) : null}

      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {[
          { label: 'Connections', value: `${connected}/${connections.length}`, detail: 'OAuth, bridge, and source health', icon: ShieldCheck },
          { label: 'Highlights', value: String(workItems.length), detail: `${selectedWorkItems.length} selected for drafting`, icon: Sparkles },
          { label: 'Drafts', value: String(draftVariants.length), detail: `${selectedDrafts.length} selected, ${draftImages.length} with images`, icon: PencilLine },
          { label: 'Top score', value: `${topScore}%`, detail: `Streak ${user?.currentStreak || 0}, stage ${workspaceState?.currentStage || 'not started'}`, icon: CheckCircle2 },
        ].map((metric) => (
          <Card key={metric.label} className="rounded-lg">
            <CardContent className="grid gap-4 p-5">
              <div className="flex items-center justify-between gap-3">
                <span className="grid size-10 place-items-center rounded-md border bg-muted">
                  <metric.icon className="size-5" />
                </span>
                <strong className="text-3xl">{metric.value}</strong>
              </div>
              <div>
                <p className="font-medium">{metric.label}</p>
                <p className="text-sm leading-6 text-muted-foreground">{metric.detail}</p>
              </div>
            </CardContent>
          </Card>
        ))}
      </section>

      <section className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Card className="rounded-lg">
          <CardHeader>
            <CardTitle>Cycle status</CardTitle>
            <CardDescription>Current window, reminder state, and next cycle step.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            {activeCycle ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-medium">{formatCycleLabel(activeCycle.cadence)} cycle</p>
                    <p className="text-sm text-muted-foreground">
                      Ends {format(new Date(activeCycle.endAt), 'MMM d, yyyy h:mm a')} - {hoursRemaining}h left
                    </p>
                  </div>
                  <Badge variant="secondary" className="rounded-md">{activeCycle.status.replace('_', ' ')}</Badge>
                </div>
                <Progress value={cycleProgress} />
                <div className="grid gap-3 sm:grid-cols-4">
                  {['Collect', 'Rank', 'Draft', 'Publish'].map((stage, index) => (
                    <div key={stage} className="rounded-md border p-3">
                      <p className="text-xs text-muted-foreground">Stage {index + 1}</p>
                      <p className="font-medium">{stage}</p>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <div className="grid gap-3">
                <p className="text-muted-foreground">No active cycle is running.</p>
                <Button className="w-fit" asChild>
                  <Link to="/app/cycles">
                    <CalendarClock className="size-4" />
                    Create cycle
                  </Link>
                </Button>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="rounded-lg">
          <CardHeader>
            <CardTitle>Connection health</CardTitle>
            <CardDescription>Every account and intake path used by the workspace.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3">
            {connections.map((connection) => {
              const Icon = connectionIcon(connection.provider)

              return (
                <div key={connection.provider} className="grid gap-3 rounded-md border p-3 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:items-center">
                  <span className="grid size-10 place-items-center rounded-md bg-muted">
                    <Icon className="size-5" />
                  </span>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-medium">{connection.label}</p>
                      {statusBadge(connection.status)}
                    </div>
                    <p className="text-sm text-muted-foreground">
                      {connection.accountName || connection.description}
                    </p>
                    <p className="text-xs text-muted-foreground">{connectionSyncText(connection)}</p>
                  </div>
                  <Button variant="outline" size="sm" asChild>
                    <Link to="/app/connections">
                      Manage
                      <ChevronRight className="size-4" />
                    </Link>
                  </Button>
                </div>
              )
            })}
          </CardContent>
        </Card>
      </section>

      <section className="grid gap-4 xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <Card className="rounded-lg">
          <CardHeader>
            <CardTitle>Highlight sources</CardTitle>
            <CardDescription>Codex, GitHub, and manual work entering the cycle.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3">
            {sourceSummaries.map((source) => {
              const items = workItems.filter((item) => item.source === source.source)
              const selected = items.filter((item) => item.selected).length
              const best = items.length ? Math.max(...items.map((item) => item.score)) : 0

              return (
                <div key={source.source} className="grid gap-3 rounded-md border p-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <span className="grid size-10 place-items-center rounded-md bg-muted">
                        <source.icon className="size-5" />
                      </span>
                      <div>
                        <p className="font-medium">{source.label}</p>
                        <p className="text-sm text-muted-foreground">{source.detail}</p>
                      </div>
                    </div>
                    {sourceBadge(source.source)}
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-sm">
                    <div className="rounded-md bg-muted p-2">
                      <p className="text-muted-foreground">Items</p>
                      <p className="font-semibold">{items.length}</p>
                    </div>
                    <div className="rounded-md bg-muted p-2">
                      <p className="text-muted-foreground">Selected</p>
                      <p className="font-semibold">{selected}</p>
                    </div>
                    <div className="rounded-md bg-muted p-2">
                      <p className="text-muted-foreground">Best</p>
                      <p className="font-semibold">{best}%</p>
                    </div>
                  </div>
                </div>
              )
            })}
          </CardContent>
        </Card>

        <Card className="rounded-lg">
          <CardHeader>
            <CardTitle>Latest highlights</CardTitle>
            <CardDescription>Highest-ranked work currently visible to drafting.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3">
            {workItems.length ? (
              workItems.slice(0, 5).map((item) => (
                <div key={item.id} className="grid gap-2 rounded-md border p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {sourceBadge(item.source)}
                      <Badge variant={item.selected ? 'secondary' : 'outline'} className="rounded-md">
                        {item.selected ? 'Selected' : 'Not selected'}
                      </Badge>
                    </div>
                    <strong>{item.score}%</strong>
                  </div>
                  <div>
                    <p className="font-medium">{item.title}</p>
                    <p className="line-clamp-2 text-sm leading-6 text-muted-foreground">{item.summary}</p>
                  </div>
                </div>
              ))
            ) : (
          <div className="grid min-w-0 gap-3 rounded-md border p-4">
                <p className="font-medium">No highlights yet</p>
                <p className="text-sm text-muted-foreground">Create a Codex bridge, connect GitHub, or add a manual highlight.</p>
              </div>
            )}
            <Button variant="outline" className="justify-between" asChild>
              <Link to="/app/highlights">
                Review highlights
                <ChevronRight className="size-4" />
              </Link>
            </Button>
          </CardContent>
        </Card>
      </section>

      <section className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Card className="rounded-lg">
          <CardHeader>
            <CardTitle>Draft readiness</CardTitle>
            <CardDescription>Generated variants, selected drafts, and media attachments.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3">
            <div className="grid gap-3 sm:grid-cols-3">
              {[
                { label: 'Variants', value: draftVariants.length },
                { label: 'Selected', value: selectedDrafts.length },
                { label: 'Images', value: draftImages.length },
              ].map((item) => (
                <div key={item.label} className="rounded-md border p-3">
                  <p className="text-sm text-muted-foreground">{item.label}</p>
                  <p className="text-2xl font-semibold">{item.value}</p>
                </div>
              ))}
            </div>
            {draftSet ? (
              <div className="rounded-md border p-3">
                <p className="text-sm text-muted-foreground">
                  Draft set created {format(new Date(draftSet.createdAt), 'MMM d, h:mm a')}
                </p>
                <div className="mt-3 grid gap-2">
                  {draftVariants.slice(0, 3).map((variant) => (
                    <div key={variant.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-muted p-2 text-sm">
                      <span>{variant.tone}</span>
                      <div className="flex items-center gap-2">
                        {variant.imageUrl || variant.imagePath ? <Badge variant="outline" className="rounded-md">Image</Badge> : null}
                        <Badge variant={variant.selected ? 'secondary' : 'outline'} className="rounded-md">
                          {variant.selected ? 'Selected' : 'Draft'}
                        </Badge>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="rounded-md border p-3">
                <p className="font-medium">No draft set yet</p>
                <p className="text-sm text-muted-foreground">Generate drafts from selected highlights when the shortlist is ready.</p>
              </div>
            )}
            <Button variant="outline" className="justify-between" asChild>
              <Link to="/app/editor">
                Open draft editor
                <ChevronRight className="size-4" />
              </Link>
            </Button>
          </CardContent>
        </Card>

        <Card className="rounded-lg">
          <CardHeader>
            <CardTitle>LinkedIn and Instagram</CardTitle>
            <CardDescription>Platform readiness and publishing constraints.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3">
            {platformDetails.map((platform) => (
              <div key={platform.provider} className="grid gap-3 rounded-md border p-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <span className="grid size-10 place-items-center rounded-md bg-muted">
                      <platform.icon className="size-5" />
                    </span>
                    <div>
                      <p className="font-medium">{platform.label}</p>
                      <p className="text-sm text-muted-foreground">{platform.mode}</p>
                    </div>
                  </div>
                  {statusBadge(platform.connection?.status || 'not_connected')}
                </div>
                <div className="grid gap-1 text-sm leading-6 text-muted-foreground">
                  <p>{platform.detail}</p>
                  <p>{platform.proof}</p>
                  <p>Account: {platform.connection?.accountName || 'not connected'}</p>
                </div>
              </div>
            ))}
            {latestJob ? (
              <Alert>
                <CheckCircle2 className="size-4" />
                <AlertTitle>Latest LinkedIn job</AlertTitle>
                <AlertDescription>
                  {latestJob.workTitle} is {latestJob.status.replace('_', ' ')}.
                </AlertDescription>
              </Alert>
            ) : null}
          </CardContent>
        </Card>
      </section>
    </main>
  )
}

export function ConnectionsPage() {
  const { connections, connectProvider, disconnectProvider, syncGithubNow } = usePostify()
  const { user, isDemoMode } = useAuth()
  const [codexBridge, setCodexBridge] = useState<CodexBridgeSetup | null>(null)
  const [creatingCodexBridge, setCreatingCodexBridge] = useState(false)
  const [syncingGithub, setSyncingGithub] = useState(false)

  async function handleCreateCodexBridge() {
    setCreatingCodexBridge(true)

    try {
      let setup: CodexBridgeSetup

      if (!isDemoMode) {
        if (!user || !firebaseFunctions) {
          throw new Error('Sign in with Firebase before creating a production Codex bridge.')
        }

        setup = (await httpsCallable<Record<string, never>, CodexBridgeSetup>(firebaseFunctions, 'createCodexBridge')({})).data
      } else {
        const demoBridgeId = `demo-${Date.now().toString(36)}`
        setup = {
          bridgeId: demoBridgeId,
          webhookUrl: getCodexWebhookUrl(demoBridgeId),
          secret: demoSecret(),
          signatureHeader: 'x-postify-signature',
        }
      }

      setCodexBridge(setup)
      if (isDemoMode) {
        await connectProvider('codex')
      }
      return setup
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not create Codex bridge')
      return null
    } finally {
      setCreatingCodexBridge(false)
    }
  }

  async function copyText(value: string, label: string) {
    await navigator.clipboard.writeText(value)
    toast.success(`${label} copied`)
  }

  async function copyPrompt() {
    const setup = codexBridge || (await handleCreateCodexBridge())

    if (!setup) {
      return
    }

    await navigator.clipboard.writeText(buildCodexAutomationPrompt(setup.webhookUrl, setup.secret))
    toast.success('Codex automation prompt copied')
  }

  async function handleDisconnectProvider(provider: SocialConnection['provider']) {
    try {
      await disconnectProvider(provider)

      if (provider === 'codex') {
        setCodexBridge(null)
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : `Could not disconnect ${provider}`)
    }
  }

  async function handleGithubSync() {
    setSyncingGithub(true)

    try {
      await syncGithubNow()
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not sync GitHub'
      toast.message(message)
    } finally {
      setSyncingGithub(false)
    }
  }

  return (
    <main className="grid gap-6 p-4 sm:p-6">
      <PageHeader
        label="Connections"
        title="Connect the places your work and posts live."
        copy="OAuth and webhooks stay server-side; the browser only sees safe metadata and connection health."
      />

      <GuidedSteps />

      <div className="grid gap-4 xl:grid-cols-2">
        {connections.map((connection) => {
          const Icon = connectionIcon(connection.provider)
          const oauthProvider = connection.provider === 'codex' ? null : connection.provider

          return (
            <Card key={connection.provider} className="rounded-lg">
              <CardHeader>
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="flex min-w-0 gap-3">
                    <span className="grid size-11 place-items-center rounded-md border bg-muted">
                      <Icon className="size-5" />
                    </span>
                    <div className="min-w-0">
                      <CardTitle>{connection.label}</CardTitle>
                      <CardDescription>{connection.description}</CardDescription>
                    </div>
                  </div>
                  {statusBadge(connection.status)}
                </div>
              </CardHeader>
              <CardContent className="grid gap-4">
                <div className="grid gap-2 rounded-md border p-4 text-sm">
                  <span className="text-muted-foreground">Account</span>
                  <strong>{connection.accountName || 'Not connected yet'}</strong>
                  <span className="text-muted-foreground">{connectionSyncText(connection)}</span>
                </div>
                {connection.provider === 'codex' && codexBridge ? (
                  <div className="grid gap-3 rounded-md border p-4">
                    <div className="grid gap-2">
                      <Label htmlFor="codex-webhook-url">Webhook URL</Label>
                      <div className="flex min-w-0 gap-2">
                        <Input id="codex-webhook-url" readOnly value={codexBridge.webhookUrl} className="font-mono text-xs" />
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              variant="outline"
                              size="icon"
                              onClick={() => copyText(codexBridge.webhookUrl, 'Webhook URL')}
                              aria-label="Copy webhook URL"
                            >
                              <Copy className="size-4" />
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>Copy webhook URL</TooltipContent>
                        </Tooltip>
                      </div>
                    </div>
                    <div className="grid gap-2">
                      <Label htmlFor="codex-signing-secret">Signing secret</Label>
                      <div className="flex min-w-0 gap-2">
                        <Input id="codex-signing-secret" readOnly value={codexBridge.secret} className="font-mono text-xs" />
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              variant="outline"
                              size="icon"
                              onClick={() => copyText(codexBridge.secret, 'Signing secret')}
                              aria-label="Copy signing secret"
                            >
                              <Copy className="size-4" />
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>Copy signing secret</TooltipContent>
                        </Tooltip>
                      </div>
                    </div>
                  </div>
                ) : null}
                <div className="flex flex-wrap gap-2">
                  {connection.provider === 'codex' ? (
                    <>
                      <Button onClick={handleCreateCodexBridge} disabled={creatingCodexBridge}>
                        {creatingCodexBridge ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
                        {codexBridge ? 'Rotate Codex bridge' : 'Create Codex bridge'}
                      </Button>
                      <Button variant="outline" onClick={copyPrompt} disabled={creatingCodexBridge}>
                        <Copy className="size-4" />
                        Copy automation prompt
                      </Button>
                    </>
                  ) : (
                    <>
                      <Button
                        onClick={() => {
                          if (!isDemoMode && user && oauthProvider) {
                            window.location.assign(getOAuthStartUrl(oauthProvider, user.uid))
                            return
                          }

                          connectProvider(connection.provider)
                        }}
                      >
                        <RefreshCw className="size-4" />
                        {connection.nextAction}
                      </Button>
                      {connection.provider === 'github' ? (
                        <Button
                          variant="outline"
                          onClick={handleGithubSync}
                          disabled={syncingGithub || connection.status !== 'connected'}
                        >
                          {syncingGithub ? <Loader2 className="size-4 animate-spin" /> : <GitPullRequest className="size-4" />}
                          Sync now
                        </Button>
                      ) : null}
                    </>
                  )}
                  <Button variant="outline" onClick={() => handleDisconnectProvider(connection.provider)}>
                    Disconnect
                  </Button>
                </div>
              </CardContent>
            </Card>
          )
        })}
      </div>
    </main>
  )
}

export function CyclesPage() {
  const { activeCycle, cycles, createCycle } = usePostify()
  const [cadence, setCadence] = useState<CycleCadence>('weekly')
  const [customEnd, setCustomEnd] = useState('')
  const [creatingCycle, setCreatingCycle] = useState(false)
  const [createdCycleMessage, setCreatedCycleMessage] = useState<string>()
  const createCycleInFlightRef = useRef(false)
  const [now] = useState(() => Date.now())
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone
  const minimumCustomEnd = toDateTimeLocalValue(new Date(now + 60 * 1000))
  const customEndDate = parseLocalDateTime(customEnd)
  const customEndInvalid = cadence === 'custom' && (!customEndDate || customEndDate.getTime() <= now)
  const cycleStart = activeCycle ? new Date(activeCycle.startAt).getTime() : 0
  const cycleEnd = activeCycle ? new Date(activeCycle.endAt).getTime() : 0
  const cycleProgress =
    activeCycle && cycleEnd > cycleStart ? Math.min(100, Math.max(0, Math.round(((now - cycleStart) / (cycleEnd - cycleStart)) * 100))) : 0
  const cycleHistory = activeCycle ? cycles.filter((cycle) => cycle.id !== activeCycle.id) : cycles

  async function startCycle() {
    if (createCycleInFlightRef.current) {
      return
    }

    if (activeCycle) {
      toast.message('A cycle is already active. Finish it before creating another one.')
      return
    }

    if (customEndInvalid) {
      toast.error('Choose a future end date for the custom cycle.')
      return
    }

    createCycleInFlightRef.current = true
    setCreatingCycle(true)
    setCreatedCycleMessage(undefined)

    try {
      const cycle = await createCycle(cadence, cadence === 'custom' ? customEndDate : undefined)
      const message = `${formatCycleLabel(cycle.cadence)} cycle created. Ends ${format(new Date(cycle.endAt), 'MMM d, yyyy h:mm a')}.`
      setCustomEnd('')
      setCreatedCycleMessage(message)
      toast.success('Cycle created')
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not create cycle'

      if (message.toLowerCase().includes('active cycle')) {
        toast.message(message)
      } else {
        toast.error(message)
      }
    } finally {
      createCycleInFlightRef.current = false
      setCreatingCycle(false)
    }
  }

  return (
    <main className="grid gap-6 p-4 sm:p-6">
      <PageHeader
        label="Cycles"
        title="Manage one active publishing cycle at a time."
        copy="Cycles define the collection window, reminder timing, highlight review, and final publish history."
      />

      <section className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Card className="rounded-lg">
          <CardHeader>
            <CardTitle>Current cycle</CardTitle>
            <CardDescription>The active collection window for this workspace.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            {activeCycle ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-semibold">{formatCycleLabel(activeCycle.cadence)} cycle</p>
                    <p className="text-sm text-muted-foreground">
                      {format(new Date(activeCycle.startAt), 'MMM d, yyyy h:mm a')} to{' '}
                      {format(new Date(activeCycle.endAt), 'MMM d, yyyy h:mm a')}
                    </p>
                  </div>
                  <Badge variant="secondary" className="rounded-md">{activeCycle.status.replace('_', ' ')}</Badge>
                </div>
                <Progress value={cycleProgress} />
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="rounded-md border p-3">
                    <p className="text-sm text-muted-foreground">Progress</p>
                    <p className="text-2xl font-semibold">{cycleProgress}%</p>
                  </div>
                  <div className="rounded-md border p-3">
                    <p className="text-sm text-muted-foreground">Reminder</p>
                    <p className="font-medium">{activeCycle.reminderSentAt ? 'Sent' : 'Pending'}</p>
                  </div>
                  <div className="rounded-md border p-3">
                    <p className="text-sm text-muted-foreground">Next step</p>
                    <p className="font-medium">{activeCycle.status === 'ending_soon' ? 'Review' : 'Collect'}</p>
                  </div>
                </div>
              </>
            ) : (
              <div className="grid gap-3 rounded-md border p-4">
                <CalendarClock className="size-5 text-muted-foreground" />
                <p className="font-medium">No active cycle</p>
                <p className="text-sm leading-6 text-muted-foreground">Create a cycle when you are ready to collect finished work.</p>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="rounded-lg">
          <CardHeader>
            <CardTitle>New cycle</CardTitle>
            <CardDescription>{activeCycle ? 'A new cycle can start after the current cycle finishes.' : 'Select a cadence or set a custom future end date.'}</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            {creatingCycle ? (
              <Alert>
                <Loader2 className="size-4 animate-spin" />
                <AlertTitle>Creating cycle</AlertTitle>
                <AlertDescription>Postify is creating the cycle and checking for active overlaps.</AlertDescription>
              </Alert>
            ) : null}
            {createdCycleMessage ? (
              <Alert>
                <CheckCircle2 className="size-4" />
                <AlertTitle>Cycle created</AlertTitle>
                <AlertDescription>{createdCycleMessage}</AlertDescription>
              </Alert>
            ) : null}
            {activeCycle ? (
              <Alert>
                <CalendarClock className="size-4" />
                <AlertTitle>Active cycle already running</AlertTitle>
                <AlertDescription>
                  Postify keeps one active cycle per workspace so highlights, drafts, and reminders stay attached to the right window.
                </AlertDescription>
              </Alert>
            ) : null}
            <div className="grid gap-4 md:grid-cols-[minmax(0,220px)_minmax(0,1fr)_auto]">
              <Select
                value={cadence}
                onValueChange={(value) => {
                  setCadence(value as CycleCadence)
                  setCreatedCycleMessage(undefined)
                  if (value !== 'custom') {
                    setCustomEnd('')
                  }
                }}
                disabled={Boolean(activeCycle) || creatingCycle}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Cycle cadence" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="2_days">2 days</SelectItem>
                  <SelectItem value="5_days">5 days</SelectItem>
                  <SelectItem value="weekly">Weekly</SelectItem>
                  <SelectItem value="monthly">Monthly</SelectItem>
                  <SelectItem value="custom">Custom</SelectItem>
                </SelectContent>
              </Select>
              <Input
                type="datetime-local"
                value={customEnd}
                onChange={(event) => setCustomEnd(event.target.value)}
                min={minimumCustomEnd}
                disabled={cadence !== 'custom' || Boolean(activeCycle) || creatingCycle}
                aria-label="Custom cycle end"
              />
              <Button type="button" className="w-full md:w-auto" onClick={() => void startCycle()} disabled={creatingCycle}>
                {creatingCycle ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
                {creatingCycle ? 'Creating cycle' : activeCycle ? 'Cycle already active' : 'Create cycle'}
              </Button>
            </div>
            <p className="text-sm text-muted-foreground">
              Custom cycle times use your browser timezone: {timezone}.
            </p>
            {customEndInvalid ? <p className="text-sm text-destructive">Choose a valid future end date for the custom cycle.</p> : null}
          </CardContent>
        </Card>
      </section>

      <div className="grid gap-4">
        <div>
          <h3 className="text-lg font-semibold">Cycle history</h3>
          <p className="text-sm text-muted-foreground">Completed, missed, and published cycles stay here for review.</p>
        </div>
        {cycleHistory.length ? (
          cycleHistory.map((cycle) => (
            <Card key={cycle.id} className="rounded-lg">
              <CardContent className="grid gap-4 p-5 md:grid-cols-[minmax(0,1fr)_auto_auto] md:items-center">
                <div>
                  <p className="font-semibold">{formatCycleLabel(cycle.cadence)} cycle</p>
                  <p className="text-sm text-muted-foreground">
                    {format(new Date(cycle.startAt), 'MMM d')} to {format(new Date(cycle.endAt), 'MMM d, yyyy')}
                  </p>
                </div>
                <Badge variant="outline" className="w-fit rounded-md">{cycle.status.replace('_', ' ')}</Badge>
                <p className="text-sm text-muted-foreground">
                  Reminder {cycle.reminderSentAt ? format(new Date(cycle.reminderSentAt), 'MMM d, h:mm a') : 'not sent'}
                </p>
              </CardContent>
            </Card>
          ))
        ) : (
          <Card className="rounded-lg">
            <CardContent className="grid gap-2 p-5">
              <p className="font-medium">No previous cycles</p>
              <p className="text-sm text-muted-foreground">Once a cycle is published or closed, it will appear here.</p>
            </CardContent>
          </Card>
        )}
      </div>
    </main>
  )
}

export function HighlightsPage() {
  const navigate = useNavigate()
  const { workItems, toggleWorkItem, removeWorkItem, addManualWorkItem, generateDrafts } = usePostify()
  const [manual, setManual] = useState({ title: '', summary: '', impact: '' })
  const [draftMode, setDraftMode] = useState<DraftMode>('per_highlight')
  const [generatingDrafts, setGeneratingDrafts] = useState(false)

  async function addManual() {
    if (!manual.title || !manual.summary || !manual.impact) {
      toast.error('Add a title, summary, and impact first')
      return
    }

    try {
      await addManualWorkItem(manual)
      setManual({ title: '', summary: '', impact: '' })
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not add highlight')
    }
  }

  async function proceed() {
    setGeneratingDrafts(true)

    try {
      await generateDrafts(draftMode)
      navigate('/app/editor')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not generate drafts')
    } finally {
      setGeneratingDrafts(false)
    }
  }

  async function removeHighlight(workItemId: string) {
    try {
      await removeWorkItem(workItemId)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not remove highlight')
    }
  }

  return (
    <main className="grid gap-6 p-4 sm:p-6">
      <PageHeader
        label="Highlights"
        title="Pick the work that deserves a public update."
        copy="Codex summaries, GitHub activity, and manual notes are ranked before drafting."
      />

      <div className="flex flex-wrap items-center gap-3">
        <Tabs value={draftMode} onValueChange={(value) => setDraftMode(value as DraftMode)}>
          <TabsList>
            <TabsTrigger value="per_highlight">Per highlight</TabsTrigger>
            <TabsTrigger value="cycle">Cycle post</TabsTrigger>
          </TabsList>
        </Tabs>
        <Button variant="outline" onClick={proceed} disabled={generatingDrafts}>
          {generatingDrafts ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
          Generate LinkedIn drafts
        </Button>
        <p className="max-w-2xl text-sm leading-6 text-muted-foreground">
          Per highlight creates separate variants for each selected highlight. Cycle post combines selected highlights into one broader update.
        </p>
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(280px,380px)]">
        <div className="grid gap-4">
          {workItems.length ? (
            workItems.map((item) => (
              <Card key={item.id} className="rounded-lg">
                <CardContent className="grid gap-4 p-5 md:grid-cols-[auto_minmax(0,1fr)_auto]">
                  <Checkbox
                    checked={item.selected}
                    onCheckedChange={() => {
                      void toggleWorkItem(item.id)
                    }}
                    aria-label={`Select ${item.title}`}
                  />
                  <div className="grid min-w-0 gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      {sourceBadge(item.source)}
                      <Badge className="rounded-md bg-secondary text-secondary-foreground">{item.score}% match</Badge>
                    </div>
                    <div>
                      <h2 className="overflow-anywhere text-xl font-semibold">{item.title}</h2>
                      <p className="overflow-anywhere mt-2 leading-7 text-muted-foreground">{item.summary}</p>
                    </div>
                    <p className="overflow-anywhere font-medium">Impact: {item.impact}</p>
                    {item.suggestionReason ? (
                      <p className="rounded-md border bg-muted/30 p-3 text-sm text-muted-foreground">{item.suggestionReason}</p>
                    ) : null}
                    <div className="flex flex-wrap gap-2">
                      {item.evidence.map((proof) => (
                        <Badge key={proof} variant="outline" className="h-auto max-w-full whitespace-normal rounded-md text-left leading-5">{proof}</Badge>
                      ))}
                      {item.evidenceLinks?.map((proof) => (
                        <Badge key={proof} variant="outline" className="h-auto max-w-full whitespace-normal rounded-md text-left leading-5">
                          <a href={proof} target="_blank" rel="noreferrer">Proof link</a>
                        </Badge>
                      ))}
                    </div>
                    {item.scoreBreakdown ? (
                      <div className="grid gap-2 sm:grid-cols-5">
                        {Object.entries(item.scoreBreakdown).map(([label, value]) => (
                          <div key={label} className="rounded-md border p-2 text-xs">
                            <p className="capitalize text-muted-foreground">{label}</p>
                            <p className="font-semibold">{value}%</p>
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </div>
                  <div className="grid min-w-28 justify-items-end gap-3">
                    <Progress value={item.score} className="w-full min-w-28" />
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button
                          variant="outline"
                          size="icon-sm"
                          className="text-destructive hover:text-destructive"
                          aria-label={`Remove ${item.title}`}
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>Remove this highlight?</AlertDialogTitle>
                          <AlertDialogDescription>
                            This removes the highlight from your workspace and removes draft variants generated from it.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancel</AlertDialogCancel>
                          <AlertDialogAction variant="destructive" onClick={() => void removeHighlight(item.id)}>
                            <Trash2 className="size-4" />
                            Remove highlight
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  </div>
                </CardContent>
              </Card>
            ))
          ) : (
            <Card className="rounded-lg">
              <CardContent className="grid gap-3 p-6">
                <Bot className="size-5 text-muted-foreground" />
                <p className="font-medium">No highlights yet.</p>
                <p className="text-sm leading-6 text-muted-foreground">
                  Add a manual highlight here, or create a Codex bridge in Connections and send a signed work summary.
                </p>
              </CardContent>
            </Card>
          )}
        </div>

        <Card className="rounded-lg">
          <CardHeader>
            <CardTitle>Custom work post</CardTitle>
            <CardDescription>Add a highlight that did not come from Codex or GitHub.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            <Input
              placeholder="Title"
              value={manual.title}
              onChange={(event) => setManual((current) => ({ ...current, title: event.target.value }))}
            />
            <Textarea
              placeholder="What happened?"
              value={manual.summary}
              onChange={(event) => setManual((current) => ({ ...current, summary: event.target.value }))}
            />
            <Textarea
              placeholder="Why did it matter?"
              value={manual.impact}
              onChange={(event) => setManual((current) => ({ ...current, impact: event.target.value }))}
            />
            <Button onClick={addManual}>
              <Plus className="size-4" />
              Add highlight
            </Button>
          </CardContent>
        </Card>
      </div>
    </main>
  )
}

export function DraftEditorPage() {
  const {
    draftSet,
    generateDrafts,
    updateDraftBody,
    updateDraftImage,
    updateDraftImageAltText,
    toggleDraft,
    removeDraft,
    publishSelected,
  } = usePostify()
  const [acceptedTerms, setAcceptedTerms] = useState(false)
  const [uploadingImageVariantId, setUploadingImageVariantId] = useState<string | null>(null)
  const [draftMode, setDraftMode] = useState<DraftMode>('per_highlight')

  async function regenerateDrafts() {
    try {
      await generateDrafts(draftMode)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not generate drafts')
    }
  }

  if (!draftSet) {
    return (
      <main className="grid gap-6 p-4 sm:p-6">
        <PageHeader
          label="Draft editor"
          title="Generate drafts after selecting highlights."
          copy="Drafts are saved as editable variants before any platform publish job is created."
        />
        <Card className="rounded-lg">
          <CardContent className="grid gap-4 p-6">
            <p className="text-muted-foreground">No draft set exists yet.</p>
            <div className="flex flex-wrap items-center gap-3">
              <Tabs value={draftMode} onValueChange={(value) => setDraftMode(value as DraftMode)}>
                <TabsList>
                  <TabsTrigger value="per_highlight">Per highlight</TabsTrigger>
                  <TabsTrigger value="cycle">Cycle post</TabsTrigger>
                </TabsList>
              </Tabs>
              <Button className="w-fit" onClick={regenerateDrafts}>
                <Sparkles className="size-4" />
                Generate from selected highlights
              </Button>
            </div>
          </CardContent>
        </Card>
      </main>
    )
  }

  const linkedinVariants = draftSet.variants.filter((variant) => variant.platform === 'linkedin')
  const linkedinSelected = linkedinVariants.some((variant) => variant.selected)

  function setLinkedIn(checked: boolean) {
    linkedinVariants.forEach((variant) => {
      if (variant.selected !== checked) {
        void toggleDraft(variant.id)
      }
    })
  }

  async function publish() {
    try {
      await publishSelected(acceptedTerms)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not publish selected drafts')
    }
  }

  async function changeImage(variantId: string, file: File | null) {
    setUploadingImageVariantId(variantId)

    try {
      await updateDraftImage(variantId, file)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not update image')
    } finally {
      setUploadingImageVariantId(null)
    }
  }

  async function removeVariant(variantId: string) {
    try {
      await removeDraft(variantId)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not remove draft')
    }
  }

  return (
    <main className="grid gap-6 p-4 sm:p-6">
      <PageHeader
        label="Draft editor"
        title="Edit platform-specific drafts before the final approval."
        copy="Public beta is LinkedIn-only while Instagram/Meta publishing is disabled."
      />

      <Card className="rounded-lg">
        <CardContent className="grid gap-4 p-5 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
          <div className="flex flex-wrap gap-3">
            {draftSet.mode ? <Badge variant="secondary" className="rounded-md">{draftSet.mode === 'cycle' ? 'Cycle post' : 'Per highlight'}</Badge> : null}
            {draftSet.model ? <Badge variant="outline" className="rounded-md">{draftSet.model}</Badge> : null}
            {draftSet.safetyNotes?.length ? <Badge variant="outline" className="rounded-md">{draftSet.safetyNotes.length} safety note{draftSet.safetyNotes.length === 1 ? '' : 's'}</Badge> : null}
            <Label className="flex items-center gap-2">
              <Checkbox checked={linkedinSelected} onCheckedChange={(checked) => setLinkedIn(Boolean(checked))} />
              LinkedIn
            </Label>
          </div>
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button disabled={!linkedinSelected}>
                <Send className="size-4" />
                Publish selected
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Publish on behalf of this user?</AlertDialogTitle>
                <AlertDialogDescription>
                  Postify will create server-side publish jobs for the checked LinkedIn drafts only.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <Label className="flex items-start gap-3 text-sm">
                <Checkbox checked={acceptedTerms} onCheckedChange={(checked) => setAcceptedTerms(Boolean(checked))} />
                I confirm I reviewed the content and allow Postify to publish selected LinkedIn drafts.
              </Label>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction onClick={publish}>Confirm publish</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </CardContent>
      </Card>

      {linkedinVariants.length ? (
        <div className="grid gap-4">
          {linkedinVariants.map((variant) => (
            <DraftVariantEditor
              key={variant.id}
              variant={variant}
              onBodyChange={updateDraftBody}
              onImageAltTextChange={updateDraftImageAltText}
              onImageChange={changeImage}
              onRemove={removeVariant}
              onToggle={toggleDraft}
              imageUploading={uploadingImageVariantId === variant.id}
            />
          ))}
        </div>
      ) : (
        <Card className="rounded-lg">
          <CardContent className="grid gap-4 p-6">
            <p className="text-muted-foreground">No LinkedIn drafts remain in this set.</p>
            <Button
              className="w-fit"
              onClick={regenerateDrafts}
            >
              <Sparkles className="size-4" />
              Generate from selected highlights
            </Button>
          </CardContent>
        </Card>
      )}
    </main>
  )
}

function DraftVariantEditor({
  variant,
  imageUploading,
  onBodyChange,
  onImageAltTextChange,
  onImageChange,
  onRemove,
  onToggle,
}: {
  variant: DraftVariant
  imageUploading: boolean
  onBodyChange: (variantId: string, body: string) => void | Promise<void>
  onImageAltTextChange: (variantId: string, altText: string) => void | Promise<void>
  onImageChange: (variantId: string, file: File | null) => void | Promise<void>
  onRemove: (variantId: string) => void | Promise<void>
  onToggle: (variantId: string) => void | Promise<void>
}) {
  const imageInputId = `image-${variant.id}`

  return (
    <Card className="rounded-lg">
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <CardTitle>{variant.tone}</CardTitle>
            <CardDescription>LinkedIn text post</CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Tooltip>
              <TooltipTrigger asChild>
                <Label className="flex items-center gap-2">
                  <Checkbox
                    checked={variant.selected}
                    onCheckedChange={() => {
                      void onToggle(variant.id)
                    }}
                    aria-label={`Select ${variant.tone}`}
                  />
                  Select
                </Label>
              </TooltipTrigger>
              <TooltipContent>Include this variant</TooltipContent>
            </Tooltip>
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button
                  variant="outline"
                  size="icon-sm"
                  className="text-destructive hover:text-destructive"
                  aria-label={`Remove ${variant.tone}`}
                >
                  <Trash2 className="size-4" />
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Remove this draft?</AlertDialogTitle>
                  <AlertDialogDescription>
                    This removes the draft variant from the current draft set and deletes its attached image.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction variant="destructive" onClick={() => void onRemove(variant.id)}>
                    <Trash2 className="size-4" />
                    Remove draft
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        </div>
      </CardHeader>
      <CardContent className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(260px,340px)]">
        <div className="grid min-w-0 gap-3">
          <Textarea
            value={variant.body}
            onChange={(event) => {
              void onBodyChange(variant.id, event.target.value)
            }}
            rows={9}
          />
          <div className="flex min-w-0 flex-wrap items-start gap-2">
            {variant.hashtags.map((tag, index) => (
              <Badge
                key={`${variant.id}-${tag}-${index}`}
                variant="secondary"
                className="h-7 w-fit max-w-full self-start rounded-md px-2.5 py-1 text-xs leading-none"
              >
                <span className="truncate">#{tag}</span>
              </Badge>
            ))}
          </div>
          {variant.safetyNotes?.length ? (
            <div className="grid gap-2 rounded-md border bg-muted/30 p-3 text-sm text-muted-foreground">
              {variant.safetyNotes.map((note) => (
                <p key={note} className="overflow-anywhere">{note}</p>
              ))}
            </div>
          ) : null}
          <div className="grid gap-3 rounded-md border p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-medium">Image</span>
              <div className="flex flex-wrap gap-2">
                <Input
                  id={imageInputId}
                  type="file"
                  accept="image/png,image/jpeg,image/gif"
                  className="hidden"
                  disabled={imageUploading}
                  onChange={(event) => {
                    const file = event.currentTarget.files?.[0]
                    if (file) {
                      void onImageChange(variant.id, file)
                    }
                    event.currentTarget.value = ''
                  }}
                />
                <Button variant="outline" size="sm" disabled={imageUploading} asChild>
                  <label htmlFor={imageInputId} className="cursor-pointer">
                    {imageUploading ? <Loader2 className="size-4 animate-spin" /> : <ImagePlus className="size-4" />}
                    {variant.imageUrl ? 'Replace' : 'Attach'}
                  </label>
                </Button>
                {variant.imageUrl ? (
                  <Button variant="outline" size="sm" disabled={imageUploading} onClick={() => void onImageChange(variant.id, null)}>
                    <X className="size-4" />
                    Remove
                  </Button>
                ) : null}
              </div>
            </div>
            {variant.imageUrl ? (
              <div className="grid gap-3">
                <img
                  src={variant.imageUrl}
                  alt={variant.imageAltText || ''}
                  className="aspect-video w-full rounded-md border object-cover"
                />
                <Input
                  value={variant.imageAltText || ''}
                  onChange={(event) => {
                    void onImageAltTextChange(variant.id, event.target.value)
                  }}
                  placeholder="Alt text"
                  aria-label="Image alt text"
                />
              </div>
            ) : null}
          </div>
        </div>

        <div className="grid min-w-0 gap-3 rounded-md border bg-muted/40 p-3">
          <div className="grid min-w-0 gap-3 rounded-md bg-background p-4 text-left">
            <div className="flex items-center gap-2">
              <BriefcaseBusiness className="size-5 text-[#0a66c2]" />
              <strong>LinkedIn preview</strong>
            </div>
            {variant.imageUrl ? (
              <img
                src={variant.imageUrl}
                alt={variant.imageAltText || ''}
                className="aspect-video w-full rounded-md border object-cover"
              />
            ) : null}
            <p className="overflow-anywhere whitespace-pre-wrap text-sm leading-6 text-muted-foreground">{variant.body}</p>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

export function HistoryPage() {
  const { publishJobs, retryPublishJob } = usePostify()

  return (
    <main className="grid gap-6 p-4 sm:p-6">
      <PageHeader
        label="History"
        title="Track LinkedIn publish jobs and retries."
        copy="Each approved draft creates a server-side job with exact status and retry handling."
      />
      <Card className="rounded-lg">
        <CardContent className="p-0">
          <ScrollArea className="w-full">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Work</TableHead>
                  <TableHead>Target</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Created</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {publishJobs.length ? (
                  publishJobs.map((job) => (
                    <TableRow key={job.id}>
                      <TableCell className="font-medium">{job.workTitle}</TableCell>
                      <TableCell>{job.target}</TableCell>
                      <TableCell>
                        <Badge variant={job.status === 'published' ? 'default' : 'secondary'} className="rounded-md">
                          {job.status}
                        </Badge>
                      </TableCell>
                      <TableCell>{format(new Date(job.createdAt), 'MMM d, h:mm a')}</TableCell>
                      <TableCell className="text-right">
                        {job.status === 'published' ? (
                          <Button variant="link" asChild>
                            <a href={job.publishedUrl} target="_blank" rel="noreferrer">Open</a>
                          </Button>
                        ) : (
                          <Button variant="outline" size="sm" onClick={() => retryPublishJob(job.id)}>Retry</Button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))
                ) : (
                  <TableRow>
                    <TableCell colSpan={5} className="py-10 text-center text-muted-foreground">
                      No publish jobs yet.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </ScrollArea>
        </CardContent>
      </Card>
    </main>
  )
}

export function SettingsPage() {
  const { deleteAccount, signOut, user } = useAuth()
  const { activeCycle, connections, draftSet, publishJobs, workItems } = usePostify()
  const navigate = useNavigate()
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false)
  const [deletingAccount, setDeletingAccount] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const connected = connections.filter((connection) => connection.status === 'connected').length
  const selectedDrafts = draftSet?.variants.filter((variant) => variant.selected).length || 0
  const latestJob = publishJobs[0]

  async function handleSignOut() {
    setSigningOut(true)

    try {
      await signOut()
      toast.success('Signed out')
      navigate('/login', { replace: true })
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not sign out')
    } finally {
      setSigningOut(false)
    }
  }

  async function handleDeleteAccount() {
    setDeletingAccount(true)

    try {
      await deleteAccount()
      setDeleteDialogOpen(false)
      toast.success('Account deleted')
      navigate('/login', { replace: true })
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not delete account')
    } finally {
      setDeletingAccount(false)
    }
  }

  return (
    <main className="grid gap-6 p-4 sm:p-6">
      <PageHeader
        label="Settings"
        title="Account and workspace settings."
        copy="Review the signed-in user, live workspace status, connected accounts, and account actions."
      />

      <div className="grid gap-4 xl:grid-cols-2">
        <Card className="rounded-lg">
          <CardHeader>
            <CardTitle>Signed-in account</CardTitle>
            <CardDescription>The Firebase Auth profile currently using Postify.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            <div className="flex items-center gap-3 rounded-md border p-4">
              <Avatar className="size-12">
                <AvatarImage src={user?.photoURL} alt="" />
                <AvatarFallback>{user?.displayName.slice(0, 2).toUpperCase() || 'PU'}</AvatarFallback>
              </Avatar>
              <div className="min-w-0">
                <p className="truncate font-medium">{user?.displayName || 'Postify user'}</p>
                <p className="truncate text-sm text-muted-foreground">{user?.email || 'No email on profile'}</p>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-md border p-3">
                <p className="text-sm text-muted-foreground">Timezone</p>
                <p className="font-medium">{user?.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone}</p>
              </div>
              <div className="rounded-md border p-3">
                <p className="text-sm text-muted-foreground">Account ID</p>
                <p className="truncate font-mono text-sm">{user?.uid || 'Not available'}</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="rounded-lg">
          <CardHeader>
            <CardTitle>Workspace status</CardTitle>
            <CardDescription>Live counts from this user workspace.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3">
            {[
              { label: 'Connections', value: `${connected}/${connections.length}` },
              { label: 'Highlights', value: String(workItems.length) },
              { label: 'Draft variants', value: String(draftSet?.variants.length || 0) },
              { label: 'Selected drafts', value: String(selectedDrafts) },
              { label: 'Publish jobs', value: String(publishJobs.length) },
              { label: 'Active cycle', value: activeCycle ? formatCycleLabel(activeCycle.cadence) : 'None' },
            ].map((item) => (
              <div key={item.label} className="flex items-center justify-between gap-3 rounded-md border p-3">
                <span className="text-sm text-muted-foreground">{item.label}</span>
                <strong>{item.value}</strong>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card className="rounded-lg">
          <CardHeader>
            <CardTitle>Connected accounts</CardTitle>
            <CardDescription>Provider status shown from the current workspace.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3">
            {connections.map((connection) => {
              const Icon = connectionIcon(connection.provider)

              return (
                <div key={connection.provider} className="grid gap-3 rounded-md border p-3 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:items-center">
                  <span className="grid size-10 place-items-center rounded-md bg-muted">
                    <Icon className="size-5" />
                  </span>
                  <div>
                    <p className="font-medium">{connection.label}</p>
                    <p className="text-sm text-muted-foreground">{connection.accountName || 'Not connected'}</p>
                  </div>
                  {statusBadge(connection.status)}
                </div>
              )
            })}
            <Button variant="outline" className="justify-between" asChild>
              <Link to="/app/connections">
                Manage connections
                <ChevronRight className="size-4" />
              </Link>
            </Button>
          </CardContent>
        </Card>

        <Card className="rounded-lg">
          <CardHeader>
            <CardTitle>Publishing status</CardTitle>
            <CardDescription>Latest server-side publish result for this account.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3">
            {latestJob ? (
              <div className="grid gap-2 rounded-md border p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-medium">{latestJob.workTitle}</p>
                  <Badge variant={latestJob.status === 'published' ? 'secondary' : 'outline'} className="rounded-md">
                    {latestJob.status.replace('_', ' ')}
                  </Badge>
                </div>
                <p className="text-sm text-muted-foreground">
                  Created {format(new Date(latestJob.createdAt), 'MMM d, h:mm a')} for {latestJob.target}
                </p>
                {latestJob.error ? <p className="text-sm text-destructive">{latestJob.error}</p> : null}
              </div>
            ) : (
              <div className="grid gap-2 rounded-md border p-3">
                <p className="font-medium">No publish jobs yet</p>
                <p className="text-sm text-muted-foreground">Approved LinkedIn drafts will appear here after publishing.</p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Card className="rounded-lg">
        <CardHeader>
          <CardTitle>Account actions</CardTitle>
          <CardDescription>Sign out of this browser or permanently remove your Postify account.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-[auto_auto] sm:justify-start">
          <Button type="button" variant="outline" onClick={() => void handleSignOut()} disabled={signingOut || deletingAccount}>
            {signingOut ? <Loader2 className="size-4 animate-spin" /> : <LogOut className="size-4" />}
            Log out
          </Button>
          <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
            <AlertDialogTrigger asChild>
              <Button type="button" variant="destructive" disabled={signingOut || deletingAccount}>
                {deletingAccount ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
                Delete account
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Delete your Postify account?</AlertDialogTitle>
                <AlertDialogDescription>
                  This removes your Firebase Auth user, Postify workspace data, saved provider secrets, Codex bridges,
                  and uploaded draft images. Published social posts are not deleted from external platforms.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel disabled={deletingAccount}>Cancel</AlertDialogCancel>
                <Button type="button" variant="destructive" disabled={deletingAccount} onClick={() => void handleDeleteAccount()}>
                  {deletingAccount ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
                  Delete account
                </Button>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </CardContent>
      </Card>
    </main>
  )
}

function PageHeader({ label, title, copy }: { label: string; title: string; copy: string }) {
  return (
    <section className="grid min-w-0 gap-3">
      <Badge variant="outline" className="w-fit rounded-md">{label}</Badge>
      <h2 className="overflow-anywhere max-w-4xl text-3xl font-semibold leading-tight sm:text-4xl">{title}</h2>
      <p className="overflow-anywhere max-w-3xl leading-7 text-muted-foreground">{copy}</p>
      <Separator className="mt-2" />
    </section>
  )
}

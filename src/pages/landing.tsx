import { ArrowRight, BadgeCheck, Bot, BriefcaseBusiness, CalendarClock, CheckCircle2, Files, GitPullRequest, Mail } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Folder } from '@/components/folder-components'

const proof = [
  { label: 'Cycle lengths', value: '2d, 5d, weekly, monthly' },
  { label: 'Draft variants', value: '2-3 per platform' },
  { label: 'Publish mode', value: 'Approval first' },
]

const steps = [
  'Connect LinkedIn, Codex, and optional GitHub.',
  'Let the cycle collect work highlights and remind you by email.',
  'Pick the strongest work, edit Gemini drafts, and approve posting.',
]

const demoVideoSrc = '/demo/postify-explanation.mp4'

export function LandingPage() {
  return (
    <main className="min-h-screen overflow-hidden bg-background text-foreground">
      <nav className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-5 py-5 sm:px-8">
        <Link to="/" className="flex items-center gap-3 font-semibold">
          <span className="grid size-9 place-items-center rounded-md bg-primary text-primary-foreground">P</span>
          <span>Postify</span>
        </Link>
        <div className="flex items-center gap-2">
          <Button variant="ghost" asChild>
            <Link to="/login">Sign in</Link>
          </Button>
          <Button asChild>
            <Link to="/login">
              Open app <ArrowRight className="size-4" />
            </Link>
          </Button>
        </div>
      </nav>

      <section className="postify-grid relative border-y bg-[oklch(0.98_0.014_92)]">
        <div className="mx-auto grid max-w-7xl gap-10 px-5 py-16 sm:px-8 lg:min-h-[720px] lg:content-center">
          <div className="max-w-5xl">
            <Badge className="mb-5 rounded-md bg-accent text-accent-foreground hover:bg-accent">Cycle-based social posting</Badge>
            <h1 className="max-w-5xl text-balance break-words text-5xl font-semibold leading-none sm:text-7xl lg:text-8xl">
              Postify turns finished work into approved posts.
            </h1>
            <p className="mt-6 max-w-3xl text-lg leading-8 text-muted-foreground sm:text-xl">
              Connect your work sources, let each cycle collect the highlights, then choose the LinkedIn drafts you trust.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button size="lg" asChild>
                <Link to="/login">
                  Start a cycle <ArrowRight className="size-4" />
                </Link>
              </Button>
              <Button size="lg" variant="outline" asChild>
                <Link to="/app">Open workspace</Link>
              </Button>
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(280px,360px)]">
            <div className="min-h-[280px] rounded-lg border bg-card p-4 shadow-sm">
              <div className="grid h-full gap-4 md:grid-cols-3">
                {proof.map((item) => (
                  <div key={item.label} className="flex min-h-36 flex-col justify-between rounded-md border bg-background p-5">
                    <span className="text-sm text-muted-foreground">{item.label}</span>
                    <strong className="text-2xl leading-tight">{item.value}</strong>
                  </div>
                ))}
              </div>
            </div>
            <div className="flex min-h-[280px] items-center justify-center rounded-lg border bg-[#16352f] p-6 text-white shadow-sm">
              <div className="grid gap-5 text-center">
                <Folder color="yellow" size="lg" label="Cycle 21" />
                <p className="text-sm text-white/75">Codex summary, GitHub proof, Gemini drafts, final approval.</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="border-b bg-background">
        <div className="mx-auto grid max-w-7xl gap-8 px-5 py-16 sm:px-8 lg:grid-cols-[minmax(0,0.65fr)_minmax(0,1.35fr)] lg:items-center">
          <div className="max-w-xl">
            <Badge variant="outline" className="rounded-md">Product demo</Badge>
            <h2 className="mt-4 text-4xl font-semibold leading-tight">Watch the Postify workflow from cycle to draft.</h2>
            <p className="mt-4 leading-7 text-muted-foreground">
              This walkthrough shows how Postify collects finished work, ranks highlights, and turns them into approval-ready social drafts.
            </p>
          </div>
          <div className="overflow-hidden rounded-lg border bg-black shadow-sm">
            <video className="aspect-video w-full bg-black" controls preload="metadata" playsInline aria-label="Postify product demo video">
              <source src={demoVideoSrc} type="video/mp4" />
            </video>
          </div>
        </div>
      </section>

      <section className="mx-auto grid max-w-7xl gap-6 px-5 py-16 sm:px-8 lg:grid-cols-3">
        {steps.map((step, index) => (
          <Card key={step} className="rounded-lg shadow-sm">
            <CardContent className="grid gap-6 p-6">
              <span className="grid size-10 place-items-center rounded-md bg-primary text-primary-foreground">
                {String(index + 1).padStart(2, '0')}
              </span>
              <p className="text-lg leading-7">{step}</p>
            </CardContent>
          </Card>
        ))}
      </section>

      <section className="border-y bg-card">
        <div className="mx-auto grid max-w-7xl gap-8 px-5 py-16 sm:px-8 lg:grid-cols-4">
          {[
            { icon: BriefcaseBusiness, title: 'LinkedIn profile', copy: 'OAuth-backed posting to the user profile after consent.' },
            { icon: Bot, title: 'Codex bridge', copy: 'Webhook/import flow for autonomous cycle summaries.' },
            { icon: GitPullRequest, title: 'GitHub context', copy: 'Optional OAuth connection for repository proof and future imports.' },
            { icon: Mail, title: 'Cycle reminders', copy: 'Firebase email extension reminders before review.' },
          ].map((item) => (
            <div key={item.title} className="grid gap-3">
              <item.icon className="size-6" />
              <h2 className="text-xl font-semibold">{item.title}</h2>
              <p className="leading-7 text-muted-foreground">{item.copy}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mx-auto grid max-w-7xl gap-8 px-5 py-16 sm:px-8 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
        <div>
          <Badge variant="outline" className="rounded-md">Approval-first automation</Badge>
          <h2 className="mt-4 text-4xl font-semibold leading-tight">Simple enough to use weekly, strict enough to trust.</h2>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {[
            { icon: CheckCircle2, text: 'No publishing without the final confirmation dialog.' },
            { icon: BadgeCheck, text: 'Firestore rules keep user-owned data isolated.' },
            { icon: CalendarClock, text: 'Cycle streaks reward consistent approved publishing.' },
            { icon: Files, text: 'GitHub and Codex context stay attached as post evidence.' },
          ].map((item) => (
            <div key={item.text} className="flex gap-3 rounded-md border bg-card p-4">
              <item.icon className="mt-1 size-5 shrink-0 text-[oklch(0.54_0.12_158)]" />
              <p className="leading-7">{item.text}</p>
            </div>
          ))}
        </div>
      </section>
    </main>
  )
}

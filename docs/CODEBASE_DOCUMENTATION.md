# Postify Codebase Documentation

## 1. Project overview

Postify is a cycle-based social-posting web application. It collects finished work from signed Codex webhooks, optional GitHub activity, and manual entries; scores the resulting highlights; produces editable LinkedIn draft variants; and publishes only after the user explicitly confirms the selected drafts.

It solves the gap between completing technical work and turning that work into a credible public update. Its intended users are individual builders or software/project makers who want a low-friction, evidence-backed LinkedIn workflow rather than continuous manual posting.

| Area | Implementation |
| --- | --- |
| Frontend | React 19, TypeScript, Vite 8, React Router 7, Tailwind CSS 4, shadcn/Radix components, Sonner notifications, Framer Motion |
| Client state/data | React context (`AuthProvider`, `PostifyProvider`), Firestore realtime listeners; TanStack Query is initialized but currently unused |
| Identity | Firebase Authentication: Google redirect and email/password; browser-only demo fallback |
| Backend | Firebase Cloud Functions v2 on Node.js 22; callable functions, HTTP OAuth/webhook functions, and Cloud Scheduler jobs |
| Persistence | Cloud Firestore, Firebase Storage, Firebase Trigger Email extension (`mail` collection) |
| AI | Vertex AI Gemini REST `generateContent`, accessed with a Google service account token from Cloud Functions |
| External services | LinkedIn OAuth/profile/post/image APIs, GitHub OAuth and REST API, Meta/Instagram OAuth, Codex signed webhook sender |
| Hosting/deployment | Firebase Hosting with SPA and function rewrites; Firebase Emulator configuration |

There is no Express server, relational database, repository layer, or background queue worker. Firebase SDK calls and Cloud Functions are the API boundary. Functions own privileged provider-token access, while the browser owns user-visible Firestore documents and Storage uploads permitted by security rules.

### Overall architecture

```mermaid
flowchart LR
  U["Builder in browser"] --> R["React/Vite app\nsrc/main.tsx"]
  R --> A["Firebase Auth"]
  R --> F["Firestore realtime workspace\nusers/{uid}/..."]
  R --> S["Firebase Storage\ndraft images"]
  R --> C["Callable Functions\nfunctions/src/index.ts"]
  X["Codex Automation"] --> W["Signed HTTP webhook\ncodexIntakeWebhook"]
  C --> D["Firestore / Storage / Auth Admin"]
  C --> G["Vertex AI Gemini"]
  C --> L["LinkedIn APIs"]
  C --> H["GitHub APIs"]
  C --> M["Firebase Trigger Email\nmail collection"]
  T["Cloud Scheduler"] --> C
```

## 2. Complete repository structure

Generated dependency folders and build output (`node_modules/`, `dist/`, `functions/lib/`) are intentionally omitted.

```text
.
├── .env.example
├── .firebaserc
├── .gitignore
├── components.json
├── eslint.config.js
├── firebase.json
├── firestore.indexes.json
├── firestore.rules
├── storage.rules
├── index.html
├── package.json
├── package-lock.json
├── README.md
├── tsconfig.json
├── tsconfig.app.json
├── tsconfig.node.json
├── vite.config.ts
├── public/
│   └── favicon.ico
├── functions/
│   ├── .env.example
│   ├── package.json
│   ├── tsconfig.json
│   └── src/
│       ├── index.ts
│       └── work-pipeline.ts
├── src/
│   ├── App.tsx
│   ├── main.tsx
│   ├── index.css
│   ├── components/
│   │   ├── folder-components.tsx
│   │   └── ui/
│   │       ├── alert.tsx
│   │       ├── alert-dialog.tsx
│   │       ├── avatar.tsx
│   │       ├── badge.tsx
│   │       ├── button.tsx
│   │       ├── calendar.tsx
│   │       ├── card.tsx
│   │       ├── checkbox.tsx
│   │       ├── dialog.tsx
│   │       ├── dropdown-menu.tsx
│   │       ├── icons.tsx
│   │       ├── input.tsx
│   │       ├── label.tsx
│   │       ├── popover.tsx
│   │       ├── progress.tsx
│   │       ├── scroll-area.tsx
│   │       ├── select.tsx
│   │       ├── separator.tsx
│   │       ├── sheet.tsx
│   │       ├── sign-in.tsx
│   │       ├── skeleton.tsx
│   │       ├── sonner.tsx
│   │       ├── switch.tsx
│   │       ├── table.tsx
│   │       ├── tabs.tsx
│   │       ├── textarea.tsx
│   │       └── tooltip.tsx
│   ├── data/
│   │   └── demo-data.ts
│   ├── features/
│   │   ├── auth/
│   │   │   └── auth-context.tsx
│   │   └── postify/
│   │       └── postify-store.tsx
│   ├── lib/
│   │   ├── cycle.ts
│   │   ├── cycle.test.ts
│   │   ├── env.ts
│   │   ├── env.test.ts
│   │   ├── firebase.ts
│   │   ├── postify.ts
│   │   ├── postify.test.ts
│   │   ├── utils.ts
│   │   └── work-pipeline.test.ts
│   ├── pages/
│   │   ├── app-pages.tsx
│   │   ├── landing.tsx
│   │   └── login.tsx
│   └── types/
│       └── postify.ts
└── docs/
    └── CODEBASE_DOCUMENTATION.md
```

### Root and deployment files

| Path | Area | Purpose, dependencies, and consumers |
| --- | --- | --- |
| `.env.example` | Configuration | Browser-safe Firebase/App Check/public-URL variable template consumed by `src/lib/env.ts`. It deliberately contains no values. |
| `.firebaserc` | Deployment | Selects the Firebase project alias `postify-498112`; read by Firebase CLI. |
| `.gitignore` | Configuration | Excludes secrets, dependencies, builds, Firebase cache, and editor/log files. |
| `package.json` | Frontend/build | Defines Vite commands and all browser dependencies. `npm run build` type-checks and bundles; `npm run test` runs Vitest. |
| `package-lock.json` | Dependency lock | Pins npm dependency resolution; not application logic. |
| `README.md` | Documentation | Product/setup summary, supported local commands, Firebase setup, required provider setup, and production URLs. |
| `index.html` | Frontend entry HTML | Supplies `#root`, favicon, viewport metadata, and loads `src/main.tsx`. |
| `vite.config.ts` | Frontend/build/test | Enables React and Tailwind Vite plugins, the `@ -> src` alias, and Vitest jsdom/globals. Consumed by Vite/Vitest. |
| `tsconfig.json` | TypeScript | Root project references for browser and Vite config type-checking; defines the `@/*` path. |
| `tsconfig.app.json` | Frontend TypeScript | Browser compiler configuration; includes `src`, excludes test files, uses React JSX and strict unused checks. |
| `tsconfig.node.json` | Tooling TypeScript | Type-checks `vite.config.ts` against Node types. |
| `eslint.config.js` | Quality tooling | Flat ESLint configuration for TypeScript, React Hooks, and Vite refresh; ignores frontend/build function outputs. |
| `components.json` | UI tooling | shadcn registry configuration: Radix Nova style, Tailwind source CSS, aliases, Lucide icon library. |
| `firebase.json` | Deployment/infrastructure | Configures Hosting output, SPA fallback, seven function rewrites, Firestore/Storage rules and indexes, Functions source, and emulator ports. |
| `firestore.rules` | Database security | Restricts user-owned documents and denies server-only collections; enforced by Firestore, not imported by application code. |
| `firestore.indexes.json` | Database infrastructure | Defines a `connections` collection-group composite index and `cycles.status` field override. |
| `storage.rules` | Storage security | Limits user image access to owner-specific paths and JPEG/PNG/GIF files under 10 MB. |
| `public/favicon.ico` | Frontend asset | Browser favicon referenced by `index.html`. |

### Frontend source (`src/`)

| Path | Area | Purpose | Used by / connects to |
| --- | --- | --- | --- |
| `src/main.tsx` | Frontend entry | Creates the React root. Wraps the app in `StrictMode`, `QueryClientProvider`, `BrowserRouter`, `AuthProvider`, `PostifyProvider`, `TooltipProvider`, and global `Toaster`. | Loaded by `index.html`; renders `App.tsx`. |
| `src/App.tsx` | Frontend routing | Declares public `/`, `/login`, nested `/app/*` routes, default app redirect to connections, and unknown-route redirect. | Rendered by `main.tsx`; imports all page exports. |
| `src/index.css` | Frontend styling | Imports Tailwind/shadcn/Geist and defines light/dark CSS tokens, global responsive constraints, and utility classes. | Imported once by `main.tsx`; used by all UI. |
| `src/types/postify.ts` | Shared frontend domain types | Defines cycles, connections, work items, drafts, publish jobs, workspace stages, and Codex bridge/payload shapes. | Imported throughout frontend; mirrors but does not share the Functions' internal types. |
| `src/data/demo-data.ts` | Frontend demo data | Exports a profile, connections, cycles, and work items for demo mode. | `auth-context.tsx` and `postify-store.tsx`. |
| `src/pages/landing.tsx` | Frontend page | Public product landing page. Uses reusable cards/buttons and animated `Folder`; links to login/app. | Routed at `/` by `App.tsx`. |
| `src/pages/login.tsx` | Frontend page | Login surface, Firebase configuration warning, demo-mode warning, redirect after successful auth, and error state. | Routed at `/login`; uses `useAuth()` and `ui/sign-in.tsx`. |
| `src/pages/app-pages.tsx` | Frontend pages/layout | Exports `AppLayout`, Dashboard, Connections, Cycles, Highlights, Draft editor, History, and Settings. Contains page-local helpers and user event handlers. | Imported by `App.tsx`; calls `useAuth`, `usePostify`, OAuth helper URLs, and `createCodexBridge`. |
| `src/features/auth/auth-context.tsx` | Frontend state/auth | `AuthProvider` subscribes to Firebase auth, writes profiles, implements Google/email authentication, demo session, sign-out, account deletion; exports `useAuth`. | Wrapped in `main.tsx`; consumed by login, app pages, and Postify provider. |
| `src/features/postify/postify-store.tsx` | Frontend state/data | `PostifyProvider` subscribes to user Firestore collections; normalizes snapshots; exposes all workspace actions, callable-function wrapper, direct client writes, image uploads, and demo fallback; exports `usePostify`. | Wrapped in `main.tsx`; consumed by every authenticated page. Depends on Auth, Firebase SDK, `cycle.ts`, `postify.ts`, and demo data. |
| `src/lib/env.ts` | Frontend configuration | Creates `frontendEnv`; determines demo mode; builds OAuth and Codex public URLs. `getFunctionsBaseUrl()` is exported but has no caller. | Used by `firebase.ts`, app pages, and env tests. |
| `src/lib/firebase.ts` | Frontend Firebase adapter | Builds Firebase config; only initializes Auth, Firestore, Storage, Functions, and optional reCAPTCHA App Check when all web config values exist. Exports nullable service handles and configuration flags. | Used by auth/store/login/app pages. |
| `src/lib/cycle.ts` | Frontend domain utility | `getCycleEndDate`, `formatCycleLabel`, `isCycleEndingSoon`, and `resolveNextStreak`. The browser uses end-date calculation/labels; server independently calculates cycle ends. | Used by store and app pages; tested by `cycle.test.ts`. |
| `src/lib/postify.ts` | Frontend domain utility | Builds the Codex Automation prompt; generates deterministic demo drafts and publish-target helpers. Production generation occurs in Cloud Functions instead. | Used by Connections and store; tested by `postify.test.ts`. |
| `src/lib/utils.ts` | Frontend utility | `cn()` merges `clsx` and Tailwind classes. | Used by UI primitives and `Folder`. |
| `src/lib/*.test.ts` | Tests | See [Testing](#13-testing). `work-pipeline.test.ts` imports the Functions pipeline through a relative path. | Run by Vitest. |

### Components (`src/components/`)

`src/components/folder-components.tsx` is a product visual component: `Folder` uses Framer Motion and `cn()` to animate a color/size/labelled folder illustration. It is used only by `src/pages/landing.tsx`.

`src/components/ui/` contains reusable, mostly shadcn-style presentational wrappers. They are frontend-only and depend on Radix primitives, React, Lucide, CVA, and/or `src/lib/utils.ts`; they do not fetch data or implement business logic.

| Path(s) | Exports/purpose | Current product consumers |
| --- | --- | --- |
| `ui/alert.tsx`, `ui/alert-dialog.tsx` | Inline status message and confirmation-dialog primitives. | `login.tsx`, `app-pages.tsx` |
| `ui/avatar.tsx`, `ui/badge.tsx`, `ui/button.tsx`, `ui/card.tsx` | Core display/action primitives, including CVA variants and Radix Slot support where applicable. | Landing, login, app pages, and several UI primitives |
| `ui/checkbox.tsx`, `ui/input.tsx`, `ui/label.tsx`, `ui/textarea.tsx` | Form controls. | `ui/sign-in.tsx`, `app-pages.tsx` |
| `ui/progress.tsx`, `ui/scroll-area.tsx`, `ui/select.tsx`, `ui/separator.tsx`, `ui/sheet.tsx`, `ui/table.tsx`, `ui/tabs.tsx`, `ui/tooltip.tsx` | Workspace layout, navigation, selection, status, and history controls. | `app-pages.tsx`; `tooltip.tsx` also wraps the app in `main.tsx` |
| `ui/sign-in.tsx` | `SignInPage` presentation component for email/password and Google callbacks; it owns no authentication logic. | `pages/login.tsx` |
| `ui/sonner.tsx` | Themed Sonner `Toaster` wrapper and notification icons. | Rendered in `main.tsx`; `sonner` is called directly by feature/page files. |
| `ui/calendar.tsx`, `ui/dialog.tsx`, `ui/dropdown-menu.tsx`, `ui/popover.tsx`, `ui/skeleton.tsx`, `ui/switch.tsx` | Available reusable primitives; not imported by the current product pages. | Reserved UI toolkit surface. |
| `ui/icons.tsx` | Custom SVG icon collection. | Imported by `ui/sign-in.tsx`. |

### Functions (`functions/`)

| Path | Area | Purpose | Used by / connects to |
| --- | --- | --- | --- |
| `functions/package.json` | Backend/build | Node 22 Functions package. Provides `build`, Emulator serve, and Functions-only deploy scripts. | npm/Firebase CLI. |
| `functions/tsconfig.json` | Backend TypeScript | Strict NodeNext compilation from `src` to `lib`. | `npm run --prefix functions build`. |
| `functions/.env.example` | Backend configuration | Placeholder secrets/IDs for encryption, webhook verification, app URL, and provider OAuth credentials. | Documents values read by `functions/src/index.ts`. |
| `functions/src/index.ts` | Backend entry/API/jobs | Initializes Firebase Admin, exports every callable/HTTP/scheduled Function, owns Firestore writes, token encryption, OAuth, external API clients, auditing, and cleanup. | Firebase deploy discovers this compiled entry. Called by frontend, Hosting rewrites, webhook senders, and Scheduler. |
| `functions/src/work-pipeline.ts` | Backend domain logic | Zod schemas for Codex/Gemini data; scoring; stable work-item IDs; draft validation/safety checks; deterministic fallback drafts; Gemini prompt construction. | Imported by `index.ts`; direct-imported in frontend Vitest tests. |

## 3. Application entry points and startup

### Browser startup

1. `index.html` loads `/src/main.tsx` in development or the Vite bundle in production.
2. `src/main.tsx` creates a React root and installs routing, providers, notifications, and global CSS.
3. `AuthProvider` (`src/features/auth/auth-context.tsx`) either subscribes to `onAuthStateChanged(firebaseAuth)` or restores `postify-demo-user` from local storage when demo mode is allowed.
4. `PostifyProvider` waits for a real authenticated Firebase user. In real mode it starts six `onSnapshot` subscriptions: connections, cycles, work items, draft sets, publish jobs, and workspace state. In demo mode it uses `src/data/demo-data.ts` and local state.
5. `App.tsx` selects a page. `/app/*` first renders `AppLayout`; it shows a spinner while auth is loading and redirects unauthenticated users to `/login`.

### Backend/infrastructure startup

- `functions/src/index.ts` calls `initializeApp()`, obtains Admin Firestore/Storage, reads non-secret configuration names, and sets region `us-central1` / `maxInstances: 10` before exporting Functions.
- Firebase deploy compiles `functions/src` to `functions/lib` (`functions/package.json` `main`) and deploys according to `firebase.json`.
- Firebase Hosting serves `dist`, rewrites the OAuth and Codex paths to HTTP Functions, and sends every other unmatched path to `index.html` for React Router.
- Cloud Scheduler triggers `runCycleChecks` hourly, `syncGithubActivity` every six hours, and token/OAuth cleanup jobs daily.
- There are no database migrations, CLI application entry points, Electron process, browser extension, or separate queue-worker entry point.

## 4. Architecture and execution flows

### Main workspace request/response flow

```mermaid
sequenceDiagram
  actor User
  participant Page as React page
  participant Store as PostifyProvider
  participant Fn as Callable Function
  participant DB as Firestore
  participant Ext as Gemini / LinkedIn / GitHub
  User->>Page: Act (create, generate, publish, sync)
  Page->>Store: usePostify() action
  Store->>Fn: httpsCallable(name)(data)
  Fn->>DB: Authenticate, validate, read/write
  Fn->>Ext: When applicable
  Fn-->>Store: Typed result or HttpsError
  DB-->>Store: onSnapshot refresh
  Store-->>Page: Updated context state
  Page-->>User: UI and Sonner success/error toast
```

### Authentication flow

```mermaid
flowchart TD
  L["LoginPage"] --> AC["useAuth()"]
  AC -->|"Google"| GR["signInWithRedirect\nGoogleAuthProvider"]
  AC -->|"Email"| EP["signInWithEmailAndPassword\nor createUserWithEmailAndPassword"]
  GR --> FA["Firebase Auth"]
  EP --> FA
  FA --> OBS["onAuthStateChanged / getRedirectResult"]
  OBS --> P["ensureProfile\nusers/{uid}"]
  P --> APP["Navigate /app\nthen /app/connections"]
  AC -->|"Firebase absent + demo allowed"| DEMO["localStorage postify-demo-user"]
```

### Cycle-to-post flow

```mermaid
flowchart LR
  C["CyclesPage.startCycle"] --> CC["createCycle callable"]
  CC --> CY["users/{uid}/cycles/{cycleId}"]
  I["Codex webhook / GitHub sync / manual form"] --> WI["users/{uid}/workItems"]
  WI --> SC["scoreWorkItem"]
  H["HighlightsPage.proceed"] --> GD["generateDrafts callable"]
  GD --> GM["Vertex Gemini\nor deterministic fallback"]
  GM --> DS["users/{uid}/draftSets"]
  E["DraftEditorPage edit/select"] --> DS
  E --> P["publishSelectedDrafts callable\nexplicit consent=true"]
  P --> LI["LinkedIn post/image APIs"]
  P --> PJ["users/{uid}/publishJobs\ncycle status"]
```

### Major feature flows

#### Create a cycle

`src/pages/app-pages.tsx` `CyclesPage.startCycle()` validates the local custom end date and calls `PostifyProvider.createCycle()` in `src/features/postify/postify-store.tsx`.

```text
CyclesPage.startCycle()
→ PostifyProvider.createCycle(cadence, customEndAt)
→ httpsCallable('createCycle')({ cadence, customEndAt?, timezone })
→ functions/src/index.ts:createCycle
→ requireAuth() + createCycleSchema.parse()
→ Firestore transaction checks workspace activeCycleId and all cycles
→ cycleEnd()
→ writes cycle, workspace/state, stage event
→ auditLogs
→ callable response; realtime cycles snapshot updates UI
```

The real-mode transaction prevents two active/ending-soon cycles. Demo mode instead uses `getCycleEndDate()` and prepends a local object. Errors become Sonner messages in the page.

#### Import and rank work

There are three inputs:

- Manual: `HighlightsPage.addManual()` → `PostifyProvider.addManualWorkItem()` writes a user-selected manual work item directly to Firestore, invokes `scoreWorkItems` for the new ID, then writes a workspace stage/event.
- Codex: a generated prompt from `buildCodexAutomationPrompt()` asks Codex Automation to send signed JSON to the `codexIntakeWebhook` HTTP Function. That Function validates HMAC and Zod payload, maps one or up to 12 payload items to idempotent hashed document IDs, scores them, batch-upserts them, updates the Codex connection/stage, and responds `201` with IDs/count.
- GitHub: `ConnectionsPage.handleGithubSync()` → `syncGithubNow()` callable → `syncGithubForUser()`. It retrieves repositories, commits, merged PRs, and closed issues in the resolved cycle window, converts those into idempotent work items, scores them, batch-upserts them, and updates connection/stage metadata.

`functions/src/work-pipeline.ts:scoreWorkItem()` produces weighted impact (35%), evidence (25%), recency (20%), novelty (10%), and source (10%) values plus a human-readable reason. `PostifyProvider` sorts work-item snapshots by score, so `HighlightsPage` shows the highest-scoring items first.

#### Generate drafts safely

`HighlightsPage.proceed()` requires selected highlights and calls `PostifyProvider.generateDrafts(mode)`.

```text
generateDrafts callable
→ authenticated read of selected Firestore work items
→ generateGeminiDraftSet(workItems, mode, tonePreference?)
→ callGeminiJson() against Vertex AI primary model
→ validateDraftSetOutput()
→ retry once with fallback Gemini model on error
→ fallbackDraftSet() if both requests/validation fail
→ save draftSets/{id}, workspace stage/event, audit log
→ return only LinkedIn variants to browser
```

`validateDraftSetOutput()` enforces the requested mode, LinkedIn-only output, 80–2800 character bodies, known source IDs, at most eight sanitized hashtags, no obvious secret/private-network URL text, and safety-note detection for unsupported multiplier/user/production claims, team voice, and copied summaries. The editor lets users change body text, selection, images, and alt text by direct permitted Firestore/Storage writes. Those post-generation client edits are not revalidated by `publishSelectedDrafts()`.

#### Publish an approved LinkedIn draft

`DraftEditorPage.publish()` passes the confirmed checkbox to `PostifyProvider.publishSelected(true)`.

```text
User checks draft and consent
→ publishSelectedDrafts({ draftSetId, variantIds, acceptedTerms: true })
→ read requested user draft set
→ retain only requested LinkedIn variants
→ read encrypted LinkedIn token
→ optionally read Storage image + upload it to LinkedIn
→ POST https://api.linkedin.com/rest/posts
→ store a publishJobs document per variant
→ if any success, mark active cycle published
→ write workspace stage/event and audit log
→ HistoryPage receives live job snapshot
```

The function publishes synchronously before recording each result. A LinkedIn authorization/permission error becomes `needs_reauth`; other errors become `failed`. `retryPublishJob()` only changes a job to `queued`; no implemented worker later consumes queued jobs.

#### Provider OAuth and connection management

`ConnectionsPage` sends the browser to `getOAuthStartUrl(provider, user.uid)`: the Hosting rewrite targets an HTTP `*OAuthStart` Function. `startOAuth()` creates a random state document with a one-day expiry and redirects to the provider. The provider callback is rewritten to `*OAuthCallback`, which runs `finishOAuth()`:

```text
Provider callback code + state
→ validate stored oauthStates/{state}
→ POST authorization-code token exchange
→ optional LinkedIn/GitHub profile request
→ AES-256-GCM encrypt access/refresh token
→ userSecrets/{uid}/providers/{provider}
→ users/{uid}/connections/{provider}
→ delete OAuth state + audit
→ redirect browser to /app/connections
```

`disconnectProvider` deletes the provider secret (and Codex bridge where appropriate) and marks its public connection document `not_connected`. `createCodexBridge` replaces an existing bridge, gives the secret to the browser one time, and stores only its encrypted copy server-side.

#### Scheduled automation

- `runCycleChecks` finds all active/ending-soon cycles hourly. It marks a cycle `ending_soon` and creates a `mail` document once within 24 hours; at/after the end it marks the cycle `suggestions_ready` and creates a review email.
- `syncGithubActivity` finds connected GitHub connection documents every six hours and invokes `syncGithubForUser`, logging but isolating per-user failures.
- `refreshExpiringTokens` is a daily logging placeholder; it does not refresh a token.
- `cleanupOldOAuthStates` daily deletes expired state documents.

## 5. API documentation

### Internal callable APIs

Callable APIs use Firebase `httpsCallable`, so Firebase attaches the signed-in Auth context. `requireAuth()` rejects unauthenticated calls with `HttpsError('unauthenticated')`. Requests are Zod-parsed; invalid input results in Firebase callable invalid-argument errors. The client has no separate `services/` directory: `src/features/postify/postify-store.tsx` is its API adapter except `createCodexBridge` and `deleteAccount`, which are called directly from page/auth context.

| Callable name | Defined / called from | Request | Response and execution |
| --- | --- | --- | --- |
| `createCycle` | `functions/src/index.ts:createCycle`; `postify-store.tsx:createCycle` | `{ cadence: '2_days'|'5_days'|'weekly'|'monthly'|'custom', customEndAt?: ISO datetime, timezone?: string }` | `{ cycleId, startAt, endAt }`. Transactionally rejects an active cycle; writes cycle/workspace/stage event and audit log. |
| `scoreWorkItems` | `functions/src/index.ts:scoreWorkItems`; `postify-store.tsx:addManualWorkItem` | `{ cycleId?: string, workItemIds?: string[] }` | `{ suggestions: [{ id, score, reason, scoreBreakdown }] }`. Scores specified items or all/cycle items and updates each document. |
| `generateSuggestions` | `functions/src/index.ts:generateSuggestions`; no current frontend caller | `{ cycleId?: string }` | Same scoring result as `scoreWorkItems`; audit action differs. |
| `generateDrafts` | `functions/src/index.ts:generateDrafts`; `postify-store.tsx:generateDrafts` | `{ workItemIds: string[], mode?: 'cycle'|'per_highlight', tonePreference?: string }` | `{ draftSetId, mode, variants, model, safetyNotes }`. Reads work items, calls Gemini/fallback, validates, saves a draft set and stage/event. |
| `publishSelectedDrafts` | `functions/src/index.ts:publishSelectedDrafts`; `postify-store.tsx:publishSelected` | `{ draftSetId: string, variantIds: string[], acceptedTerms: true }` | `{ jobs }`. Requires an existing user draft set and requested LinkedIn variants; publishes, creates job records, conditionally completes active cycle, writes stage/audit. |
| `retryPublishJob` | `functions/src/index.ts:retryPublishJob`; `postify-store.tsx:retryPublishJob` | `{ jobId: string }` | `{ ok: true }`; sets that user job to `queued`, clears error, and audits. It does not call LinkedIn itself. |
| `createCodexBridge` | `functions/src/index.ts:createCodexBridge`; `pages/app-pages.tsx:handleCreateCodexBridge` | `{}` | `{ bridgeId, webhookUrl, secret, signatureHeader }`. Creates/rotates encrypted bridge secret and connection metadata; secret is returned only here. |
| `disconnectProvider` | `functions/src/index.ts:disconnectProvider`; `postify-store.tsx:disconnectProvider` | `{ provider: 'linkedin'|'instagram'|'github'|'codex' }` | `{ ok: true }`; deletes secret/bridge and marks connection disconnected. |
| `deleteAccount` | `functions/src/index.ts:deleteAccount`; `auth-context.tsx:deleteAccount` | `{}` | `{ ok: true }`; recursively deletes user data/secrets/bridges and user Storage prefix, audits, then deletes Firebase Auth user. |
| `syncGithubNow` | `functions/src/index.ts:syncGithubNow`; `postify-store.tsx:syncGithubNow` | `{ cycleId?: string }` | `{ importedCount, workItemIds, repoCount }`; imports current-cycle/rolling GitHub data. |

Typical callable error codes/messages include unauthenticated access, Zod invalid arguments, not-found draft set, active-cycle precondition failures, provider reauthorization preconditions, and internal external-service errors. The UI generally catches errors at the page action and displays a Sonner toast.

### HTTP endpoints behind Firebase Hosting

`firebase.json` maps the following public paths to Functions in `us-central1`.

| HTTP route and Function | Request/response | Authentication/validation | Frontend/external caller |
| --- | --- | --- | --- |
| `GET /oauth/linkedin/start` → `linkedinOAuthStart` | Requires query `uid`; redirects (302) to LinkedIn authorization endpoint. | Checks configured LinkedIn client ID; creates random one-day state in Firestore. It does **not** verify a Firebase ID token on this HTTP route. | `ConnectionsPage` via browser navigation. |
| `GET /oauth/instagram/start` → `instagramOAuthStart` | Same pattern; redirects to Meta authorization endpoint. | Checks `META_CLIENT_ID`; creates provider-bound state. | `ConnectionsPage`. |
| `GET /oauth/github/start` → `githubOAuthStart` | Same pattern; redirects to GitHub authorization endpoint. | Checks `GITHUB_CLIENT_ID`; creates provider-bound state. | `ConnectionsPage`. |
| `GET /oauth/linkedin/callback` → `linkedinOAuthCallback` | Provider query `code`, `state`; redirects to `/app/connections?connected=linkedin` or `?error=linkedin`. | `finishOAuth()` validates stored state/provider, exchanges code, encrypts token, optionally gets LinkedIn user info. | LinkedIn. |
| `GET /oauth/instagram/callback` → `instagramOAuthCallback` | Provider `code`, `state`; redirects to connection result. | Same state/code exchange; saves Meta access/refresh token. No subsequent Instagram publishing implementation exists. | Meta/Facebook. |
| `GET /oauth/github/callback` → `githubOAuthCallback` | Provider `code`, `state`; redirects to connection result. | Same state/code exchange; optionally gets GitHub user profile. | GitHub. |
| `POST /codex/intake?bridgeId={id}` → `codexIntakeWebhook` | JSON payload; success `201 { workItemIds: string[], count: number }`; `OPTIONS` returns 204; other verbs 405. | Requires `x-postify-signature: sha256=<hex>` HMAC of raw body. Looks up active bridge secret, or uses `CODEX_WEBHOOK_SECRET` fallback. Zod accepts legacy single-item data or `workItems` array of 1–12. Errors: 401 bad signature, 400 missing UID/invalid payload. | Codex Automation, using prompt copied from Connections. |

### External API connections

| Service | Configuration and call sites | Authentication / data / resilience |
| --- | --- | --- |
| Firebase client SDK | `src/lib/firebase.ts`; direct calls in auth/store. | Browser Firebase config; Firebase Auth session authorizes Firestore/Storage/callables. Optional reCAPTCHA v3 App Check initializes only when a site key is supplied. Firestore uses six realtime subscriptions, not React Query. |
| Firebase Admin / Trigger Email | `functions/src/index.ts` `db`, `storage`, `getAuth`, `queueCycleEmail`. | Function service account. Email is queued by adding `{ to, message: { subject, text, html } }` to `mail`; the Firebase Trigger Email extension must be installed. |
| Vertex AI Gemini | `callGeminiJson()` and `generateGeminiDraftSet()` in `functions/src/index.ts`. | `GoogleAuth` gets cloud-platform access token; sends prompt to `https://{location}-aiplatform.googleapis.com/.../{model}:generateContent` with JSON response MIME, temperature .55, max 4096 tokens. Uses primary then fallback model; failure/invalid output falls back to deterministic copy. No explicit fetch timeout or backoff. |
| LinkedIn OAuth/user info | OAuth config + `startOAuth()`/`finishOAuth()` in `functions/src/index.ts`. | Client ID/secret from server env. Exchanges code at `https://www.linkedin.com/oauth/v2/accessToken`; optional `https://api.linkedin.com/v2/userinfo` finds name/member URN. Tokens are AES-GCM encrypted in server-only Firestore. |
| LinkedIn images and posts | `readDraftImage`, `uploadLinkedInImage`, `publishLinkedIn` in `functions/src/index.ts`. | Uses decrypted bearer token. Optionally initializes image upload at `https://api.linkedin.com/rest/images?action=initializeUpload`, PUTs returned upload URL, then POSTs `https://api.linkedin.com/rest/posts`. Allows JPEG/PNG/GIF. 401/403 turns into `needs_reauth`; other non-OK responses log 500 chars and fail. No retry/timeout. |
| GitHub OAuth/API | OAuth helpers, `githubJson`, `syncGithubForUser` in `functions/src/index.ts`. | Server env OAuth ID/secret; encrypted bearer token. Reads `/user`, `/user/repos`, repo commits, closed pulls, and closed issues from `https://api.github.com`. 401/403 marks/requires reconnection; per-repo data requests are caught as empty lists, so one failed endpoint does not abort the repository loop. |
| Meta/Instagram OAuth | `oauthProviders.instagram`, OAuth HTTP functions. | Requests scopes for basic/content publishing/pages. Token connection is saved, but neither a Meta Graph publishing call nor an Instagram draft is implemented. |
| Codex webhook | Prompt built in `src/lib/postify.ts`; endpoint in `functions/src/index.ts`. | HMAC-SHA256 signature and per-bridge secret (or configured fallback). Input is normalized, scored, and stored; it does not use a Codex SDK. |

## 6. Frontend documentation

### Routes and pages

| Route | File/export | Purpose, state, actions, and navigation |
| --- | --- | --- |
| `/` | `src/pages/landing.tsx:LandingPage` | Static marketing page. Uses `Folder`, cards, and buttons; navigates to `/login` or `/app`. No API calls/state. |
| `/login` | `src/pages/login.tsx:LoginPage` | Holds email, password, loading, redirecting, error state. Calls `signInWithEmail` or `signInWithGoogle`; routes authenticated users to `/app`. Shows configuration/demo warnings. |
| `/app` | `src/pages/app-pages.tsx:AppLayout` | Protected route shell. Reads auth loading/user; redirects anonymous users, provides responsive navigation and sign-out, and renders child `Outlet`. |
| `/app/dashboard` | `DashboardPage` | Reads context counts, active cycle, sources, connections, draft state, jobs, workspace stage. It is a read-only status/navigation view. |
| `/app/connections` | `ConnectionsPage` | Creates/rotates/copies Codex bridge credentials and prompt; launches OAuth browser navigation; disconnects providers; manually syncs GitHub. Uses local bridge/sync/loading state and toasts errors. |
| `/app/cycles` | `CyclesPage` | Holds cadence/custom-end/form progress state; validates future custom date, creates one active cycle, and renders history. |
| `/app/highlights` | `HighlightsPage` | Renders scored work items, toggles/removes selections, adds the three required manual fields, chooses draft mode, generates drafts, and then navigates to editor. |
| `/app/editor` | `DraftEditorPage` + private `DraftVariantEditor` | Shows LinkedIn-only draft set; body edits, selection, image upload/removal, alt-text edit, and removal save through store. Requires selected draft plus consent dialog before publish. |
| `/app/history` | `HistoryPage` | Shows realtime LinkedIn publish jobs and calls retry for non-published records. |
| `/app/settings` | `SettingsPage` | Displays auth/workspace/connection/job status. Handles sign-out and confirmed account deletion then routes to login. |

### State management and client data flow

- `AuthContextValue` includes `{ user, loading, isDemoMode, signInWithGoogle, signInWithEmail, createAccount, signOut, deleteAccount }`. It has no role model or route guard beyond `AppLayout` checking `user`.
- `PostifyContextValue` is the central workspace API. Its selectors are `activeCycle` (only `active`/`ending_soon`) and `selectedWorkItems`; it exposes connection, cycle, highlight, draft/image, publishing, and GitHub actions.
- Real data is transformed by `parseConnection`, `parseCycle`, `parseWorkItem`, `parseDraftSet`, `parsePublishJob`, and `parseWorkspaceState` before state updates. Draft snapshots are intentionally filtered to LinkedIn variants, which means persisted Instagram variants would not be displayed.
- `PostifyProvider` opens/release listeners based on `[realMode, user]`; `loading` becomes false only after all six first snapshots arrive. It does not use React Query despite `QueryClientProvider` being present.
- In demo mode, Firebase-mutating actions keep in-memory state (and auth uses local storage). This makes the UI usable without Firebase but is non-persistent after reload except sign-in identity.

### Forms, validation, loading, and errors

- Login relies on Firebase client validation/errors. `LoginPage.run()` catches and renders error text in `SignInPage`.
- Cycle UI performs immediate custom date checks; the callable repeats authoritative validation/active-cycle checks.
- Manual highlight UI requires non-empty title, summary, impact; server-side score calculation does not validate these fields because they are written directly by the client under rules.
- Image UI accepts only `image/png`, `image/jpeg`, `image/gif`, below 10 MB, matching Storage rules. It displays a per-variant upload spinner.
- Draft generation and publishing enforce their strongest rules server-side. Pages use `toast.error()` / `toast.message()` on rejected promises. There is no React error boundary or centralized HTTP error component.

### Styling

Tailwind 4 runs through `@tailwindcss/vite`; `src/index.css` defines CSS variables and font. Components use shadcn/Radix wrappers and CVA variants. `next-themes` is used only by the Sonner wrapper; there is no `ThemeProvider` or user-facing theme switcher in this repository.

## 7. Backend documentation

### Structure and responsibilities

The codebase does **not** use a route/controller/service/model directory layout. `functions/src/index.ts` is an intentionally consolidated Functions module:

| Responsibility | Actual implementation |
| --- | --- |
| HTTP/callable route binding | `onCall`, `onRequest`, `onSchedule` exports in `functions/src/index.ts` |
| Authentication/authorization | `requireAuth()` for callables; OAuth state and webhook signature helpers for HTTP functions |
| Request validation | Local Zod schemas in `index.ts`; Codex/Gemini schemas in `work-pipeline.ts` |
| Business logic | Helpers in both `index.ts` and `work-pipeline.ts`, especially scoring, OAuth, sync, AI generation, and publishing |
| Data access | Firebase Admin SDK calls embedded directly in Functions; no repository/model classes |
| Observability | Firebase `logger`, `audit()` to Firestore, and `stageEvents` workspace history |

### Important backend modules/functions

| Name and path | Inputs/output and side effects | Why it exists / called by |
| --- | --- | --- |
| `requireAuth()` — `functions/src/index.ts` | Callable request → UID or `HttpsError`. | Guards every callable API. |
| `saveUserStage()` / `audit()` | UID, stage/action, metadata → Firestore batch/document write. | Records user workflow state/events and server-only audit actions; used by most server workflows. |
| `encrypt()` / `decrypt()` | String ↔ AES-256-GCM base64 payload. | Protects OAuth/Codex secret storage; used by OAuth/bridge token reads and writes. |
| `startOAuth()` / `finishOAuth()` | Provider/UID or callback query → redirect/UID. | Executes all provider OAuth lifecycle; HTTP Function wrappers call them. |
| `callGeminiJson()` / `generateGeminiDraftSet()` | Prompt/work items/mode → valid draft result/model/fallback indicator. | Isolates Google auth/Vertex REST and graceful model fallback. Called only by `generateDrafts`. |
| `scoreWorkItem()` — `functions/src/work-pipeline.ts` | Work item + optional date → numeric score, five-part breakdown, reason. | Deterministic ranking called by manual scoring, Codex import, and GitHub sync. |
| `validateDraftSetOutput()` — `functions/src/work-pipeline.ts` | Unknown model JSON + expected mode/work items → sanitized `ValidatedDraftSet` or error. | Keeps malformed, secret-like, private-URL, or unrelated generated copy from being stored. |
| `syncGithubForUser()` — `functions/src/index.ts` | UID/cycle ID → import counts/IDs. | Shared manual/scheduled GitHub ingestion implementation. |
| `publishLinkedIn()` / `uploadLinkedInImage()` | UID/variant → LinkedIn post URL / image URN. | Keeps bearer token and publishing integration on the server. |
| `codexIntakeWebhook` | HTTP body/query/signature → 201 import response. | External machine-to-machine finished-work ingestion. |

## 8. Database and data models

### Technology and access

Cloud Firestore is the database. The browser uses the Firebase Web SDK for allowed user-owned documents; Cloud Functions use Firebase Admin and can access server-only collections. No SQL schema, ORM, migrations, or seed command exists. `firestore.indexes.json` is the only schema-adjacent deployment file.

### Firestore hierarchy

| Collection/path | Important fields and relationships | Read/write code |
| --- | --- | --- |
| `users/{uid}` | `displayName`, `email`, `photoURL`, `timezone`, onboarding/streak fields, timestamps. Root owner profile. | Client `ensureProfile()`; Functions cycle checks/read user; rules allow owner create/read/update without secret field names. |
| `users/{uid}/connections/{provider}` | Provider ID (`linkedin`, `instagram`, `github`, `codex`), status, account name, bridge ID, sync time. | Realtime read in store; OAuth, bridge, GitHub, disconnect Functions write it. |
| `users/{uid}/cycles/{cycleId}` | Cadence, `startAt`, `endAt`, status, timezone, reminder/completion timestamps. | Store reads; callable creates; Scheduler and publishing update status. |
| `users/{uid}/workItems/{workItemId}` | Source, title/summary/impact, evidence/links/tags, score/breakdown/reason, source metadata/external ID, cycle, selection, dates. | Store reads/edits/removes/manual creates; Codex/GitHub/score Functions write. Deterministic importer IDs are `work_${sha256(externalId)}`. |
| `users/{uid}/draftSets/{draftSetId}` | Selected source IDs, mode, variants, AI model, safety notes, fallback indicator, dates. `variants` is an embedded array. | Store reads/updates; `generateDrafts` creates; client directly edits variants. |
| `users/{uid}/publishJobs/{jobId}` | Target, draft ID, work title, status, post URL/error, timestamp. | Store read only (rules deny client writes); Functions create/update. |
| `users/{uid}/workspace/state` | Current stage, active/latest/draft IDs, selected work, job IDs, updated time. | Store realtime read and some client writes; Functions writes. |
| `users/{uid}/stageEvents/{eventId}` | Stage, arbitrary non-secret metadata, date. | Client and Functions append; no UI reads it. |
| `userSecrets/{uid}/providers/{provider}` | Encrypted OAuth access/refresh token, expiry, scope, member URN or Codex bridge ID. | Functions only; rules deny every client read/write. |
| `codexBridges/{bridgeId}` | Owner UID, encrypted HMAC secret, active status, usage dates. | Functions only; lookup by webhook query bridge ID. |
| `oauthStates/{state}` | Provider, target UID, expiry. | Functions only; lifecycle begins/ends in OAuth helpers. |
| `auditLogs/{logId}` | UID, action, compacted metadata, time. | Functions only; no UI query. |
| `mail/{mailId}` | Recipient and email extension message payload. | Function writes only; Trigger Email extension consumes it. |

Firestore has a collection-group composite index over `connections.provider,status`, used by scheduled GitHub sync. A `cycles.status` field override is declared. The Firestore rules prevent deletes for most retained records; users can delete their work items only.

### Storage

Production draft images upload from `PostifyProvider.updateDraftImage()` to:

```text
users/{uid}/draft-images/{draftSetId}/{variantId}/{timestamp}-{sanitized-file-name}
```

The client stores path, download URL, name/type, and alt text within its draft variant. The server prefers `imagePath` when publishing; it downloads the object with Admin Storage. The rules also reserve `users/{uid}/instagram/**` but no code currently uploads there. Both permitted prefixes require the matching auth UID, images only, and size under 10 MiB.

### Data movement example

```mermaid
flowchart LR
  M["Manual form"] --> W["workItems/{id}"]
  W --> S["scoreWorkItems\nscore + breakdown"]
  S --> L["Firestore listener\nHighlightsPage"]
  L --> D["generateDrafts"]
  D --> DS["draftSets/{id}.variants"]
  DS --> E["Draft editor"]
  E --> J["publishJobs/{id}"]
```

## 9. Authentication and security

### Implemented controls

- Firebase Auth supports Google redirect and email/password. `AuthProvider` uses `getRedirectResult` and `onAuthStateChanged`; it maps a Firebase `User` to `UserProfile` and upserts the owner document.
- Callable Functions require `request.auth`; ownership is inferred from its UID. Firestore and Storage rules enforce matching user path for browser traffic. There is no role-based authorization.
- OAuth state uses 24 random bytes, is stored with provider/UID/one-day expiry, and is deleted after a successful callback; a scheduled job removes expired records.
- Provider access/refresh tokens and bridge HMAC secrets are AES-256-GCM encrypted before being placed in server-only `userSecrets`/`codexBridges`; Firestore rules deny browser access.
- Codex webhook verification uses the raw body and `timingSafeEqual` HMAC-SHA256 comparison. Per-bridge secrets take priority over the shared fallback secret.
- Zod validates input-bearing callable payloads, Codex payload structure, and AI output. Storage and UI both restrict permitted image content types/size.
- Publishing requires `acceptedTerms: true` server-side and a user-selected LinkedIn variant. The dialog records user consent only in the request; no separate immutable consent record is stored.
- Firebase App Check is optional, not mandatory: it initializes only when `VITE_FIREBASE_APPCHECK_SITE_KEY` is present.

### Security observations / recommended follow-up

These are implementation observations, not claims of an active exploit.

1. `startOAuth()` accepts a `uid` query parameter without verifying a Firebase Auth token. The state protects callback correlation, but the start endpoint should require/verify the initiating user (for example, an ID token or a server-side session) before it creates an OAuth state for that UID.
2. `encryptionKey()` falls back to a public development string when `TOKEN_ENCRYPTION_KEY` is unset. Production deployment should fail closed or use a Firebase/Google Secret Manager secret instead.
3. `readDraftImage()` fetches arbitrary persisted `variant.imageUrl` when there is no `imagePath`. Because owners can update draft-set documents, restrict this to approved Storage paths/hosts or remove URL fetching to avoid server-side request forgery risk.
4. There is no explicit rate limiting, function App Check enforcement, fetch timeout, or retry/backoff for external APIs. Hosting/Functions platform protections may exist, but no application-layer control is shown in this repository.
5. The current client profile upsert sets `createdAt: serverTimestamp()` on every `ensureProfile()` call. If creation time is meaningful, write it only on first creation or use a separate immutable field.
6. Token refresh is explicitly a placeholder; expired OAuth credentials will require reconnecting until refresh logic is implemented.

## 10. Environment variables and configuration

All names below are referenced in code. Values are placeholders only.

### Frontend (`.env` based on `.env.example`)

| Variable | Required | Purpose / used in | Example |
| --- | --- | --- | --- |
| `VITE_FIREBASE_API_KEY` | Required for real Firebase mode | `src/lib/env.ts` → client Firebase config. | `VITE_FIREBASE_API_KEY=your_firebase_web_api_key` |
| `VITE_FIREBASE_AUTH_DOMAIN` | Required for real Firebase mode (code has fallback domain, but `isFirebaseConfigured` still requires all config values) | Firebase auth domain. | `VITE_FIREBASE_AUTH_DOMAIN=your-project.firebaseapp.com` |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Required for real Firebase mode | Firebase config. | `VITE_FIREBASE_MESSAGING_SENDER_ID=1234567890` |
| `VITE_FIREBASE_APP_ID` | Required for real Firebase mode | Firebase config. | `VITE_FIREBASE_APP_ID=1:123:web:abc` |
| `VITE_PUBLIC_APP_URL` | Optional; production-important | Public app/base URL for OAuth and Codex link builders. Defaults to production URL in code. | `VITE_PUBLIC_APP_URL=https://your-app.example` |
| `VITE_FIREBASE_APPCHECK_SITE_KEY` | Optional | Initializes reCAPTCHA v3 App Check. | `VITE_FIREBASE_APPCHECK_SITE_KEY=your_recaptcha_site_key` |
| `VITE_ENABLE_DEMO_MODE` | Optional | Enables demo mode outside Vite development when exactly `true`; `import.meta.env.DEV` enables it automatically. | `VITE_ENABLE_DEMO_MODE=true` |

The project ID (`postify-498112`), Storage bucket suffix, and Functions region are constants in `src/lib/env.ts`, not environment variables.

### Functions (`functions/.env` based on `functions/.env.example`)

| Variable | Required | Purpose / used in | Example |
| --- | --- | --- | --- |
| `TOKEN_ENCRYPTION_KEY` | Required in production | AES-GCM key material for token/bridge secret encryption in `encryptionKey()`. | `TOKEN_ENCRYPTION_KEY=base64_encoded_32_byte_secret` |
| `CODEX_WEBHOOK_SECRET` | Required only for no-bridge/global webhook fallback | Validates Codex webhook HMAC when `bridgeId` is absent/unusable. | `CODEX_WEBHOOK_SECRET=replace_with_random_hmac_secret` |
| `APP_BASE_URL` | Optional, production-important | OAuth callback and Codex webhook base URL. Defaults to configured production URL. | `APP_BASE_URL=https://your-app.example` |
| `LINKEDIN_CLIENT_ID` / `LINKEDIN_CLIENT_SECRET` | Required to use LinkedIn OAuth | OAuth authorize/code exchange. | `LINKEDIN_CLIENT_ID=your_id` |
| `META_CLIENT_ID` / `META_CLIENT_SECRET` | Required to use Instagram/Meta OAuth | OAuth authorize/code exchange. | `META_CLIENT_ID=your_id` |
| `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET` | Required to use GitHub OAuth | OAuth authorize/code exchange. | `GITHUB_CLIENT_ID=your_id` |
| `GCLOUD_PROJECT` or `GOOGLE_CLOUD_PROJECT` | Platform supplied; optional local override | Vertex endpoint project selection; defaults to `postify-498112`. | `GCLOUD_PROJECT=your-project-id` |
| `GEMINI_LOCATION` or `VERTEX_LOCATION` | Optional | Vertex endpoint location; defaults to Functions region. | `GEMINI_LOCATION=us-central1` |
| `GEMINI_PRIMARY_MODEL` | Optional | First Gemini model; default `gemini-2.5-flash-lite`. | `GEMINI_PRIMARY_MODEL=gemini-2.5-flash-lite` |
| `GEMINI_FALLBACK_MODEL` | Optional | Second Gemini model; default `gemini-2.5-flash`. | `GEMINI_FALLBACK_MODEL=gemini-2.5-flash` |

Never place Functions secrets in a `VITE_*` variable: Vite exposes those values to the browser bundle.

## 11. Important classes, functions, hooks, and modules

The codebase uses function components and hooks rather than classes. The table below prioritizes the modules that control product behavior; inputs, outputs, side effects, dependencies, and callers are stated together to keep the reference compact.

| Frontend hook/module and path | Inputs/output and side effects | Dependencies and callers |
| --- | --- | --- |
| `AuthProvider` / `useAuth` - `src/features/auth/auth-context.tsx` | Children -> provider/context; subscribes to Auth, writes profiles, changes Firebase/local-storage session, invokes account deletion. | Firebase Auth/Firestore/Functions, demo data; installed by `main.tsx`, consumed by login/app/store. |
| `PostifyProvider` / `usePostify` - `src/features/postify/postify-store.tsx` | Children -> workspace state/actions; opens six live listeners, calls Functions, writes allowed Firestore documents, uploads/deletes Storage images, or mutates demo state. | Auth context, Firebase SDK, demo data and helpers; installed by `main.tsx`, used by app pages. |
| `frontendEnv`, `getOAuthStartUrl`, `getCodexWebhookUrl` - `src/lib/env.ts` | Environment -> normalized configuration/URLs; no external write. | Vite env and social provider type; used by Firebase setup and Connections page. |
| `getCycleEndDate`, `resolveNextStreak` - `src/lib/cycle.ts` | Cycle values -> computed dates/streak values; throws for invalid custom end dates. | Domain types; store/app pages/tests. `resolveNextStreak` is tested but has no current production caller. |
| `buildCodexAutomationPrompt` - `src/lib/postify.ts` | Webhook URL/secret -> detailed automation prompt string. | Work-item types; Connections page copies it to clipboard. |

## 12. Error handling and logging

### Frontend

- `LoginPage`, `ConnectionsPage`, `CyclesPage`, `HighlightsPage`, `DraftEditorPage`, and `SettingsPage` wrap action promises in `try/catch` and show `toast.error`/`toast.message`; `LoginPage` also stores its sign-in error for inline rendering.
- `PostifyProvider.deleteStoredDraftImage()` logs a warning and deliberately continues when cleanup fails. The Auth provider logs profile/Google redirect failures with `console.error`.
- `PostifyProvider` has no listener error callbacks on its `onSnapshot` calls, so a Firestore subscription failure is not surfaced through its `loading` mechanism. There is no app-wide error boundary.

### Backend

- Functions use `HttpsError` for expected callable conditions, Zod exceptions for malformed data, and `logger.warn/error/info` for provider failure, scheduled failure, webhook failure, and significant actions.
- OAuth start wraps errors into `400` text responses; callbacks log then redirect with an error query. The Codex endpoint returns specific 401/405/400 status codes and logs invalid payload errors.
- External non-OK bodies are truncated to 300–500 characters before logging. Token values are not intentionally logged.
- `audit()` writes server-side audit documents for key actions; it is observability history rather than a replacement for centralized structured error tracking.

## 13. Testing

The repository uses Vitest 4 with jsdom and globals configured in `vite.config.ts`. There are four unit-test files under `src/lib/`:

| Test file | Coverage |
| --- | --- |
| `src/lib/cycle.test.ts` | Fixed/custom cycle end dates, ending-soon calculation, streak behavior. |
| `src/lib/env.test.ts` | Demo-mode decision helper. |
| `src/lib/postify.test.ts` | Codex prompt content, deterministic demo draft modes, Instagram media helper. |
| `src/lib/work-pipeline.test.ts` | Server pipeline scoring, stable IDs, legacy/multi-item Codex schema, Gemini draft validation/safety/fallback. |

Run supported checks:

```bash
npm install
npm run lint
npm run test
npm run build
npm run --prefix functions build
```

`functions/package.json` also supports `npm run --prefix functions serve` for Functions Emulator and `npm run --prefix functions deploy` for a Functions-only deploy.

Not currently tested: React page rendering and user interactions, Firebase Auth/Firestore/Storage integration, security-rule behavior, callable/HTTP Function handlers, OAuth redirects/token encryption, LinkedIn publishing, GitHub API ingestion, scheduled jobs, Firebase Hosting rewrites, email delivery, and any end-to-end user flow.

## 14. Build, run, and deployment

### Local development

```bash
npm install
npm run dev
```

The Vite app runs in demo mode in local development when full Firebase browser configuration is absent. For real services, create a local `.env` from `.env.example` and a `functions/.env` from `functions/.env.example`; do not commit either file.

To run Functions in an emulator, first install Firebase CLI separately (no repository script installs it), configure the project, then use the supported Functions script:

```bash
npm run --prefix functions serve
```

`firebase.json` defines Auth 9099, Functions 5001, Firestore 8080, Hosting 5000, Storage 9199, and Emulator UI 4000. The browser code does not call `connect*Emulator`, so emulator use also requires Firebase SDK/emulator configuration not present in this repository.

### Production build and deployment

```bash
npm run build
npm run --prefix functions build
firebase deploy
```

`firebase deploy` is documented by `README.md` and uses `firebase.json` to deploy Hosting, Functions, Firestore rules/indexes, and Storage rules. The project does not contain Docker files, Docker Compose, GitHub Actions, or other CI/CD configuration. The README additionally requires Firebase Authentication, Firestore, Storage, Hosting, Functions, Scheduler, Secret Manager, Vertex AI, and the Firebase Trigger Email extension to be enabled/configured before the integration features work.

## 15. Complete feature map

### Feature: Authentication and demo access

```text
Frontend:
- src/pages/login.tsx
- src/features/auth/auth-context.tsx
- src/components/ui/sign-in.tsx
- src/lib/firebase.ts

Backend/database:
- Firebase Authentication
- users/{uid} Firestore profile document
- functions/src/index.ts:deleteAccount

Flow:
Email/Google form
→ AuthProvider Firebase sign-in or demo localStorage session
→ toProfile() + ensureProfile()
→ user context
→ /app protected layout
```

### Feature: Connection management and provider OAuth

```text
Frontend:
- src/pages/app-pages.tsx:ConnectionsPage
- src/lib/env.ts:getOAuthStartUrl
- src/features/postify/postify-store.tsx

Backend:
- functions/src/index.ts:startOAuth, finishOAuth
- linkedinOAuthStart/Callback
- instagramOAuthStart/Callback
- githubOAuthStart/Callback
- disconnectProvider

Database:
- users/{uid}/connections/{provider}
- userSecrets/{uid}/providers/{provider}
- oauthStates/{state}

External service:
- LinkedIn, Meta, GitHub OAuth

Flow:
Connect click
→ /oauth/{provider}/start?uid={uid}
→ OAuth consent
→ callback code/state
→ encrypted token + connection document
→ realtime connection status in page
```

### Feature: Codex work import

```text
Frontend:
- src/pages/app-pages.tsx:ConnectionsPage
- src/lib/postify.ts:buildCodexAutomationPrompt

Backend:
- functions/src/index.ts:createCodexBridge, codexIntakeWebhook, verifyHmac
- functions/src/work-pipeline.ts:codexPayloadSchema, scoreWorkItem

Database:
- codexBridges/{bridgeId}
- userSecrets/{uid}/providers/codex
- users/{uid}/connections/codex
- users/{uid}/workItems/{hashedExternalId}

External service:
- Codex Automation HTTP sender

Flow:
Create bridge
→ one-time secret and copied prompt
→ signed POST /codex/intake?bridgeId=...
→ HMAC + Zod validation
→ score/upsert work items
→ realtime highlights list
```

### Feature: GitHub activity import

```text
Frontend:
- src/pages/app-pages.tsx:ConnectionsPage
- src/features/postify/postify-store.tsx:syncGithubNow

Backend:
- functions/src/index.ts:syncGithubNow, syncGithubActivity, syncGithubForUser

Database:
- userSecrets/{uid}/providers/github
- users/{uid}/connections/github
- users/{uid}/workItems/{hashedExternalId}

External service:
- GitHub REST API

Flow:
Manual Sync now or six-hour scheduler
→ resolve cycle window
→ repos + commits/merged PRs/closed issues
→ normalized/scored idempotent work items
→ Firestore snapshot → HighlightsPage
```

### Feature: Cycle management and reminders

```text
Frontend:
- src/pages/app-pages.tsx:CyclesPage, DashboardPage
- src/features/postify/postify-store.tsx:createCycle
- src/lib/cycle.ts

Backend:
- functions/src/index.ts:createCycle, runCycleChecks, queueCycleEmail

Database:
- users/{uid}/cycles/{cycleId}
- users/{uid}/workspace/state
- users/{uid}/stageEvents
- mail/{mailId}

Flow:
Cycle form
→ createCycle transaction
→ active cycle snapshot
→ hourly end-window check
→ status/reminder + Trigger Email document
```

### Feature: Highlight curation and scoring

```text
Frontend:
- src/pages/app-pages.tsx:HighlightsPage
- src/features/postify/postify-store.tsx

Backend:
- functions/src/index.ts:scoreWorkItems, generateSuggestions
- functions/src/work-pipeline.ts:scoreWorkItem

Database:
- users/{uid}/workItems/{workItemId}

Flow:
Codex/GitHub/manual item
→ score/breakdown/reason
→ sorted Firestore listener
→ user selection/removal or manual entry
→ selected IDs for draft generation
```

### Feature: AI-assisted draft generation

```text
Frontend:
- src/pages/app-pages.tsx:HighlightsPage, DraftEditorPage
- src/features/postify/postify-store.tsx:generateDrafts

Backend:
- functions/src/index.ts:generateDrafts, generateGeminiDraftSet, callGeminiJson
- functions/src/work-pipeline.ts:buildDraftPrompt, validateDraftSetOutput, fallbackDraftSet

Database:
- users/{uid}/draftSets/{draftSetId}

External service:
- Vertex AI Gemini

Flow:
Selected highlights + mode
→ callable
→ Gemini strict JSON or deterministic fallback
→ validation/safety notes
→ editable LinkedIn variants in Firestore
→ DraftEditorPage
```

### Feature: Draft editing and image attachments

```text
Frontend:
- src/pages/app-pages.tsx:DraftEditorPage, DraftVariantEditor
- src/features/postify/postify-store.tsx:updateDraftBody/toggleDraft/removeDraft/updateDraftImage/updateDraftImageAltText

Database/storage:
- users/{uid}/draftSets/{draftSetId}
- users/{uid}/draft-images/{draftSetId}/{variantId}/...

Flow:
Editor change or file selection
→ client validation
→ Storage upload/download URL (image) and Firestore variants update
→ snapshot refresh / LinkedIn preview
```

### Feature: Approved LinkedIn publishing and history

```text
Frontend:
- src/pages/app-pages.tsx:DraftEditorPage, HistoryPage, DashboardPage
- src/features/postify/postify-store.tsx:publishSelected, retryPublishJob

Backend:
- functions/src/index.ts:publishSelectedDrafts, publishLinkedIn, uploadLinkedInImage, retryPublishJob

Database:
- users/{uid}/publishJobs/{jobId}
- users/{uid}/cycles/{activeCycleId}
- auditLogs/{logId}

External service:
- LinkedIn REST Images and Posts APIs

Flow:
Selected LinkedIn variants + explicit consent
→ callable
→ decrypted token / optional image upload / post creation
→ publish job status + audit + cycle completion
→ realtime HistoryPage
```

### Feature: Account deletion

```text
Frontend:
- src/pages/app-pages.tsx:SettingsPage
- src/features/auth/auth-context.tsx:deleteAccount

Backend:
- functions/src/index.ts:deleteAccount

Database/storage/identity:
- users/{uid} descendants
- userSecrets/{uid}
- matching codexBridges
- users/{uid}/ Storage prefix
- Firebase Auth user

Flow:
Confirmed destructive dialog
→ authenticated deleteAccount callable
→ recursive data/secret/bridge/storage deletion
→ audit log then Auth user deletion
→ local sign-out and /login
```

## 16. Final summary and improvement opportunities

Postify is a React single-page app backed by Firebase. The crucial frontend files are `src/main.tsx`, `src/App.tsx`, `src/features/auth/auth-context.tsx`, `src/features/postify/postify-store.tsx`, and `src/pages/app-pages.tsx`. The crucial backend files are the consolidated Functions module `functions/src/index.ts` and its deterministic validation/scoring module `functions/src/work-pipeline.ts`.

The core execution path is: authenticate → create a cycle → ingest/manual-add evidence-backed work → rank/select it → Gemini or fallback drafts → user edits/selects/consents → server-side LinkedIn publish → realtime history. Codex, GitHub, LinkedIn, Vertex AI, Firebase Auth/Firestore/Storage/Email/Scheduler are the major dependencies.

Potentially confusing parts are that production data actions are split between direct permitted Firestore/Storage client writes and Firebase callable Functions; that the term “publish job” currently means a synchronous publish result rather than a background worker job; and that `@tanstack/react-query` is configured but not used. Instagram OAuth and Storage paths are scaffolded but public-beta UI, draft parsing, and server publishing remain LinkedIn-only.

Recommended next steps:

- Split `functions/src/index.ts` into focused modules (OAuth, publishing, imports, schedules, shared Firestore helpers) and add handler integration tests.
- Implement a real durable publish worker/retry processor or rename queued/retry semantics to reflect synchronous publishing.
- Enforce authentication at OAuth start, fail closed without `TOKEN_ENCRYPTION_KEY`, constrain remote image fetching, and add rate-limit/App Check policy.
- Implement token refresh or remove the placeholder schedule; define how expired cycle workspace state is cleared.
- Add emulator-backed security-rule tests, React interaction tests, HTTP/callable tests, and end-to-end provider mocks.
- Either remove React Query/unused UI primitives or adopt them deliberately; document the intended Instagram publication roadmap.

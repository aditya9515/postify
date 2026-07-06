import type { DraftMode, DraftVariant, PublishTarget, WorkItem } from '@/types/postify'

export function buildCodexAutomationPrompt(webhookUrl: string, signingSecret: string) {
  return [
    'Create evidence-backed raw work items from recent Codex activity and send them to the provided intake webhook.',
    '',
    'Goal:',
    '- Find the major finished coding, deployment, debugging, testing, research, documentation, integration, architecture, or cleanup work completed in the relevant recent time period.',
    '- Treat each major finished outcome as its own separate workItem so the app can later generate individual LinkedIn posts from each item.',
    '- Do not write LinkedIn/social media post copy. Only produce raw work items with proof.',
    '',
    'Scope:',
    '- This prompt is project-agnostic and location-agnostic. Do not assume the current workspace is the only project, repo, app, company, or product.',
    '- Find all the recent major works performed, projects, repo, app, company, research, or product.',
    '- Prefer recent/date-named folders, current-cycle folders, work/output/artifact/log folders, and repositories with recent terminal or file evidence.',
    '- Inspect only enough files to identify finished work and proof.',
    '- Do not scan unrelated personal folders, browser profiles, credentials, caches, node_modules, build output directories, .git object contents, or system folders.',
    '- Do not create, read, or write automation memory files. This task does not need any memory file.',
    '',
    'Work item selection:',
    '- Return 1-8 major evidence-backed workItems.',
    '- Separate meaningfully different outcomes: backend/API, frontend/UX, data model, integrations, deployment, research, debugging, testing, security, automation, documentation, or cleanup.',
    '- Prefer finished work with proof over vague in-progress plans.',
    '- If there is only one meaningful finished result, return one workItem.',
    '- If no evidence-backed finished work is found, return the required JSON shape with "workItems": [] and do not POST it.',
    '',
    'For each workItem, capture:',
    '- what was implemented, fixed, deployed, researched, verified, or documented',
    '- why it matters to the user, product, project, engineering quality, or future workflow',
    '- technical decisions, architecture choices, APIs, schemas, models, prompts, integrations, or tradeoffs',
    '- concrete proof: files changed, functions/components touched, commands run, tests passed, builds, deploy logs, error messages fixed, docs, screenshots, commits, PRs, artifacts, or safe URLs',
    '- limitations, caveats, blocked pieces, or claims that should not be overstated',
    '',
    'Return exactly one raw JSON body with this shape:',
    '{',
    '  "cycleId": null,',
    '  "completedAt": "ISO-8601 timestamp",',
    '  "sourceThreadUrl": null,',
    '  "workItems": [',
    '    {',
    '      "title": "short specific finished-work title",',
    '      "summary": "3-6 detailed sentences explaining the completed work, before/after state, implementation, and concrete outcome.",',
    '      "impact": "1-3 sentences explaining the practical user, product, or engineering impact without exaggeration.",',
    '      "highlights": [',
    '        "specific shipped capability, fix, deployment, research result, or verification",',
    '        "proof point such as tests, build, logs, deploy, files, or docs",',
    '        "technical decision or tradeoff useful for later LinkedIn drafting"',
    '      ],',
    '      "evidence": [',
    '        "specific files, functions, commands, logs, tests, builds, docs, artifacts, commits, PRs, or safe proof points"',
    '      ],',
    '      "evidenceLinks": [],',
    '      "tags": ["coding", "deployment", "research"],',
    '      "confidence": 0.85,',
    '      "completedAt": "ISO-8601 timestamp",',
    '      "sourceUrl": null,',
    '      "sourceThreadUrl": null',
    '    }',
    '  ]',
    '}',
    '',
    'Quality rules:',
    '- Return valid JSON only. No markdown, no commentary, no code fences, and no extra prose.',
    '- Do not invent metrics, users, revenue, adoption, speedups, production usage, or customer impact.',
    '- Do not include API keys, tokens, signing secrets, credentials, private URLs, or sensitive logs.',
    '- Use public or safe URLs only in evidenceLinks/sourceUrl. Put local or non-URL proof in evidence.',
    '- Use tags that describe the actual work area. Avoid vague tags like update, misc, or work.',
    '- Set confidence between 0 and 1 based on evidence quality.',
    '- Before sending, confirm the JSON has 1-8 evidence-backed workItems. Do not POST an empty workItems array.',
    '- If outbound HTTPS POST or signing is blocked, do not use workarounds, proxies, browser automation, or unrelated tools. Return the exact raw JSON body only.',
    '',
    `POST the raw JSON body to: ${webhookUrl}`,
    `Sign the exact raw JSON body with HMAC-SHA256 using this secret: ${signingSecret}`,
    'Send the signature as this header: x-postify-signature: sha256=<hex digest>',
  ].join('\n')
}


function cleanTags(workItems: WorkItem[]) {
  return workItems.flatMap((item) => item.tags).slice(0, 5).map((tag) => tag.replace(/[^a-z0-9]/gi, '')).filter(Boolean)
}

function cycleDraftVariants(workItems: WorkItem[]): DraftVariant[] {
  const sourceWorkItemIds = workItems.map((item) => item.id)
  const titleList = workItems.map((item) => item.title).join('; ')
  const impactList = workItems.map((item) => item.impact).join(' ')
  const tags = cleanTags(workItems)

  return [
    {
      id: `cycle-li-concise-${sourceWorkItemIds.join('-')}`,
      sourceWorkItemIds,
      platform: 'linkedin' as PublishTarget,
      tone: 'concise',
      body: `This cycle I shipped ${titleList}. The useful outcome is a clearer, safer workflow for turning finished work into reviewed LinkedIn updates. ${impactList}`,
      hashtags: ['buildinpublic', 'softwareengineering', ...tags],
      safetyNotes: [],
      selected: false,
    },
    {
      id: `cycle-li-story-${sourceWorkItemIds.join('-')}`,
      sourceWorkItemIds,
      platform: 'linkedin' as PublishTarget,
      tone: 'story',
      body: `A few separate pieces of work came together this cycle: ${titleList}. I focused on making the flow more understandable, more reviewable, and less dependent on copy-paste drafting. The result: ${impactList}`,
      hashtags: ['learning', 'shipping', ...tags],
      safetyNotes: [],
      selected: false,
    },
    {
      id: `cycle-li-technical-${sourceWorkItemIds.join('-')}`,
      sourceWorkItemIds,
      platform: 'linkedin' as PublishTarget,
      tone: 'technical',
      body: `Technical cycle update:\n\nShipped: ${titleList}\n\nWhy it matters: ${impactList}\n\nI kept the final approval step manual so publishing stays deliberate.`,
      hashtags: ['buildinpublic', 'worklog', ...tags],
      safetyNotes: [],
      selected: false,
    },
  ]
}

function perHighlightDraftVariants(workItems: WorkItem[]): DraftVariant[] {
  return workItems.flatMap((item) => {
    const cleanTags = item.tags.slice(0, 3).map((tag) => tag.replace(/[^a-z0-9]/gi, ''))

    return [
      {
        id: `${item.id}-li-pro`,
        workItemId: item.id,
        sourceWorkItemIds: [item.id],
        platform: 'linkedin' as PublishTarget,
        tone: 'concise',
        body: `This cycle I shipped ${item.title}. ${item.summary} The biggest win: ${item.impact}.`,
        hashtags: ['buildinpublic', 'productivity', ...cleanTags],
        safetyNotes: [],
        selected: false,
      },
      {
        id: `${item.id}-li-story`,
        workItemId: item.id,
        sourceWorkItemIds: [item.id],
        platform: 'linkedin' as PublishTarget,
        tone: 'story',
        body: `A small work cycle turned into a useful milestone: ${item.title}. I focused on the messy middle, found the signal, and ended with this result: ${item.impact}.`,
        hashtags: ['learning', 'shipping', ...cleanTags],
        safetyNotes: [],
        selected: false,
      },
      {
        id: `${item.id}-li-concise`,
        workItemId: item.id,
        sourceWorkItemIds: [item.id],
        platform: 'linkedin' as PublishTarget,
        tone: 'technical',
        body: `Shipped: ${item.title}\n\nWhat changed: ${item.summary}\n\nWhy it matters: ${item.impact}`,
        hashtags: ['buildinpublic', 'worklog', ...cleanTags],
        safetyNotes: [],
        selected: false,
      },
    ]
  })
}

export function generateDraftVariants(workItems: WorkItem[], mode: DraftMode = 'per_highlight'): DraftVariant[] {
  return mode === 'cycle' ? cycleDraftVariants(workItems) : perHighlightDraftVariants(workItems)
}

export function getSelectedPublishTargets(variants: DraftVariant[]) {
  return variants.filter((variant) => variant.selected).map((variant) => variant.platform)
}

export function canPublishInstagram(variant: DraftVariant) {
  return variant.platform !== 'instagram' || Boolean(variant.imageAssetId || variant.imageUrl)
}

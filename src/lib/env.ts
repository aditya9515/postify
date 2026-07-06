import type { SocialProvider } from '@/types/postify'

const firebaseProjectId = 'postify-498112'
const functionsRegion = 'us-central1'
const publicAppUrl = (import.meta.env.VITE_PUBLIC_APP_URL || 'https://postify.adityakosuru.online').replace(/\/$/, '')

export function shouldEnableDemoMode(isDev: boolean, explicitFlag?: string | boolean) {
  return isDev || explicitFlag === true || explicitFlag === 'true'
}

const demoModeEnabled = shouldEnableDemoMode(import.meta.env.DEV, import.meta.env.VITE_ENABLE_DEMO_MODE)

export const frontendEnv = {
  publicAppUrl,
  demoModeEnabled,
  firebase: {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY || '',
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || `${firebaseProjectId}.firebaseapp.com`,
    projectId: firebaseProjectId,
    storageBucket: `${firebaseProjectId}.firebasestorage.app`,
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '',
    appId: import.meta.env.VITE_FIREBASE_APP_ID || '',
    functionsRegion,
  },
  appCheckSiteKey: import.meta.env.VITE_FIREBASE_APPCHECK_SITE_KEY || '',
}

export function getFunctionsBaseUrl() {
  return `https://${frontendEnv.firebase.functionsRegion}-${frontendEnv.firebase.projectId}.cloudfunctions.net`
}

export function getCodexWebhookUrl(bridgeId?: string) {
  const url = new URL('/codex/intake', frontendEnv.publicAppUrl)

  if (bridgeId) {
    url.searchParams.set('bridgeId', bridgeId)
  }

  return url.toString()
}

export function getOAuthStartUrl(provider: Exclude<SocialProvider, 'codex'>, uid: string) {
  const url = new URL(`/oauth/${provider}/start`, frontendEnv.publicAppUrl)
  url.searchParams.set('uid', uid)
  return url.toString()
}

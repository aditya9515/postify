import { initializeApp, type FirebaseApp } from 'firebase/app'
import { initializeAppCheck, ReCaptchaV3Provider, type AppCheck } from 'firebase/app-check'
import { getAuth, type Auth } from 'firebase/auth'
import { getFirestore, type Firestore } from 'firebase/firestore'
import { getFunctions, type Functions } from 'firebase/functions'
import { getStorage, type FirebaseStorage } from 'firebase/storage'
import { frontendEnv } from '@/lib/env'

const firebaseConfig = {
  apiKey: frontendEnv.firebase.apiKey,
  authDomain: frontendEnv.firebase.authDomain,
  projectId: frontendEnv.firebase.projectId,
  storageBucket: frontendEnv.firebase.storageBucket,
  messagingSenderId: frontendEnv.firebase.messagingSenderId,
  appId: frontendEnv.firebase.appId,
}

export const isFirebaseConfigured = Object.values(firebaseConfig).every(Boolean)
export const isDemoModeAllowed = !isFirebaseConfigured && frontendEnv.demoModeEnabled
export const missingFirebaseConfigKeys = Object.entries(firebaseConfig)
  .filter(([, value]) => !value)
  .map(([key]) => key)

let app: FirebaseApp | null = null
let auth: Auth | null = null
let db: Firestore | null = null
let storage: FirebaseStorage | null = null
let functions: Functions | null = null
let appCheck: AppCheck | null = null

if (isFirebaseConfigured) {
  app = initializeApp(firebaseConfig)
  if (frontendEnv.appCheckSiteKey) {
    appCheck = initializeAppCheck(app, {
      provider: new ReCaptchaV3Provider(frontendEnv.appCheckSiteKey),
      isTokenAutoRefreshEnabled: true,
    })
  }
  auth = getAuth(app)
  db = getFirestore(app)
  storage = getStorage(app)
  functions = getFunctions(app, frontendEnv.firebase.functionsRegion)
}

export const firebaseApp = app
export const firebaseAuth = auth
export const firestore = db
export const firebaseStorage = storage
export const firebaseFunctions = functions
export const firebaseAppCheck = appCheck

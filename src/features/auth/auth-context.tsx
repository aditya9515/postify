import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  getRedirectResult,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithRedirect,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth'
import { doc, serverTimestamp, setDoc } from 'firebase/firestore'
import { httpsCallable } from 'firebase/functions'
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { demoProfile } from '@/data/demo-data'
import { firebaseAuth, firebaseFunctions, firestore, isDemoModeAllowed, isFirebaseConfigured } from '@/lib/firebase'
import type { UserProfile } from '@/types/postify'

interface AuthContextValue {
  user: UserProfile | null
  loading: boolean
  isDemoMode: boolean
  signInWithGoogle: () => Promise<void>
  signInWithEmail: (email: string, password: string) => Promise<void>
  createAccount: (email: string, password: string) => Promise<void>
  signOut: () => Promise<void>
  deleteAccount: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined)
const demoSessionKey = 'postify-demo-user'

function toProfile(user: User): UserProfile {
  return {
    uid: user.uid,
    displayName: user.displayName || user.email?.split('@')[0] || 'Postify user',
    email: user.email || '',
    photoURL: user.photoURL || undefined,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    onboardingComplete: false,
    currentStreak: 0,
    longestStreak: 0,
  }
}

async function ensureProfile(profile: UserProfile) {
  if (!firestore) {
    return
  }

  await setDoc(
    doc(firestore, 'users', profile.uid),
    {
      displayName: profile.displayName,
      email: profile.email,
      photoURL: profile.photoURL || null,
      timezone: profile.timezone,
      onboardingComplete: profile.onboardingComplete,
      currentStreak: profile.currentStreak,
      longestStreak: profile.longestStreak,
      updatedAt: serverTimestamp(),
      createdAt: serverTimestamp(),
    },
    { merge: true },
  )
}

async function saveProfile(profile: UserProfile) {
  try {
    await ensureProfile(profile)
  } catch (cause) {
    console.error('Could not save Firebase user profile', cause)
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(() => {
    if (!isDemoModeAllowed || typeof window === 'undefined') {
      return null
    }

    const stored = window.localStorage.getItem(demoSessionKey)
    return stored ? (JSON.parse(stored) as UserProfile) : null
  })
  const [loading, setLoading] = useState(isFirebaseConfigured)

  useEffect(() => {
    if (!firebaseAuth) {
      return
    }

    void getRedirectResult(firebaseAuth)
      .then(async (result) => {
        if (!result?.user) {
          return
        }

        const profile = toProfile(result.user)
        setUser(profile)
        setLoading(false)
        await saveProfile(profile)
      })
      .catch((cause) => {
        console.error('Google redirect sign-in failed', cause)
        setLoading(false)
      })

    return onAuthStateChanged(firebaseAuth, async (firebaseUser) => {
      if (!firebaseUser) {
        setUser(null)
        setLoading(false)
        return
      }

      const profile = toProfile(firebaseUser)
      setUser(profile)
      setLoading(false)
      await saveProfile(profile)
    })
  }, [])

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      loading,
      isDemoMode: isDemoModeAllowed,
      signInWithGoogle: async () => {
        if (!firebaseAuth) {
          if (!isDemoModeAllowed) {
            throw new Error('Firebase authentication is not configured for this production build.')
          }

          setUser(demoProfile)
          window.localStorage.setItem(demoSessionKey, JSON.stringify(demoProfile))
          return
        }

        await signInWithRedirect(firebaseAuth, new GoogleAuthProvider())
      },
      signInWithEmail: async (email: string, password: string) => {
        if (!firebaseAuth) {
          if (!isDemoModeAllowed) {
            throw new Error('Firebase authentication is not configured for this production build.')
          }

          const profile = { ...demoProfile, email }
          setUser(profile)
          window.localStorage.setItem(demoSessionKey, JSON.stringify(profile))
          return
        }

        const result = await signInWithEmailAndPassword(firebaseAuth, email, password)
        const profile = toProfile(result.user)
        setUser(profile)
        await saveProfile(profile)
      },
      createAccount: async (email: string, password: string) => {
        if (!firebaseAuth) {
          if (!isDemoModeAllowed) {
            throw new Error('Firebase authentication is not configured for this production build.')
          }

          const profile = { ...demoProfile, email }
          setUser(profile)
          window.localStorage.setItem(demoSessionKey, JSON.stringify(profile))
          return
        }

        const result = await createUserWithEmailAndPassword(firebaseAuth, email, password)
        const profile = toProfile(result.user)
        setUser(profile)
        await saveProfile(profile)
      },
      signOut: async () => {
        if (firebaseAuth) {
          await firebaseSignOut(firebaseAuth)
        }

        setUser(null)
        window.localStorage.removeItem(demoSessionKey)
      },
      deleteAccount: async () => {
        if (!firebaseAuth) {
          setUser(null)
          window.localStorage.removeItem(demoSessionKey)
          return
        }

        if (!firebaseFunctions) {
          throw new Error('Firebase Functions is not configured for this production build.')
        }

        await httpsCallable<Record<string, never>, { ok: boolean }>(firebaseFunctions, 'deleteAccount')({})
        await firebaseSignOut(firebaseAuth).catch(() => undefined)
        setUser(null)
        window.localStorage.removeItem(demoSessionKey)
      },
    }),
    [loading, user],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)

  if (!context) {
    throw new Error('useAuth must be used inside AuthProvider')
  }

  return context
}

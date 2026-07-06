import { Loader2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { SignInPage } from '@/components/ui/sign-in'
import { useAuth } from '@/features/auth/auth-context'
import { isFirebaseConfigured, missingFirebaseConfigKeys } from '@/lib/firebase'

export function LoginPage() {
  const navigate = useNavigate()
  const { user, isDemoMode, signInWithEmail, signInWithGoogle } = useAuth()
  const [email, setEmail] = useState('maker@postify.local')
  const [password, setPassword] = useState('postify-demo')
  const [loading, setLoading] = useState(false)
  const [redirecting, setRedirecting] = useState(false)
  const [error, setError] = useState<string>()

  useEffect(() => {
    if (!user) {
      return
    }

    setRedirecting(true)
    const timer = window.setTimeout(() => navigate('/app', { replace: true }), 250)
    return () => window.clearTimeout(timer)
  }, [navigate, user])

  async function run(action: () => Promise<void>) {
    setError(undefined)
    setLoading(true)

    try {
      await action()
      setRedirecting(true)
      window.setTimeout(() => navigate('/app', { replace: true }), 250)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Sign in failed.')
    } finally {
      setLoading(false)
    }
  }

  if (redirecting || user) {
    return (
      <main className="grid min-h-screen place-items-center bg-background px-4">
        <div className="grid justify-items-center gap-3 text-center">
          <Loader2 className="size-7 animate-spin text-primary" />
          <div className="grid gap-1">
            <h1 className="text-xl font-semibold">Opening your Postify workspace</h1>
            <p className="text-sm text-muted-foreground">Taking you to Connections so setup is first.</p>
          </div>
        </div>
      </main>
    )
  }

  return (
    <main className="grid min-h-screen gap-6 bg-[oklch(0.98_0.014_92)] px-4 py-10">
      {isDemoMode ? (
        <Alert className="mx-auto max-w-sm">
          <AlertTitle>Demo mode is active</AlertTitle>
          <AlertDescription>
            Add Firebase web environment variables to use real authentication. Until then, any sign-in opens the local
            demo workspace.
          </AlertDescription>
        </Alert>
      ) : null}
      {!isDemoMode && !isFirebaseConfigured ? (
        <Alert variant="destructive" className="mx-auto max-w-sm">
          <AlertTitle>Firebase configuration is missing</AlertTitle>
          <AlertDescription>
            Production sign-in is disabled until {missingFirebaseConfigKeys.join(', ')} are configured.
          </AlertDescription>
        </Alert>
      ) : null}
      <SignInPage
        email={email}
        password={password}
        loading={loading}
        error={error}
        onEmailChange={setEmail}
        onPasswordChange={setPassword}
        onEmailSubmit={() => run(() => signInWithEmail(email, password))}
        onGoogleSubmit={() => run(signInWithGoogle)}
      />
    </main>
  )
}

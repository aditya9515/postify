import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Icons } from '@/components/ui/icons'

interface SignInPageProps {
  email: string
  password: string
  loading?: boolean
  error?: string
  onEmailChange: (value: string) => void
  onPasswordChange: (value: string) => void
  onEmailSubmit: () => void
  onGoogleSubmit: () => void
}

function SignInPage({
  email,
  password,
  loading,
  error,
  onEmailChange,
  onPasswordChange,
  onEmailSubmit,
  onGoogleSubmit,
}: SignInPageProps) {
  return (
    <div className="grid w-full grow items-center px-4 sm:justify-center">
      <Card className="w-full max-w-sm border-border/80 bg-card/95 text-left shadow-sm">
        <CardHeader>
          <CardTitle>Sign in to Postify</CardTitle>
          <CardDescription>Review your cycle, edit drafts, and publish only after approval.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-y-4">
          <Button size="sm" variant="outline" type="button" onClick={onGoogleSubmit} disabled={loading}>
            <Icons.google className="mr-2 size-4" />
            Continue with Google
          </Button>

          <p className="flex items-center gap-x-3 text-sm text-muted-foreground before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border">
            or
          </p>

          {error ? <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p> : null}

          <div className="space-y-2">
            <Label htmlFor="email">Email address</Label>
            <Input
              id="email"
              type="email"
              value={email}
              onChange={(event) => onEmailChange(event.target.value)}
              required
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="password">Password</Label>
            <Input
              id="password"
              type="password"
              value={password}
              onChange={(event) => onPasswordChange(event.target.value)}
              required
            />
          </div>
        </CardContent>

        <CardFooter>
          <div className="grid w-full gap-y-3">
            <Button type="button" onClick={onEmailSubmit} disabled={loading}>
              {loading ? 'Signing in...' : 'Sign in'}
            </Button>
            <Button variant="link" size="sm" asChild>
              <Link to="/">Back to overview</Link>
            </Button>
          </div>
        </CardFooter>
      </Card>
    </div>
  )
}

export { SignInPage }

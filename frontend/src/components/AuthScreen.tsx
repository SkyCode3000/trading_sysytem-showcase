import { useState } from 'react'
import { ArrowLeft } from 'lucide-react'
import { useAuthStore } from '../store/authStore'
import { shallow } from 'zustand/shallow'
import Button from './ui/Button'
import Input from './ui/Input'
import { Panel, PanelContent } from './ui/Panel'

type AuthScreenProps = {
  onBack?: () => void
}

export default function AuthScreen({ onBack }: AuthScreenProps) {
  const { login, register, isLoading, error } = useAuthStore(
    (state) => ({
      login: state.login,
      register: state.register,
      isLoading: state.isLoading,
      error: state.error,
    }),
    shallow
  )
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [displayName, setDisplayName] = useState('')

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (mode === 'login') {
      await login(email, password)
    } else {
      await register(email, password, displayName.trim() || undefined)
    }
  }

  return (
    <div className="min-h-screen bg-background text-foreground flex items-center justify-center px-6">
      {onBack && (
        <button
          type="button"
          onClick={onBack}
          className="absolute left-6 top-6 inline-flex min-h-10 items-center gap-2 rounded-lg border border-border/70 bg-[hsl(var(--surface)/0.82)] px-4 text-sm font-medium text-muted-foreground transition hover:bg-[hsl(var(--surface-soft)/0.7)] hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to site
        </button>
      )}
      <Panel className="w-full max-w-md rounded-2xl shadow-xl bg-secondary/40">
        <PanelContent className="p-6">
          <div className="mb-6">
            <h1 className="text-2xl font-semibold">Strategy Lab</h1>
            <p className="text-sm text-muted-foreground mt-1">
              {mode === 'login' ? 'Sign in to continue.' : 'Create an account to get started.'}
            </p>
          </div>

          <form className="space-y-4" onSubmit={handleSubmit}>
            {mode === 'register' && (
              <div>
                <label className="text-xs uppercase tracking-wide text-muted-foreground">
                  Display name
                </label>
                <Input
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="mt-2"
                  placeholder="Trader"
                  name="displayName"
                  autoComplete="name"
                  variant="surface"
                />
              </div>
            )}
            <div>
              <label className="text-xs uppercase tracking-wide text-muted-foreground">Email</label>
              <Input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-2"
                placeholder="you@example.com"
                name="email"
                autoComplete="email"
                variant="surface"
              />
            </div>
            <div>
              <label className="text-xs uppercase tracking-wide text-muted-foreground">
                Password
              </label>
              <Input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-2"
                placeholder="********"
                name="password"
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                variant="surface"
              />
            </div>

            {error && (
              <div
                className="text-sm text-[hsl(var(--tv-red))] bg-[hsl(var(--tv-red)/0.1)] border border-[hsl(var(--tv-red)/0.3)] rounded-lg px-3 py-2"
                role="alert"
              >
                {error}
              </div>
            )}

            <Button type="submit" disabled={isLoading} variant="primary" size="md" className="w-full">
              {isLoading ? 'Please wait...' : mode === 'login' ? 'Sign in' : 'Create account'}
            </Button>
          </form>

          <div className="mt-6 text-center text-sm text-muted-foreground">
            {mode === 'login' ? (
              <>
                No account?{' '}
                <Button
                  type="button"
                  onClick={() => setMode('register')}
                  variant="ghost"
                  size="xs"
                  className="text-foreground underline-offset-4 hover:underline"
                >
                  Register
                </Button>
              </>
            ) : (
              <>
                Already have an account?{' '}
                <Button
                  type="button"
                  onClick={() => setMode('login')}
                  variant="ghost"
                  size="xs"
                  className="text-foreground underline-offset-4 hover:underline"
                >
                  Sign in
                </Button>
              </>
            )}
          </div>
        </PanelContent>
      </Panel>
    </div>
  )
}

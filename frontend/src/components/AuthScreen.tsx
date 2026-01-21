import { useState } from 'react'
import { useAuthStore } from '../store/authStore'
import { shallow } from 'zustand/shallow'

export default function AuthScreen() {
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
      <div className="w-full max-w-md bg-secondary/40 border border-border rounded-2xl p-6 shadow-xl">
        <div className="mb-6">
          <h1 className="text-2xl font-semibold">Pine Terminal</h1>
          <p className="text-sm text-muted-foreground mt-1">
            {mode === 'login' ? 'Sign in to continue.' : 'Create an account to get started.'}
          </p>
        </div>

        <form className="space-y-4" onSubmit={handleSubmit}>
          {mode === 'register' && (
            <div>
              <label className="text-xs uppercase tracking-wide text-muted-foreground">Display name</label>
              <input
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="mt-2 w-full rounded-lg bg-background border border-border px-3 py-2 text-sm"
                placeholder="Trader"
                name="displayName"
                autoComplete="name"
              />
            </div>
          )}
          <div>
            <label className="text-xs uppercase tracking-wide text-muted-foreground">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-2 w-full rounded-lg bg-background border border-border px-3 py-2 text-sm"
              placeholder="you@example.com"
              name="email"
              autoComplete="email"
            />
          </div>
          <div>
            <label className="text-xs uppercase tracking-wide text-muted-foreground">Password</label>
            <input
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-2 w-full rounded-lg bg-background border border-border px-3 py-2 text-sm"
              placeholder="••••••••"
              name="password"
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            />
          </div>

          {error && (
            <div
              className="text-sm text-red-400 bg-red-500/10 border border-red-500/30 rounded-lg px-3 py-2"
              role="alert"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={isLoading}
            className="w-full rounded-lg bg-primary text-primary-foreground py-2 text-sm font-medium disabled:opacity-60"
          >
            {isLoading ? 'Please wait...' : mode === 'login' ? 'Sign in' : 'Create account'}
          </button>
        </form>

        <div className="mt-6 text-center text-sm text-muted-foreground">
          {mode === 'login' ? (
            <>
              No account?{' '}
              <button
                type="button"
                onClick={() => setMode('register')}
                className="text-foreground underline-offset-4 hover:underline"
              >
                Register
              </button>
            </>
          ) : (
            <>
              Already have an account?{' '}
              <button
                type="button"
                onClick={() => setMode('login')}
                className="text-foreground underline-offset-4 hover:underline"
              >
                Sign in
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

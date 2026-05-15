import { useState, type FormEvent } from 'react'
import { Lock, Mail, ShieldCheck, UserRound, Waves } from 'lucide-react'
import { useAuthStore } from '../store/authStore'
import { shallow } from 'zustand/shallow'
import Button from './ui/Button'
import Input from './ui/Input'
import { cn } from '../lib/cn'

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

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    if (mode === 'login') {
      await login(email, password)
    } else {
      await register(email, password, displayName.trim() || undefined)
    }
  }

  return (
    <main className="auth-page min-h-screen overflow-hidden bg-background text-foreground">
      <div className="auth-grid mx-auto grid min-h-screen w-full max-w-7xl items-center gap-8 px-5 py-6 sm:px-8 lg:grid-cols-[minmax(0,1.12fr)_minmax(390px,0.62fr)] lg:px-10">
        <section className="auth-visual relative hidden min-h-[620px] overflow-hidden rounded-lg border border-border/70 bg-[hsl(var(--surface)/0.7)] shadow-[0_24px_70px_hsl(var(--shadow)/0.32),inset_0_1px_0_hsl(0_0%_100%/0.035)] lg:block">
          <div className="auth-visual-sweep" />
          <div className="absolute inset-x-8 top-8 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-primary/30 bg-primary/12 text-primary shadow-[0_0_24px_hsl(var(--primary)/0.16)]">
                <Waves size={18} />
              </span>
              <div>
                <div className="text-sm font-semibold">Strategy Lab</div>
                <div className="text-xs text-muted-foreground">Research terminal</div>
              </div>
            </div>
            <div className="surface-chip border-primary/20 bg-primary/10 text-primary">
              <span className="h-1.5 w-1.5 rounded-full bg-[hsl(var(--tv-green))] shadow-[0_0_14px_hsl(var(--tv-green)/0.85)]" />
              Live
            </div>
          </div>

          <div className="absolute inset-x-8 top-[116px] rounded-lg border border-border/60 bg-[hsl(var(--surface-strong)/0.78)] p-5 shadow-[0_18px_50px_hsl(var(--shadow)/0.22)]">
            <div className="mb-5 flex items-center justify-between">
              <div>
                <div className="text-xs font-medium uppercase text-muted-foreground">Portfolio curve</div>
                <div className="mt-1 text-3xl font-semibold tracking-normal">+28.4%</div>
              </div>
              <div className="rounded-lg border border-[hsl(var(--tv-green)/0.28)] bg-[hsl(var(--tv-green)/0.1)] px-3 py-2 text-sm font-semibold text-[hsl(var(--tv-green))]">
                Sharpe 1.82
              </div>
            </div>
            <div className="auth-chart h-48 rounded-lg border border-border/45 bg-[hsl(var(--background)/0.38)]">
              <div className="auth-chart-line auth-chart-line-primary" />
              <div className="auth-chart-line auth-chart-line-secondary" />
              <div className="auth-chart-scan" />
            </div>
          </div>

          <div className="absolute bottom-8 left-8 right-8 grid grid-cols-3 gap-3">
            {[
              ['Backtests', '14.2k'],
              ['Latency', '18 ms'],
              ['Signals', '96.8%'],
            ].map(([label, value], index) => (
              <div
                key={label}
                className="auth-metric rounded-lg border border-border/58 bg-[hsl(var(--surface-strong)/0.74)] p-4"
                style={{ animationDelay: `${120 + index * 90}ms` }}
              >
                <div className="text-[11px] font-medium uppercase text-muted-foreground">{label}</div>
                <div className="mt-2 text-xl font-semibold">{value}</div>
              </div>
            ))}
          </div>
        </section>

        <section className="auth-card mx-auto w-full max-w-[440px] rounded-lg border border-border/78 bg-[hsl(var(--surface)/0.92)] p-5 shadow-[0_22px_72px_hsl(var(--shadow)/0.34),inset_0_1px_0_hsl(0_0%_100%/0.04)] backdrop-blur-xl sm:p-6">
          <div className="mb-6 flex items-start justify-between gap-4">
            <div>
              <div className="section-kicker mb-3">Secure workspace</div>
              <h1 className="text-3xl font-semibold leading-tight">Strategy Lab</h1>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                {mode === 'login' ? 'Sign in to continue.' : 'Create an account to get started.'}
              </p>
            </div>
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-primary/28 bg-primary/12 text-primary">
              <ShieldCheck size={20} />
            </span>
          </div>

          <div
            className="mb-5 grid grid-cols-2 rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.38)] p-1"
            role="tablist"
            aria-label="Authentication mode"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              aria-label="Show sign in form"
              onClick={() => setMode('login')}
              className={cn(
                'min-h-9 rounded-md text-sm font-semibold text-muted-foreground transition-all duration-200',
                mode === 'login'
                  ? 'bg-[hsl(var(--surface)/0.94)] text-foreground shadow-[0_8px_22px_hsl(var(--shadow)/0.2),inset_0_1px_0_hsl(0_0%_100%/0.04)]'
                  : 'hover:text-foreground'
              )}
            >
              Sign in
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'register'}
              aria-label="Show register form"
              onClick={() => setMode('register')}
              className={cn(
                'min-h-9 rounded-md text-sm font-semibold text-muted-foreground transition-all duration-200',
                mode === 'register'
                  ? 'bg-[hsl(var(--surface)/0.94)] text-foreground shadow-[0_8px_22px_hsl(var(--shadow)/0.2),inset_0_1px_0_hsl(0_0%_100%/0.04)]'
                  : 'hover:text-foreground'
              )}
            >
              Register
            </button>
          </div>

          <form className="space-y-4" onSubmit={handleSubmit}>
            {mode === 'register' && (
              <div className="auth-field">
                <label className="text-xs uppercase tracking-wide text-muted-foreground">
                  Display name
                </label>
                <div className="relative mt-2">
                  <UserRound
                    size={16}
                    className="pointer-events-none absolute left-3.5 top-1/2 z-[3] -translate-y-1/2 text-muted-foreground/72"
                  />
                  <Input
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="pl-10"
                    placeholder="Trader"
                    name="displayName"
                    autoComplete="name"
                    variant="surface"
                  />
                </div>
              </div>
            )}
            <div className="auth-field">
              <label className="text-xs uppercase tracking-wide text-muted-foreground">Email</label>
              <div className="relative mt-2">
                <Mail
                  size={16}
                  className="pointer-events-none absolute left-3.5 top-1/2 z-[3] -translate-y-1/2 text-muted-foreground/72"
                />
                <Input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="pl-10"
                  placeholder="you@example.com"
                  name="email"
                  autoComplete="email"
                  variant="surface"
                />
              </div>
            </div>
            <div className="auth-field">
              <label className="text-xs uppercase tracking-wide text-muted-foreground">
                Password
              </label>
              <div className="relative mt-2">
                <Lock
                  size={16}
                  className="pointer-events-none absolute left-3.5 top-1/2 z-[3] -translate-y-1/2 text-muted-foreground/72"
                />
                <Input
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="pl-10"
                  placeholder="********"
                  name="password"
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  variant="surface"
                />
              </div>
            </div>

            {error && (
              <div
                className="rounded-lg border border-[hsl(var(--tv-red)/0.3)] bg-[hsl(var(--tv-red)/0.1)] px-3 py-2 text-sm text-[hsl(var(--tv-red))]"
                role="alert"
              >
                {error}
              </div>
            )}

            <Button
              type="submit"
              disabled={isLoading}
              variant="primary"
              size="md"
              className="w-full shadow-[0_14px_32px_hsl(var(--primary)/0.18)]"
            >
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
        </section>
      </div>
    </main>
  )
}

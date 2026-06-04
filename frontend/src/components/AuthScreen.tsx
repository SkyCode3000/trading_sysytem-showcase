import { useEffect, useState, type FormEvent } from 'react'
import { shallow } from 'zustand/shallow'
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Grid3X3,
  LineChart,
  LockKeyhole,
  Mail,
  Power,
  ShieldCheck,
  UserRound,
} from 'lucide-react'
import { useI18n, type TranslationKey } from '../i18n'
import { api, type BootstrapStatusResponse } from '../lib/api'
import Input from './ui/Input'
import { useAuthStore } from '../store/authStore'

type AuthMode =
  | 'login'
  | 'register'
  | 'bootstrap'
  | 'acceptInvite'
  | 'forgotPassword'
  | 'resetPassword'
  | 'verifyEmail'

type AuthScreenProps = {
  initialMode?: AuthMode
  onBack?: () => void
  onAuthSuccess?: () => void
  onModeChange?: (mode: AuthMode) => void
}

const accessSignals = [
  {
    icon: Grid3X3,
    title: 'Parameter landscape',
    titleKey: 'auth.signal.landscape.title',
    copy: 'Scan wide ranges and keep the surface visible.',
    copyKey: 'auth.signal.landscape.copy',
  },
  {
    icon: ShieldCheck,
    title: 'Validation reports',
    titleKey: 'auth.signal.reports.title',
    copy: 'Review robustness, regimes, and replay status.',
    copyKey: 'auth.signal.reports.copy',
  },
  {
    icon: Power,
    title: 'Bot control',
    titleKey: 'auth.signal.bots.title',
    copy: 'Launch paper/live bots only after validation.',
    copyKey: 'auth.signal.bots.copy',
  },
] satisfies Array<{
  icon: typeof Grid3X3
  title: string
  titleKey: TranslationKey
  copy: string
  copyKey: TranslationKey
}>

const authInputClass =
  'mt-2 !border-white/15 !bg-[rgba(255,255,255,0.08)] !text-white placeholder:!text-white/35 focus:!bg-[rgba(255,255,255,0.11)] focus-visible:!bg-[rgba(255,255,255,0.11)]'

export default function AuthScreen({
  initialMode = 'login',
  onBack,
  onAuthSuccess,
  onModeChange,
}: AuthScreenProps) {
  const { t } = useI18n()
  const {
    acceptInvite,
    bootstrapSuperAdmin,
    completePasswordReset,
    login,
    register,
    requestPasswordReset,
    verifyEmail,
    isLoading,
    error,
  } = useAuthStore(
    (state) => ({
      acceptInvite: state.acceptInvite,
      bootstrapSuperAdmin: state.bootstrapSuperAdmin,
      completePasswordReset: state.completePasswordReset,
      login: state.login,
      register: state.register,
      requestPasswordReset: state.requestPasswordReset,
      verifyEmail: state.verifyEmail,
      isLoading: state.isLoading,
      error: state.error,
    }),
    shallow
  )
  const [mode, setMode] = useState<AuthMode>(initialMode)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [token, setToken] = useState(() => new URLSearchParams(window.location.search).get('token') ?? '')
  const [bootstrapStatus, setBootstrapStatus] = useState<BootstrapStatusResponse | null>(null)
  const [bootstrapStatusError, setBootstrapStatusError] = useState<string | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)

  useEffect(() => {
    setMode(initialMode)
  }, [initialMode])

  useEffect(() => {
    if (mode !== 'bootstrap') return
    let cancelled = false
    setBootstrapStatusError(null)
    api
      .bootstrapStatus()
      .then((status) => {
        if (!cancelled) setBootstrapStatus(status)
      })
      .catch((err) => {
        if (!cancelled) {
          setBootstrapStatus(null)
          setBootstrapStatusError(err instanceof Error ? err.message : 'Bootstrap status failed')
        }
      })
    return () => {
      cancelled = true
    }
  }, [mode])

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode)
    if (nextMode === 'login' || nextMode === 'register') {
      onModeChange?.(nextMode)
    }
  }

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setSuccessMessage(null)
    try {
      if (mode === 'login') {
        await login(email, password)
        onAuthSuccess?.()
      } else if (mode === 'register') {
        await register(email, password, displayName.trim() || undefined)
        onAuthSuccess?.()
      } else if (mode === 'bootstrap') {
        await bootstrapSuperAdmin(email, password, token, displayName.trim() || undefined)
        onAuthSuccess?.()
      } else if (mode === 'acceptInvite') {
        await acceptInvite(token, password, displayName.trim() || undefined)
        onAuthSuccess?.()
      } else if (mode === 'forgotPassword') {
        await requestPasswordReset(email)
        setSuccessMessage('If the account exists, a reset instruction has been issued.')
      } else if (mode === 'resetPassword') {
        await completePasswordReset(token, password)
        setSuccessMessage('Password updated. You can sign in with the new password.')
        setMode('login')
      } else if (mode === 'verifyEmail') {
        await verifyEmail(token)
        setSuccessMessage('Email verified. You can continue to the workspace.')
        setMode('login')
      }
    } catch {
      // The auth store owns the visible error state.
    }
  }

  const isRegister = mode === 'register'
  const isBootstrap = mode === 'bootstrap'
  const isInvite = mode === 'acceptInvite'
  const isForgot = mode === 'forgotPassword'
  const isReset = mode === 'resetPassword'
  const isVerify = mode === 'verifyEmail'
  const showAuthTabs = mode === 'login' || mode === 'register'
  const bootstrapSubmitDisabled =
    isBootstrap && (!bootstrapStatus?.bootstrap_available || Boolean(bootstrapStatusError))
  const title =
    mode === 'bootstrap'
      ? t('auth.bootstrap.title')
      : mode === 'acceptInvite'
      ? 'Accept invitation'
      : mode === 'forgotPassword'
        ? 'Reset access'
        : mode === 'resetPassword'
          ? 'Set a new password'
          : mode === 'verifyEmail'
            ? 'Verify email'
            : isRegister
              ? t('auth.createAccountTitle')
              : t('auth.welcomeTitle')
  const copy =
    mode === 'bootstrap'
      ? t('auth.bootstrap.copy')
      : mode === 'acceptInvite'
      ? 'Create your password and join the workspace.'
      : mode === 'forgotPassword'
        ? 'Enter your email and we will prepare a reset flow.'
        : mode === 'resetPassword'
          ? 'Use the reset token from your security flow.'
          : mode === 'verifyEmail'
            ? 'Confirm the verification token for this account.'
            : isRegister
              ? t('auth.createAccountCopy')
              : t('auth.welcomeCopy')

  return (
    <main className="relative min-h-[100dvh] overflow-x-hidden overflow-y-auto bg-[#061014] text-white">
      <div className="absolute inset-0" aria-hidden="true">
        <img
          src="/assets/stratix-validation-hero.png"
          alt=""
          className="h-full w-full object-cover object-[62%_48%] opacity-35"
        />
        <div className="absolute inset-0 bg-[linear-gradient(90deg,rgba(5,13,16,0.98)_0%,rgba(5,13,16,0.9)_40%,rgba(5,13,16,0.58)_100%),linear-gradient(180deg,rgba(5,13,16,0.48)_0%,rgba(5,13,16,0.96)_100%)]" />
      </div>

      <div className="relative z-10 flex min-h-[100dvh] flex-col">
        <header
          className={`flex min-h-[72px] items-center border-b border-white/10 px-5 sm:px-8 ${
            onBack ? 'justify-between' : 'justify-end'
          }`}
        >
          {onBack ? (
            <button
              type="button"
              onClick={onBack}
              className="inline-flex min-h-10 items-center gap-3 rounded-lg border border-emerald-200/18 bg-emerald-200/8 px-3 text-sm font-medium text-white transition hover:border-emerald-100/32 hover:bg-emerald-100/12"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              {t('auth.backToSite')}
            </button>
          ) : null}

          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-emerald-300/30 bg-emerald-300/10">
              <LineChart className="h-5 w-5 text-emerald-200" aria-hidden="true" />
            </span>
            <span className="text-lg font-semibold">Stratix</span>
          </div>
        </header>

        <section className="mx-auto grid w-full max-w-7xl flex-1 items-center gap-8 px-5 py-6 sm:px-8 sm:py-10 lg:grid-cols-[0.95fr_0.8fr]">
          <div className="order-2 max-w-2xl lg:order-1">
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-200/24 bg-emerald-300/10 px-3 py-1 text-sm font-semibold text-emerald-100">
              <LockKeyhole className="h-4 w-4" aria-hidden="true" />
              {t('auth.accessEyebrow')}
            </div>
            <h1 className="mt-6 text-4xl font-semibold leading-[1.05] sm:text-6xl">
              {t('auth.heroTitle')}
            </h1>
            <p className="mt-5 max-w-xl text-lg leading-8 text-white/68">
              {t('auth.heroCopy')}
            </p>

            <div className="mt-8 grid gap-3 sm:grid-cols-3 lg:mt-9">
              {accessSignals.map((item) => (
                <div
                  key={item.title}
                  className="rounded-lg border border-white/10 bg-white/[0.045] p-4 backdrop-blur-md"
                >
                  <item.icon className="h-5 w-5 text-emerald-100" aria-hidden="true" />
                  <h2 className="mt-4 text-sm font-semibold text-white">{t(item.titleKey)}</h2>
                  <p className="mt-2 text-xs leading-5 text-white/52">{t(item.copyKey)}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="order-1 rounded-lg border border-white/14 bg-[#0b1718]/90 p-5 shadow-[0_28px_80px_rgba(0,0,0,0.34)] backdrop-blur-xl sm:p-6 lg:order-2">
            {showAuthTabs ? (
              <div className="mb-6 flex rounded-lg border border-white/10 bg-white/[0.045] p-1">
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className={`min-h-10 flex-1 rounded-md text-sm font-semibold transition ${
                    !isRegister
                      ? 'bg-[linear-gradient(135deg,rgba(72,224,178,0.32),rgba(64,145,245,0.28))] text-white'
                      : 'text-white/58 hover:bg-white/7 hover:text-white'
                  }`}
                >
                  {t('auth.signIn')}
                </button>
                <button
                  type="button"
                  onClick={() => switchMode('register')}
                  className={`min-h-10 flex-1 rounded-md text-sm font-semibold transition ${
                    isRegister
                      ? 'bg-[linear-gradient(135deg,rgba(72,224,178,0.32),rgba(64,145,245,0.28))] text-white'
                      : 'text-white/58 hover:bg-white/7 hover:text-white'
                  }`}
                >
                  {t('auth.register')}
                </button>
              </div>
            ) : null}

            <div>
              <h2 className="text-2xl font-semibold">
                {title}
              </h2>
              <p className="mt-2 text-sm leading-6 text-white/56">
                {copy}
              </p>
            </div>

            <form className="mt-6 space-y-4" onSubmit={handleSubmit}>
              {(isRegister || isBootstrap || isInvite) && (
                <label className="block">
                  <span className="flex items-center gap-2 text-xs font-semibold uppercase text-white/48">
                    <UserRound className="h-3.5 w-3.5" aria-hidden="true" />
                    {t('auth.displayName')}
                  </span>
                  <Input
                    value={displayName}
                    onChange={(event) => setDisplayName(event.target.value)}
                    className={authInputClass}
                    placeholder="Trader"
                    name="displayName"
                    autoComplete="name"
                    variant="surface"
                  />
                </label>
              )}

              {!isInvite && !isReset && !isVerify ? (
                <label className="block">
                  <span className="flex items-center gap-2 text-xs font-semibold uppercase text-white/48">
                    <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                    {t('auth.email')}
                  </span>
                  <Input
                    type="email"
                    required
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    className={authInputClass}
                    placeholder="you@example.com"
                    name="email"
                    autoComplete="email"
                    variant="surface"
                  />
                </label>
              ) : null}

              {(isBootstrap || isInvite || isReset || isVerify) && (
                <label className="block">
                  <span className="flex items-center gap-2 text-xs font-semibold uppercase text-white/48">
                    <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    {isBootstrap ? t('auth.bootstrap.token') : 'Token'}
                  </span>
                  <Input
                    required
                    value={token}
                    onChange={(event) => setToken(event.target.value)}
                    className={authInputClass}
                    placeholder={isBootstrap ? 'PINE_BOOTSTRAP_ADMIN_TOKEN' : 'Security token'}
                    name="token"
                    autoComplete="one-time-code"
                    variant="surface"
                  />
                </label>
              )}

              {isBootstrap && (
                <BootstrapStatusNotice
                  status={bootstrapStatus}
                  error={bootstrapStatusError}
                  t={t}
                />
              )}

              {!isForgot && !isVerify ? (
                <label className="block">
                  <span className="flex items-center gap-2 text-xs font-semibold uppercase text-white/48">
                    <LockKeyhole className="h-3.5 w-3.5" aria-hidden="true" />
                    {isReset ? 'New password' : t('auth.password')}
                  </span>
                  <Input
                    type="password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    className={authInputClass}
                    placeholder="********"
                    name="password"
                    autoComplete={isRegister || isBootstrap || isInvite || isReset ? 'new-password' : 'current-password'}
                    variant="surface"
                  />
                </label>
              ) : null}

              {error && (
                <div
                  className="rounded-lg border border-[hsl(var(--tv-red)/0.34)] bg-[hsl(var(--tv-red)/0.12)] px-3 py-2 text-sm text-[hsl(var(--tv-red))]"
                  role="alert"
                >
                  {error}
                </div>
              )}

              {successMessage && (
                <div
                  className="rounded-lg border border-emerald-200/24 bg-emerald-300/10 px-3 py-2 text-sm text-emerald-100"
                  role="status"
                >
                  {successMessage}
                </div>
              )}

              <button
                type="submit"
                disabled={isLoading || bootstrapSubmitDisabled}
                className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-lg border border-emerald-200/36 bg-[linear-gradient(135deg,rgba(72,224,178,0.96),rgba(64,145,245,0.92))] px-5 text-sm font-semibold text-[#03100d] shadow-[0_18px_44px_rgba(38,210,166,0.22)] transition hover:-translate-y-px hover:brightness-105 disabled:pointer-events-none disabled:opacity-55"
              >
                {isLoading
                  ? t('auth.pleaseWait')
                  : isRegister
                    ? t('auth.createAccount')
                    : isBootstrap
                      ? t('auth.bootstrap.create')
                    : isInvite
                      ? 'Accept invite'
                      : isForgot
                        ? 'Request reset'
                        : isReset
                          ? 'Update password'
                          : isVerify
                            ? 'Verify email'
                            : t('auth.openWorkspace')}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </form>

            {mode === 'login' ? (
              <button
                type="button"
                onClick={() => switchMode('forgotPassword')}
                className="mt-4 text-sm font-medium text-emerald-100/80 underline-offset-4 hover:text-emerald-100 hover:underline"
              >
                Forgot password?
              </button>
            ) : !showAuthTabs ? (
              <button
                type="button"
                onClick={() => switchMode('login')}
                className="mt-4 text-sm font-medium text-emerald-100/80 underline-offset-4 hover:text-emerald-100 hover:underline"
              >
                Back to sign in
              </button>
            ) : null}

            <div className="mt-6 flex items-start gap-3 rounded-lg border border-emerald-200/14 bg-emerald-300/8 p-3 text-sm leading-6 text-white/62">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-100" aria-hidden="true" />
              <p>{t('auth.validationNote')}</p>
            </div>
          </div>
        </section>
      </div>
    </main>
  )
}

function BootstrapStatusNotice({
  error,
  status,
  t,
}: {
  error: string | null
  status: BootstrapStatusResponse | null
  t: (key: TranslationKey) => string
}) {
  if (error) {
    return (
      <div className="rounded-lg border border-[hsl(var(--tv-red)/0.34)] bg-[hsl(var(--tv-red)/0.12)] px-3 py-2 text-sm text-[hsl(var(--tv-red))]">
        {error}
      </div>
    )
  }
  if (!status) {
    return (
      <div className="rounded-lg border border-white/10 bg-white/[0.055] px-3 py-2 text-sm text-white/58">
        {t('auth.bootstrap.checking')}
      </div>
    )
  }
  if (status.super_admin_exists) {
    return (
      <div className="rounded-lg border border-emerald-200/24 bg-emerald-300/10 px-3 py-2 text-sm leading-6 text-emerald-100">
        {t('auth.bootstrap.completed')}
      </div>
    )
  }
  if (!status.token_configured) {
    return (
      <div className="rounded-lg border border-[hsl(var(--tv-amber)/0.34)] bg-[hsl(var(--tv-amber)/0.12)] px-3 py-2 text-sm leading-6 text-[hsl(var(--tv-amber))]">
        {t('auth.bootstrap.tokenMissing')}
      </div>
    )
  }
  return (
    <div className="rounded-lg border border-emerald-200/18 bg-emerald-300/8 px-3 py-2 text-sm leading-6 text-white/64">
      {status.owner_email_restricted
        ? t('auth.bootstrap.emailRestricted')
        : t('auth.bootstrap.ready')}
    </div>
  )
}

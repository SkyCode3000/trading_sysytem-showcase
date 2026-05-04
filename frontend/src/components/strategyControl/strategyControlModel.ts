import type { StrategyControlSnapshot } from '../../lib/api'

export type Tone = 'good' | 'warn' | 'bad' | 'neutral' | 'running'

export const toneClassName: Record<Tone, string> = {
  good: 'border-[hsl(var(--tv-green)/0.28)] bg-[hsl(var(--tv-green)/0.10)] text-[hsl(var(--tv-green))]',
  warn: 'border-[hsl(var(--tv-amber)/0.32)] bg-[hsl(var(--tv-amber)/0.11)] text-[hsl(var(--tv-amber))]',
  bad: 'border-[hsl(var(--tv-red)/0.34)] bg-[hsl(var(--tv-red)/0.11)] text-destructive',
  neutral: 'border-border/70 bg-[hsl(var(--surface-soft)/0.52)] text-muted-foreground',
  running: 'border-[hsl(var(--primary)/0.28)] bg-[hsl(var(--primary)/0.10)] text-[hsl(var(--primary)/0.94)]',
}

export const stateTone = (state?: string): Tone => {
  if (!state) return 'neutral'
  if (state === 'ready' || state === 'running') return 'good'
  if (state === 'stop_required' || state === 'blocked') return 'bad'
  if (state === 'optimizing' || state === 'preparing') return 'running'
  return 'warn'
}

export const compileTone = (status?: string): Tone => {
  if (status === 'completed') return 'good'
  if (status === 'failed') return 'bad'
  if (status === 'queued' || status === 'running' || status === 'pending') return 'running'
  return 'warn'
}

export const healthTone = (snapshot?: StrategyControlSnapshot | null): Tone => {
  const health = snapshot?.latest_health
  if (!health) return 'warn'
  if (health.monitor_state === 'enabled') return 'good'
  if (health.monitor_state === 'disabled') return 'bad'
  return 'warn'
}

export const passportTone = (state?: string): Tone => {
  if (!state) return 'neutral'
  if (state === 'running' || state === 'ready_for_paper' || state === 'ready_to_connect') {
    return 'good'
  }
  if (state === 'blocked' || state === 'stop_required') return 'bad'
  if (state === 'preparing' || state === 'scan_running') return 'running'
  return 'warn'
}

export const riskTone = (risk?: string): Tone => {
  if (risk === 'low') return 'good'
  if (risk === 'medium') return 'warn'
  if (risk === 'high') return 'bad'
  return 'neutral'
}

export const stageTone = (status?: string): Tone => {
  if (status === 'passed' || status === 'running') return 'good'
  if (status === 'current') return 'running'
  if (status === 'blocked') return 'bad'
  if (status === 'locked') return 'warn'
  return 'neutral'
}

export const formatPercent = (value?: number | null) =>
  typeof value === 'number' && Number.isFinite(value) ? `${Math.round(value * 100)}%` : '-'

export const formatCount = (value?: number | null) =>
  typeof value === 'number' && Number.isFinite(value) ? value.toLocaleString() : '-'

export const formatElapsed = (value?: number | null) => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '-'
  if (value < 1000) return `${value} ms`
  return `${(value / 1000).toFixed(value < 10_000 ? 1 : 0)} s`
}

export const formatProgress = (value?: number | null) =>
  typeof value === 'number' && Number.isFinite(value) ? `${Math.round(value * 100)}%` : 'live'

export const formatActionTime = (value: number) =>
  new Date(value).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

export const statClassName =
  'min-w-[118px] rounded-lg border border-border/55 bg-[hsl(var(--surface)/0.38)] px-3 py-2'

export const actionLabel = (action?: string, fallback?: string) => {
  switch (action) {
    case 'would_compile':
    case 'compile':
      return 'Compile'
    case 'would_optimize':
    case 'optimize':
      return 'Run scan'
    case 'would_rescan':
    case 'rescan':
      return 'Rescan'
    case 'would_verify_exact':
    case 'verify_exact':
      return 'Verify exact'
    case 'would_create_bot':
    case 'create_bot':
      return 'Create bot'
    case 'would_start_bot':
    case 'start_bot':
      return 'Start bot'
    case 'would_stop_bot':
    case 'stop_bot':
      return 'Stop bot'
    default:
      return fallback ?? 'Run action'
  }
}

export const actionOutcomeLabel = (outcome: string, applied: boolean) => {
  if (outcome === 'dry_run') return 'suggested'
  if (applied) return 'applied'
  return outcome
}

export const canRunBackendAction = (snapshot: StrategyControlSnapshot | null, action?: string) => {
  if (!snapshot || !action || action === 'wait' || action === 'monitor') return false
  if (action === 'optimize') {
    return snapshot.schedules.length > 0 || Boolean(snapshot.latest_optimizer_run)
  }
  return ['compile', 'rescan', 'verify_exact', 'create_bot', 'start_bot', 'stop_bot'].includes(action)
}

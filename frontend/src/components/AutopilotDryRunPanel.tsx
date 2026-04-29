import { useCallback, useEffect, useMemo, useState } from 'react'
import { Activity, Bot, Play, RefreshCw, ShieldCheck, type LucideIcon } from 'lucide-react'
import { api, type StrategyAutopilotDryRunStatus } from '../lib/api'
import { cn } from '../lib/cn'
import Button from './ui/Button'

const actionLabel = (action: string) =>
  action
    .replace(/^would_/, '')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (value) => value.toUpperCase())

const formatTime = (value: number) =>
  new Date(value).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

export default function AutopilotDryRunPanel() {
  const [status, setStatus] = useState<StrategyAutopilotDryRunStatus | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [isScanning, setIsScanning] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setIsLoading(true)
    setError(null)
    try {
      setStatus(await api.autopilotDryRunStatus())
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load autopilot dry-run status')
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    const timer = window.setInterval(() => {
      void load()
    }, 30_000)
    return () => window.clearInterval(timer)
  }, [load])

  const scanNow = useCallback(async () => {
    setIsScanning(true)
    setError(null)
    setNotice(null)
    try {
      const result = await api.autopilotDryRunScan()
      setNotice(
        `Scanned ${result.scanned}; recorded ${result.recorded}; skipped ${result.skipped}; failed ${result.failed}.`,
      )
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to run autopilot dry-run scan')
    } finally {
      setIsScanning(false)
    }
  }, [load])

  const stats = useMemo(() => {
    const actions = status?.recent_actions ?? []
    return {
      stop: actions.filter((action) => action.action === 'would_stop_bot').length,
      start: actions.filter((action) => action.action === 'would_start_bot').length,
      verify: actions.filter((action) => action.action === 'would_verify_exact').length,
      scan: actions.filter((action) => action.action === 'would_rescan' || action.action === 'would_optimize').length,
    }
  }, [status?.recent_actions])

  const recentActions = status?.recent_actions.slice(0, 5) ?? []
  const statItems: Array<{ label: string; value: number; Icon: LucideIcon }> = [
    { label: 'Stop', value: stats.stop, Icon: Bot },
    { label: 'Start', value: stats.start, Icon: Bot },
    { label: 'Verify', value: stats.verify, Icon: ShieldCheck },
    { label: 'Scan', value: stats.scan, Icon: Activity },
  ]

  return (
    <section className="shell-panel-soft rounded-lg px-4 py-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span
            className={cn(
              'inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border',
              status?.enabled
                ? 'border-[hsl(var(--tv-green)/0.28)] bg-[hsl(var(--tv-green)/0.10)] text-[hsl(var(--tv-green))]'
                : 'border-border/70 bg-[hsl(var(--surface-soft)/0.52)] text-muted-foreground',
            )}
          >
            <ShieldCheck size={16} />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold text-foreground">Autopilot dry run</h2>
              <span className="rounded-full border border-border/65 bg-[hsl(var(--surface)/0.36)] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                {status?.enabled ? 'Active' : 'Paused'}
              </span>
            </div>
            <p className="mt-1 text-xs leading-5 text-muted-foreground">
              {error ??
                notice ??
                `${status?.candidates_count ?? 0} candidates / ${status?.cooldown_minutes ?? 0}m cooldown / ${status?.interval_secs ?? 0}s loop`}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="primary" size="xs" onClick={scanNow} disabled={isScanning || isLoading}>
            {isScanning ? <RefreshCw size={13} className="animate-spin" /> : <Play size={13} />}
            Scan now
          </Button>
          <Button variant="ghost" size="xs" onClick={() => void load()} disabled={isLoading}>
            <RefreshCw size={13} className={isLoading ? 'animate-spin' : undefined} />
            Refresh
          </Button>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        {statItems.map(({ label, value, Icon }) => (
          <div
            key={label}
            className="min-w-[104px] rounded-lg border border-border/55 bg-[hsl(var(--surface)/0.34)] px-3 py-2"
          >
            <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <Icon size={12} />
              {label}
            </div>
            <div className="mt-1 text-xs font-semibold text-foreground">{value}</div>
          </div>
        ))}
      </div>

      {recentActions.length > 0 ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {recentActions.map((action) => (
            <span
              key={action.id}
              className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-border/60 bg-[hsl(var(--surface)/0.32)] px-3 py-1 text-[11px] text-muted-foreground"
              title={action.reason}
            >
              <span className="font-semibold text-foreground">{actionLabel(action.action)}</span>
              <span>{action.decision_state}</span>
              <span>{formatTime(action.created_at)}</span>
            </span>
          ))}
        </div>
      ) : null}
    </section>
  )
}

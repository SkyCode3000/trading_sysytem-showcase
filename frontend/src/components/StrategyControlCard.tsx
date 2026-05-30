import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ArrowRight,
  Play,
  RefreshCw,
  ShieldCheck,
  Square,
} from 'lucide-react'
import { api, type StrategyControlSnapshot } from '../lib/api'
import { useI18n } from '../i18n'
import { cn } from '../lib/cn'
import { useGlobalErrorBridge } from '../lib/useGlobalErrorBridge'
import StrategyControlAutoProgress from './strategyControl/StrategyControlAutoProgress'
import StrategyControlEmptyState from './strategyControl/StrategyControlEmptyState'
import StrategyControlPassportPanel from './strategyControl/StrategyControlPassportPanel'
import StrategyControlReasons from './strategyControl/StrategyControlReasons'
import StrategyControlRecentActions from './strategyControl/StrategyControlRecentActions'
import StrategyControlStats from './strategyControl/StrategyControlStats'
import {
  actionLabel,
  canRunBackendAction,
  formatElapsed,
  stateTone,
  toneClassName,
} from './strategyControl/strategyControlModel'
import useStrategyControlAutoChecks from './strategyControl/useStrategyControlAutoChecks'
import Button from './ui/Button'

type StrategyControlCardProps = {
  scriptId?: string | null
  scriptName?: string | null
  context?: 'studio' | 'lab' | 'scan' | 'bots'
  compact?: boolean
  className?: string
  onOpenStudio?: () => void
  onOpenScan?: () => void
  onOpenBots?: () => void
}

export default function StrategyControlCard({
  scriptId,
  scriptName,
  context = 'studio',
  compact = false,
  className,
  onOpenStudio,
  onOpenScan,
  onOpenBots,
}: StrategyControlCardProps) {
  const { t } = useI18n()
  const [snapshot, setSnapshot] = useState<StrategyControlSnapshot | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [isActionRunning, setIsActionRunning] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [actionNotice, setActionNotice] = useState<string | null>(null)
  const {
    autoError,
    autoNotice,
    autoStage,
    isAutoRunning,
    runAutoChecks,
    stopAutoChecks,
  } = useStrategyControlAutoChecks({
    scriptId,
    snapshot,
    setSnapshot,
  })

  useGlobalErrorBridge(error, () => setError(null))
  useGlobalErrorBridge(autoError)

  const load = useCallback(async () => {
    if (!scriptId) {
      setSnapshot(null)
      setError(null)
      return
    }
    setIsLoading(true)
    setError(null)
    try {
      const next = await api.strategyControlStatus(scriptId)
      setSnapshot(next)
    } catch (err) {
      setError(err instanceof Error ? err.message : t('strategyControl.error.loadSnapshot'))
    } finally {
      setIsLoading(false)
    }
  }, [scriptId, t])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    if (!scriptId) return
    const timer = window.setInterval(() => {
      void load()
    }, 30_000)
    return () => window.clearInterval(timer)
  }, [load, scriptId])

  const decision = snapshot?.decision

  const runControlAction = useCallback(async () => {
    const action = decision?.action
    if (!scriptId || !action) return
    if (!canRunBackendAction(snapshot, action)) {
      if (action === 'compile') onOpenStudio?.()
      else if (action === 'start_bot' || action === 'stop_bot' || action === 'create_bot') onOpenBots?.()
      else onOpenScan?.()
      return
    }

    setIsActionRunning(true)
    setError(null)
    setActionNotice(null)
    try {
      const response = await api.strategyControlAction(scriptId, { action })
      setSnapshot(response.snapshot)
      setActionNotice(response.action.reason)
    } catch (err) {
      setError(err instanceof Error ? err.message : t('strategyControl.error.runAction'))
    } finally {
      setIsActionRunning(false)
    }
  }, [decision?.action, onOpenBots, onOpenScan, onOpenStudio, scriptId, snapshot, t])

  const primaryAction = useMemo(() => {
    const action = decision?.action
    if (!action || action === 'wait' || action === 'monitor') return null
    if (canRunBackendAction(snapshot, action)) {
      return {
        label: actionLabel(action, decision.label),
        onClick: runControlAction,
        variant: action === 'stop_bot' ? ('danger' as const) : ('primary' as const),
      }
    }
    if (action === 'compile') {
      return {
        label: context === 'studio' ? 'Open Studio' : 'Studio',
        onClick: onOpenStudio,
        variant: 'secondary' as const,
      }
    }
    if (action === 'start_bot' || action === 'stop_bot' || action === 'create_bot') {
      return {
        label: context === 'bots' ? decision.label : 'Open Bots',
        onClick: onOpenBots,
        variant: 'secondary' as const,
      }
    }
    return {
      label: context === 'scan' ? decision.label : 'Open Scan',
      onClick: onOpenScan,
      variant: 'secondary' as const,
    }
  }, [context, decision, onOpenBots, onOpenScan, onOpenStudio, runControlAction, snapshot])

  const passport = snapshot?.passport
  const runningBots = snapshot?.bots.filter((bot) => bot.status === 'running').length ?? 0
  const title = snapshot?.script.name ?? scriptName ?? t('strategyControl.status')
  const reasons = [
    ...(passport?.blockers ?? decision?.blockers ?? []),
    ...(passport?.warnings ?? decision?.warnings ?? []),
    ...(snapshot?.latest_health?.reasons ?? []),
  ].slice(0, compact ? 2 : 3)
  const recentActions = snapshot?.actions.slice(0, compact ? 1 : 3) ?? []

  if (!scriptId) {
    return <StrategyControlEmptyState className={className} />
  }

  return (
    <section className={cn('shell-panel-soft rounded-lg px-4 py-3', className)}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span
            className={cn(
              'inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border',
              toneClassName[stateTone(decision?.state)],
            )}
          >
            <ShieldCheck size={16} />
          </span>
          <div className="min-w-0">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <h2 className="truncate text-sm font-semibold text-foreground">{title}</h2>
              <span
                className={cn(
                  'inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em]',
                  toneClassName[stateTone(decision?.state)],
                )}
              >
                {decision?.label ?? (isLoading ? t('common.loading') : t('strategyControl.noSnapshot'))}
              </span>
            </div>
            <p className="mt-1 max-h-10 max-w-3xl overflow-hidden text-xs leading-5 text-muted-foreground">
              {autoNotice ?? actionNotice ?? decision?.reason ?? 'Checking strategy state.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {context === 'lab' && !compact ? (
            <Button
              variant={isAutoRunning ? 'danger' : 'primary'}
              size="xs"
              onClick={isAutoRunning ? stopAutoChecks : runAutoChecks}
              disabled={isLoading || isActionRunning}
            >
              {isAutoRunning ? <Square size={13} /> : <Play size={13} />}
              {isAutoRunning ? 'Stop checks' : 'Run checks'}
            </Button>
          ) : null}
          {primaryAction?.onClick ? (
            <Button
              variant={primaryAction.variant}
              size="xs"
              onClick={primaryAction.onClick}
              disabled={isActionRunning || isLoading || isAutoRunning}
            >
              {isActionRunning ? <RefreshCw size={13} className="animate-spin" /> : null}
              {primaryAction.label}
              {!isActionRunning ? <ArrowRight size={13} /> : null}
            </Button>
          ) : null}
          <Button variant="ghost" size="xs" onClick={() => void load()} disabled={isLoading}>
            <RefreshCw size={13} className={isLoading ? 'animate-spin' : undefined} />
            Refresh
          </Button>
        </div>
      </div>

      <StrategyControlAutoProgress
        autoStage={autoStage}
        compact={compact}
        context={context}
      />

      {snapshot ? (
        <>
          {passport ? (
            <StrategyControlPassportPanel compact={compact} passport={passport} />
          ) : null}

          <StrategyControlStats
            compact={compact}
            runningBots={runningBots}
            snapshot={snapshot}
          />

          <StrategyControlReasons reasons={reasons} />

          {!compact && snapshot.latest_optimizer_run?.execution_time_ms ? (
            <div className="mt-2 text-[11px] text-muted-foreground">
              Last scan: {formatElapsed(snapshot.latest_optimizer_run.execution_time_ms)}
            </div>
          ) : null}

          <StrategyControlRecentActions actions={recentActions} />
        </>
      ) : null}
    </section>
  )
}

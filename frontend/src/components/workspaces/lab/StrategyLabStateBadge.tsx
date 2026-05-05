import { useCallback, useEffect, useState } from 'react'
import { api, type StrategyControlSnapshot } from '../../../lib/api'
import { cn } from '../../../lib/cn'
import { formatLabPercent, stateToneClassName } from './strategyLabModel'

export default function StrategyLabStateBadge({ scriptId }: { scriptId: string }) {
  const [snapshot, setSnapshot] = useState<StrategyControlSnapshot | null>(null)
  const [error, setError] = useState(false)

  const load = useCallback(async () => {
    try {
      setSnapshot(await api.strategyControlStatus(scriptId))
      setError(false)
    } catch {
      setError(true)
    }
  }, [scriptId])

  useEffect(() => {
    void load()
    const timer = window.setInterval(() => {
      void load()
    }, 45_000)
    return () => window.clearInterval(timer)
  }, [load])

  if (error) {
    return (
      <span className="mt-2 inline-flex rounded-full border border-[hsl(var(--tv-red)/0.28)] bg-[hsl(var(--tv-red)/0.10)] px-2 py-0.5 text-[11px] text-destructive">
        unavailable
      </span>
    )
  }

  const state = snapshot?.decision.state
  return (
    <span
      className={cn(
        'mt-2 inline-flex max-w-full items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium',
        stateToneClassName(state),
      )}
    >
      <span className="truncate">{snapshot?.decision.label ?? 'checking'}</span>
      <span className="opacity-75">{formatLabPercent(snapshot?.passport.trust_score)}</span>
    </span>
  )
}

import { ArrowLeft, HeartPulse, RefreshCw } from 'lucide-react'
import { useMemo } from 'react'
import type {
  BotResponse,
  OptimizerHealthPolicyActionSummary,
  OptimizerHealthPolicySummary,
  OptimizerHealthPolicyUpsertRequest,
  OptimizerHealthSnapshotSummary,
  OptimizerSchedule,
} from '../../lib/api'
import { cn } from '../../lib/cn'
import { useI18n, type TranslationKey } from '../../i18n'
import { Panel, PanelContent, PanelHeader, PanelTitle } from '../../components/ui/Panel'
import Button from '../../components/ui/Button'
import GridOptimizerHealthPolicyCard from './GridOptimizerHealthPolicyCard'
import GridOptimizerHealthSnapshotCard from './GridOptimizerHealthSnapshotCard'
import {
  gridOptimizerHealthStateMeta,
  gridOptimizerHealthStateOrder,
  normalizeGridOptimizerHealthState,
  type GridOptimizerHealthState,
} from './gridOptimizerHealthModel'

const healthStateLabelKeys: Record<GridOptimizerHealthState, TranslationKey> = {
  enabled: 'scan.health.state.enabled',
  reduced: 'scan.health.state.reduced',
  watchlist: 'scan.health.state.watchlist',
  disabled: 'scan.health.state.disabled',
}

interface GridOptimizerHealthPanelProps {
  snapshots: OptimizerHealthSnapshotSummary[]
  policies: OptimizerHealthPolicySummary[]
  actions: OptimizerHealthPolicyActionSummary[]
  schedules: OptimizerSchedule[]
  bots: BotResponse[]
  isLoading: boolean
  isSavingPolicy: boolean
  error: string | null
  onRefresh: () => void
  onSavePolicy: (request: OptimizerHealthPolicyUpsertRequest) => Promise<OptimizerHealthPolicySummary | null>
  onBackToControl?: () => void
  onRunSchedule: (schedule: OptimizerSchedule) => void
  onSelectRun: (runId: string) => void
}

export default function GridOptimizerHealthPanel({
  snapshots,
  policies,
  actions,
  schedules,
  bots,
  isLoading,
  isSavingPolicy,
  error,
  onRefresh,
  onSavePolicy,
  onBackToControl,
  onRunSchedule,
  onSelectRun,
}: GridOptimizerHealthPanelProps) {
  const { t } = useI18n()
  const currentSnapshots = useMemo(() => {
    const seen = new Set<string>()
    const current: OptimizerHealthSnapshotSummary[] = []
    for (const snapshot of snapshots) {
      if (seen.has(snapshot.scope_key)) continue
      seen.add(snapshot.scope_key)
      current.push(snapshot)
    }
    return current
  }, [snapshots])

  const stateCounts = useMemo(
    () =>
      currentSnapshots.reduce(
        (acc, snapshot) => {
          acc[normalizeGridOptimizerHealthState(snapshot.monitor_state)] += 1
          return acc
        },
        {
          enabled: 0,
          reduced: 0,
          watchlist: 0,
          disabled: 0,
        } satisfies Record<GridOptimizerHealthState, number>,
      ),
    [currentSnapshots],
  )

  return (
    <Panel className="flex h-full min-h-0 flex-col border-border/70 bg-[hsl(var(--surface-soft)/0.08)] shadow-none">
      <PanelHeader className="border-b border-border/55 bg-transparent px-0 pb-3 pt-0">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            {onBackToControl ? (
              <Button
                type="button"
                variant="ghost"
                size="xs"
                className="min-h-8 rounded-[10px] px-2.5"
                onClick={onBackToControl}
              >
                <ArrowLeft size={13} />
                {t('scan.health.control')}
              </Button>
            ) : null}
            <HeartPulse size={16} className="text-muted-foreground" />
            <PanelTitle>{onBackToControl ? t('scan.health.diagnostics') : t('scan.health.monitor')}</PanelTitle>
          </div>
          <div className="flex items-center gap-2">
            {isLoading ? <span className="text-xs text-muted-foreground">{t('common.loading')}</span> : null}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="min-h-9 rounded-[12px] px-3"
              onClick={onRefresh}
            >
              <RefreshCw size={14} />
              {t('common.refresh')}
            </Button>
          </div>
        </div>
      </PanelHeader>

      {error ? (
        <div className="border-b border-[hsl(var(--tv-red)/0.25)] bg-[hsl(var(--tv-red)/0.1)] px-4 py-3 text-sm text-[hsl(var(--tv-red))]">
          {error}
        </div>
      ) : null}

      <div className="grid grid-cols-4 gap-2 px-4 py-3">
        {gridOptimizerHealthStateOrder.map((state) => {
          const meta = gridOptimizerHealthStateMeta[state]
          return (
            <div
              key={state}
              className={cn(
                'min-w-0 rounded-lg border px-2 py-2 text-center text-xs',
                meta.badge,
              )}
            >
              <div className="text-sm font-semibold leading-5">{stateCounts[state]}</div>
              <div className="truncate opacity-90">{t(healthStateLabelKeys[state])}</div>
            </div>
          )
        })}
      </div>

      {currentSnapshots.length === 0 ? (
        <PanelContent className="flex min-h-[220px] items-center justify-center text-center">
          <div className="max-w-xs">
            <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.22)] text-muted-foreground">
              <HeartPulse size={16} />
            </div>
            <div className="mt-3 text-sm font-semibold text-foreground">{t('scan.health.emptySnapshots.title')}</div>
            <div className="mt-1.5 text-xs leading-5 text-muted-foreground">
              {t('scan.health.emptySnapshots.copy')}
            </div>
          </div>
        </PanelContent>
      ) : (
        <div className="flex-1 min-h-0 space-y-2 overflow-auto px-4 pb-4">
          {currentSnapshots.map((snapshot) => (
            <GridOptimizerHealthSnapshotCard
              key={snapshot.scope_key}
              snapshot={snapshot}
              onSelectRun={onSelectRun}
            />
          ))}
        </div>
      )}

      <div className="border-t border-border/55 px-4 pb-4 pt-3">
        <div className="mb-2 flex items-center justify-between gap-3">
          <div>
            <div className="text-sm font-semibold text-foreground">{t('scan.health.policies.title')}</div>
            <div className="text-xs text-muted-foreground">
              {t('scan.health.policies.copy')}
            </div>
          </div>
        </div>
        {schedules.length === 0 ? (
          <div className="rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.12)] px-3 py-3 text-xs leading-5 text-muted-foreground">
            {t('scan.health.policies.empty')}
          </div>
        ) : (
          <div className="space-y-2">
            {schedules.slice(0, 6).map((schedule) => (
              <GridOptimizerHealthPolicyCard
                key={schedule.id}
                schedule={schedule}
                policy={policies.find((item) => item.schedule_id === schedule.id) ?? null}
                latestAction={actions.find((item) => item.schedule_id === schedule.id) ?? null}
                bots={bots.filter((bot) => !schedule.script_id || bot.script_id === schedule.script_id)}
                isSaving={isSavingPolicy}
                onSavePolicy={onSavePolicy}
                onRunSchedule={onRunSchedule}
              />
            ))}
          </div>
        )}
      </div>
    </Panel>
  )
}

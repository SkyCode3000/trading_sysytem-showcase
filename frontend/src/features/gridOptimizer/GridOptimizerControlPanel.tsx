import {
  Gauge,
  HeartPulse,
  RefreshCw,
  Sparkles,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import type {
  BotResponse,
  OptimizerHealthPolicyActionSummary,
  OptimizerHealthPolicySummary,
  OptimizerHealthSnapshotSummary,
  OptimizerSchedule,
} from '../../lib/api'
import { useI18n } from '../../i18n'
import { Panel, PanelContent, PanelHeader, PanelTitle } from '../../components/ui/Panel'
import Button from '../../components/ui/Button'
import {
  type AutopilotRiskMode,
  buildAutopilotCandidates,
  summarizeAutopilotCandidates,
} from './gridOptimizerAutopilotModel'
import GridOptimizerControlCandidateCard from './GridOptimizerControlCandidateCard'
import GridOptimizerControlSummary from './GridOptimizerControlSummary'

interface GridOptimizerControlPanelProps {
  snapshots: OptimizerHealthSnapshotSummary[]
  schedules: OptimizerSchedule[]
  policies: OptimizerHealthPolicySummary[]
  actions: OptimizerHealthPolicyActionSummary[]
  bots: BotResponse[]
  isLoading: boolean
  error: string | null
  onRefresh: () => void
  onOpenNewRun: () => void
  onOpenNewSchedule: () => void
  onOpenDiagnostics?: () => void
  onRunSchedule: (schedule: OptimizerSchedule) => void
  onSelectRun: (runId: string) => void
}

export default function GridOptimizerControlPanel({
  snapshots,
  schedules,
  policies,
  actions,
  bots,
  isLoading,
  error,
  onRefresh,
  onOpenNewRun,
  onOpenNewSchedule,
  onOpenDiagnostics,
  onRunSchedule,
  onSelectRun,
}: GridOptimizerControlPanelProps) {
  const { t } = useI18n()
  const [riskMode, setRiskMode] = useState<AutopilotRiskMode>('balanced')
  const candidates = useMemo(
    () =>
      buildAutopilotCandidates({
        snapshots,
        schedules,
        policies,
        actions,
        bots,
        riskMode,
      }),
    [actions, bots, policies, riskMode, schedules, snapshots],
  )
  const summary = useMemo(() => summarizeAutopilotCandidates(candidates), [candidates])

  return (
    <Panel className="flex h-full min-h-0 flex-col border-border/70 bg-[hsl(var(--surface-soft)/0.08)] shadow-none">
      <PanelHeader className="border-b border-border/55 bg-transparent px-0 pb-3 pt-0">
        <div className="flex min-w-0 items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2">
            <Sparkles size={16} className="text-muted-foreground" />
            <PanelTitle className="truncate">{t('scan.control.title')}</PanelTitle>
          </div>
          <div className="flex items-center gap-2">
            {isLoading ? <span className="text-xs text-muted-foreground">{t('common.loading')}</span> : null}
            {onOpenDiagnostics ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="min-h-9 rounded-[12px] px-3"
                onClick={onOpenDiagnostics}
              >
                <HeartPulse size={14} />
                {t('scan.control.diagnostics')}
              </Button>
            ) : null}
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

      <GridOptimizerControlSummary
        riskMode={riskMode}
        summary={summary}
        onRiskModeChange={setRiskMode}
      />

      {candidates.length === 0 ? (
        <PanelContent className="flex min-h-[240px] items-center justify-center text-center">
          <div className="max-w-xs">
            <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.22)] text-muted-foreground">
              <Sparkles size={16} />
            </div>
            <div className="mt-3 text-sm font-semibold text-foreground">{t('scan.control.noCandidates')}</div>
            <div className="mt-1.5 text-xs leading-5 text-muted-foreground">
              {t('scan.control.noCandidatesCopy')}
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="mt-3 min-h-9 rounded-[12px] px-3"
              onClick={onOpenNewRun}
            >
              <Gauge size={14} />
              {t('scan.control.newScan')}
            </Button>
          </div>
        </PanelContent>
      ) : (
        <div className="flex-1 min-h-0 space-y-2 overflow-auto px-4 pb-4">
          {candidates.map((candidate) => (
            <GridOptimizerControlCandidateCard
              key={candidate.snapshot.scope_key}
              candidate={candidate}
              onOpenNewSchedule={onOpenNewSchedule}
              onRunSchedule={onRunSchedule}
              onSelectRun={onSelectRun}
            />
          ))}
        </div>
      )}
    </Panel>
  )
}

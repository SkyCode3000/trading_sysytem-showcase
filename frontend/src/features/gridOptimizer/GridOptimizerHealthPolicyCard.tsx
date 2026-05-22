import { useEffect, useState } from 'react'
import type {
  BotResponse,
  OptimizerHealthPolicyActionMode,
  OptimizerHealthPolicyActionSummary,
  OptimizerHealthPolicySummary,
  OptimizerHealthPolicyUpsertRequest,
  OptimizerSchedule,
} from '../../lib/api'
import { useI18n } from '../../i18n'
import Button from '../../components/ui/Button'
import {
  formatGridOptimizerHealthList,
  formatGridOptimizerHealthPct,
  formatGridOptimizerHealthRatio,
} from './gridOptimizerHealthModel'

interface GridOptimizerHealthPolicyCardProps {
  schedule: OptimizerSchedule
  policy: OptimizerHealthPolicySummary | null
  latestAction: OptimizerHealthPolicyActionSummary | null
  bots: BotResponse[]
  isSaving: boolean
  onSavePolicy: (request: OptimizerHealthPolicyUpsertRequest) => Promise<OptimizerHealthPolicySummary | null>
  onRunSchedule: (schedule: OptimizerSchedule) => void
}

export default function GridOptimizerHealthPolicyCard({
  schedule,
  policy,
  latestAction,
  bots,
  isSaving,
  onSavePolicy,
  onRunSchedule,
}: GridOptimizerHealthPolicyCardProps) {
  const { t } = useI18n()
  const [enabled, setEnabled] = useState(policy?.enabled ?? true)
  const [mode, setMode] = useState<OptimizerHealthPolicyActionMode>(
    policy?.action_mode === 'auto_control' || policy?.action_mode === 'notify'
      ? policy.action_mode
      : 'observe',
  )
  const [botId, setBotId] = useState(policy?.bot_id ?? '')
  const [closePosition, setClosePosition] = useState(policy?.close_position_on_disable ?? false)
  const [minRegimeScore, setMinRegimeScore] = useState(policy?.min_regime_score ?? 0.55)

  useEffect(() => {
    setEnabled(policy?.enabled ?? true)
    setMode(
      policy?.action_mode === 'auto_control' || policy?.action_mode === 'notify'
        ? policy.action_mode
        : 'observe',
    )
    setBotId(policy?.bot_id ?? '')
    setClosePosition(policy?.close_position_on_disable ?? false)
    setMinRegimeScore(policy?.min_regime_score ?? 0.55)
  }, [
    policy?.action_mode,
    policy?.bot_id,
    policy?.close_position_on_disable,
    policy?.enabled,
    policy?.id,
    policy?.min_regime_score,
    policy?.updated_at,
  ])

  const botLabel = (bot: BotResponse) => `${bot.symbol} ${bot.timeframe} (${bot.status})`
  const canAutoControl = mode !== 'auto_control' || botId.length > 0

  const handleSave = () => {
    if (!canAutoControl) return
    void onSavePolicy({
      schedule_id: schedule.id,
      bot_id: botId || null,
      enabled,
      action_mode: mode,
      start_threshold: policy?.start_threshold ?? 0.76,
      stop_threshold: policy?.stop_threshold ?? 0.45,
      max_degradation: policy?.max_degradation ?? 0.25,
      cooldown_minutes: policy?.cooldown_minutes ?? 60,
      close_position_on_disable: closePosition,
      min_verification_score_ratio: policy?.min_verification_score_ratio ?? 0.9,
      min_verification_trades: policy?.min_verification_trades ?? 1,
      min_regime_score: minRegimeScore,
    })
  }

  return (
    <div className="rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.12)] px-3 py-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="truncate text-sm font-medium text-foreground">{schedule.name}</div>
          <div className="mt-1 flex flex-wrap gap-x-2 gap-y-1 text-[11px] text-muted-foreground">
            <span>{schedule.enabled ? t('scan.health.scheduled') : t('scan.health.paused')}</span>
            <span>{formatGridOptimizerHealthList(schedule.request_summary.symbols, t('scan.health.noSymbols'))}</span>
            <span>{formatGridOptimizerHealthList(schedule.request_summary.timeframes, t('scan.health.noTimeframes'))}</span>
          </div>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="min-h-8 flex-shrink-0 rounded-[10px] px-2.5 text-xs"
          onClick={() => onRunSchedule(schedule)}
        >
          {t('scan.health.rescan')}
        </Button>
      </div>

      <div className="mt-3 grid gap-2">
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(event) => setEnabled(event.target.checked)}
            className="h-4 w-4 rounded border-border bg-transparent"
          />
          {t('scan.health.policyEnabled')}
        </label>

        <div className="grid gap-2 sm:grid-cols-2">
          <select
            value={mode}
            onChange={(event) => setMode(event.target.value as OptimizerHealthPolicyActionMode)}
            className="h-9 rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.18)] px-2 text-xs text-foreground"
          >
            <option value="observe">{t('scan.health.mode.observe')}</option>
            <option value="notify">{t('scan.health.mode.notify')}</option>
            <option value="auto_control">{t('scan.health.mode.autoControl')}</option>
          </select>

          <select
            value={botId}
            onChange={(event) => setBotId(event.target.value)}
            className="h-9 rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.18)] px-2 text-xs text-foreground"
          >
            <option value="">{t('scan.health.noLinkedBot')}</option>
            {bots.map((bot) => (
              <option key={bot.id} value={bot.id}>
                {botLabel(bot)}
              </option>
            ))}
          </select>
        </div>

        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          <input
            type="checkbox"
            checked={closePosition}
            onChange={(event) => setClosePosition(event.target.checked)}
            className="h-4 w-4 rounded border-border bg-transparent"
          />
          {t('scan.health.closePositionBeforeStop')}
        </label>
        <label className="grid gap-1 text-xs text-muted-foreground">
          {t('scan.health.regimeGate')}
          <input
            type="number"
            min={0}
            max={1}
            step={0.05}
            value={minRegimeScore}
            onChange={(event) => {
              const value = Number(event.target.value)
              setMinRegimeScore(Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0.55)
            }}
            className="h-9 rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.18)] px-2 text-xs text-foreground"
          />
        </label>
        {mode === 'auto_control' ? (
          <div className="rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.12)] px-2.5 py-2 text-xs leading-5 text-muted-foreground">
            {t('scan.health.exactPreStart', {
              ratio: formatGridOptimizerHealthRatio(policy?.min_verification_score_ratio ?? 0.9),
              trades: policy?.min_verification_trades ?? 1,
              regime: formatGridOptimizerHealthPct(minRegimeScore),
            })}
          </div>
        ) : null}
      </div>

      {mode === 'auto_control' && !canAutoControl ? (
        <div className="mt-2 rounded-lg border border-amber-400/30 bg-amber-400/10 px-2.5 py-2 text-xs text-amber-300">
          {t('scan.health.linkBotBeforeAuto')}
        </div>
      ) : null}

      <div className="mt-3 flex items-center justify-between gap-3">
        <div className="min-w-0 text-[11px] leading-5 text-muted-foreground">
          {latestAction ? (
            <div className="truncate">
              {latestAction.applied ? t('scan.health.applied') : t('scan.health.logged')} {latestAction.action}: {latestAction.reason}
            </div>
          ) : policy?.last_action ? (
            <div className="truncate">{t('scan.health.lastAction', { action: policy.last_action })}</div>
          ) : (
            <div className="truncate">{t('scan.health.noAction')}</div>
          )}
        </div>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          className="min-h-8 flex-shrink-0 rounded-[10px] px-3 text-xs"
          disabled={isSaving || !canAutoControl}
          onClick={handleSave}
        >
          {t('common.saveChanges')}
        </Button>
      </div>
    </div>
  )
}

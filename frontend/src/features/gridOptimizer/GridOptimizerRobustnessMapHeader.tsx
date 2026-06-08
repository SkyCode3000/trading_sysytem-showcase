import { AlertTriangle, ShieldCheck, Sparkles } from 'lucide-react'
import Select from '../../components/ui/Select'
import { useI18n, type TranslationKey } from '../../i18n'
import type {
  RobustnessMapModel,
  RobustnessMetricId,
  RobustnessParamOption,
} from './gridOptimizerRobustnessMapModel'

export type RobustnessVisualMode = 'heatmap' | 'surface'

const METRICS: RobustnessMetricId[] = ['stability', 'return', 'profit_factor', 'drawdown', 'trades']

const ROBUSTNESS_METRIC_LABEL_KEYS: Record<RobustnessMetricId, TranslationKey> = {
  stability: 'scan.robustness.metric.stability',
  return: 'scan.robustness.metric.return',
  profit_factor: 'scan.robustness.metric.profitFactor',
  drawdown: 'scan.robustness.metric.drawdown',
  trades: 'scan.robustness.metric.trades',
}

export function GridOptimizerRobustnessMapHeader({
  metric,
  model,
  onMetricChange,
  onVisualModeChange,
  onXParamChange,
  onYParamChange,
  paramOptions,
  visualMode,
}: {
  metric: RobustnessMetricId
  model: RobustnessMapModel
  onMetricChange: (metric: RobustnessMetricId) => void
  onVisualModeChange: (mode: RobustnessVisualMode) => void
  onXParamChange: (paramId: string) => void
  onYParamChange: (paramId: string) => void
  paramOptions: RobustnessParamOption[]
  visualMode: RobustnessVisualMode
}) {
  const { t } = useI18n()

  return (
    <div className="border-b border-border/55 bg-[linear-gradient(135deg,hsl(var(--surface-soft)/0.22),transparent)] px-4 py-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-primary/20 bg-primary/10 text-primary">
              <Sparkles size={15} />
            </span>
            <div>
              <div className="text-sm font-semibold text-foreground">{t('scan.robustness.title')}</div>
              <div className="text-xs text-muted-foreground">
                {t('scan.robustness.copy')}
              </div>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
            model.overfitRisk
              ? 'border-[hsl(var(--tv-amber)/0.28)] bg-[hsl(var(--tv-amber)/0.09)] text-[hsl(var(--tv-amber))]'
              : 'border-[hsl(var(--tv-green)/0.26)] bg-[hsl(var(--tv-green)/0.08)] text-[hsl(var(--tv-green))]'
          }`}>
            {model.overfitRisk ? <AlertTriangle size={12} /> : <ShieldCheck size={12} />}
            {model.overfitRisk ? t('scan.robustness.spikeRisk') : t('scan.robustness.stableZoneFound')}
          </span>
          <span className="rounded-full border border-border/50 bg-[hsl(var(--surface-soft)/0.18)] px-2.5 py-1 text-[11px] text-muted-foreground">
            {t('scan.robustness.mapCoverage', { value: (model.coverageRatio * 100).toFixed(0) })}
          </span>
        </div>
      </div>

      <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-[minmax(150px,0.9fr)_minmax(180px,1fr)_minmax(180px,1fr)_auto]">
        <Select
          value={metric}
          onChange={(event) => onMetricChange(event.target.value as RobustnessMetricId)}
          aria-label={t('scan.robustness.metricAria')}
          className="h-9 text-xs"
        >
          {METRICS.map((item) => (
            <option key={item} value={item}>{t(ROBUSTNESS_METRIC_LABEL_KEYS[item])}</option>
          ))}
        </Select>
        <Select
          value={model.xParam.id}
          onChange={(event) => onXParamChange(event.target.value)}
          aria-label={t('scan.robustness.xAria')}
          className="h-9 text-xs"
        >
          {paramOptions.map((option) => (
            <option key={option.id} value={option.id} disabled={option.id === model.yParam.id}>
              {t('scan.robustness.xPrefix', { label: option.label })}
            </option>
          ))}
        </Select>
        <Select
          value={model.yParam.id}
          onChange={(event) => onYParamChange(event.target.value)}
          aria-label={t('scan.robustness.yAria')}
          className="h-9 text-xs"
        >
          {paramOptions.map((option) => (
            <option key={option.id} value={option.id} disabled={option.id === model.xParam.id}>
              {t('scan.robustness.yPrefix', { label: option.label })}
            </option>
          ))}
        </Select>
        <div className="flex h-9 rounded-lg border border-border/60 bg-[hsl(var(--surface-soft)/0.2)] p-0.5">
          <button
            type="button"
            onClick={() => onVisualModeChange('heatmap')}
            className={`rounded-md px-2.5 text-[11px] font-medium transition ${
              visualMode === 'heatmap'
                ? 'bg-[hsl(var(--surface-soft)/0.72)] text-foreground shadow-[inset_0_1px_0_hsl(0_0%_100%/0.04)]'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            {t('scan.robustness.heatmap')}
          </button>
          <button
            type="button"
            onClick={() => onVisualModeChange('surface')}
            className={`rounded-md px-2.5 text-[11px] font-medium transition ${
              visualMode === 'surface'
                ? 'bg-[hsl(var(--surface-soft)/0.72)] text-foreground shadow-[inset_0_1px_0_hsl(0_0%_100%/0.04)]'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            {t('scan.robustness.surface')}
          </button>
        </div>
      </div>
    </div>
  )
}

import { AlertTriangle, Box, ShieldCheck } from 'lucide-react'
import Select from '../../components/ui/Select'
import { useI18n, type TranslationKey } from '../../i18n'
import type {
  RobustnessCubeMetricId,
  RobustnessCubeModel,
} from './gridOptimizerRobustnessCubeModel'
import type { RobustnessParamOption } from './gridOptimizerRobustnessMapModel'
import { formatSignedPercent } from './gridOptimizerRobustnessCubeFormatters'
import { MetricCard } from './GridOptimizerRobustnessCubePrimitives'

const CUBE_METRICS: RobustnessCubeMetricId[] = ['volume', 'stability', 'return', 'profit_factor', 'drawdown', 'trades']

const CUBE_METRIC_LABEL_KEYS: Record<RobustnessCubeMetricId, TranslationKey> = {
  volume: 'scan.cube.metric.volume',
  stability: 'scan.robustness.metric.stability',
  return: 'scan.robustness.metric.return',
  profit_factor: 'scan.robustness.metric.profitFactor',
  drawdown: 'scan.robustness.metric.drawdown',
  trades: 'scan.robustness.metric.trades',
}

export function GridOptimizerRobustnessCubeHeader({
  bestReturnDelta,
  metric,
  model,
  onMetricChange,
  onXParamChange,
  onYParamChange,
  paramOptions,
}: {
  bestReturnDelta: number | null
  metric: RobustnessCubeMetricId
  model: RobustnessCubeModel
  onMetricChange: (metric: RobustnessCubeMetricId) => void
  onXParamChange: (paramId: string) => void
  onYParamChange: (paramId: string) => void
  paramOptions: RobustnessParamOption[]
}) {
  const { t } = useI18n()

  return (
    <div className="border-b border-border/55 bg-[linear-gradient(135deg,hsl(var(--surface-soft)/0.22),transparent)] px-3 py-2.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-xl border border-primary/20 bg-primary/10 text-primary">
            <Box size={14} />
          </span>
          <div>
            <div className="text-sm font-semibold text-foreground">{t('scan.cube.heading')}</div>
            <div className="text-[11px] text-muted-foreground">
              {t('scan.cube.copy')}
            </div>
          </div>
        </div>
        <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
          model.overfitRisk
            ? 'border-[hsl(var(--tv-amber)/0.28)] bg-[hsl(var(--tv-amber)/0.09)] text-[hsl(var(--tv-amber))]'
            : 'border-[hsl(var(--tv-green)/0.26)] bg-[hsl(var(--tv-green)/0.08)] text-[hsl(var(--tv-green))]'
        }`}>
          {model.overfitRisk ? <AlertTriangle size={12} /> : <ShieldCheck size={12} />}
          {model.overfitRisk ? t('scan.cube.isolatedPeakRisk') : t('scan.cube.robustVolumeFound')}
        </span>
      </div>

      <div className="mt-2 grid gap-2 md:grid-cols-3">
        <Select
          value={metric}
          onChange={(event) => onMetricChange(event.target.value as RobustnessCubeMetricId)}
          aria-label={t('scan.cube.metricAria')}
          className="h-9 text-xs"
        >
          {CUBE_METRICS.map((item) => (
            <option key={item} value={item}>{t(CUBE_METRIC_LABEL_KEYS[item])}</option>
          ))}
        </Select>
        <Select
          value={model.xParam.id}
          onChange={(event) => onXParamChange(event.target.value)}
          aria-label={t('scan.cube.xAria')}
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
          aria-label={t('scan.cube.yAria')}
          className="h-9 text-xs"
        >
          {paramOptions.map((option) => (
            <option key={option.id} value={option.id} disabled={option.id === model.xParam.id}>
              {t('scan.robustness.yPrefix', { label: option.label })}
            </option>
          ))}
        </Select>
      </div>

      <div className="mt-2 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard label={t('scan.cube.layers')} value={String(model.zLayers.length)} />
        <MetricCard label={t('scan.cube.clusters')} value={String(model.clusters.length)} />
        <MetricCard
          label={t('scan.cube.stableSupport')}
          value={model.stableVolume ? `${model.stableVolume.supportCount}/${model.zLayers.length}` : '--'}
          tone={model.stableVolume && model.stableVolume.supportRatio >= 0.5 ? 'good' : 'warning'}
        />
        <MetricCard
          label={t('scan.cube.spikePremium')}
          value={bestReturnDelta == null ? '--' : formatSignedPercent(bestReturnDelta)}
          tone={model.overfitRisk ? 'warning' : 'neutral'}
        />
      </div>
    </div>
  )
}

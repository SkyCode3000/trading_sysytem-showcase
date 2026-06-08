import { useI18n } from '../../i18n'
import {
  buildRobustnessCellKey,
  formatRobustnessMetricValue,
  type RobustnessMapCell,
  type RobustnessMapModel,
  type RobustnessMetricId,
} from './gridOptimizerRobustnessMapModel'

const getCellTone = (score: number) => {
  if (score >= 72) return 'good'
  if (score >= 48) return 'warning'
  return 'danger'
}

const cellStyle = (score: number, selected: boolean) => {
  const tone = getCellTone(score)
  const alpha = 0.09 + (Math.max(0, Math.min(100, score)) / 100) * 0.27
  const colorVar =
    tone === 'good'
      ? '--tv-green'
      : tone === 'warning'
        ? '--tv-amber'
        : '--tv-red'
  return {
    background: `linear-gradient(135deg, hsl(var(${colorVar}) / ${alpha}), hsl(var(${colorVar}) / ${alpha * 0.42}))`,
    boxShadow: selected
      ? `0 0 0 1px hsl(var(--primary) / 0.55), inset 0 1px 0 hsl(0 0% 100% / 0.08)`
      : 'inset 0 1px 0 hsl(0 0% 100% / 0.04)',
  }
}

function RobustnessHeatmapCell({
  bestCell,
  cell,
  keyValue,
  metric,
  model,
  onSelectCell,
  selected,
  stableCell,
}: {
  bestCell: RobustnessMapCell | null
  cell?: RobustnessMapCell
  keyValue: string
  metric: RobustnessMetricId
  model: RobustnessMapModel
  onSelectCell: (key: string) => void
  selected: boolean
  stableCell: RobustnessMapCell | null
}) {
  const { t } = useI18n()

  if (!cell) {
    return (
      <div
        className="h-14 rounded-lg border border-dashed border-border/30 bg-[hsl(var(--surface-soft)/0.08)]"
      />
    )
  }

  return (
    <button
      type="button"
      onClick={() => onSelectCell(keyValue)}
      className="group relative h-14 rounded-lg border border-border/35 px-1.5 py-1 text-left transition hover:-translate-y-px hover:border-primary/30"
      style={cellStyle(cell.metricScore, selected)}
      title={`${model.xParam.label}: ${cell.xLabel}, ${model.yParam.label}: ${cell.yLabel}`}
    >
      <span className="block truncate font-mono text-[12px] font-semibold tabular-nums text-foreground">
        {formatRobustnessMetricValue(metric, cell.metricValue)}
      </span>
      <span className="mt-0.5 block truncate text-[9px] text-foreground/60">
        {t('scan.robustness.cellResults', { count: cell.count })}
      </span>
      {stableCell?.key === keyValue && (
        <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-[hsl(var(--tv-green))]" />
      )}
      {bestCell?.key === keyValue && bestCell.key !== stableCell?.key && (
        <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-[hsl(var(--tv-amber))]" />
      )}
    </button>
  )
}

export function GridOptimizerRobustnessMapHeatmap({
  bestCell,
  metric,
  model,
  onSelectCell,
  selectedKey,
  stableCell,
}: {
  bestCell: RobustnessMapCell | null
  metric: RobustnessMetricId
  model: RobustnessMapModel
  onSelectCell: (key: string) => void
  selectedKey: string | null
  stableCell: RobustnessMapCell | null
}) {
  const { t } = useI18n()

  return (
    <div className="min-h-[360px] min-w-0 overflow-auto rounded-[14px] border border-border/55 bg-[hsl(var(--surface)/0.16)] p-3">
      <div
        className="grid min-w-max gap-1.5"
        style={{
          gridTemplateColumns: `96px repeat(${model.xValues.length}, minmax(64px, 1fr))`,
        }}
      >
        <div />
        {model.xValues.map((xValue) => (
          <div
            key={xValue.key}
            className="truncate px-1 text-center text-[10px] font-semibold text-muted-foreground"
            title={`${model.xParam.label}: ${xValue.label}`}
          >
            {xValue.label}
          </div>
        ))}

        {[...model.yValues].reverse().map((yValue) => (
          <div key={yValue.key} className="contents">
            <div
              className="flex items-center justify-end truncate pr-2 text-[10px] font-semibold text-muted-foreground"
              title={`${model.yParam.label}: ${yValue.label}`}
            >
              {yValue.label}
            </div>
            {model.xValues.map((xValue) => {
              const key = buildRobustnessCellKey(xValue.key, yValue.key)
              const cell = model.cellByKey.get(key)
              return (
                <RobustnessHeatmapCell
                  key={key}
                  bestCell={bestCell}
                  cell={cell}
                  keyValue={key}
                  metric={metric}
                  model={model}
                  onSelectCell={onSelectCell}
                  selected={selectedKey === key}
                  stableCell={stableCell}
                />
              )
            })}
          </div>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[10px] text-muted-foreground">
        <span>{t('scan.robustness.axisVs', { y: model.yParam.label, x: model.xParam.label })}</span>
        <span>{t('scan.robustness.legend')}</span>
      </div>
    </div>
  )
}

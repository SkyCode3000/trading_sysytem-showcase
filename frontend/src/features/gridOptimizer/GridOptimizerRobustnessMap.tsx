import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { AlertTriangle, Crosshair, ExternalLink, Layers3, ShieldCheck, Sparkles } from 'lucide-react'
import type { GridResult } from '../../lib/api'
import Button from '../../components/ui/Button'
import Select from '../../components/ui/Select'
import { useI18n, type TranslationKey } from '../../i18n'
import GridOptimizerRobustnessSurface from './GridOptimizerRobustnessSurface'
import {
  buildRobustnessCellKey,
  buildRobustnessMapModel,
  buildRobustnessParamOptions,
  formatRobustnessMetricValue,
  type RobustnessMapCell,
  type RobustnessMetricId,
} from './gridOptimizerRobustnessMapModel'
import {
  formatOptimizerParamValue,
  type OptimizerParamColumn,
} from './resultsTree'

interface GridOptimizerRobustnessMapProps {
  results: GridResult[]
  paramColumns: OptimizerParamColumn[]
  onOpenResultInStudio?: (result: GridResult) => void
  onCreateBotFromResult?: (result: GridResult) => void
}

const METRICS: RobustnessMetricId[] = ['stability', 'return', 'profit_factor', 'drawdown', 'trades']
type RobustnessVisualMode = 'heatmap' | 'surface'
type GridOptimizerTranslate = ReturnType<typeof useI18n>['t']

const formatCompactPercent = (value: number) => `${value.toFixed(1)}%`

const ROBUSTNESS_METRIC_LABEL_KEYS: Record<RobustnessMetricId, TranslationKey> = {
  stability: 'scan.robustness.metric.stability',
  return: 'scan.robustness.metric.return',
  profit_factor: 'scan.robustness.metric.profitFactor',
  drawdown: 'scan.robustness.metric.drawdown',
  trades: 'scan.robustness.metric.trades',
}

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

function MiniMetric({
  label,
  value,
  tone = 'neutral',
}: {
  label: string
  value: string
  tone?: 'good' | 'neutral' | 'warning' | 'danger'
}) {
  const valueClass =
    tone === 'good'
      ? 'text-[hsl(var(--tv-green))]'
      : tone === 'warning'
        ? 'text-[hsl(var(--tv-amber))]'
        : tone === 'danger'
          ? 'text-[hsl(var(--tv-red))]'
          : 'text-foreground'
  return (
    <div className="rounded-lg border border-border/45 bg-[hsl(var(--surface-soft)/0.18)] px-2.5 py-2">
      <div className="text-[9px] font-semibold uppercase tracking-[0.11em] text-muted-foreground">{label}</div>
      <div className={`mt-1 font-mono text-[12px] tabular-nums ${valueClass}`}>{value}</div>
    </div>
  )
}

function ResultActionButton({
  children,
  disabled,
  onClick,
}: {
  children: ReactNode
  disabled?: boolean
  onClick?: () => void
}) {
  return (
    <Button
      size="xs"
      variant="subtle"
      disabled={disabled}
      onClick={onClick}
      className="border-border/55 bg-[hsl(var(--surface-soft)/0.26)]"
    >
      {children}
    </Button>
  )
}

const buildRobustnessInsight = (
  t: GridOptimizerTranslate,
  overfitRisk: boolean,
  stableCell: RobustnessMapCell | null,
  bestCell: RobustnessMapCell | null,
) => {
  if (overfitRisk) return t('scan.robustness.insight.spike')
  if (stableCell && bestCell && stableCell.key === bestCell.key) {
    return t('scan.robustness.insight.bestStable')
  }
  return t('scan.robustness.insight.useStable')
}

function ParameterSummary({
  cell,
  paramColumns,
}: {
  cell: RobustnessMapCell
  paramColumns: OptimizerParamColumn[]
}) {
  const visibleParams = paramColumns
    .filter((column) => cell.result.inputs?.[column.id] !== undefined)
    .slice(0, 6)

  return (
    <div className="grid gap-1.5">
      {visibleParams.map((column) => (
        <div
          key={column.id}
          className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-lg border border-border/35 bg-[hsl(var(--surface-soft)/0.12)] px-2.5 py-1.5 text-[11px]"
        >
          <span className="truncate text-muted-foreground">{column.label}</span>
          <span className="font-mono text-foreground">{formatOptimizerParamValue(cell.result.inputs?.[column.id])}</span>
        </div>
      ))}
    </div>
  )
}

export default function GridOptimizerRobustnessMap({
  results,
  paramColumns,
  onOpenResultInStudio,
  onCreateBotFromResult,
}: GridOptimizerRobustnessMapProps) {
  const { t } = useI18n()
  const paramOptions = useMemo(() => buildRobustnessParamOptions(results, paramColumns), [paramColumns, results])
  const [metric, setMetric] = useState<RobustnessMetricId>('stability')
  const [visualMode, setVisualMode] = useState<RobustnessVisualMode>('heatmap')
  const [xParamId, setXParamId] = useState<string | null>(null)
  const [yParamId, setYParamId] = useState<string | null>(null)
  const model = useMemo(
    () => buildRobustnessMapModel({ results, paramColumns, xParamId, yParamId, metric }),
    [metric, paramColumns, results, xParamId, yParamId],
  )
  const [selectedKey, setSelectedKey] = useState<string | null>(null)

  useEffect(() => {
    if (paramOptions.length < 2) return
    setXParamId((current) => (
      current && paramOptions.some((option) => option.id === current) ? current : paramOptions[0].id
    ))
    setYParamId((current) => {
      if (current && paramOptions.some((option) => option.id === current)) return current
      return paramOptions.find((option) => option.id !== paramOptions[0].id)?.id ?? null
    })
  }, [paramOptions])

  useEffect(() => {
    if (!model) {
      setSelectedKey(null)
      return
    }
    setSelectedKey((current) => (
      current && model.cellByKey.has(current) ? current : model.stableCell?.key ?? model.cells[0]?.key ?? null
    ))
  }, [model])

  if (results.length === 0 || paramColumns.length < 2) return null

  if (!model) {
    return (
      <div className="mx-3 mb-3 rounded-[18px] border border-border/65 bg-[hsl(var(--surface-soft)/0.1)] px-4 py-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <Layers3 size={15} className="text-primary" />
          {t('scan.robustness.title')}
        </div>
        <div className="mt-1 text-xs text-muted-foreground">
          {t('scan.robustness.needTwoParams')}
        </div>
      </div>
    )
  }

  const selectedCell = selectedKey ? model.cellByKey.get(selectedKey) ?? null : null
  const stableCell = model.stableCell
  const bestCell = model.bestReturnCell
  const selectedOrStable = selectedCell ?? stableCell ?? bestCell

  return (
    <section className="mx-3 mb-3 flex min-h-[520px] flex-col overflow-hidden rounded-[18px] border border-border/70 bg-[hsl(var(--surface-soft)/0.09)] shadow-[inset_0_1px_0_hsl(0_0%_100%/0.03)]">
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
            onChange={(event) => setMetric(event.target.value as RobustnessMetricId)}
            aria-label={t('scan.robustness.metricAria')}
            className="h-9 text-xs"
          >
            {METRICS.map((item) => (
              <option key={item} value={item}>{t(ROBUSTNESS_METRIC_LABEL_KEYS[item])}</option>
            ))}
          </Select>
          <Select
            value={model.xParam.id}
            onChange={(event) => setXParamId(event.target.value)}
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
            onChange={(event) => setYParamId(event.target.value)}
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
              onClick={() => setVisualMode('heatmap')}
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
              onClick={() => setVisualMode('surface')}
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

      <div className="grid min-h-0 flex-1 gap-3 p-3 xl:grid-cols-[minmax(0,1fr)_320px]">
        {visualMode === 'surface' ? (
          <GridOptimizerRobustnessSurface
            model={model}
            metric={metric}
            selectedKey={selectedKey}
            onSelectCell={setSelectedKey}
          />
        ) : (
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
                  const selected = selectedKey === key
                  if (!cell) {
                    return (
                      <div
                        key={key}
                        className="h-14 rounded-lg border border-dashed border-border/30 bg-[hsl(var(--surface-soft)/0.08)]"
                      />
                    )
                  }
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setSelectedKey(key)}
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
                      {stableCell?.key === key && (
                        <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-[hsl(var(--tv-green))]" />
                      )}
                      {bestCell?.key === key && bestCell.key !== stableCell?.key && (
                        <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-[hsl(var(--tv-amber))]" />
                      )}
                    </button>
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
        )}

        <aside className="rounded-[14px] border border-border/55 bg-[hsl(var(--surface)/0.18)] p-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <Crosshair size={15} className="text-primary" />
              {t('scan.robustness.lensTitle')}
            </div>
            {selectedOrStable && (
              <span className="rounded-full border border-primary/20 bg-primary/10 px-2 py-0.5 font-mono text-[10px] text-primary">
                {Math.round(selectedOrStable.stabilityScore)}
              </span>
            )}
          </div>
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            {buildRobustnessInsight(t, model.overfitRisk, stableCell, bestCell)}
          </p>

          {selectedOrStable && (
            <>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <MiniMetric
                  label={t('scan.robustness.return')}
                  value={formatCompactPercent(selectedOrStable.bestReturn)}
                  tone={selectedOrStable.bestReturn >= 0 ? 'good' : 'danger'}
                />
                <MiniMetric label="PF" value={selectedOrStable.averageProfitFactor.toFixed(2)} />
                <MiniMetric
                  label={t('scan.robustness.drawdown')}
                  value={formatCompactPercent(selectedOrStable.minDrawdown)}
                  tone="danger"
                />
                <MiniMetric label={t('scan.robustness.neighbors')} value={`${selectedOrStable.neighborCount}`} />
              </div>

              <div className="mt-3">
                <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.11em] text-muted-foreground">
                  {t('scan.robustness.suggestedConfig')}
                </div>
                <ParameterSummary cell={selectedOrStable} paramColumns={paramColumns} />
              </div>

              <div className="mt-3 flex flex-wrap gap-2">
                <ResultActionButton
                  disabled={!onOpenResultInStudio}
                  onClick={() => onOpenResultInStudio?.(selectedOrStable.result)}
                >
                  <ExternalLink size={12} />
                  {t('scan.results.action.studio')}
                </ResultActionButton>
                <ResultActionButton
                  disabled={!onCreateBotFromResult}
                  onClick={() => onCreateBotFromResult?.(selectedOrStable.result)}
                >
                  {t('scan.results.action.bot')}
                </ResultActionButton>
              </div>
            </>
          )}
        </aside>
      </div>
    </section>
  )
}

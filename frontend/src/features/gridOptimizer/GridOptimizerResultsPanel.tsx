import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { Gauge, Play } from 'lucide-react'
import type {
  GridOptimizeRequest,
  GridResult,
  InputSchemaItem,
  OptimizerAdaptiveDiagnostics,
} from '../../lib/api'
import { Panel, PanelContent, PanelHeader, PanelTitle } from '../../components/ui/Panel'
import Button from '../../components/ui/Button'
import { formatOptimizerResultCount } from './gridOptimizerResultFormatters'
import GridOptimizerResultsTable from './GridOptimizerResultsTable'
import {
  buildOptimizerParamColumns,
  getDefaultOptimizerResultsSort,
  groupOptimizerResults,
  sortOptimizerIndexedResults,
  toggleOptimizerResultsSort,
  type OptimizerResultsSortKey,
} from './resultsTree'

interface GridOptimizerResultsPanelProps {
  resultsPortal?: HTMLElement | null
  results: GridResult[]
  totalConfigs: number
  evaluatedConfigs?: number | null
  searchExhaustive?: boolean | null
  adaptiveDiagnostics?: OptimizerAdaptiveDiagnostics | null
  executionTime: number
  activeRunId: string | null
  activeRunRequest: GridOptimizeRequest | null
  activeRunInputSchema: InputSchemaItem[]
  scriptCode?: string | null
  onOpenNewRun?: () => void
  onOpenResultInStudio?: (result: GridResult) => void
  onCreateBotFromResult?: (result: GridResult) => void
}

const formatAdaptiveValue = (value: unknown) => {
  if (typeof value === 'number') {
    return Number.isInteger(value) ? String(value) : value.toFixed(4).replace(/\.?0+$/, '')
  }
  if (typeof value === 'boolean') return value ? 'True' : 'False'
  if (typeof value === 'string') return value
  if (value == null) return '--'
  return String(value)
}

const formatAdaptiveMetricNumber = (value: number) => {
  if (!Number.isFinite(value)) return '--'
  const abs = Math.abs(value)
  if (Number.isInteger(value) && abs < 10000) return String(value)
  if (abs >= 1000000) return value.toExponential(2)
  if (abs >= 1000) return value.toFixed(0)
  if (abs >= 100) return value.toFixed(1)
  if (abs >= 10) return value.toFixed(2)
  return value.toFixed(4).replace(/\.?0+$/, '')
}

const formatAdaptiveQualityLabel = (value: string) =>
  value
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')

const formatAdaptiveRatio = (value?: number | null) =>
  typeof value === 'number' && Number.isFinite(value) ? value.toFixed(3) : '--'

const formatAdaptiveScorePct = (value?: number | null) =>
  typeof value === 'number' && Number.isFinite(value) ? `${(value * 100).toFixed(0)}%` : '--'

export default function GridOptimizerResultsPanel({
  resultsPortal,
  results,
  totalConfigs,
  evaluatedConfigs,
  searchExhaustive,
  adaptiveDiagnostics,
  executionTime,
  activeRunId,
  activeRunRequest,
  activeRunInputSchema,
  scriptCode,
  onOpenNewRun,
  onOpenResultInStudio,
  onCreateBotFromResult,
}: GridOptimizerResultsPanelProps) {
  const shouldShow = results.length > 0 || Boolean(resultsPortal)
  const paramColumns = useMemo(
    () => buildOptimizerParamColumns(activeRunInputSchema, activeRunRequest, results, scriptCode),
    [activeRunInputSchema, activeRunRequest, results, scriptCode],
  )
  const groupedResults = useMemo(
    () => groupOptimizerResults(results, activeRunRequest?.sort_by),
    [activeRunRequest?.sort_by, results],
  )
  const [tableSort, setTableSort] = useState(() => getDefaultOptimizerResultsSort(activeRunRequest?.sort_by))
  const [expandedSymbols, setExpandedSymbols] = useState<Set<string>>(new Set())
  const [expandedTimeframes, setExpandedTimeframes] = useState<Set<string>>(new Set())

  useEffect(() => {
    setTableSort(getDefaultOptimizerResultsSort(activeRunRequest?.sort_by))
    setExpandedSymbols(new Set())
    setExpandedTimeframes(new Set())
  }, [activeRunId, activeRunRequest?.sort_by])

  useEffect(() => {
    if (!tableSort.key.startsWith('param:')) return
    const inputId = tableSort.key.slice('param:'.length)
    if (paramColumns.some((column) => column.id === inputId)) return
    setTableSort(getDefaultOptimizerResultsSort(activeRunRequest?.sort_by))
  }, [activeRunRequest?.sort_by, paramColumns, tableSort.key])

  useEffect(() => {
    if (groupedResults.length === 0) {
      setExpandedSymbols(new Set())
      setExpandedTimeframes(new Set())
      return
    }

    setExpandedSymbols((prev) => {
      if (prev.size > 0) return prev
      return new Set([groupedResults[0].symbol])
    })

    setExpandedTimeframes((prev) => {
      if (prev.size > 0) return prev
      const firstTimeframeKey = groupedResults[0].timeframes[0]?.key
      return firstTimeframeKey ? new Set([firstTimeframeKey]) : new Set()
    })
  }, [groupedResults])

  const sortedRowsByTimeframeKey = useMemo(() => {
    const next = new Map<string, (typeof groupedResults)[number]['timeframes'][number]['rows']>()
    for (const symbolGroup of groupedResults) {
      for (const timeframeGroup of symbolGroup.timeframes) {
        next.set(
          timeframeGroup.key,
          sortOptimizerIndexedResults(timeframeGroup.rows, tableSort, activeRunRequest?.sort_by),
        )
      }
    }
    return next
  }, [activeRunRequest?.sort_by, groupedResults, tableSort])

  if (!shouldShow) return null

  const effectiveEvaluatedConfigs =
    evaluatedConfigs ?? (searchExhaustive === false ? results.length : totalConfigs)
  const resultScopeLabel =
    searchExhaustive === false && totalConfigs > 0
      ? `Results (${formatOptimizerResultCount(results.length)} of ${formatOptimizerResultCount(effectiveEvaluatedConfigs)} evaluated / ${formatOptimizerResultCount(totalConfigs)} configs)`
      : totalConfigs > 0
        ? `Results (${formatOptimizerResultCount(results.length)} of ${formatOptimizerResultCount(totalConfigs)} configs)`
        : `Results (${formatOptimizerResultCount(results.length)})`

  const adaptiveTopParameters = adaptiveDiagnostics?.top_parameters?.slice(0, 5) ?? []
  const adaptiveMetricSummaries = adaptiveDiagnostics?.metric_summaries?.slice(0, 6) ?? []
  const adaptiveQuality = adaptiveDiagnostics?.quality ?? null
  const adaptiveProfile = adaptiveDiagnostics?.profile ?? null
  const adaptiveHealth = adaptiveDiagnostics?.health ?? null
  const adaptiveHealthWindows = adaptiveHealth?.windows ?? null
  const generatedProfile = adaptiveProfile?.generated ?? null
  const adaptiveScanItems = adaptiveDiagnostics
    ? [
        {
          label: 'Evaluated configs',
          value:
            totalConfigs > 0
              ? `${formatOptimizerResultCount(effectiveEvaluatedConfigs)} / ${formatOptimizerResultCount(totalConfigs)}`
              : formatOptimizerResultCount(effectiveEvaluatedConfigs),
        },
        {
          label: 'Input combos',
          value: `${formatOptimizerResultCount(adaptiveDiagnostics.evaluated_input_combinations)} / ${formatOptimizerResultCount(adaptiveDiagnostics.total_input_combinations)}`,
        },
        {
          label: 'Scout',
          value: formatOptimizerResultCount(adaptiveDiagnostics.scout_input_combinations),
        },
        {
          label: 'Focused',
          value: formatOptimizerResultCount(adaptiveDiagnostics.focused_input_combinations),
        },
        {
          label: 'Coverage',
          value: `${adaptiveDiagnostics.coverage_pct.toFixed(2)}%`,
        },
        {
          label: 'Seed',
          value: String(adaptiveDiagnostics.seed),
        },
        ...(adaptiveProfile
          ? [
              {
                label: 'Profile',
                value: adaptiveProfile.used ? 'Used' : generatedProfile ? 'Generated' : 'Skipped',
              },
            ]
          : []),
        ...(adaptiveHealth
          ? [
              {
                label: 'Health',
                value: `${formatAdaptiveScorePct(adaptiveHealth.score)} ${formatAdaptiveQualityLabel(adaptiveHealth.state)}`,
              },
            ]
          : []),
        ...(adaptiveQuality
          ? [
              {
                label: 'Confidence',
                value: formatAdaptiveQualityLabel(adaptiveQuality.confidence),
              },
              {
                label: 'Recommendation',
                value: formatAdaptiveQualityLabel(adaptiveQuality.recommendation),
              },
            ]
          : []),
      ]
    : []

  const handleToggleSort = (key: OptimizerResultsSortKey) => {
    setTableSort((current) => toggleOptimizerResultsSort(current, key))
  }

  const toggleSymbol = (symbol: string, firstTimeframeKey?: string) => {
    setExpandedSymbols((prev) => {
      const next = new Set(prev)
      if (next.has(symbol)) next.delete(symbol)
      else next.add(symbol)
      return next
    })

    setExpandedTimeframes((prev) => {
      const next = new Set(prev)
      if (expandedSymbols.has(symbol)) {
        for (const key of Array.from(next)) {
          if (key.startsWith(`${symbol}::`)) next.delete(key)
        }
      } else if (firstTimeframeKey) {
        next.add(firstTimeframeKey)
      }
      return next
    })
  }

  const toggleTimeframe = (key: string) => {
    setExpandedTimeframes((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  const panel = (
    <Panel
      className={`flex flex-col border-border/70 bg-[hsl(var(--surface-soft)/0.08)] shadow-none ${resultsPortal ? 'h-full min-h-0 rounded-none border-0 bg-transparent shadow-none' : ''}`}
    >
      <PanelHeader
        className={
          resultsPortal
            ? 'border-b border-border/55 bg-transparent px-4 pb-3 pt-4'
            : 'px-4 py-3'
        }
      >
        <PanelTitle>{resultScopeLabel}</PanelTitle>
        <div className="flex items-center gap-3 text-xs text-muted-foreground">
          {paramColumns.length > 0 && <span>{formatOptimizerResultCount(paramColumns.length)} scanned params</span>}
          {searchExhaustive === false && adaptiveDiagnostics ? (
            <span>{adaptiveDiagnostics.coverage_pct.toFixed(2)}% coverage</span>
          ) : null}
          {executionTime > 0 && <span>{formatOptimizerResultCount(executionTime)} ms</span>}
        </div>
      </PanelHeader>
      {adaptiveScanItems.length > 0 ? (
        <div className="border-b border-border/55 px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="mr-1 font-semibold text-foreground">Adaptive scan</span>
            {adaptiveScanItems.map((item) => (
              <span
                key={item.label}
                className="inline-flex min-h-7 max-w-full items-center gap-1.5 rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.14)] px-2.5 text-muted-foreground"
              >
                <span>{item.label}</span>
                <span className="font-medium text-foreground/88">{item.value}</span>
              </span>
            ))}
          </div>
        </div>
      ) : null}
      {adaptiveHealth ? (
        <div className="border-b border-border/55 px-4 py-2.5">
          <div className="grid gap-2 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="mr-1 font-semibold text-foreground">Strategy health</span>
              <span className="inline-flex min-h-7 items-center rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.14)] px-2.5 font-medium text-foreground/88">
                {formatAdaptiveScorePct(adaptiveHealth.score)}
              </span>
              <span className="inline-flex min-h-7 items-center rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.14)] px-2.5 text-muted-foreground">
                state&nbsp;
                <span className="font-medium text-foreground/88">
                  {formatAdaptiveQualityLabel(adaptiveHealth.state)}
                </span>
              </span>
              <span className="inline-flex min-h-7 items-center rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.14)] px-2.5 text-muted-foreground">
                perf&nbsp;
                <span className="font-medium text-foreground/88">
                  {formatAdaptiveScorePct(adaptiveHealth.performance_score)}
                </span>
              </span>
              <span className="inline-flex min-h-7 items-center rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.14)] px-2.5 text-muted-foreground">
                stability&nbsp;
                <span className="font-medium text-foreground/88">
                  {formatAdaptiveScorePct(adaptiveHealth.stability_score)}
                </span>
              </span>
              <span className="inline-flex min-h-7 items-center rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.14)] px-2.5 text-muted-foreground">
                confidence&nbsp;
                <span className="font-medium text-foreground/88">
                  {formatAdaptiveScorePct(adaptiveHealth.confidence_score)}
                </span>
              </span>
              {adaptiveHealth.execution_score != null ? (
                <span className="inline-flex min-h-7 items-center rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.14)] px-2.5 text-muted-foreground">
                  execution&nbsp;
                  <span className="font-medium text-foreground/88">
                    {formatAdaptiveScorePct(adaptiveHealth.execution_score)}
                  </span>
                </span>
              ) : null}
              {adaptiveHealth.regime_score != null ? (
                <span className="inline-flex min-h-7 items-center rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.14)] px-2.5 text-muted-foreground">
                  regime&nbsp;
                  <span className="font-medium text-foreground/88">
                    {adaptiveHealth.regime_label
                      ? `${formatAdaptiveQualityLabel(adaptiveHealth.regime_label)} ${formatAdaptiveScorePct(adaptiveHealth.regime_score)}`
                      : formatAdaptiveScorePct(adaptiveHealth.regime_score)}
                  </span>
                </span>
              ) : null}
              <span className="inline-flex min-h-7 items-center rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.14)] px-2.5 text-muted-foreground">
                fragility&nbsp;
                <span className="font-medium text-foreground/88">
                  {formatAdaptiveScorePct(adaptiveHealth.fragility_penalty)}
                </span>
              </span>
              <span className="inline-flex min-h-7 items-center rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.14)] px-2.5 text-muted-foreground">
                degradation&nbsp;
                <span className="font-medium text-foreground/88">
                  {formatAdaptiveScorePct(adaptiveHealth.degradation_penalty)}
                </span>
              </span>
              {adaptiveHealthWindows?.short ? (
                <span className="inline-flex min-h-7 items-center rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.14)] px-2.5 text-muted-foreground">
                  short&nbsp;
                  <span className="font-medium text-foreground/88">
                    {formatAdaptiveScorePct(adaptiveHealthWindows.short.health_score)}
                  </span>
                </span>
              ) : null}
              {adaptiveHealthWindows?.mid ? (
                <span className="inline-flex min-h-7 items-center rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.14)] px-2.5 text-muted-foreground">
                  mid&nbsp;
                  <span className="font-medium text-foreground/88">
                    {formatAdaptiveScorePct(adaptiveHealthWindows.mid.health_score)}
                  </span>
                </span>
              ) : null}
              {adaptiveHealthWindows?.long ? (
                <span className="inline-flex min-h-7 items-center rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.14)] px-2.5 text-muted-foreground">
                  long&nbsp;
                  <span className="font-medium text-foreground/88">
                    {formatAdaptiveScorePct(adaptiveHealthWindows.long.health_score)}
                  </span>
                </span>
              ) : null}
              {adaptiveHealthWindows?.stability_ratio != null ? (
                <span className="inline-flex min-h-7 items-center rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.14)] px-2.5 text-muted-foreground">
                  ratio&nbsp;
                  <span className="font-medium text-foreground/88">
                    {formatAdaptiveRatio(adaptiveHealthWindows.stability_ratio)}
                  </span>
                </span>
              ) : null}
            </div>
            <div className="min-w-0 text-xs leading-5 text-muted-foreground">
              {(adaptiveHealth.reasons ?? []).slice(0, 2).map((reason) => (
                <div key={reason} className="truncate">
                  {reason}
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : null}
      {adaptiveQuality ? (
        <div className="border-b border-border/55 px-4 py-2.5">
          <div className="grid gap-2 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="mr-1 font-semibold text-foreground">Quality check</span>
              <span className="inline-flex min-h-7 items-center rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.14)] px-2.5 font-medium text-foreground/88">
                {formatAdaptiveQualityLabel(adaptiveQuality.policy)}
              </span>
              <span className="inline-flex min-h-7 items-center rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.14)] px-2.5 text-muted-foreground">
                stability&nbsp;
                <span className="font-medium text-foreground/88">
                  {formatAdaptiveRatio(adaptiveQuality.seed_stability_ratio)}
                </span>
              </span>
              <span className="inline-flex min-h-7 items-center rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.14)] px-2.5 text-muted-foreground">
                random&nbsp;
                <span className="font-medium text-foreground/88">
                  {adaptiveQuality.adaptive_vs_random_wins ?? 0}/{adaptiveQuality.adaptive_vs_random_trials ?? 0}
                </span>
              </span>
              {adaptiveQuality.local_exact_score_ratio != null ? (
                <span className="inline-flex min-h-7 items-center rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.14)] px-2.5 text-muted-foreground">
                  local exact&nbsp;
                  <span className="font-medium text-foreground/88">
                    {formatAdaptiveRatio(adaptiveQuality.local_exact_score_ratio)}
                  </span>
                </span>
              ) : null}
            </div>
            <div className="min-w-0 text-xs leading-5 text-muted-foreground">
              {(adaptiveQuality.reasons ?? []).slice(0, 2).map((reason) => (
                <div key={reason} className="truncate">
                  {reason}
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : null}
      {adaptiveProfile ? (
        <div className="border-b border-border/55 px-4 py-2.5">
          <div className="grid gap-2 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="mr-1 font-semibold text-foreground">Strategy profile</span>
              <span className="inline-flex min-h-7 items-center rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.14)] px-2.5 font-medium text-foreground/88">
                {adaptiveProfile.used ? 'Used' : generatedProfile ? 'Generated' : adaptiveProfile.compatible ? 'Ready' : 'Not matched'}
              </span>
              <span className="inline-flex min-h-7 items-center rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.14)] px-2.5 text-muted-foreground">
                matched&nbsp;
                <span className="font-medium text-foreground/88">
                  {formatOptimizerResultCount(adaptiveProfile.matched_parameters)}
                </span>
              </span>
              <span className="inline-flex min-h-7 items-center rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.14)] px-2.5 text-muted-foreground">
                warmed&nbsp;
                <span className="font-medium text-foreground/88">
                  {formatOptimizerResultCount(
                    adaptiveProfile.warmed_scout_input_combinations +
                      adaptiveProfile.warmed_focused_input_combinations,
                  )}
                </span>
              </span>
              {generatedProfile ? (
                <span className="inline-flex min-h-7 items-center rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.14)] px-2.5 text-muted-foreground">
                  hint&nbsp;
                  <span className="font-medium text-foreground/88">
                    {formatAdaptiveQualityLabel(generatedProfile.confidence_hint)}
                  </span>
                </span>
              ) : null}
            </div>
            <div className="min-w-0 text-xs leading-5 text-muted-foreground">
              {(adaptiveProfile.reasons ?? []).slice(0, 2).map((reason) => (
                <div key={reason} className="truncate">
                  {reason}
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : null}
      {adaptiveTopParameters.length > 0 ? (
        <div className="border-b border-border/55 px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-2">
            {adaptiveTopParameters.map((param) => (
              <div
                key={param.id}
                className="inline-flex max-w-full items-center gap-2 rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.18)] px-2.5 py-1.5 text-xs"
              >
                <span className="truncate font-medium text-foreground">{param.title || param.id}</span>
                <span className="text-muted-foreground">best</span>
                <span className="truncate text-foreground/86">{formatAdaptiveValue(param.best_value)}</span>
                <span className="text-muted-foreground">range {param.score_range.toFixed(2)}</span>
              </div>
            ))}
          </div>
        </div>
      ) : null}
      {adaptiveMetricSummaries.length > 0 ? (
        <div className="border-b border-border/55 px-4 py-2.5">
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {adaptiveMetricSummaries.map((metric) => (
              <div
                key={metric.id}
                className="min-w-0 rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.14)] px-2.5 py-2 text-xs"
              >
                <div className="truncate font-medium text-foreground">{metric.title || metric.id}</div>
                <div className="mt-1 flex flex-wrap gap-x-2 gap-y-1 text-muted-foreground">
                  <span>mean {formatAdaptiveMetricNumber(metric.mean)}</span>
                  <span>median {formatAdaptiveMetricNumber(metric.median)}</span>
                  <span>
                    p10-p90 {formatAdaptiveMetricNumber(metric.p10)}..{formatAdaptiveMetricNumber(metric.p90)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}
      {results.length > 0 ? (
        <GridOptimizerResultsTable
          activeRunId={activeRunId}
          groupedResults={groupedResults}
          expandedSymbols={expandedSymbols}
          expandedTimeframes={expandedTimeframes}
          paramColumns={paramColumns}
          sortedRowsByTimeframeKey={sortedRowsByTimeframeKey}
          tableSort={tableSort}
          onToggleSort={handleToggleSort}
          onToggleSymbol={toggleSymbol}
          onToggleTimeframe={toggleTimeframe}
          onOpenResultInStudio={onOpenResultInStudio}
          onCreateBotFromResult={onCreateBotFromResult}
        />
      ) : (
        <PanelContent className="flex min-h-[360px] items-center justify-center text-center">
          <div className="max-w-md">
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.22)] text-[hsl(var(--primary)/0.92)]">
              <Gauge size={18} />
            </div>
            <div className="mt-4 text-base font-semibold text-foreground">
              Build an optimization run
            </div>
            <div className="mt-2 text-sm leading-6 text-muted-foreground">
              Choose a saved script, market scope and parameter grid. Results will appear here with the best configurations ready to open in Studio or convert into bots.
            </div>
            {onOpenNewRun ? (
              <Button className="mt-5 rounded-lg" onClick={onOpenNewRun}>
                <Play size={14} fill="currentColor" />
                Configure run
              </Button>
            ) : null}
          </div>
        </PanelContent>
      )}
    </Panel>
  )

  return resultsPortal ? createPortal(panel, resultsPortal) : panel
}

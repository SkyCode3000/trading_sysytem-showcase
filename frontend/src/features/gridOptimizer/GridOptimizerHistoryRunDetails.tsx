import type { OptimizerRunSummary } from '../../lib/api'
import { useI18n } from '../../i18n'
import { MetaRow } from './GridOptimizerHistoryMetaRow'

type GridOptimizerHistoryRunDetailsProps = {
  formatDateRangeLabel: (range?: { from: number; to: number } | null) => string
  formatDurationMs: (value: number | null | undefined) => string
  formatListLabel: (items: string[] | undefined, emptyLabel: string) => string
  formatPresetCount: (value: number | bigint) => string
  formatSignedMetric: (value: number | null | undefined, digits?: number, suffix?: string) => string
  run: OptimizerRunSummary
  runtimeMs: number | null
}

export default function GridOptimizerHistoryRunDetails({
  formatDateRangeLabel,
  formatDurationMs,
  formatListLabel,
  formatPresetCount,
  formatSignedMetric,
  run,
  runtimeMs,
}: GridOptimizerHistoryRunDetailsProps) {
  const { t } = useI18n()
  const returnValue =
    run.result_summary?.total_return_pct != null
      ? formatSignedMetric(run.result_summary.total_return_pct, 2, '%')
      : '--'
  const bestResultLabel =
    run.result_summary?.symbol && run.result_summary?.timeframe
      ? `${run.result_summary.symbol} / ${run.result_summary.timeframe}`
      : run.result_summary?.symbol ?? run.result_summary?.timeframe ?? '--'

  return (
    <div className="mt-3.5 rounded-[16px] border border-border/55 bg-[hsl(var(--surface-soft)/0.12)] px-3 py-3">
      <div className="space-y-1.5">
        <MetaRow
          label={t('scan.history.pairs')}
          value={formatListLabel(run.request_summary?.symbols, t('scan.history.notAvailable'))}
        />
        <MetaRow
          label={t('scan.history.frames')}
          value={formatListLabel(run.request_summary?.timeframes, t('scan.history.notAvailable'))}
        />
        <MetaRow
          label={t('scan.history.configs')}
          value={
            run.total_configs != null
              ? formatPresetCount(run.total_configs)
              : t('scan.history.estimating')
          }
        />
        <MetaRow label={t('scan.history.runtime')} value={formatDurationMs(runtimeMs)} />
        {run.status === 'completed' && run.result_summary ? (
          <MetaRow
            label={t('scan.history.bestResult')}
            value={`${returnValue} / ${bestResultLabel}`}
            valueClassName={
              run.result_summary.total_return_pct != null &&
              run.result_summary.total_return_pct >= 0
                ? 'text-[hsl(var(--tv-green))]'
                : 'text-[hsl(var(--tv-red))]'
            }
          />
        ) : null}
        <MetaRow
          label={t('scan.history.range')}
          value={formatDateRangeLabel(run.request_summary?.range)}
          valueClassName="text-[12px]"
        />
      </div>
    </div>
  )
}

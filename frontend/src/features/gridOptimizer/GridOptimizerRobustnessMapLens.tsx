import { Crosshair, ExternalLink } from 'lucide-react'
import type { ReactNode } from 'react'
import type { GridResult } from '../../lib/api'
import Button from '../../components/ui/Button'
import { useI18n } from '../../i18n'
import type { RobustnessMapCell } from './gridOptimizerRobustnessMapModel'
import {
  formatOptimizerParamValue,
  type OptimizerParamColumn,
} from './resultsTree'

type GridOptimizerTranslate = ReturnType<typeof useI18n>['t']

const formatCompactPercent = (value: number) => `${value.toFixed(1)}%`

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

export function GridOptimizerRobustnessMapLens({
  bestCell,
  onCreateBotFromResult,
  onOpenResultInStudio,
  overfitRisk,
  paramColumns,
  selectedOrStable,
  stableCell,
}: {
  bestCell: RobustnessMapCell | null
  onCreateBotFromResult?: (result: GridResult) => void
  onOpenResultInStudio?: (result: GridResult) => void
  overfitRisk: boolean
  paramColumns: OptimizerParamColumn[]
  selectedOrStable: RobustnessMapCell | null
  stableCell: RobustnessMapCell | null
}) {
  const { t } = useI18n()

  return (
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
        {buildRobustnessInsight(t, overfitRisk, stableCell, bestCell)}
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
  )
}

import { useI18n } from '../../i18n'
import { PanelHeader, PanelTitle } from '../../components/ui/Panel'
import { formatOptimizerResultCount } from './gridOptimizerResultFormatters'
import type { OptimizerResultsView } from './GridOptimizerResultsPanelTypes'

type GridOptimizerResultsPanelHeaderProps = {
  adaptiveCoveragePct?: number | null
  canShowRobustnessCube: boolean
  canShowRobustnessMap: boolean
  executionTime: number
  hasResults: boolean
  isPortalLayout: boolean
  paramColumnCount: number
  resultScopeLabel: string
  resultsView: OptimizerResultsView
  searchExhaustive?: boolean | null
  onChangeResultsView: (view: OptimizerResultsView) => void
}

export default function GridOptimizerResultsPanelHeader({
  adaptiveCoveragePct,
  canShowRobustnessCube,
  canShowRobustnessMap,
  executionTime,
  hasResults,
  isPortalLayout,
  paramColumnCount,
  resultScopeLabel,
  resultsView,
  searchExhaustive,
  onChangeResultsView,
}: GridOptimizerResultsPanelHeaderProps) {
  const { t } = useI18n()

  return (
    <PanelHeader
      className={
        isPortalLayout
          ? 'flex-wrap border-b border-border/55 bg-transparent px-4 pb-3 pt-4'
          : 'flex-wrap px-4 py-3'
      }
    >
      <PanelTitle>{resultScopeLabel}</PanelTitle>
      <div className="flex flex-wrap items-center justify-end gap-3">
        <div className="flex items-center gap-3 text-xs text-muted-foreground">
          {paramColumnCount > 0 && (
            <span>
              {t('scan.results.scannedParams', {
                count: formatOptimizerResultCount(paramColumnCount),
              })}
            </span>
          )}
          {searchExhaustive === false && adaptiveCoveragePct != null ? (
            <span>
              {t('scan.results.coverage', {
                value: adaptiveCoveragePct.toFixed(2),
              })}
            </span>
          ) : null}
          {executionTime > 0 && (
            <span>
              {t('scan.results.durationMs', {
                value: formatOptimizerResultCount(executionTime),
              })}
            </span>
          )}
        </div>
        {hasResults && (
          <div className="flex rounded-lg border border-border/60 bg-[hsl(var(--surface-soft)/0.2)] p-0.5">
            <ViewButton
              active={resultsView === 'table'}
              label={t('scan.results.view.table')}
              onClick={() => onChangeResultsView('table')}
            />
            {canShowRobustnessMap && (
              <ViewButton
                active={resultsView === 'robustness'}
                label={t('scan.results.view.robustness')}
                onClick={() => onChangeResultsView('robustness')}
              />
            )}
            {canShowRobustnessCube && (
              <ViewButton
                active={resultsView === 'cube'}
                label={t('scan.results.view.cube')}
                onClick={() => onChangeResultsView('cube')}
              />
            )}
          </div>
        )}
      </div>
    </PanelHeader>
  )
}

function ViewButton({
  active,
  label,
  onClick,
}: {
  active: boolean
  label: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
        active
          ? 'bg-[hsl(var(--surface-soft)/0.72)] text-foreground shadow-[inset_0_1px_0_hsl(0_0%_100%/0.04)]'
          : 'text-muted-foreground hover:text-foreground'
      }`}
    >
      {label}
    </button>
  )
}

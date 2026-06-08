import { useEffect, useMemo, useState } from 'react'
import { Layers3 } from 'lucide-react'
import type { GridResult } from '../../lib/api'
import { useI18n } from '../../i18n'
import GridOptimizerRobustnessSurface from './GridOptimizerRobustnessSurface'
import {
  buildRobustnessMapModel,
  buildRobustnessParamOptions,
  type RobustnessMetricId,
} from './gridOptimizerRobustnessMapModel'
import { GridOptimizerRobustnessMapHeader, type RobustnessVisualMode } from './GridOptimizerRobustnessMapHeader'
import { GridOptimizerRobustnessMapHeatmap } from './GridOptimizerRobustnessMapHeatmap'
import { GridOptimizerRobustnessMapLens } from './GridOptimizerRobustnessMapLens'
import type { OptimizerParamColumn } from './resultsTree'

interface GridOptimizerRobustnessMapProps {
  results: GridResult[]
  paramColumns: OptimizerParamColumn[]
  onOpenResultInStudio?: (result: GridResult) => void
  onCreateBotFromResult?: (result: GridResult) => void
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
      <GridOptimizerRobustnessMapHeader
        metric={metric}
        model={model}
        onMetricChange={setMetric}
        onVisualModeChange={setVisualMode}
        onXParamChange={setXParamId}
        onYParamChange={setYParamId}
        paramOptions={paramOptions}
        visualMode={visualMode}
      />

      <div className="grid min-h-0 flex-1 gap-3 p-3 xl:grid-cols-[minmax(0,1fr)_320px]">
        {visualMode === 'surface' ? (
          <GridOptimizerRobustnessSurface
            model={model}
            metric={metric}
            selectedKey={selectedKey}
            onSelectCell={setSelectedKey}
          />
        ) : (
          <GridOptimizerRobustnessMapHeatmap
            bestCell={bestCell}
            metric={metric}
            model={model}
            onSelectCell={setSelectedKey}
            selectedKey={selectedKey}
            stableCell={stableCell}
          />
        )}

        <GridOptimizerRobustnessMapLens
          bestCell={bestCell}
          onCreateBotFromResult={onCreateBotFromResult}
          onOpenResultInStudio={onOpenResultInStudio}
          overfitRisk={model.overfitRisk}
          paramColumns={paramColumns}
          selectedOrStable={selectedOrStable}
          stableCell={stableCell}
        />
      </div>
    </section>
  )
}

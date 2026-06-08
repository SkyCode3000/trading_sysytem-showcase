import { useEffect, useMemo, useState } from 'react'
import { Box } from 'lucide-react'
import type { GridResult } from '../../lib/api'
import { useI18n } from '../../i18n'
import {
  buildRobustnessCubeModel,
  buildRobustnessCubeParamOptions,
  type RobustnessCubeMetricId,
} from './gridOptimizerRobustnessCubeModel'
import { GridOptimizerRobustnessCubeHeader } from './GridOptimizerRobustnessCubeHeader'
import { GridOptimizerRobustnessCubeLens } from './GridOptimizerRobustnessCubeLens'
import { GridOptimizerRobustnessCubeScene } from './GridOptimizerRobustnessCubeScene'
import type { OptimizerParamColumn } from './resultsTree'

interface GridOptimizerRobustnessCubeProps {
  results: GridResult[]
  paramColumns: OptimizerParamColumn[]
  onOpenResultInStudio?: (result: GridResult) => void
  onCreateBotFromResult?: (result: GridResult) => void
}

export default function GridOptimizerRobustnessCube({
  results,
  paramColumns,
  onOpenResultInStudio,
  onCreateBotFromResult,
}: GridOptimizerRobustnessCubeProps) {
  const { t } = useI18n()
  const paramOptions = useMemo(() => buildRobustnessCubeParamOptions(results, paramColumns), [paramColumns, results])
  const [metric, setMetric] = useState<RobustnessCubeMetricId>('volume')
  const [xParamId, setXParamId] = useState<string | null>(null)
  const [yParamId, setYParamId] = useState<string | null>(null)
  const model = useMemo(() => buildRobustnessCubeModel({
    results,
    paramColumns,
    xParamId,
    yParamId,
    metric,
  }), [metric, paramColumns, results, xParamId, yParamId])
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
      current && model.pointByKey.has(current) ? current : model.stablePoint?.key ?? model.points[0]?.key ?? null
    ))
  }, [model])

  if (!model) {
    return (
      <div className="m-3 rounded-[18px] border border-border/65 bg-[hsl(var(--surface-soft)/0.1)] px-4 py-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <Box size={15} className="text-primary" />
          {t('scan.cube.title')}
        </div>
        <div className="mt-1 text-xs text-muted-foreground">
          {t('scan.cube.needData')}
        </div>
      </div>
    )
  }

  const selectedPoint = selectedKey ? model.pointByKey.get(selectedKey) ?? null : null
  const activePoint = selectedPoint ?? model.stablePoint ?? model.bestReturnPoint
  const activeIsBestSpike = Boolean(
    activePoint &&
      activePoint.key === model.bestReturnPoint?.key &&
      activePoint.key !== model.stablePoint?.key,
  )
  const rankedVolumes = [...model.volumes].sort((lhs, rhs) => rhs.volumeScore - lhs.volumeScore)
  const activeVolume =
    activePoint
      ? model.volumes.find((volume) => volume.xKey === activePoint.xKey && volume.yKey === activePoint.yKey) ?? null
      : null
  const activeCluster =
    activeVolume
      ? model.clusters.find((cluster) => cluster.volumeKeys.includes(activeVolume.key)) ?? model.stableCluster
      : model.stableCluster
  const bestReturnDelta =
    model.bestReturnPoint && model.stablePoint
      ? model.bestReturnPoint.totalReturn - model.stablePoint.totalReturn
      : null

  return (
    <section className="flex min-h-[560px] w-full flex-1 flex-col overflow-hidden rounded-[18px] border border-border/70 bg-[hsl(var(--surface-soft)/0.09)] shadow-[inset_0_1px_0_hsl(0_0%_100%/0.03)]">
      <GridOptimizerRobustnessCubeHeader
        bestReturnDelta={bestReturnDelta}
        metric={metric}
        model={model}
        onMetricChange={setMetric}
        onXParamChange={setXParamId}
        onYParamChange={setYParamId}
        paramOptions={paramOptions}
      />

      <div className="grid min-h-0 flex-1 items-stretch gap-3 p-3 xl:grid-cols-[minmax(0,1fr)_320px]">
        <GridOptimizerRobustnessCubeScene
          model={model}
          selectedKey={selectedKey}
          onSelectPoint={setSelectedKey}
        />
        <GridOptimizerRobustnessCubeLens
          activeCluster={activeCluster}
          activeIsBestSpike={activeIsBestSpike}
          activePoint={activePoint}
          activeVolume={activeVolume}
          model={model}
          onCreateBotFromResult={onCreateBotFromResult}
          onOpenResultInStudio={onOpenResultInStudio}
          onSelectPoint={setSelectedKey}
          paramColumns={paramColumns}
          rankedVolumes={rankedVolumes}
        />
      </div>
    </section>
  )
}

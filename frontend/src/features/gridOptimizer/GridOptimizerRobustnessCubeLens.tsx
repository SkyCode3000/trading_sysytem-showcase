import { ExternalLink, Layers, Target, TrendingUp } from 'lucide-react'
import type { GridResult } from '../../lib/api'
import { useI18n } from '../../i18n'
import type {
  RobustnessCubeCluster,
  RobustnessCubeModel,
  RobustnessCubePoint,
  RobustnessCubeVolume,
} from './gridOptimizerRobustnessCubeModel'
import {
  formatOptimizerParamValue,
  type OptimizerParamColumn,
} from './resultsTree'
import {
  CubeActionButton,
  MetricCard,
} from './GridOptimizerRobustnessCubePrimitives'
import { formatSignedPercent } from './gridOptimizerRobustnessCubeFormatters'

function ParameterSummary({
  point,
  paramColumns,
}: {
  point: RobustnessCubePoint
  paramColumns: OptimizerParamColumn[]
}) {
  return (
    <div className="grid gap-1.5">
      {paramColumns
        .filter((column) => point.result.inputs?.[column.id] !== undefined)
        .slice(0, 6)
        .map((column) => (
          <div
            key={column.id}
            className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-lg border border-border/35 bg-[hsl(var(--surface-soft)/0.12)] px-2.5 py-1.5 text-[11px]"
          >
            <span className="truncate text-muted-foreground">{column.label}</span>
            <span className="font-mono text-foreground">
              {formatOptimizerParamValue(point.result.inputs?.[column.id])}
            </span>
          </div>
        ))}
    </div>
  )
}

const pointHealthTone = (point: RobustnessCubePoint) => {
  if (point.totalReturn > 0 && point.profitFactor >= 1 && point.trades >= 5) return 'good'
  if (point.totalReturn > 0 || point.profitFactor >= 1) return 'warning'
  return 'danger'
}

function VolumeRankList({
  volumes,
  selectedVolumeKey,
  stableVolumeKey,
  onSelectPoint,
}: {
  volumes: RobustnessCubeVolume[]
  selectedVolumeKey: string | null
  stableVolumeKey: string | null
  onSelectPoint: (key: string) => void
}) {
  const { t } = useI18n()
  const topVolumes = volumes.slice(0, 3)

  return (
    <div className="mt-3">
      <div className="mb-1.5 flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-[0.11em] text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <Target size={11} />
          {t('scan.cube.topVolumes')}
        </span>
        <span>{t('scan.cube.zones', { count: volumes.length })}</span>
      </div>
      <div className="grid gap-1.5">
        {topVolumes.map((volume, index) => {
          const isSelected = volume.key === selectedVolumeKey
          const isStable = volume.key === stableVolumeKey
          return (
            <button
              key={volume.key}
              type="button"
              onClick={() => onSelectPoint(volume.bestPoint.key)}
              className={`grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 rounded-xl border px-2.5 py-2 text-left transition ${
                isSelected
                  ? 'border-primary/35 bg-primary/10 text-foreground'
                  : 'border-border/40 bg-[hsl(var(--surface-soft)/0.1)] text-muted-foreground hover:border-border/70 hover:text-foreground'
              }`}
            >
              <span className="flex h-6 w-6 items-center justify-center rounded-lg border border-border/35 bg-[hsl(var(--surface)/0.28)] font-mono text-[10px]">
                {index + 1}
              </span>
              <span className="min-w-0">
                <span className="block truncate text-[11px] font-semibold">
                  {volume.xLabel} x {volume.yLabel}
                </span>
                <span className="mt-0.5 block truncate text-[10px]">
                  {t('scan.cube.volumeSupport', {
                    support: volume.supportCount,
                    total: volume.bestPoint.layerCount,
                    avg: formatSignedPercent(volume.averageReturn),
                  })}
                </span>
              </span>
              <span
                className={`rounded-full border px-2 py-0.5 font-mono text-[10px] ${
                  isStable
                    ? 'border-[hsl(var(--tv-green)/0.24)] bg-[hsl(var(--tv-green)/0.08)] text-[hsl(var(--tv-green))]'
                    : 'border-border/40 text-muted-foreground'
                }`}
              >
                {Math.round(volume.volumeScore)}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

function LayerBreakdown({
  volume,
  onSelectPoint,
}: {
  volume: RobustnessCubeVolume
  onSelectPoint: (key: string) => void
}) {
  const { t } = useI18n()
  const rows = [...volume.points].sort((lhs, rhs) => lhs.zLabel.localeCompare(rhs.zLabel))
  const missingLayerCount = Math.max(0, volume.bestPoint.layerCount - volume.points.length)

  return (
    <div className="mt-3">
      <div className="mb-1.5 flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-[0.11em] text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <Layers size={11} />
          {t('scan.cube.layerBreakdown')}
        </span>
        <span>
          {t('scan.cube.layersScanned', {
            count: volume.points.length,
            total: volume.bestPoint.layerCount,
          })}
        </span>
      </div>
      <div className="max-h-28 overflow-auto rounded-xl border border-border/35 bg-[hsl(var(--surface-soft)/0.08)]">
        {rows.map((point) => {
          const tone = pointHealthTone(point)
          const toneClass =
            tone === 'good'
              ? 'text-[hsl(var(--tv-green))]'
              : tone === 'warning'
                ? 'text-[hsl(var(--tv-amber))]'
                : 'text-[hsl(var(--tv-red))]'
          return (
            <button
              key={point.key}
              type="button"
              onClick={() => onSelectPoint(point.key)}
              className="grid w-full grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2 border-b border-border/25 px-2.5 py-2 text-left last:border-b-0 hover:bg-[hsl(var(--surface-soft)/0.12)]"
            >
              <span className="truncate text-[11px] text-foreground">{point.zLabel}</span>
              <span className={`font-mono text-[10px] ${toneClass}`}>{formatSignedPercent(point.totalReturn)}</span>
              <span className="font-mono text-[10px] text-muted-foreground">PF {point.profitFactor.toFixed(2)}</span>
            </button>
          )
        })}
        {missingLayerCount > 0 && (
          <div className="px-2.5 py-2 text-[10px] text-muted-foreground">
            {t('scan.cube.missingLayers', { count: missingLayerCount })}
          </div>
        )}
      </div>
    </div>
  )
}

export function GridOptimizerRobustnessCubeLens({
  activeCluster,
  activeIsBestSpike,
  activePoint,
  activeVolume,
  model,
  onCreateBotFromResult,
  onOpenResultInStudio,
  onSelectPoint,
  paramColumns,
  rankedVolumes,
}: {
  activeCluster: RobustnessCubeCluster | null
  activeIsBestSpike: boolean
  activePoint: RobustnessCubePoint | null
  activeVolume: RobustnessCubeVolume | null
  model: RobustnessCubeModel
  onCreateBotFromResult?: (result: GridResult) => void
  onOpenResultInStudio?: (result: GridResult) => void
  onSelectPoint: (key: string) => void
  paramColumns: OptimizerParamColumn[]
  rankedVolumes: RobustnessCubeVolume[]
}) {
  const { t } = useI18n()

  return (
    <aside className="flex h-full min-h-[360px] flex-col self-stretch overflow-auto rounded-[14px] border border-border/55 bg-[hsl(var(--surface)/0.18)] p-2.5 xl:min-h-[520px]">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
          <TrendingUp size={14} className="text-primary" />
          {t('scan.cube.lensTitle')}
        </div>
        {activePoint && (
          <span className="rounded-full border border-primary/20 bg-primary/10 px-2 py-0.5 font-mono text-[10px] text-primary">
            {Math.round(activePoint.cubeScore)}
          </span>
        )}
      </div>
      <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground">
        {model.overfitRisk ? t('scan.cube.insight.spike') : t('scan.cube.insight.robust')}
      </p>

      {activePoint && (
        <>
          <div className="mt-2 grid grid-cols-2 gap-1.5">
            <MetricCard
              label={t('scan.cube.volume')}
              value={`${activePoint.supportCount}/${activePoint.layerCount}`}
              tone={activePoint.supportRatio >= 0.5 ? 'good' : 'warning'}
            />
            <MetricCard
              label={t('scan.robustness.return')}
              value={`${activePoint.totalReturn.toFixed(1)}%`}
              tone={activePoint.totalReturn >= 0 ? 'good' : 'danger'}
            />
            <MetricCard label="PF" value={activePoint.profitFactor.toFixed(2)} />
            <MetricCard
              label={t('scan.cube.zoneAverage')}
              value={activeVolume ? formatSignedPercent(activeVolume.averageReturn) : '--'}
              tone={activeVolume && activeVolume.averageReturn >= 0 ? 'good' : 'danger'}
            />
          </div>

          <div className={`mt-2 rounded-xl border px-2.5 py-1.5 text-[11px] leading-relaxed ${
            activeIsBestSpike
              ? 'border-[hsl(var(--tv-amber)/0.24)] bg-[hsl(var(--tv-amber)/0.08)] text-[hsl(var(--tv-amber))]'
              : 'border-[hsl(var(--tv-green)/0.22)] bg-[hsl(var(--tv-green)/0.07)] text-[hsl(var(--tv-green))]'
          }`}>
            {activeIsBestSpike
              ? t('scan.cube.pointBestButNotVolume')
              : t('scan.cube.pointSupported', {
                value: Math.round(activePoint.supportRatio * 100),
              })}
          </div>

          {activeCluster && (
            <div className="mt-2 rounded-xl border border-primary/20 bg-primary/5 px-2.5 py-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-foreground">{activeCluster.label}</span>
                <span className="rounded-full border border-primary/25 bg-primary/10 px-2 py-0.5 font-mono text-[10px] text-primary">
                  {Math.round(activeCluster.clusterScore)}
                </span>
              </div>
              <div className="mt-1 grid grid-cols-3 gap-1 text-[10px] text-muted-foreground">
                <span>{t('scan.cube.zones', { count: activeCluster.zoneCount })}</span>
                <span>{t('scan.cube.dense', { value: Math.round(activeCluster.densityRatio * 100) })}</span>
                <span>{formatSignedPercent(activeCluster.averageReturn)}</span>
              </div>
            </div>
          )}

          <VolumeRankList
            volumes={rankedVolumes}
            selectedVolumeKey={activeVolume?.key ?? null}
            stableVolumeKey={model.stableVolume?.key ?? null}
            onSelectPoint={onSelectPoint}
          />

          {activeVolume && (
            <LayerBreakdown volume={activeVolume} onSelectPoint={onSelectPoint} />
          )}

          <div className="mt-3">
            <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.11em] text-muted-foreground">
              {t('scan.cube.config')}
            </div>
            <ParameterSummary point={activePoint} paramColumns={paramColumns} />
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            <CubeActionButton
              disabled={!onOpenResultInStudio}
              onClick={() => onOpenResultInStudio?.(activePoint.result)}
            >
              <ExternalLink size={12} />
              {t('scan.results.action.studio')}
            </CubeActionButton>
            <CubeActionButton
              disabled={!onCreateBotFromResult}
              onClick={() => onCreateBotFromResult?.(activePoint.result)}
            >
              {t('scan.results.action.bot')}
            </CubeActionButton>
          </div>
        </>
      )}
    </aside>
  )
}

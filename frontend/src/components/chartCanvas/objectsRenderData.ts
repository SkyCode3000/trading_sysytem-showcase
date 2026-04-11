import type { IChartApi } from 'lightweight-charts'
import type { AnySeriesApi } from './seriesTypes'
import { createPaneObjectCoordinateContext } from './objectsCoordinates'
import type { PaneObjectsCache } from './objectsCache'
import type { MeasureObjectText } from './objectsPrepare'
import type { PaneObjectsInput, RenderData } from './objectsTypes'
import {
  buildRenderBgRects,
  buildRenderBoxes,
  buildRenderLabels,
  buildRenderLineFills,
  buildRenderLines,
  buildRenderPolylines,
} from './objectsRenderShapes'

type BuildPaneObjectsRenderDataOptions = {
  cache: PaneObjectsCache
  chart: IChartApi
  input: PaneObjectsInput
  measureText: MeasureObjectText
  series: AnySeriesApi
}

export const buildPaneObjectsRenderData = ({
  cache,
  chart,
  input,
  measureText,
  series,
}: BuildPaneObjectsRenderDataOptions): RenderData => {
  const { timeIndex, barTimestamps, timeTimestamps } = cache.syncBars(input.bars)
  const context = createPaneObjectCoordinateContext(
    chart,
    series,
    input,
    timeIndex,
    barTimestamps,
    timeTimestamps
  )
  const { lines, lineMap } = buildRenderLines(
    cache.getPreparedLines(input.lines),
    input.linefills.length > 0,
    context
  )

  return {
    bgRects: buildRenderBgRects(input, cache.getPreparedBgcolors(input.bgcolors), context),
    lines,
    labels: buildRenderLabels(
      input,
      cache.getPreparedLabels(input.labels, measureText),
      context
    ),
    boxes: buildRenderBoxes(cache.getPreparedBoxes(input.boxes), context),
    polylines: buildRenderPolylines(
      cache.getPreparedPolylines(input.polylines),
      context
    ),
    linefills: buildRenderLineFills(cache.getPreparedLineFills(input.linefills), lineMap),
    tables: cache.getTables(input.tables),
    barSpacing: context.barSpacing,
  }
}

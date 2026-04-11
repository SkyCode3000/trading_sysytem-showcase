import type { AttachGridLines, AttachPriceGridLines } from './renderBaseSeries'
import {
  attachPriceGridLines as attachPriceGridLinesPrimitive,
  attachTimeGridLines,
} from './renderGridPrimitives'
import type { ChartRenderContext } from './renderTypes'

export const createRenderGridAdapters = ({
  gridLineTimes,
  structure,
  useCustomVertGrid,
}: Pick<ChartRenderContext, 'gridLineTimes' | 'structure' | 'useCustomVertGrid'>): {
  attachGridLines: AttachGridLines
  attachPriceGridLines: AttachPriceGridLines
} => {
  const gridLinesAttached = { main: false, indicator: false, volume: false }
  const priceGridLinesAttached = { main: false, indicator: false }

  return {
    attachGridLines: (series, pane) =>
      attachTimeGridLines({
        attached: gridLinesAttached,
        gridLineTimes,
        pane,
        series,
        structure,
        useCustomVertGrid,
      }),
    attachPriceGridLines: (series, pane, prices) =>
      attachPriceGridLinesPrimitive({
        attached: priceGridLinesAttached,
        pane,
        prices,
        series,
        structure,
      }),
  }
}

import {
  buildRenderLabel,
  labelYlocVerticalOffsetPx,
  resolvePreparedLabelPriceValue,
} from './objectsLabels'
import type { PaneObjectCoordinateContext } from './objectsCoordinates'
import type {
  PaneObjectsInput,
  PreparedLabel,
  RenderLabel,
} from './objectsTypes'

export const buildRenderLabels = (
  input: PaneObjectsInput,
  preparedLabels: PreparedLabel[],
  context: PaneObjectCoordinateContext
): RenderLabel[] => {
  const labels: RenderLabel[] = []
  preparedLabels.forEach((prepared) => {
    const label = prepared.source
    const x = context.resolveX(label.x, prepared.xloc)
    if (x === null) return
    const yValue = resolvePreparedLabelPriceValue(
      prepared,
      context.timeIndex,
      input.bars,
      context.barIndexOffsetValue
    )
    const y = context.resolvePrice(yValue)
    if (y === null) return
    labels.push(buildRenderLabel(prepared, x, y + labelYlocVerticalOffsetPx(prepared)))
  })
  return labels
}

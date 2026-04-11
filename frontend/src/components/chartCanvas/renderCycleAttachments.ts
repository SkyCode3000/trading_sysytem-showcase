import type { ChartRenderRefs } from './renderCycleTypes'

export const clearRenderCycleFrameAttachments = ({
  primitivesRef,
  priceLinesRef,
}: ChartRenderRefs) => {
  primitivesRef.current.forEach(({ series, primitive }) => {
    series.detachPrimitive(primitive)
  })
  primitivesRef.current = []
  priceLinesRef.current.forEach(({ series, line }) => {
    series.removePriceLine(line)
  })
  priceLinesRef.current = []
}

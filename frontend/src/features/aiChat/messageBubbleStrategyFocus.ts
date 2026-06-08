import { buildStrategyXRayHighlightChartRange } from '../../lib/chartFocus'
import type { StrategyXRayHighlight, StrategyXRaySnapshot } from '../../lib/strategyXRay'
import { useAppStore } from '../../store/appStore'

export const focusStrategyXRayHighlight = (
  snapshot: StrategyXRaySnapshot,
  highlight: StrategyXRayHighlight,
) => {
  const {
    bars,
    result,
    setChartViewRange,
    setStrategyXRay,
  } = useAppStore.getState()
  const range = buildStrategyXRayHighlightChartRange(bars, result, highlight)
  setStrategyXRay(snapshot)
  if (range) setChartViewRange(range)
}

import type { SafeResult } from './safeResult'
import type { ChartStructure } from './structure'

export const getRenderPlotDefinitions = (
  safeResult: SafeResult,
  structure: ChartStructure
) => {
  const plotDefs = safeResult.plotDefinitions || []
  const plotValues = safeResult.plots || {}
  const plotColorsMap = safeResult.plotColors || {}
  if (structure.plotDefsSource !== plotDefs) {
    structure.plotDefMapCache = new Map(plotDefs.map((plot) => [plot.id, plot]))
    structure.plotIndexByIdCache = new Map(plotDefs.map((plot, index) => [plot.id, index]))
    structure.plotDefsSource = plotDefs
  }
  return {
    plotColorsMap,
    plotDefMap: structure.plotDefMapCache,
    plotDefs,
    plotIndexById: structure.plotIndexByIdCache,
    plotValues,
  }
}

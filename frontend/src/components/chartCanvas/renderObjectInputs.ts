import type { OhlcvBar } from '../../store/appStore'
import type { SafeResult } from './safeResult'
import type { PaneObjectsInput } from './objectsTypes'
import type { ChartStructure } from './structure'
import { getCachedPaneObjectInputs } from './renderObjectInputCache'
import { getObjectPaneSplit } from './renderObjectPaneSplit'

type BuildPaneObjectInputsInput = {
  structure: ChartStructure
  safeResult: SafeResult
  bars: OhlcvBar[]
  barIndexOffset?: number
  showIndicator: boolean
  overlayEnabled: boolean
  lineObjectsVisible: boolean
  showSignalLabels: boolean
  showBoxes: boolean
  showTables: boolean
}

type PaneObjectInputs = {
  mainInput: PaneObjectsInput
  indicatorInput: PaneObjectsInput
}

export const buildPaneObjectInputs = ({
  structure,
  safeResult,
  bars,
  barIndexOffset,
  showIndicator,
  overlayEnabled,
  lineObjectsVisible,
  showSignalLabels,
  showBoxes,
  showTables,
}: BuildPaneObjectInputsInput): PaneObjectInputs => {
  const allLines = lineObjectsVisible ? safeResult.lines ?? [] : []
  const allLabels = showSignalLabels && showIndicator ? safeResult.labels ?? [] : []
  const allBoxes = showBoxes && showIndicator ? safeResult.boxes ?? [] : []
  const allPolylines = lineObjectsVisible ? safeResult.polylines ?? [] : []
  const allLinefills = lineObjectsVisible ? safeResult.linefills ?? [] : []
  const allTables = showTables && showIndicator ? safeResult.tables ?? [] : []
  const objectPaneSplit = getObjectPaneSplit({
    allBoxes,
    allLabels,
    allLinefills,
    allLines,
    allPolylines,
    allTables,
    overlayEnabled,
    structure,
  })

  const mainBgcolors = showIndicator && overlayEnabled ? safeResult.bgcolors ?? [] : []
  const indicatorBgcolors = showIndicator && !overlayEnabled ? safeResult.bgcolors ?? [] : []
  return getCachedPaneObjectInputs({
    barIndexOffset,
    bars,
    indicatorBgcolors,
    mainBgcolors,
    paneSplit: objectPaneSplit,
    structure,
  })
}

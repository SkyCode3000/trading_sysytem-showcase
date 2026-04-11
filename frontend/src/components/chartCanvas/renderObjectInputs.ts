import type { OhlcvBar } from '../../store/appStore'
import type { SafeResult } from './safeResult'
import { splitByOverlay, splitLinesByPane } from './panes'
import type { PaneObjectsInput } from './objectsTypes'
import type { ChartStructure } from './structure'
import type { LineFillObject } from '../../lib/api'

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
  const splitCache = structure.objectPaneSplitCache
  const objectPaneSplit =
    splitCache &&
    splitCache.overlayEnabled === overlayEnabled &&
    splitCache.lines === allLines &&
    splitCache.labels === allLabels &&
    splitCache.boxes === allBoxes &&
    splitCache.polylines === allPolylines &&
    splitCache.tables === allTables &&
    splitCache.linefills === allLinefills
      ? splitCache
      : (() => {
          const { main: mainLines, indicator: indicatorLines, linePane } = splitLinesByPane(
            allLines,
            overlayEnabled
          )
          const { main: mainLabels, indicator: indicatorLabels } = splitByOverlay(
            allLabels,
            overlayEnabled
          )
          const { main: mainBoxes, indicator: indicatorBoxes } = splitByOverlay(
            allBoxes,
            overlayEnabled
          )
          const { main: mainPolylines, indicator: indicatorPolylines } = splitByOverlay(
            allPolylines,
            overlayEnabled
          )
          const { main: mainTables, indicator: indicatorTables } = splitByOverlay(
            allTables,
            overlayEnabled
          )
          const mainLinefills: LineFillObject[] = []
          const indicatorLinefills: LineFillObject[] = []
          allLinefills.forEach((fill) => {
            const pane1 = linePane.get(fill.line1)
            const pane2 = linePane.get(fill.line2)
            if (!pane1 || pane1 !== pane2) return
            if (pane1 === 'main') mainLinefills.push(fill)
            else indicatorLinefills.push(fill)
          })
          const next = {
            overlayEnabled,
            lines: allLines,
            labels: allLabels,
            boxes: allBoxes,
            polylines: allPolylines,
            tables: allTables,
            linefills: allLinefills,
            mainLines,
            indicatorLines,
            linePane,
            mainLabels,
            indicatorLabels,
            mainBoxes,
            indicatorBoxes,
            mainPolylines,
            indicatorPolylines,
            mainTables,
            indicatorTables,
            mainLinefills,
            indicatorLinefills,
          }
          structure.objectPaneSplitCache = next
          return next
        })()

  const {
    mainLines,
    indicatorLines,
    mainLabels,
    indicatorLabels,
    mainBoxes,
    indicatorBoxes,
    mainPolylines,
    indicatorPolylines,
    mainTables,
    indicatorTables,
    mainLinefills,
    indicatorLinefills,
  } = objectPaneSplit

  const mainBgcolors = showIndicator && overlayEnabled ? safeResult.bgcolors ?? [] : []
  const indicatorBgcolors = showIndicator && !overlayEnabled ? safeResult.bgcolors ?? [] : []
  const inputCache = structure.objectInputCache
  const objectInputs =
    inputCache &&
    inputCache.bars === bars &&
    inputCache.barIndexOffset === barIndexOffset &&
    inputCache.mainBgcolors === mainBgcolors &&
    inputCache.indicatorBgcolors === indicatorBgcolors &&
    inputCache.mainLines === mainLines &&
    inputCache.indicatorLines === indicatorLines &&
    inputCache.mainLabels === mainLabels &&
    inputCache.indicatorLabels === indicatorLabels &&
    inputCache.mainBoxes === mainBoxes &&
    inputCache.indicatorBoxes === indicatorBoxes &&
    inputCache.mainPolylines === mainPolylines &&
    inputCache.indicatorPolylines === indicatorPolylines &&
    inputCache.mainLinefills === mainLinefills &&
    inputCache.indicatorLinefills === indicatorLinefills &&
    inputCache.mainTables === mainTables &&
    inputCache.indicatorTables === indicatorTables
      ? inputCache
      : (() => {
          const next = {
            bars,
            barIndexOffset,
            mainBgcolors,
            indicatorBgcolors,
            mainLines,
            indicatorLines,
            mainLabels,
            indicatorLabels,
            mainBoxes,
            indicatorBoxes,
            mainPolylines,
            indicatorPolylines,
            mainLinefills,
            indicatorLinefills,
            mainTables,
            indicatorTables,
            mainInput: {
              bars,
              barIndexOffset,
              bgcolors: mainBgcolors,
              lines: mainLines,
              labels: mainLabels,
              boxes: mainBoxes,
              polylines: mainPolylines,
              linefills: mainLinefills,
              tables: mainTables,
            } as PaneObjectsInput,
            indicatorInput: {
              bars,
              barIndexOffset,
              bgcolors: indicatorBgcolors,
              lines: indicatorLines,
              labels: indicatorLabels,
              boxes: indicatorBoxes,
              polylines: indicatorPolylines,
              linefills: indicatorLinefills,
              tables: indicatorTables,
            } as PaneObjectsInput,
          }
          structure.objectInputCache = next
          return next
        })()

  return {
    mainInput: objectInputs.mainInput,
    indicatorInput: objectInputs.indicatorInput,
  }
}

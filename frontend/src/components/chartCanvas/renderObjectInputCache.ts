import type { OhlcvBar } from '../../store/appStore'
import type { ChartStructure } from './structure'
import type { PaneObjectsInput } from './objectsTypes'
import type { ObjectPaneSplit } from './renderObjectPaneSplit'

type PaneObjectInputs = {
  mainInput: PaneObjectsInput
  indicatorInput: PaneObjectsInput
}

type GetPaneObjectInputsInput = {
  barIndexOffset?: number
  bars: OhlcvBar[]
  indicatorBgcolors: PaneObjectsInput['bgcolors']
  mainBgcolors: PaneObjectsInput['bgcolors']
  paneSplit: ObjectPaneSplit
  structure: ChartStructure
}

export const getCachedPaneObjectInputs = ({
  barIndexOffset,
  bars,
  indicatorBgcolors,
  mainBgcolors,
  paneSplit,
  structure,
}: GetPaneObjectInputsInput): PaneObjectInputs => {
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
  } = paneSplit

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

import type {
  BoxObject,
  LabelObject,
  LineFillObject,
  LineObject,
  PolylineObject,
  TableObject,
} from '../../lib/api'
import { splitByOverlay, splitLinesByPane } from './panes'
import type { ChartStructure } from './structure'

export type ObjectPaneSplit = NonNullable<ChartStructure['objectPaneSplitCache']>

type GetObjectPaneSplitInput = {
  allBoxes: BoxObject[]
  allLabels: LabelObject[]
  allLinefills: LineFillObject[]
  allLines: LineObject[]
  allPolylines: PolylineObject[]
  allTables: TableObject[]
  overlayEnabled: boolean
  structure: ChartStructure
}

export const getObjectPaneSplit = ({
  allBoxes,
  allLabels,
  allLinefills,
  allLines,
  allPolylines,
  allTables,
  overlayEnabled,
  structure,
}: GetObjectPaneSplitInput): ObjectPaneSplit => {
  const splitCache = structure.objectPaneSplitCache
  if (
    splitCache &&
    splitCache.overlayEnabled === overlayEnabled &&
    splitCache.lines === allLines &&
    splitCache.labels === allLabels &&
    splitCache.boxes === allBoxes &&
    splitCache.polylines === allPolylines &&
    splitCache.tables === allTables &&
    splitCache.linefills === allLinefills
  ) {
    return splitCache
  }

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
}

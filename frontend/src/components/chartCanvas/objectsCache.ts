import { computeTableLayout } from './objectTableLayout'
import {
  preparePaneBgcolors,
  preparePaneBoxes,
  preparePaneLabels,
  preparePaneLineFills,
  preparePaneLines,
  preparePanePolylines,
  type MeasureObjectText,
} from './objectsPrepare'
import type {
  PaneObjectsInput,
  PreparedBox,
  PreparedLabel,
  PreparedLine,
  PreparedLineFill,
  PreparedPolyline,
  RenderTable,
} from './objectsTypes'
import { toTimestamp } from './helpers'

export class PaneObjectsCache {
  private cachedTimeIndexBars: PaneObjectsInput['bars'] | null = null
  private cachedTimeIndex = new Map<number, number>()
  private cachedBarTimesSource: PaneObjectsInput['bars'] | null = null
  private cachedBarTimestamps: number[] = []
  private cachedTimeTimestamps = new Map<number, number>()
  private cachedBgcolorsSource: (number | null)[] | null = null
  private cachedPreparedBgcolors: (string | null)[] = []
  private cachedTablesSource: PaneObjectsInput['tables'] | null = null
  private cachedTables: RenderTable[] = []
  private cachedPreparedLinesSource: PaneObjectsInput['lines'] | null = null
  private cachedPreparedLines: PreparedLine[] = []
  private cachedPreparedLabelsSource: PaneObjectsInput['labels'] | null = null
  private cachedPreparedLabels: PreparedLabel[] = []
  private cachedPreparedBoxesSource: PaneObjectsInput['boxes'] | null = null
  private cachedPreparedBoxes: PreparedBox[] = []
  private cachedPreparedPolylinesSource: PaneObjectsInput['polylines'] | null = null
  private cachedPreparedPolylines: PreparedPolyline[] = []
  private cachedPreparedLinefillsSource: PaneObjectsInput['linefills'] | null = null
  private cachedPreparedLinefills: PreparedLineFill[] = []

  syncBars(bars: PaneObjectsInput['bars']) {
    if (this.cachedTimeIndexBars !== bars) {
      const nextTimeIndex = new Map<number, number>()
      bars.forEach((bar, index) => {
        nextTimeIndex.set(bar.time, index)
      })
      this.cachedTimeIndex = nextTimeIndex
      this.cachedTimeIndexBars = bars
    }

    if (this.cachedBarTimesSource !== bars) {
      this.cachedBarTimestamps = bars.map((bar) => toTimestamp(bar.time))
      this.cachedTimeTimestamps = new Map(
        bars.map((bar, index) => [bar.time, this.cachedBarTimestamps[index]])
      )
      this.cachedBarTimesSource = bars
    }

    return {
      timeIndex: this.cachedTimeIndex,
      barTimestamps: this.cachedBarTimestamps,
      timeTimestamps: this.cachedTimeTimestamps,
    }
  }

  getPreparedBgcolors(bgcolors: PaneObjectsInput['bgcolors']) {
    if (this.cachedBgcolorsSource !== bgcolors) {
      this.cachedPreparedBgcolors = preparePaneBgcolors(bgcolors)
      this.cachedBgcolorsSource = bgcolors
    }
    return this.cachedPreparedBgcolors
  }

  getPreparedLines(lines: PaneObjectsInput['lines']) {
    if (this.cachedPreparedLinesSource !== lines) {
      this.cachedPreparedLines = preparePaneLines(lines)
      this.cachedPreparedLinesSource = lines
    }
    return this.cachedPreparedLines
  }

  getPreparedLabels(labels: PaneObjectsInput['labels'], measureText: MeasureObjectText) {
    if (this.cachedPreparedLabelsSource !== labels) {
      this.cachedPreparedLabels = preparePaneLabels(labels, measureText)
      this.cachedPreparedLabelsSource = labels
    }
    return this.cachedPreparedLabels
  }

  getPreparedBoxes(boxes: PaneObjectsInput['boxes']) {
    if (this.cachedPreparedBoxesSource !== boxes) {
      this.cachedPreparedBoxes = preparePaneBoxes(boxes)
      this.cachedPreparedBoxesSource = boxes
    }
    return this.cachedPreparedBoxes
  }

  getPreparedPolylines(polylines: PaneObjectsInput['polylines']) {
    if (this.cachedPreparedPolylinesSource !== polylines) {
      this.cachedPreparedPolylines = preparePanePolylines(polylines)
      this.cachedPreparedPolylinesSource = polylines
    }
    return this.cachedPreparedPolylines
  }

  getPreparedLineFills(linefills: PaneObjectsInput['linefills']) {
    if (this.cachedPreparedLinefillsSource !== linefills) {
      this.cachedPreparedLinefills = preparePaneLineFills(linefills)
      this.cachedPreparedLinefillsSource = linefills
    }
    return this.cachedPreparedLinefills
  }

  getTables(tables: PaneObjectsInput['tables']) {
    if (this.cachedTablesSource !== tables) {
      this.cachedTables = tables.map((table) => computeTableLayout(table))
      this.cachedTablesSource = tables
    }
    return this.cachedTables
  }
}

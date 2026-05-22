import { TV_THEME, TV_THEME_FONT } from '../../chart/theme'
import type { TableObject } from '../../lib/api'
import {
  colorFromRgba,
  sizeToPx,
  textAlignFromCode,
  textFontFamily,
  textFormatStyle,
  textValignFromCode,
} from './helpers'
import { renderObjectTableBitmap } from './objectTableBitmap'
import type { RenderTable, RenderTableCell } from './objectsTypes'
export const computeTableLayout = (table: TableObject): RenderTable => {
  const columns = Math.max(table.columns, 0)
  const rows = Math.max(table.rows, 0)
  const defaultWidth = 80
  const defaultHeight = 22
  const colWidths = new Array(columns).fill(defaultWidth)
  const rowHeights = new Array(rows).fill(defaultHeight)
  const cells: RenderTableCell[] = []

  const parseKey = (key: string) => {
    const parts = key.split(':')
    if (parts.length !== 2) return null
    const col = Number(parts[0])
    const row = Number(parts[1])
    if (!Number.isFinite(col) || !Number.isFinite(row)) return null
    return { col, row }
  }

  const colOffsets = new Array(columns).fill(0)
  const rowOffsets = new Array(rows).fill(0)
  for (let col = 1; col < columns; col += 1) {
    colOffsets[col] = colOffsets[col - 1] + (colWidths[col - 1] || 0)
  }
  for (let row = 1; row < rows; row += 1) {
    rowOffsets[row] = rowOffsets[row - 1] + (rowHeights[row - 1] || 0)
  }

  Object.entries(table.cells || {}).forEach(([key, cell]) => {
    const coords = parseKey(key)
    if (!coords) return
    const { col, row } = coords
    if (col < 0 || row < 0 || col >= columns || row >= rows) return
    const width = cell.width > 0 ? cell.width : defaultWidth
    const height = cell.height > 0 ? cell.height : defaultHeight
    colWidths[col] = Math.max(colWidths[col], width)
    rowHeights[row] = Math.max(rowHeights[row], height)
  })

  Object.entries(table.cells || {}).forEach(([key, cell]) => {
    const coords = parseKey(key)
    if (!coords) return
    const { col, row } = coords
    if (col < 0 || row < 0 || col >= columns || row >= rows) return
    if (
      cell.is_merged &&
      (cell.merge_start_col !== col || cell.merge_start_row !== row) &&
      cell.merge_start_col >= 0 &&
      cell.merge_start_row >= 0
    ) {
      return
    }

    const colSpan =
      cell.is_merged && cell.merge_end_col >= cell.merge_start_col
        ? cell.merge_end_col - cell.merge_start_col + 1
        : 1
    const rowSpan =
      cell.is_merged && cell.merge_end_row >= cell.merge_start_row
        ? cell.merge_end_row - cell.merge_start_row + 1
        : 1

    const textSize = sizeToPx(cell.text_size)
    const fontStyle = textFormatStyle(cell.text_formatting)
    const font = `${fontStyle} ${textSize}px ${textFontFamily(cell.text_font_family, TV_THEME_FONT)}`
    let cellWidth = 0
    let cellHeight = 0
    for (let c = 0; c < colSpan; c += 1) {
      cellWidth += colWidths[col + c] || 0
    }
    for (let r = 0; r < rowSpan; r += 1) {
      cellHeight += rowHeights[row + r] || 0
    }
    cells.push({
      col,
      row,
      colSpan,
      rowSpan,
      x: colOffsets[col] || 0,
      y: rowOffsets[row] || 0,
      width: cellWidth,
      height: cellHeight,
      text: cell.text ?? '',
      textColor: colorFromRgba(cell.text_color) ?? TV_THEME.textStrong,
      font,
      align: textAlignFromCode(cell.text_halign),
      baseline: textValignFromCode(cell.text_valign),
      bgColor: colorFromRgba(cell.bgcolor),
    })
  })

  const hasCells = cells.length > 0
  const totalWidth = hasCells ? colWidths.reduce((sum, value) => sum + value, 0) : 0
  const totalHeight = hasCells ? rowHeights.reduce((sum, value) => sum + value, 0) : 0

  return {
    position: table.position,
    columns,
    rows,
    bgcolor: colorFromRgba(table.bgcolor),
    frameColor: colorFromRgba(table.frame_color),
    frameWidth: Math.max(table.frame_width ?? 0, 0),
    borderColor: colorFromRgba(table.border_color),
    borderWidth: Math.max(table.border_width ?? 0, 0),
    colWidths,
    rowHeights,
    totalWidth,
    totalHeight,
    cells,
    bitmap: hasCells
      ? renderObjectTableBitmap({
          cells,
          colWidths,
          columns,
          height: Math.max(1, Math.ceil(totalHeight)),
          rowHeights,
          rows,
          table,
          width: Math.max(1, Math.ceil(totalWidth)),
        })
      : undefined,
  }
}

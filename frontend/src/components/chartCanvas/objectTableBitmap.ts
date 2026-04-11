import type { TableObject } from '../../lib/api'
import { colorFromRgba } from './helpers'
import type { RenderTableCell } from './objectsTypes'

type RenderObjectTableBitmapOptions = {
  cells: RenderTableCell[]
  colWidths: number[]
  columns: number
  height: number
  rowHeights: number[]
  rows: number
  table: TableObject
  width: number
}

export const renderObjectTableBitmap = ({
  cells,
  colWidths,
  columns,
  height,
  rowHeights,
  rows,
  table,
  width,
}: RenderObjectTableBitmapOptions) => {
  const canvas =
    typeof OffscreenCanvas !== 'undefined'
      ? new OffscreenCanvas(width, height)
      : typeof document !== 'undefined'
        ? Object.assign(document.createElement('canvas'), { width, height })
        : null
  const ctx = canvas?.getContext('2d') as
    | CanvasRenderingContext2D
    | OffscreenCanvasRenderingContext2D
    | null
  if (!canvas || !ctx) return undefined

  if (table.bgcolor !== null && table.bgcolor !== undefined) {
    const fill = colorFromRgba(table.bgcolor)
    if (fill) {
      ctx.fillStyle = fill
      ctx.fillRect(0, 0, width, height)
    }
  }

  if (table.frame_color !== null && table.frame_color !== undefined && (table.frame_width ?? 0) > 0) {
    const stroke = colorFromRgba(table.frame_color)
    if (stroke) {
      ctx.strokeStyle = stroke
      ctx.lineWidth = Math.max(table.frame_width ?? 0, 0)
      ctx.strokeRect(0, 0, width, height)
    }
  }

  if (table.border_color !== null && table.border_color !== undefined && (table.border_width ?? 0) > 0) {
    const stroke = colorFromRgba(table.border_color)
    if (stroke) {
      ctx.strokeStyle = stroke
      ctx.lineWidth = Math.max(table.border_width ?? 0, 0)
      let yCursor = 0
      for (let row = 0; row < rows; row += 1) {
        let xCursor = 0
        for (let col = 0; col < columns; col += 1) {
          const cellWidth = colWidths[col] || 0
          const cellHeight = rowHeights[row] || 0
          ctx.strokeRect(xCursor, yCursor, cellWidth, cellHeight)
          xCursor += cellWidth
        }
        yCursor += rowHeights[row] || 0
      }
    }
  }

  for (const cell of cells) {
    if (cell.bgColor) {
      ctx.fillStyle = cell.bgColor
      ctx.fillRect(cell.x, cell.y, cell.width, cell.height)
    }
    if (cell.text) {
      ctx.fillStyle = cell.textColor
      ctx.font = cell.font
      ctx.textAlign = cell.align
      ctx.textBaseline = cell.baseline
      const padding = 6
      const textX =
        cell.align === 'left'
          ? cell.x + padding
          : cell.align === 'right'
            ? cell.x + cell.width - padding
            : cell.x + cell.width / 2
      const textY =
        cell.baseline === 'top'
          ? cell.y + padding
          : cell.baseline === 'bottom'
            ? cell.y + cell.height - padding
            : cell.y + cell.height / 2
      ctx.fillText(cell.text, textX, textY)
    }
  }

  return canvas
}

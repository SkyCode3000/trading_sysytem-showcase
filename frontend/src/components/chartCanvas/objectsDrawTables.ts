import type { RenderData, RenderTable } from './objectsTypes'

const resolveTableOrigin = (
  table: RenderTable,
  mediaSize: { width: number; height: number }
) => {
  const margin = 12
  let originX = margin
  let originY = margin
  switch (table.position) {
    case 1:
      originX = (mediaSize.width - table.totalWidth) / 2
      break
    case 2:
      originX = mediaSize.width - table.totalWidth - margin
      break
    case 3:
      originY = (mediaSize.height - table.totalHeight) / 2
      break
    case 4:
      originX = (mediaSize.width - table.totalWidth) / 2
      originY = (mediaSize.height - table.totalHeight) / 2
      break
    case 5:
      originX = mediaSize.width - table.totalWidth - margin
      originY = (mediaSize.height - table.totalHeight) / 2
      break
    case 6:
      originY = mediaSize.height - table.totalHeight - margin
      break
    case 7:
      originX = (mediaSize.width - table.totalWidth) / 2
      originY = mediaSize.height - table.totalHeight - margin
      break
    case 8:
      originX = mediaSize.width - table.totalWidth - margin
      originY = mediaSize.height - table.totalHeight - margin
      break
    default:
      break
  }
  return { originX, originY }
}

export const drawObjectTables = (
  ctx: CanvasRenderingContext2D,
  data: RenderData,
  mediaSize: { width: number; height: number }
) => {
  for (const table of data.tables) {
    if (table.totalWidth <= 0 || table.totalHeight <= 0) continue
    const { originX, originY } = resolveTableOrigin(table, mediaSize)

    if (table.bitmap) {
      ctx.drawImage(table.bitmap as CanvasImageSource, originX, originY)
      continue
    }

    if (table.bgcolor) {
      ctx.fillStyle = table.bgcolor
      ctx.fillRect(originX, originY, table.totalWidth, table.totalHeight)
    }

    if (table.frameColor && table.frameWidth > 0) {
      ctx.strokeStyle = table.frameColor
      ctx.lineWidth = table.frameWidth
      ctx.strokeRect(originX, originY, table.totalWidth, table.totalHeight)
    }

    let yCursor = originY
    for (let row = 0; row < table.rows; row += 1) {
      let xCursor = originX
      for (let col = 0; col < table.columns; col += 1) {
        const cellWidth = table.colWidths[col] || 0
        const cellHeight = table.rowHeights[row] || 0
        if (table.borderColor && table.borderWidth > 0) {
          ctx.strokeStyle = table.borderColor
          ctx.lineWidth = table.borderWidth
          ctx.strokeRect(xCursor, yCursor, cellWidth, cellHeight)
        }
        xCursor += cellWidth
      }
      yCursor += table.rowHeights[row] || 0
    }

    for (const cell of table.cells) {
      const cellX = originX + cell.x
      const cellY = originY + cell.y
      const cellWidth = cell.width
      const cellHeight = cell.height
      if (cell.bgColor) {
        ctx.fillStyle = cell.bgColor
        ctx.fillRect(cellX, cellY, cellWidth, cellHeight)
      }
      if (cell.text) {
        ctx.fillStyle = cell.textColor
        ctx.font = cell.font
        ctx.textAlign = cell.align
        ctx.textBaseline = cell.baseline
        const padding = 6
        const textX =
          cell.align === 'left'
            ? cellX + padding
            : cell.align === 'right'
              ? cellX + cellWidth - padding
              : cellX + cellWidth / 2
        const textY =
          cell.baseline === 'top'
            ? cellY + padding
            : cell.baseline === 'bottom'
              ? cellY + cellHeight - padding
              : cellY + cellHeight / 2
        ctx.fillText(cell.text, textX, textY)
      }
    }
  }
}

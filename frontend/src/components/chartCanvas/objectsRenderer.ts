import type { DrawingUtils, IPrimitivePaneRenderer } from 'lightweight-charts'
import { recordChartPerf } from './perf'
import type { CanvasRenderingTarget2D } from './rendering'
import type { RenderData } from './objectsTypes'
import {
  drawObjectBoxes,
  drawObjectLabels,
  drawObjectLineFills,
  drawObjectLines,
  drawObjectPolylines,
} from './objectsDrawShapes'
import { drawObjectTables } from './objectsDrawTables'

export class PaneObjectsRenderer implements IPrimitivePaneRenderer {
  constructor(private readonly getData: () => RenderData | null) {}

  drawBackground(target: CanvasRenderingTarget2D): void {
    const drawStart =
      typeof performance !== 'undefined' && typeof performance.now === 'function'
        ? performance.now()
        : 0
    const data = this.getData()
    if (!data || data.bgRects.length === 0) return

    target.useMediaCoordinateSpace(({ context, mediaSize }) => {
      const ctx = context
      ctx.save()
      for (const rect of data.bgRects) {
        ctx.fillStyle = rect.color
        ctx.fillRect(rect.x - rect.width / 2, 0, rect.width, mediaSize.height)
      }
      ctx.restore()
    })
    if (drawStart > 0) {
      recordChartPerf('objects_draw_background_ms', performance.now() - drawStart)
    }
  }

  draw(target: CanvasRenderingTarget2D, utils?: DrawingUtils): void {
    const drawStart =
      typeof performance !== 'undefined' && typeof performance.now === 'function'
        ? performance.now()
        : 0
    const data = this.getData()
    if (!data) return

    target.useMediaCoordinateSpace(({ context, mediaSize }) => {
      const ctx = context
      ctx.save()
      drawObjectLineFills(ctx, data)
      drawObjectBoxes(ctx, data, utils)
      drawObjectPolylines(ctx, data, utils)
      drawObjectLines(ctx, data, utils)
      drawObjectLabels(ctx, data)
      drawObjectTables(ctx, data, mediaSize)

      ctx.restore()
    })
    if (drawStart > 0) {
      recordChartPerf('objects_draw_ms', performance.now() - drawStart)
    }
  }
}

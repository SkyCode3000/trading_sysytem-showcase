import {
  type DrawingUtils,
  type IChartApi,
  type IPrimitivePaneRenderer,
  type IPrimitivePaneView,
  type ISeriesPrimitiveBase,
  type SeriesAttachedParameter,
  type Time,
} from 'lightweight-charts'
import type { CanvasRenderingTarget2D } from './rendering'
import type { AnySeriesApi } from './seriesTypes'
import type { BotChartOrderLevel } from './types'

type RenderLevel = BotChartOrderLevel & {
  color: string
  priceText: string
  y: number
}

type BotOrderLevelsData = {
  levels: RenderLevel[]
}

const ROLE_COLORS: Record<BotChartOrderLevel['role'], string> = {
  entry: '#60A5FA',
  limit: '#60A5FA',
  stop: '#F59E0B',
  stop_loss: '#FB7185',
  take_profit: '#34D399',
  target: '#34D399',
}

const MODIFY_COLORS = {
  pending: '#F59E0B',
  accepted: '#34D399',
  rejected: '#FB7185',
} as const

const withAlpha = (hex: string, alpha: number) => {
  const normalized = hex.replace('#', '')
  if (normalized.length !== 6) return hex
  const r = Number.parseInt(normalized.slice(0, 2), 16)
  const g = Number.parseInt(normalized.slice(2, 4), 16)
  const b = Number.parseInt(normalized.slice(4, 6), 16)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), max)

const labelText = (level: BotChartOrderLevel) => {
  const type = level.orderType.toUpperCase()
  const state = level.modifyState ? ` ${level.modifyState.toUpperCase()}` : ''
  return `${level.label} ${type}${state}`
}

class BotOrderLevelsRenderer implements IPrimitivePaneRenderer {
  private data: BotOrderLevelsData | null = null

  update(data: BotOrderLevelsData | null) {
    this.data = data
  }

  draw(target: CanvasRenderingTarget2D, _utils?: DrawingUtils): void {
    const data = this.data
    if (!data || data.levels.length === 0) return

    target.useMediaCoordinateSpace(({ context, mediaSize }) => {
      const ctx = context
      ctx.save()
      ctx.font = '700 10px system-ui, -apple-system, BlinkMacSystemFont, sans-serif'
      ctx.textBaseline = 'middle'

      const occupied: number[] = []
      for (const level of data.levels) {
        const y = Math.round(level.y) + 0.5
        ctx.save()
        ctx.strokeStyle = withAlpha(level.color, level.modifyState === 'rejected' ? 0.9 : 0.66)
        ctx.lineWidth = level.modifyState === 'pending' ? 2 : 1
        ctx.setLineDash(level.modifyState === 'accepted' ? [] : [6, 5])
        ctx.beginPath()
        ctx.moveTo(0, y)
        ctx.lineTo(mediaSize.width, y)
        ctx.stroke()
        ctx.restore()

        const mainText = labelText(level)
        const priceText = level.priceText
        const mainWidth = Math.ceil(ctx.measureText(mainText).width) + 18
        const priceWidth = Math.ceil(ctx.measureText(priceText).width) + 16
        const height = 22
        const width = Math.min(mainWidth + priceWidth + 4, Math.max(96, mediaSize.width - 12))
        const x = Math.max(6, mediaSize.width - width - 8)
        let labelY = clamp(y - height / 2, 6, Math.max(6, mediaSize.height - height - 6))
        for (const used of occupied) {
          if (Math.abs(labelY - used) < height + 4) {
            labelY = clamp(used + height + 4, 6, Math.max(6, mediaSize.height - height - 6))
          }
        }
        occupied.push(labelY)

        const radius = 3
        ctx.fillStyle = withAlpha(level.color, 0.92)
        ctx.beginPath()
        ctx.roundRect(x, labelY, width, height, radius)
        ctx.fill()
        ctx.fillStyle = 'rgba(2, 6, 23, 0.22)'
        ctx.fillRect(x + width - priceWidth, labelY, priceWidth, height)
        ctx.strokeStyle = withAlpha(level.color, 0.95)
        ctx.lineWidth = 1
        ctx.strokeRect(x + 0.5, labelY + 0.5, width - 1, height - 1)

        ctx.fillStyle = '#F8FAFC'
        ctx.fillText(mainText, x + 9, labelY + height / 2)
        ctx.textAlign = 'right'
        ctx.fillText(priceText, x + width - 8, labelY + height / 2)
        ctx.textAlign = 'left'

        ctx.fillStyle = 'rgba(248, 250, 252, 0.85)'
        const handleX = x + width - priceWidth - 9
        for (let index = 0; index < 3; index += 1) {
          ctx.fillRect(handleX + index * 3, labelY + 9, 1.5, 1.5)
          ctx.fillRect(handleX + index * 3, labelY + 13, 1.5, 1.5)
        }
      }

      ctx.restore()
    })
  }

  drawBackground(_target: CanvasRenderingTarget2D, _utils?: DrawingUtils): void {}
}

class BotOrderLevelsView implements IPrimitivePaneView {
  constructor(private readonly rendererInstance: BotOrderLevelsRenderer) {}

  renderer(): IPrimitivePaneRenderer | null {
    return this.rendererInstance
  }
}

export class BotOrderLevelsPrimitive implements ISeriesPrimitiveBase<SeriesAttachedParameter<Time>> {
  private chart: IChartApi | null = null
  private series: AnySeriesApi | null = null
  private requestUpdate?: () => void
  private levels: BotChartOrderLevel[] = []
  private previewPrices = new Map<string, number>()
  private formatPrice: ((price: number) => string) | null = null
  private readonly renderer = new BotOrderLevelsRenderer()
  private readonly view = new BotOrderLevelsView(this.renderer)

  attached(param: SeriesAttachedParameter<Time>): void {
    this.chart = param.chart as IChartApi
    this.series = param.series as AnySeriesApi
    this.requestUpdate = param.requestUpdate
    this.recalculate()
  }

  detached(): void {
    this.chart = null
    this.series = null
    this.requestUpdate = undefined
  }

  updateAllViews(): void {
    this.recalculate()
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return [this.view]
  }

  setLevels(levels: BotChartOrderLevel[], formatPrice?: ((price: number) => string) | null): void {
    this.levels = levels
    this.formatPrice = formatPrice ?? null
    this.previewPrices.clear()
    this.recalculate()
    this.requestUpdate?.()
  }

  setPreviewPrice(levelId: string, price: number): void {
    if (!Number.isFinite(price) || price <= 0) return
    this.previewPrices.set(levelId, price)
    this.recalculate()
    this.requestUpdate?.()
  }

  clearPreview(levelId?: string): void {
    if (levelId) {
      this.previewPrices.delete(levelId)
    } else {
      this.previewPrices.clear()
    }
    this.recalculate()
    this.requestUpdate?.()
  }

  private recalculate(): void {
    if (!this.chart || !this.series || this.levels.length === 0) {
      this.renderer.update(null)
      return
    }
    const levels: RenderLevel[] = []
    for (const level of this.levels) {
      const price = this.previewPrices.get(level.id) ?? level.price
      if (!Number.isFinite(price) || price <= 0) continue
      const coord = this.series.priceToCoordinate(price)
      if (coord === null) continue
      const color = level.modifyState ? MODIFY_COLORS[level.modifyState] : ROLE_COLORS[level.role]
      levels.push({
        ...level,
        color,
        price,
        priceText: this.formatPrice?.(price) ?? price.toString(),
        y: Number(coord),
      })
    }
    this.renderer.update({ levels })
  }
}

export const botOrderLevelColor = (level: BotChartOrderLevel) =>
  level.modifyState ? MODIFY_COLORS[level.modifyState] : ROLE_COLORS[level.role]

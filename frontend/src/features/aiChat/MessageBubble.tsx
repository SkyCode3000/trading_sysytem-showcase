import { Bot, LineChart, ShieldAlert, Table2 } from 'lucide-react'
import { memo, useState } from 'react'
import { createPortal } from 'react-dom'
import type { AiResponseEnvelope, SandboxTableData } from '../../lib/apiTypes'
import { buildStrategyXRayHighlightChartRange } from '../../lib/chartFocus'
import type { StrategyXRayHighlight, StrategyXRaySnapshot } from '../../lib/strategyXRay'
import { useAppStore } from '../../store/appStore'
import { AiDemoCockpitCard } from './AiDemoCockpitCard'
import { AiStrategyXRayCard } from './AiStrategyXRayCard'
import type { AiDemoCockpitSnapshot } from './aiDemoCockpitModel'
import {
  parseAiMarkdown,
  stripAttachmentMarkdownReferences,
  stripInternalAiMessageWrappers,
  stripMarkdownTables,
} from './aiMarkdown'
import { isLikelyBlankRaster } from './chatImageArtifacts'
import { MonacoCodeBlock } from './MonacoCodeBlock'
import type { LocalMessage, Plan, PlanStep } from './types'

type SandboxImageState = 'checking' | 'visible' | 'hidden'

const isRenderedImageBlank = (image: HTMLImageElement) => {
  const width = image.naturalWidth
  const height = image.naturalHeight
  if (width <= 0 || height <= 0) return true

  const sampleSize = 48
  const scale = Math.min(sampleSize / width, sampleSize / height, 1)
  const sampleWidth = Math.max(1, Math.round(width * scale))
  const sampleHeight = Math.max(1, Math.round(height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = sampleWidth
  canvas.height = sampleHeight
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) return false

  try {
    context.drawImage(image, 0, 0, sampleWidth, sampleHeight)
    return isLikelyBlankRaster(
      context.getImageData(0, 0, sampleWidth, sampleHeight).data,
      sampleWidth,
      sampleHeight,
    )
  } catch {
    return false
  }
}

function SandboxImage({
  b64,
  index,
  onOpen,
}: {
  b64: string
  index: number
  onOpen: (image: string) => void
}) {
  const [state, setState] = useState<SandboxImageState>('checking')

  return (
    <img
      src={`data:image/png;base64,${b64}`}
      alt={`Chart ${index + 1}`}
      className={`w-full cursor-zoom-in rounded-lg border border-border/40 transition-opacity hover:opacity-90 ${state === 'visible' ? '' : 'hidden'}`}
      onClick={() => onOpen(b64)}
      onError={() => setState('hidden')}
      onLoad={(event) => {
        setState(isRenderedImageBlank(event.currentTarget) ? 'hidden' : 'visible')
      }}
    />
  )
}

function SandboxImages({ images }: { images: string[] }) {
  const [lightbox, setLightbox] = useState<string | null>(null)
  return (
    <>
      <div className="mt-2 space-y-2">
        {images.map((b64, index) => (
          <SandboxImage
            key={`${index}-${b64.slice(0, 24)}`}
            b64={b64}
            index={index}
            onOpen={setLightbox}
          />
        ))}
      </div>
      {lightbox && createPortal(
        <div
          className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/85 backdrop-blur-sm"
          onClick={() => setLightbox(null)}
        >
          <div className="relative" onClick={(event) => event.stopPropagation()}>
            <img
              src={`data:image/png;base64,${lightbox}`}
              alt="Chart fullscreen"
              className="max-h-[90vh] max-w-[90vw] rounded-xl border border-border/30 shadow-2xl"
            />
            <button
              onClick={() => setLightbox(null)}
              className="absolute -right-3 -top-3 flex h-7 w-7 items-center justify-center rounded-full bg-background/90 border border-border/50 text-foreground/70 hover:text-foreground shadow-lg"
            >
              x
            </button>
          </div>
        </div>,
        document.body,
      )}
    </>
  )
}

function SandboxTables({ tables }: { tables: SandboxTableData[] }) {
  const symbolPattern = /^[A-Z0-9]{2,20}(?:USDT|USDC|USD|BTC|ETH)$/i
  const isNumberish = (value: unknown) =>
    typeof value === 'number' ||
    (typeof value === 'string' && /^[-+]?\d[\d,.]*(?:e[-+]?\d+)?%?$/i.test(value.trim()))
  const openSymbol = (symbol: string) => {
    useAppStore.getState().setSymbol(symbol.trim().toUpperCase())
  }

  return (
    <div className="mt-2 space-y-3">
      {tables.map((table, tableIndex) => (
        <div key={tableIndex} className="overflow-hidden rounded-lg border border-border/50 bg-[hsl(var(--surface-strong)/0.34)] shadow-[inset_0_1px_0_hsl(0_0%_100%/0.03)]">
          {table.title && (
            <div className="border-b border-border/40 bg-[hsl(var(--surface-soft)/0.42)] px-3 py-2 text-[11px] font-semibold text-foreground/82">
              {table.title}
            </div>
          )}
          <div className="overflow-auto">
            <table className="w-full border-separate border-spacing-0 text-left text-[11px]">
              <thead>
                <tr className="bg-[hsl(var(--surface-soft)/0.34)]">
                  {table.headers.map((header, headerIndex) => {
                    const numericColumn = table.rows.length > 0 && table.rows.every((row) => isNumberish(row[headerIndex]))
                    return (
                      <th
                        key={headerIndex}
                        className={`border-b border-border/30 px-3 py-2 font-semibold uppercase tracking-[0.08em] text-muted-foreground/85 ${numericColumn ? 'text-right' : 'text-left'}`}
                      >
                        {header}
                      </th>
                    )
                  })}
                </tr>
              </thead>
              <tbody>
                {table.rows.slice(0, 100).map((row, rowIndex) => (
                  <tr key={rowIndex} className="group transition-colors hover:bg-[hsl(var(--surface-soft)/0.24)]">
                    {row.map((cell, cellIndex) => {
                      const cellText = cell == null ? '' : String(cell)
                      const isSymbol = symbolPattern.test(cellText)
                      const numericColumn = table.rows.every((candidateRow) => isNumberish(candidateRow[cellIndex]))
                      return (
                        <td
                          key={cellIndex}
                          className={`border-b border-border/20 px-3 py-2 text-foreground/80 last:border-b-0 ${numericColumn ? 'font-mono text-right tabular-nums' : 'text-left'}`}
                        >
                          {cell == null ? (
                            <span className="text-muted-foreground/50">-</span>
                          ) : isSymbol ? (
                            <button
                              type="button"
                              onClick={() => openSymbol(cellText)}
                              title={`Open ${cellText.toUpperCase()} on chart`}
                              className="rounded-md border border-primary/20 bg-primary/10 px-1.5 py-0.5 font-semibold text-primary/90 transition hover:border-primary/30 hover:bg-primary/20 hover:text-primary"
                            >
                              {cellText.toUpperCase()}
                            </button>
                          ) : (
                            cellText
                          )}
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {table.rows.length > 100 && (
            <div className="border-t border-border/30 px-3 py-1.5 text-[10px] text-muted-foreground">
              Showing 100 of {table.rows.length} rows
            </div>
          )}
        </div>
      ))}
    </div>
  )
}

const focusStrategyXRayHighlight = (
  snapshot: StrategyXRaySnapshot,
  highlight: StrategyXRayHighlight,
) => {
  const {
    bars,
    result,
    setChartViewRange,
    setStrategyXRay,
  } = useAppStore.getState()
  const range = buildStrategyXRayHighlightChartRange(bars, result, highlight)
  setStrategyXRay(snapshot)
  if (range) setChartViewRange(range)
}

export function PlanView({ plan }: { plan: Plan }) {
  const statusIcon = (status: PlanStep['status']) => {
    if (status === 'done') return <span className="font-mono text-[hsl(var(--tv-green))]">[x]</span>
    if (status === 'in_progress') return <span className="animate-pulse font-mono text-primary">[&gt;]</span>
    return <span className="font-mono text-muted-foreground/50">[ ]</span>
  }

  return (
    <div className="mt-2 rounded-xl border border-primary/20 bg-[hsl(var(--primary)/0.05)] px-3 py-2">
      <div className="mb-1.5 text-[11px] font-semibold text-primary/80">{plan.title}</div>
      <div className="space-y-1">
        {plan.steps.map((step, index) => (
          <div
            key={index}
            className={`flex items-center gap-2 text-[12px] ${step.status === 'done' ? 'text-muted-foreground line-through' : 'text-foreground/85'}`}
          >
            {statusIcon(step.status)}
            <span>{step.title}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

type MarketChartEnvelopeCard = {
  symbol: string
  timeframe: string
  barsCount?: number
  rangeLabel?: string
}

type PortfolioRiskMetric = {
  label: string
  display: string
}

type PortfolioRiskEnvelopeCard = {
  title: string
  riskLevel: string
  riskScore?: number
  metrics: PortfolioRiskMetric[]
}

type PortfolioTableColumn = {
  key: string
  label: string
}

type PortfolioTableEnvelopeCard = {
  title: string
  columns: PortfolioTableColumn[]
  rows: Record<string, string>[]
  totalRows?: number
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

const readString = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : null)

const readFiniteNumber = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) ? value : null

const readDisplayValue = (value: unknown) => {
  if (typeof value === 'string' && value.trim()) return value.trim()
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  if (typeof value === 'boolean') return value ? 'true' : 'false'
  return '-'
}

const readMarketChartCard = (value: unknown): MarketChartEnvelopeCard | null => {
  if (!isRecord(value)) return null
  const type = readString(value.type) ?? readString(value.kind) ?? readString(value.card_type)
  if (type !== 'market_chart' && type !== 'chart.render_symbol') return null
  const payload = isRecord(value.payload) ? value.payload : null
  const symbol = readString(value.symbol) ?? readString(payload?.symbol)
  const timeframe = readString(value.timeframe) ?? readString(payload?.timeframe)
  if (!symbol || !timeframe) return null
  const range = isRecord(value.range) ? value.range : isRecord(payload?.range) ? payload.range : null
  const barsCountRaw = value.bars_count ?? value.barsCount ?? (Array.isArray(payload?.bars) ? payload.bars.length : undefined)
  return {
    symbol: symbol.toUpperCase(),
    timeframe,
    barsCount: typeof barsCountRaw === 'number' && Number.isFinite(barsCountRaw) ? barsCountRaw : undefined,
    rangeLabel: readString(range?.label) ?? undefined,
  }
}

const readPortfolioRiskCard = (value: unknown): PortfolioRiskEnvelopeCard | null => {
  if (!isRecord(value)) return null
  const type = readString(value.type) ?? readString(value.kind) ?? readString(value.card_type)
  if (type !== 'portfolio_risk_summary') return null

  const riskLevel = readString(value.risk_level) ?? readString(value.riskLevel) ?? 'unknown'
  const metrics = Array.isArray(value.metrics)
    ? value.metrics
        .filter(isRecord)
        .map((metric) => {
          const label = readString(metric.label) ?? readString(metric.key)
          if (!label) return null
          return {
            label,
            display: readDisplayValue(metric.display ?? metric.value),
          }
        })
        .filter(Boolean) as PortfolioRiskMetric[]
    : []

  return {
    title: readString(value.title) ?? 'Portfolio risk',
    riskLevel,
    riskScore: readFiniteNumber(value.risk_score ?? value.riskScore) ?? undefined,
    metrics,
  }
}

const readPortfolioTableCard = (value: unknown): PortfolioTableEnvelopeCard | null => {
  if (!isRecord(value)) return null
  const type = readString(value.type) ?? readString(value.kind) ?? readString(value.card_type)
  if (type !== 'portfolio_positions_table') return null
  if (!Array.isArray(value.columns) || !Array.isArray(value.rows)) return null

  const columns = value.columns
    .filter(isRecord)
    .map((column) => {
      const key = readString(column.key)
      const label = readString(column.label) ?? key
      return key && label ? { key, label } : null
    })
    .filter(Boolean) as PortfolioTableColumn[]

  if (columns.length === 0) return null

  const rows = value.rows
    .filter(isRecord)
    .map((row) => {
      const normalized: Record<string, string> = {}
      for (const column of columns) {
        normalized[column.key] = readDisplayValue(row[column.key])
      }
      return normalized
    })

  return {
    title: readString(value.title) ?? 'Open positions',
    columns,
    rows,
    totalRows: readFiniteNumber(value.total_rows ?? value.totalRows) ?? undefined,
  }
}

function AiEnvelopeCards({ envelope }: { envelope: AiResponseEnvelope }) {
  const rawCards = envelope.cards ?? []
  const marketCards = rawCards.map(readMarketChartCard).filter(Boolean) as MarketChartEnvelopeCard[]
  const riskCards = rawCards.map(readPortfolioRiskCard).filter(Boolean) as PortfolioRiskEnvelopeCard[]
  const tableCards = rawCards.map(readPortfolioTableCard).filter(Boolean) as PortfolioTableEnvelopeCard[]
  if (marketCards.length === 0 && riskCards.length === 0 && tableCards.length === 0) return null

  const openChart = (card: MarketChartEnvelopeCard) => {
    const state = useAppStore.getState()
    state.setSymbol(card.symbol)
    state.setTimeframe(card.timeframe)
  }

  return (
    <div className="mb-3 space-y-2">
      {riskCards.map((card) => {
        const riskTone =
          card.riskLevel === 'high'
            ? 'border-[hsl(var(--tv-red)/0.45)] bg-[hsl(var(--tv-red)/0.08)] text-[hsl(var(--tv-red))]'
            : card.riskLevel === 'medium'
              ? 'border-[hsl(var(--tv-amber)/0.45)] bg-[hsl(var(--tv-amber)/0.08)] text-[hsl(var(--tv-amber))]'
              : 'border-[hsl(var(--tv-green)/0.45)] bg-[hsl(var(--tv-green)/0.08)] text-[hsl(var(--tv-green))]'
        return (
          <div
            key={`${card.title}-${card.riskLevel}`}
            className="rounded-lg border border-border/45 bg-[hsl(var(--surface-strong)/0.28)] px-3 py-2"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[11px] font-semibold uppercase text-muted-foreground">
                  {card.title}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <span className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[12px] font-semibold ${riskTone}`}>
                    <ShieldAlert size={14} />
                    {card.riskLevel}
                  </span>
                  {typeof card.riskScore === 'number' && (
                    <span className="font-mono text-[12px] text-muted-foreground">
                      Score {Math.round(card.riskScore * 100)}%
                    </span>
                  )}
                </div>
              </div>
            </div>
            {card.metrics.length > 0 && (
              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                {card.metrics.slice(0, 6).map((metric) => (
                  <div
                    key={metric.label}
                    className="min-w-0 rounded-md border border-border/30 bg-[hsl(var(--surface-soft)/0.22)] px-2 py-1.5"
                  >
                    <div className="truncate text-[10px] uppercase text-muted-foreground">
                      {metric.label}
                    </div>
                    <div className="mt-0.5 truncate font-mono text-[12px] text-foreground">
                      {metric.display}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )
      })}
      {marketCards.map((card) => (
        <div
          key={`${card.symbol}-${card.timeframe}-${card.rangeLabel ?? ''}`}
          className="rounded-lg border border-border/45 bg-[hsl(var(--surface-strong)/0.28)] px-3 py-2"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[11px] font-semibold uppercase text-muted-foreground">
                Market chart
              </div>
              <div className="mt-0.5 truncate font-mono text-[13px] text-foreground">
                {card.symbol} / {card.timeframe}
              </div>
            </div>
            <button
              type="button"
              onClick={() => openChart(card)}
              title={`Open ${card.symbol} ${card.timeframe} on chart`}
              className="inline-flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-md border border-primary/25 bg-primary/10 text-primary transition hover:border-primary/40 hover:bg-primary/20"
            >
              <LineChart size={15} />
            </button>
          </div>
          {(card.barsCount || card.rangeLabel) && (
            <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
              {card.barsCount && <span>Bars: {card.barsCount}</span>}
              {card.rangeLabel && <span className="truncate">Range: {card.rangeLabel}</span>}
            </div>
          )}
        </div>
      ))}
      {tableCards.map((card) => (
        <div
          key={`${card.title}-${card.totalRows ?? card.rows.length}`}
          className="overflow-hidden rounded-lg border border-border/45 bg-[hsl(var(--surface-strong)/0.28)]"
        >
          <div className="flex items-center justify-between gap-2 border-b border-border/35 px-3 py-2">
            <div className="flex min-w-0 items-center gap-2">
              <Table2 size={14} className="flex-shrink-0 text-muted-foreground" />
              <div className="truncate text-[11px] font-semibold uppercase text-muted-foreground">
                {card.title}
              </div>
            </div>
            {typeof card.totalRows === 'number' && (
              <div className="flex-shrink-0 font-mono text-[10px] text-muted-foreground">
                {card.totalRows} rows
              </div>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-separate border-spacing-0 text-left text-[11px]">
              <thead>
                <tr>
                  {card.columns.map((column) => (
                    <th
                      key={column.key}
                      className="border-b border-border/25 px-3 py-2 font-semibold text-muted-foreground"
                    >
                      {column.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {card.rows.slice(0, 8).map((row, rowIndex) => (
                  <tr key={rowIndex} className="hover:bg-[hsl(var(--surface-soft)/0.22)]">
                    {card.columns.map((column) => (
                      <td
                        key={column.key}
                        className="border-b border-border/15 px-3 py-2 font-mono text-[11px] text-foreground/82 last:border-b-0"
                      >
                        {row[column.key] || '-'}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {card.rows.length > 8 && (
            <div className="border-t border-border/25 px-3 py-1.5 text-[10px] text-muted-foreground">
              Showing 8 of {card.rows.length} rows
            </div>
          )}
        </div>
      ))}
    </div>
  )
}

interface MessageBubbleProps {
  msg: LocalMessage
  attachedImages?: string[]
  attachedTables?: SandboxTableData[]
  attachedDemoCockpit?: AiDemoCockpitSnapshot | null
}

export const MessageBubble = memo(function MessageBubble({
  msg,
  attachedImages = [],
  attachedTables = [],
  attachedDemoCockpit = null,
}: MessageBubbleProps) {
  if (msg.role === 'tool') {
    return null
  }

  if (msg.role === 'system') return null

  const isUser = msg.role === 'user'
  const isAssistant = msg.role === 'assistant'
  const isStreaming = isAssistant && msg.isStreaming
  const demoCockpit = msg.demoCockpit ?? attachedDemoCockpit
  const strategyXRay = msg.strategyXRay
  const envelope = msg.envelope
  const hasEnvelopeCards = Boolean(envelope?.cards?.length)
  const hasAttachedArtifacts = attachedImages.length > 0 || attachedTables.length > 0
  const visibleContent =
    isAssistant && attachedTables.length > 0
      ? stripMarkdownTables(msg.content)
      : isAssistant
        ? stripAttachmentMarkdownReferences(msg.content)
        : msg.content
  const visibleUserContent = isUser ? stripInternalAiMessageWrappers(msg.content) : msg.content
  const skipMsgFade = isAssistant && (msg.isStreaming || msg.hasStreamed)
  const streamingChunk =
    isStreaming && !hasAttachedArtifacts && msg.streamingChunk
      ? stripAttachmentMarkdownReferences(msg.streamingChunk)
      : ''
  const baseContent =
    isStreaming && streamingChunk
      ? visibleContent.slice(0, Math.max(0, visibleContent.length - streamingChunk.length))
      : visibleContent
  const baseParts = isUser ? null : parseAiMarkdown(baseContent)
  const streamingParts = isStreaming ? parseAiMarkdown(streamingChunk) : null

  if (
    isAssistant &&
    !visibleContent.trim() &&
    !hasAttachedArtifacts &&
    !demoCockpit &&
    !strategyXRay &&
    !hasEnvelopeCards &&
    !msg.isStreaming &&
    (msg.tool_calls?.length ?? 0) > 0
  ) {
    return null
  }

  return (
    <div className={`flex ${isUser ? 'justify-end' : 'justify-start'} mb-2${skipMsgFade ? '' : ' msg-fadein'}`}>
      {!isUser && (
        <div className="mr-2 mt-1 flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full bg-[linear-gradient(135deg,hsl(var(--primary)),hsl(var(--tv-blue)))]">
          <Bot size={13} className="text-primary-foreground" />
        </div>
      )}
      <div
        className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm leading-relaxed ${
          isUser
            ? 'bg-[linear-gradient(135deg,hsl(var(--primary)/0.18),hsl(var(--tv-blue)/0.12))] border border-primary/20 text-foreground'
            : 'bg-[hsl(var(--surface-soft)/0.35)] border border-border/30 text-foreground/85'
        }`}
      >
        {isUser ? (
          <p className="whitespace-pre-wrap break-words">{visibleUserContent}</p>
        ) : (
          <div className="ai-prose ai-chat-prose break-words min-w-0">
            {demoCockpit && (
              <div className={visibleContent.trim() || hasAttachedArtifacts ? 'mb-3' : undefined}>
                <AiDemoCockpitCard snapshot={demoCockpit} />
              </div>
            )}
            {strategyXRay && (
              <div className={visibleContent.trim() || hasAttachedArtifacts || demoCockpit ? 'mb-3' : undefined}>
                <AiStrategyXRayCard
                  snapshot={strategyXRay}
                  onFocusHighlight={(highlight) => focusStrategyXRayHighlight(strategyXRay, highlight)}
                />
              </div>
            )}
            {envelope && <AiEnvelopeCards envelope={envelope} />}
            {baseParts?.map((part, index) => {
              return part.kind === 'code' ? (
                <MonacoCodeBlock key={`base-${index}`} code={part.code} lang={part.lang} />
              ) : (
                <div
                  key={`base-${index}`}
                  dangerouslySetInnerHTML={{ __html: part.html }}
                />
              )
            })}
            {streamingParts?.map((part, index) => {
              const isLast = index === (streamingParts.length - 1)
              return part.kind === 'code' ? (
                <div key={`stream-${index}-${msg.streamingChunkIndex ?? 0}`} className={isLast ? 'chunk-fadein' : undefined}>
                  <MonacoCodeBlock code={part.code} lang={part.lang} />
                </div>
              ) : (
                <div
                  key={`stream-${index}-${msg.streamingChunkIndex ?? 0}`}
                  className={isLast ? 'chunk-fadein' : undefined}
                  dangerouslySetInnerHTML={{ __html: part.html }}
                />
              )
            })}
            {attachedImages.length > 0 && <SandboxImages images={attachedImages} />}
            {attachedTables.length > 0 && <SandboxTables tables={attachedTables} />}
          </div>
        )}
        {msg.isStreaming && msg.content === '' && (
          <span className="flex items-center gap-1 py-0.5">
            <span className="h-1.5 w-1.5 rounded-full bg-primary/70 animate-[bounce_1s_ease-in-out_infinite]" style={{ animationDelay: '0ms' }} />
            <span className="h-1.5 w-1.5 rounded-full bg-primary/70 animate-[bounce_1s_ease-in-out_infinite]" style={{ animationDelay: '160ms' }} />
            <span className="h-1.5 w-1.5 rounded-full bg-primary/70 animate-[bounce_1s_ease-in-out_infinite]" style={{ animationDelay: '320ms' }} />
          </span>
        )}
        {msg.isStreaming && msg.content !== '' && (
          <span className="ml-0.5 inline-block h-3.5 w-0.5 animate-[pulse_0.8s_ease-in-out_infinite] rounded-sm bg-primary/70" />
        )}
      </div>
    </div>
  )
})

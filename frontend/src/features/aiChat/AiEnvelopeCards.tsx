import { LineChart, ShieldAlert, Table2 } from 'lucide-react'
import type { AiResponseEnvelope } from '../../lib/apiTypes'
import { useAppStore } from '../../store/appStore'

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

export default function AiEnvelopeCards({ envelope }: { envelope: AiResponseEnvelope }) {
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

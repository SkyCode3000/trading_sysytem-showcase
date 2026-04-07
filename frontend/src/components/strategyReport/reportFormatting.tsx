import type { ReactNode } from 'react'
import { ChevronDown, ChevronUp } from 'lucide-react'
import { cn } from '../../lib/cn'
import {
  emptyCell,
  SECTION_TITLES,
  toneClassName,
  type ColumnKey,
  type MetricCell,
  type ReportRow,
  type SectionKey,
} from './reportShared'

export function MetricStack({ cell }: { cell: MetricCell }) {
  return (
    <div className="flex flex-col gap-1">
      <div className={cn('font-medium', toneClassName[cell.tone ?? 'default'])}>{cell.primary}</div>
      {cell.secondary ? <div className="text-[11px] text-muted-foreground">{cell.secondary}</div> : null}
    </div>
  )
}

export function LayerChip({
  active,
  label,
  accent,
  onClick,
}: {
  active: boolean
  label: string
  accent: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'rounded-[10px] border px-2.5 py-1.5 text-[12px] font-medium transition',
        active
          ? 'border-[hsl(var(--primary)/0.22)] bg-[hsl(var(--surface-soft)/0.9)] text-foreground'
          : 'border-border/60 bg-[hsl(var(--surface-soft)/0.28)] text-muted-foreground hover:border-border/80 hover:bg-[hsl(var(--surface-soft)/0.48)] hover:text-foreground'
      )}
    >
      <span className={cn(active ? accent : undefined)}>{label}</span>
    </button>
  )
}

export function PanelCard({
  children,
  title,
}: {
  children: ReactNode
  title: string
}) {
  return (
    <div className="rounded-[16px] border border-border/70 bg-[hsl(var(--surface-soft)/0.12)] p-4">
      <div className="mb-4 text-[0.95rem] font-semibold text-foreground">{title}</div>
      {children}
    </div>
  )
}

export function AccordionSection({
  children,
  expanded,
  onToggle,
  sectionKey,
}: {
  children: ReactNode
  expanded: boolean
  onToggle: (section: SectionKey) => void
  sectionKey: SectionKey
}) {
  return (
    <section className="rounded-[20px] border border-border/70 bg-[hsl(var(--surface-soft)/0.18)]">
      <button
        type="button"
        onClick={() => onToggle(sectionKey)}
        className="flex w-full items-center justify-between px-5 py-4 text-left"
      >
        <div className="text-[1.05rem] font-semibold text-foreground">{SECTION_TITLES[sectionKey]}</div>
        {expanded ? <ChevronUp size={18} className="text-muted-foreground" /> : <ChevronDown size={18} className="text-muted-foreground" />}
      </button>
      {expanded ? <div className="space-y-5 px-5 pb-5">{children}</div> : null}
    </section>
  )
}

export function SectionTable({
  columns,
  rows,
  title,
}: {
  columns: ColumnKey[]
  rows: ReportRow[]
  title: string
}) {
  const labels: Record<ColumnKey, string> = {
    all: 'All',
    long: 'Long',
    short: 'Short',
  }

  return (
    <div className="overflow-hidden rounded-[16px] border border-border/70 bg-[hsl(var(--surface-soft)/0.12)]">
      <div className="border-b border-border/60 bg-[hsl(var(--surface-soft)/0.32)] px-4 py-2.5 text-[0.95rem] font-semibold text-foreground">
        {title}
      </div>
      <table className="w-full table-fixed border-collapse">
        <colgroup>
          <col className="w-[36%]" />
          {columns.map((column) => (
            <col key={column} />
          ))}
        </colgroup>
        <thead>
          <tr className="border-b border-border/60 text-left text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
            <th className="px-4 py-2.5 font-medium">Metric</th>
            {columns.map((column) => (
              <th key={column} className="px-4 py-2.5 font-medium">
                {labels[column]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.label} className="border-b border-border/50 last:border-b-0">
              <td className="px-4 py-3.5 text-foreground">{row.label}</td>
              {columns.map((column) => (
                <td key={column} className="px-4 py-3.5 align-top">
                  <MetricStack cell={row.cells[column] ?? emptyCell()} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

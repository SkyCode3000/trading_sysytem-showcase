import type { ReactNode } from 'react'
import { ChevronDown, ChevronUp } from 'lucide-react'
import { cn } from '../../lib/cn'
import {
  emptyCell,
  getReportSectionTitle,
  toneClassName,
  type ColumnKey,
  type MetricCell,
  type ReportRow,
  type SectionKey,
  type ReportTranslate,
} from './reportShared'

export function MetricStack({ cell }: { cell: MetricCell }) {
  return (
    <div className="flex flex-col gap-0.5">
      <div className={cn('font-medium leading-tight', toneClassName[cell.tone ?? 'default'])}>{cell.primary}</div>
      {cell.secondary ? <div className="text-[10px] leading-tight text-muted-foreground">{cell.secondary}</div> : null}
    </div>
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
    <div className="rounded-xl border border-border/65 bg-[linear-gradient(180deg,hsl(var(--surface-soft)/0.22),hsl(var(--background)/0.08))] p-3 shadow-[inset_0_1px_0_hsl(0_0%_100%/0.035)]">
      <div className="mb-2.5 text-[0.86rem] font-semibold text-foreground">{title}</div>
      {children}
    </div>
  )
}

export function AccordionSection({
  children,
  expanded,
  onToggle,
  sectionKey,
  t,
}: {
  children: ReactNode
  expanded: boolean
  onToggle: (section: SectionKey) => void
  sectionKey: SectionKey
  t: ReportTranslate
}) {
  return (
    <section className="rounded-[20px] border border-border/70 bg-[hsl(var(--surface-soft)/0.18)]">
      <button
        type="button"
        onClick={() => onToggle(sectionKey)}
        className="flex w-full items-center justify-between px-5 py-4 text-left"
      >
        <div className="text-[1.05rem] font-semibold text-foreground">
          {getReportSectionTitle(t, sectionKey)}
        </div>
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
  t,
}: {
  columns: ColumnKey[]
  rows: ReportRow[]
  title: string
  t: ReportTranslate
}) {
  const labels: Record<ColumnKey, string> = {
    all: t('report.column.all'),
    long: t('report.column.long'),
    short: t('report.column.short'),
  }

  return (
    <div className="overflow-hidden rounded-xl border border-border/65 bg-[hsl(var(--surface-soft)/0.10)] shadow-[inset_0_1px_0_hsl(0_0%_100%/0.025)]">
      <div className="border-b border-border/55 bg-[linear-gradient(90deg,hsl(var(--surface-soft)/0.42),hsl(var(--surface-soft)/0.18))] px-3 py-2 text-[0.86rem] font-semibold text-foreground">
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
          <tr className="border-b border-border/55 text-left text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
            <th className="px-3 py-2 font-medium">{t('report.column.metric')}</th>
            {columns.map((column) => (
              <th key={column} className="px-3 py-2 font-medium">
                {labels[column]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.label} className="border-b border-border/45 last:border-b-0 hover:bg-[hsl(var(--surface-soft)/0.16)]">
              <td className="px-3 py-2.5 text-foreground">{row.label}</td>
              {columns.map((column) => (
                <td key={column} className="px-3 py-2.5 align-top">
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

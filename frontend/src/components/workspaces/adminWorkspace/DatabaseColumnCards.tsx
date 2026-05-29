import type { AdminDatabaseColumn } from '../../../lib/apiTypes'
import { ColumnPill } from './DatabaseManagerCells'

export default function DatabaseColumnCards({ columns }: { columns: AdminDatabaseColumn[] }) {
  return (
    <div className="border-t border-border/60 p-3">
      <div className="mb-2 text-sm font-semibold text-foreground">Columns</div>
      <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
        {columns.map((column) => (
          <div
            key={column.name}
            className="rounded-lg border border-border/60 bg-[hsl(var(--surface-soft)/0.16)] p-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold text-foreground">{column.name}</div>
                <div className="mt-1 text-xs text-muted-foreground">{column.data_type}</div>
              </div>
              {column.editable ? (
                <ColumnPill label="editable" tone="primary" />
              ) : (
                <ColumnPill label="read only" />
              )}
            </div>
            <div className="mt-2 flex flex-wrap gap-1">
              {column.primary_key ? <ColumnPill label="primary key" tone="primary" /> : null}
              {column.identity ? <ColumnPill label="identity" /> : null}
              {column.generated ? <ColumnPill label="generated" /> : null}
              {column.nullable ? <ColumnPill label="nullable" /> : <ColumnPill label="required" />}
            </div>
            {column.default_value ? (
              <div className="mt-2 truncate text-[11px] text-muted-foreground" title={column.default_value}>
                Default: {column.default_value}
              </div>
            ) : null}
          </div>
        ))}
      </div>
    </div>
  )
}

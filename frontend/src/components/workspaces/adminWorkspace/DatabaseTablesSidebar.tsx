import { Database, RefreshCw, Search } from 'lucide-react'
import type { AdminDatabaseTableSummary } from '../../../lib/apiTypes'
import { cn } from '../../../lib/cn'
import { formatBytes } from '../../systemMonitor/monitorFormatting'
import Button from '../../ui/Button'
import Input from '../../ui/Input'
import { EmptyBlock, LoadingBlock, SectionTitle } from './AdminPrimitives'
import { formatCount, tableKey } from './databaseManagerUtils'

type DatabaseTablesSidebarProps = {
  filteredTables: AdminDatabaseTableSummary[]
  loadingTables: boolean
  selectedKey: string | null
  tableQuery: string
  onLoadTables: () => void
  onSelectTable: (table: AdminDatabaseTableSummary) => void
  onTableQueryChange: (value: string) => void
}

export default function DatabaseTablesSidebar({
  filteredTables,
  loadingTables,
  selectedKey,
  tableQuery,
  onLoadTables,
  onSelectTable,
  onTableQueryChange,
}: DatabaseTablesSidebarProps) {
  return (
    <section className="rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.15)]">
      <div className="border-b border-border/60 p-3">
        <div className="flex items-center justify-between gap-3">
          <SectionTitle icon={Database} label="Database" />
          <Button variant="secondary" size="xs" onClick={onLoadTables} disabled={loadingTables}>
            <RefreshCw size={13} className={loadingTables ? 'animate-spin' : undefined} />
            Reload
          </Button>
        </div>
        <div className="relative mt-3">
          <Search
            size={14}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            value={tableQuery}
            onChange={(event) => onTableQueryChange(event.target.value)}
            placeholder="Search tables"
            className="pl-8"
            aria-label="Search database tables"
          />
        </div>
      </div>
      <div className="max-h-[620px] overflow-y-auto p-2">
        {loadingTables ? (
          <LoadingBlock label="Loading tables" />
        ) : filteredTables.length === 0 ? (
          <EmptyBlock compact label="No tables found" />
        ) : (
          <div className="space-y-1">
            {filteredTables.map((table) => {
              const active = tableKey(table) === selectedKey
              return (
                <button
                  key={tableKey(table)}
                  type="button"
                  onClick={() => onSelectTable(table)}
                  className={cn(
                    'w-full rounded-lg border px-3 py-2 text-left transition',
                    active
                      ? 'border-primary/24 bg-primary/10 text-foreground'
                      : 'border-transparent text-muted-foreground hover:border-border/60 hover:bg-[hsl(var(--surface-soft)/0.28)] hover:text-foreground',
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold">{table.table}</div>
                      <div className="mt-0.5 truncate text-[11px]">{table.schema}</div>
                    </div>
                    <span className="shrink-0 rounded-full border border-border/60 px-2 py-0.5 text-[10px] uppercase tracking-[0.12em]">
                      {table.table_type.replace(/_/g, ' ')}
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px]">
                    <span>{formatCount(table.estimated_rows)} rows</span>
                    <span>{formatBytes(table.total_size_bytes)}</span>
                    {table.primary_key.length > 0 ? <span>PK {table.primary_key.join(', ')}</span> : null}
                  </div>
                </button>
              )
            })}
          </div>
        )}
      </div>
    </section>
  )
}

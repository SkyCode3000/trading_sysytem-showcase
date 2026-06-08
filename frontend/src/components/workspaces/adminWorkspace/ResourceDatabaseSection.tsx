import { Database } from 'lucide-react'
import type { AdminDatabaseResource } from '../../../lib/apiTypes'
import { EmptyBlock, LoadingBlock, SectionTitle } from './AdminPrimitives'
import { formatBytes } from '../../systemMonitor/monitorFormatting'
import { formatCount } from './resourcesPanelModel'

type ResourceDatabaseSectionProps = {
  database?: AdminDatabaseResource
  initialLoading: boolean
}

export function ResourceDatabaseSection({ database, initialLoading }: ResourceDatabaseSectionProps) {
  const tables = database?.tables ?? []

  return (
    <section className="rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.15)]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 px-4 py-3">
        <SectionTitle icon={Database} label="Database tables" />
        <div className="text-xs text-muted-foreground">
          {database?.database_name ?? 'database'} / {database?.table_count ?? 0} tables
        </div>
      </div>
      {database?.error ? (
        <div className="border-b border-border/60 px-4 py-3 text-sm text-destructive">
          {database.error}
        </div>
      ) : null}
      {initialLoading ? (
        <LoadingBlock label="Loading database sizes" />
      ) : tables.length === 0 ? (
        <EmptyBlock label="No database table data" />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-left text-xs">
            <thead className="border-b border-border/60 text-[11px] uppercase tracking-[0.12em] text-muted-foreground">
              <tr>
                <th className="px-4 py-2 font-semibold">Table</th>
                <th className="px-3 py-2 text-right font-semibold">Total</th>
                <th className="px-3 py-2 text-right font-semibold">Heap</th>
                <th className="px-3 py-2 text-right font-semibold">Indexes</th>
                <th className="px-3 py-2 text-right font-semibold">Live rows</th>
                <th className="px-3 py-2 text-right font-semibold">Dead rows</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {tables.map((table) => (
                <tr
                  key={`${table.schema}.${table.table}`}
                  className="align-top hover:bg-[hsl(var(--surface-soft)/0.22)]"
                >
                  <td className="px-4 py-3 font-medium text-foreground">
                    {table.schema}.{table.table}
                  </td>
                  <td className="px-3 py-3 text-right font-medium text-foreground">
                    {formatBytes(table.total_size_bytes)}
                  </td>
                  <td className="px-3 py-3 text-right text-muted-foreground">
                    {formatBytes(table.heap_size_bytes)}
                  </td>
                  <td className="px-3 py-3 text-right text-muted-foreground">
                    {formatBytes(table.index_size_bytes)}
                  </td>
                  <td className="px-3 py-3 text-right text-muted-foreground">{formatCount(table.live_rows)}</td>
                  <td className="px-3 py-3 text-right text-muted-foreground">{formatCount(table.dead_rows)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

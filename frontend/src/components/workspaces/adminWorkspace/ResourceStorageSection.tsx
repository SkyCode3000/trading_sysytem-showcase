import { FolderOpen } from 'lucide-react'
import type { AdminDirectoryResource } from '../../../lib/apiTypes'
import { cn } from '../../../lib/cn'
import { EmptyBlock, LoadingBlock, SectionTitle } from './AdminPrimitives'
import { formatBytes } from '../../systemMonitor/monitorFormatting'
import { formatCount } from './resourcesPanelModel'

type ResourceStorageSectionProps = {
  directories: AdminDirectoryResource[]
  initialLoading: boolean
}

export function ResourceStorageSection({ directories, initialLoading }: ResourceStorageSectionProps) {
  return (
    <section className="rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.15)]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 px-4 py-3">
        <SectionTitle icon={FolderOpen} label="Storage" />
        <div className="text-xs text-muted-foreground">{directories.length} paths</div>
      </div>
      {initialLoading ? (
        <LoadingBlock label="Scanning resources" />
      ) : directories.length === 0 ? (
        <EmptyBlock label="No storage data" />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] text-left text-xs">
            <thead className="border-b border-border/60 text-[11px] uppercase tracking-[0.12em] text-muted-foreground">
              <tr>
                <th className="px-4 py-2 font-semibold">Path</th>
                <th className="px-3 py-2 text-right font-semibold">Size</th>
                <th className="px-3 py-2 text-right font-semibold">Files</th>
                <th className="px-3 py-2 text-right font-semibold">Dirs</th>
                <th className="px-3 py-2 font-semibold">State</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {directories.map((item) => (
                <tr key={item.key} className="align-top hover:bg-[hsl(var(--surface-soft)/0.22)]">
                  <td className="px-4 py-3">
                    <div className="font-semibold text-foreground">{item.label}</div>
                    <div className="mt-1 max-w-[620px] truncate text-[11px] text-muted-foreground" title={item.path}>
                      {item.path}
                    </div>
                    {item.error ? (
                      <div className="mt-1 max-w-[620px] truncate text-[11px] text-destructive" title={item.error}>
                        {item.error}
                      </div>
                    ) : null}
                  </td>
                  <td className="px-3 py-3 text-right font-medium text-foreground">{formatBytes(item.size_bytes)}</td>
                  <td className="px-3 py-3 text-right text-muted-foreground">{formatCount(item.file_count)}</td>
                  <td className="px-3 py-3 text-right text-muted-foreground">{formatCount(item.directory_count)}</td>
                  <td className="px-3 py-3">
                    <span
                      className={cn(
                        'inline-flex rounded-full border px-2 py-0.5 text-[11px]',
                        item.exists
                          ? 'border-primary/22 bg-primary/10 text-primary'
                          : 'border-border/60 bg-[hsl(var(--surface-soft)/0.32)] text-muted-foreground',
                      )}
                    >
                      {item.exists ? 'exists' : 'missing'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

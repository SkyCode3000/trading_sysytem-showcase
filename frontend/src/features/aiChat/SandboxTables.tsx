import type { SandboxTableData } from '../../lib/apiTypes'
import { useAppStore } from '../../store/appStore'

const symbolPattern = /^[A-Z0-9]{2,20}(?:USDT|USDC|USD|BTC|ETH)$/i

const isNumberish = (value: unknown) =>
  typeof value === 'number' ||
  (typeof value === 'string' && /^[-+]?\d[\d,.]*(?:e[-+]?\d+)?%?$/i.test(value.trim()))

const openSymbol = (symbol: string) => {
  useAppStore.getState().setSymbol(symbol.trim().toUpperCase())
}

export default function SandboxTables({ tables }: { tables: SandboxTableData[] }) {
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

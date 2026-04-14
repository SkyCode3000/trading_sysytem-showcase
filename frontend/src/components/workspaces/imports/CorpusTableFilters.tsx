import type { Dispatch, SetStateAction } from 'react'
import type { TradingViewRunSnapshot } from '../../../lib/api'
import Input from '../../ui/Input'
import {
  formatShortStatus,
  type CorpusView,
  type DebugFocusFilter,
  type HealthFilter,
  type ScriptKindFilter,
} from './utils'

const corpusOptions: Array<{ value: CorpusView; label: string }> = [
  { value: 'imported', label: 'Imported' },
  { value: 'ignored', label: 'Ignored' },
  { value: 'all', label: 'All' },
]

const healthOptions: Array<{ value: HealthFilter; label: string }> = [
  { value: 'all', label: 'All health' },
  { value: 'needs-debug', label: 'Needs debug' },
  { value: 'healthy', label: 'Healthy' },
  { value: 'pending', label: 'Pending' },
]

const scriptKindOptions: Array<{ value: ScriptKindFilter; label: string }> = [
  { value: 'all', label: 'All types' },
  { value: 'strategy', label: 'Strategies' },
  { value: 'indicator', label: 'Indicators' },
  { value: 'library', label: 'Libraries' },
]

const focusOptions: Array<{ value: DebugFocusFilter; label: string }> = [
  { value: 'all', label: 'All focus' },
  { value: 'parser-gap', label: 'Parser gap' },
  { value: 'ir-gap', label: 'IR gap' },
  { value: 'gpu-exact-gap', label: 'GPU exact gap' },
  { value: 'gpu-fast-gap', label: 'GPU fast gap' },
  { value: 'golden-gap', label: 'Golden/CPU gap' },
  { value: 'xlsx-gap', label: 'XLSX/CPU gap' },
  { value: 'logs-gap', label: 'Logs/CPU gap' },
  { value: 'table-gap', label: 'Table/CPU gap' },
  { value: 'cpu-gpu-exact-gap', label: 'CPU/GPU exact gap' },
  { value: 'cpu-fast-gap', label: 'CPU/Fast gap' },
  { value: 'perf-gap', label: 'Perf gap' },
  { value: 'ready', label: 'Ready' },
]

type CorpusTableFiltersProps = {
  collectorActive: boolean
  corpusView: CorpusView
  scriptKindFilter: ScriptKindFilter
  focusFilter: DebugFocusFilter
  healthFilter: HealthFilter
  query: string
  runSnapshot: TradingViewRunSnapshot | null
  runSymbol: string
  runTimeframe: string
  setCorpusView: Dispatch<SetStateAction<CorpusView>>
  setScriptKindFilter: Dispatch<SetStateAction<ScriptKindFilter>>
  setFocusFilter: Dispatch<SetStateAction<DebugFocusFilter>>
  setHealthFilter: Dispatch<SetStateAction<HealthFilter>>
  setQuery: Dispatch<SetStateAction<string>>
  visibleRowsCount: number
  workspaceError: string | null
}

export default function CorpusTableFilters({
  collectorActive,
  corpusView,
  scriptKindFilter,
  focusFilter,
  healthFilter,
  query,
  runSnapshot,
  runSymbol,
  runTimeframe,
  setCorpusView,
  setScriptKindFilter,
  setFocusFilter,
  setHealthFilter,
  setQuery,
  visibleRowsCount,
  workspaceError,
}: CorpusTableFiltersProps) {
  return (
    <div className="border-b border-border/70 px-4 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <select
          value={corpusView}
          onChange={(event) => setCorpusView(event.target.value as CorpusView)}
          className="rounded-lg border border-border/80 bg-[hsl(var(--surface-soft)/0.58)] px-3 py-2 text-sm text-foreground"
        >
          {corpusOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <select
          value={healthFilter}
          onChange={(event) => setHealthFilter(event.target.value as HealthFilter)}
          className="rounded-lg border border-border/80 bg-[hsl(var(--surface-soft)/0.58)] px-3 py-2 text-sm text-foreground"
        >
          {healthOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <select
          value={scriptKindFilter}
          onChange={(event) => setScriptKindFilter(event.target.value as ScriptKindFilter)}
          className="rounded-lg border border-border/80 bg-[hsl(var(--surface-soft)/0.58)] px-3 py-2 text-sm text-foreground"
        >
          {scriptKindOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <select
          value={focusFilter}
          onChange={(event) => setFocusFilter(event.target.value as DebugFocusFilter)}
          className="rounded-lg border border-border/80 bg-[hsl(var(--surface-soft)/0.58)] px-3 py-2 text-sm text-foreground"
        >
          {focusOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <Input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          className="min-w-[260px] flex-1"
          placeholder="Search imported scripts, parity notes, author, or errors"
        />
      </div>
      <div className="mt-2 text-xs text-muted-foreground">
        {visibleRowsCount} row{visibleRowsCount === 1 ? '' : 's'} visible
        {collectorActive ? ' | collector active' : ''}
        {runSnapshot?.script_name
          ? ` | TV run ${formatShortStatus(runSnapshot.status)} for ${runSnapshot.script_name} on ${runSymbol} ${runTimeframe}`
          : ''}
      </div>
      {workspaceError ? (
        <div className="mt-3 rounded-[18px] border border-[hsl(var(--tv-red)/0.28)] bg-[hsl(var(--tv-red)/0.08)] px-3 py-2 text-sm text-destructive">
          {workspaceError}
        </div>
      ) : null}
    </div>
  )
}

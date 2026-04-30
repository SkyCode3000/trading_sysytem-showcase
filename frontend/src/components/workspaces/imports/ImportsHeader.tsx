import { Activity, FolderDown, RefreshCw, Search, Wrench } from 'lucide-react'
import Button from '../../ui/Button'
import { CompactStat, ImportsTabButton } from './Shared'
import type { ImportsWorkspaceTab } from './utils'

type ImportsHeaderProps = {
  loading: boolean
  collectorLoading: boolean
  batchQueueingScope: 'incorrect' | 'pending' | 'all' | null
  hasNextIssue: boolean
  onReload: () => void
  onRecheckIncorrect: () => void
  onVerifyPending: () => void
  onRecheckAll: () => void
  onOpenNextIssue: () => void
  onOpenLibrary?: () => void
  activeTab: ImportsWorkspaceTab
  onTabChange: (tab: ImportsWorkspaceTab) => void
  importsStats: {
    total: number
    ignored: number
    correct: number
    incorrect: number
    pending: number
    progress: number
    parserGap: number
    irGap: number
    gpuExactGap: number
    gpuFastGap: number
    goldenGap: number
    xlsxGap: number
    logsGap: number
    tableGap: number
    cpuGpuExactGap: number
    cpuFastGap: number
    perfGap: number
    ready: number
  }
}

export function ImportsHeader({
  loading,
  collectorLoading,
  batchQueueingScope,
  hasNextIssue,
  onReload,
  onRecheckIncorrect,
  onVerifyPending,
  onRecheckAll,
  onOpenNextIssue,
  onOpenLibrary,
  activeTab,
  onTabChange,
  importsStats,
}: ImportsHeaderProps) {
  return (
    <section className="shell-panel flex-shrink-0 overflow-hidden rounded-lg">
      <div className="flex min-w-0 flex-col gap-4 bg-[hsl(var(--surface-soft)/0.2)] px-5 py-4">
        <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 max-w-3xl">
            <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[hsl(var(--primary)/0.85)]">
              Strategy Corpus
            </div>
            <h2 className="mt-1.5 text-xl font-semibold text-foreground">
              Imported script corpus
            </h2>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={onReload}
              disabled={loading || collectorLoading}
            >
              {loading || collectorLoading ? (
                <RefreshCw size={14} className="animate-spin" />
              ) : (
                <RefreshCw size={14} />
              )}
              Reload
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={onRecheckIncorrect}
              disabled={batchQueueingScope !== null}
            >
              {batchQueueingScope === 'incorrect' ? (
                <RefreshCw size={14} className="animate-spin" />
              ) : (
                <Wrench size={14} />
              )}
              Recheck incorrect
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={onVerifyPending}
              disabled={batchQueueingScope !== null}
            >
              {batchQueueingScope === 'pending' ? (
                <RefreshCw size={14} className="animate-spin" />
              ) : (
                <Activity size={14} />
              )}
              Verify pending
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={onRecheckAll}
              disabled={batchQueueingScope !== null}
            >
              {batchQueueingScope === 'all' ? (
                <RefreshCw size={14} className="animate-spin" />
              ) : (
                <RefreshCw size={14} />
              )}
              Recheck all
            </Button>
            {hasNextIssue ? (
              <Button variant="secondary" size="sm" onClick={onOpenNextIssue}>
                <Wrench size={14} />
                Open next issue
              </Button>
            ) : null}
            {onOpenLibrary ? (
              <Button variant="primary" size="sm" onClick={onOpenLibrary}>
                <FolderDown size={14} />
                Open TV Library
              </Button>
            ) : null}
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <CompactStat label="Imported" value={String(importsStats.total)} />
          <CompactStat label="Ignored" value={String(importsStats.ignored)} />
          <CompactStat label="Correct" value={String(importsStats.correct)} tone="success" />
          <CompactStat label="Incorrect" value={String(importsStats.incorrect)} tone="danger" />
          <CompactStat label="Pending" value={String(importsStats.pending)} tone="warning" />
          <CompactStat label="Parser gap" value={String(importsStats.parserGap)} tone="danger" />
          <CompactStat label="IR gap" value={String(importsStats.irGap)} tone="danger" />
          <CompactStat label="GPU exact gap" value={String(importsStats.gpuExactGap)} tone="danger" />
          <CompactStat label="GPU fast gap" value={String(importsStats.gpuFastGap)} tone="warning" />
          <CompactStat label="Golden/CPU gap" value={String(importsStats.goldenGap)} tone="danger" />
          <CompactStat label="XLSX/CPU gap" value={String(importsStats.xlsxGap)} tone="danger" />
          <CompactStat label="Logs/CPU gap" value={String(importsStats.logsGap)} tone="danger" />
          <CompactStat label="Table/CPU gap" value={String(importsStats.tableGap)} tone="danger" />
          <CompactStat
            label="CPU/GPU exact gap"
            value={String(importsStats.cpuGpuExactGap)}
            tone="warning"
          />
          <CompactStat label="CPU/Fast gap" value={String(importsStats.cpuFastGap)} tone="warning" />
          <CompactStat label="Perf gap" value={String(importsStats.perfGap)} tone="warning" />
          <CompactStat label="Ready 1:1" value={String(importsStats.ready)} tone="success" />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ImportsTabButton active={activeTab === 'scout'} onClick={() => onTabChange('scout')}>
            <Search size={14} />
            Scout
          </ImportsTabButton>
          <ImportsTabButton active={activeTab === 'debug'} onClick={() => onTabChange('debug')}>
            Debug Table
          </ImportsTabButton>
          <ImportsTabButton
            active={activeTab === 'collector'}
            onClick={() => onTabChange('collector')}
          >
            Collector
          </ImportsTabButton>
        </div>
      </div>
    </section>
  )
}

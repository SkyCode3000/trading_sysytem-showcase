import { DiffEditor } from '@monaco-editor/react'
import { Check, EyeOff, GitCompare, RotateCcw } from 'lucide-react'
import { useMemo } from 'react'
import { buildUnifiedCodeDiff, type UnifiedDiffLine } from '../../features/aiChat/aiCodeReviewDiff'
import { cn } from '../../lib/cn'
import type { AiCodeReview } from '../../store/appStore.state'
import Button from '../ui/Button'

export type AiCodeReviewMode = 'hidden' | 'unified' | 'split'

type AiCodeReviewPanelProps = {
  review: AiCodeReview
  mode: AiCodeReviewMode
  monacoTheme: string
  onModeChange: (mode: AiCodeReviewMode) => void
  onAccept: () => void
  onRollback: () => void
}

const modeLabels: Array<{ mode: AiCodeReviewMode; label: string }> = [
  { mode: 'hidden', label: 'Hidden' },
  { mode: 'unified', label: 'Unified' },
  { mode: 'split', label: 'Split' },
]

const statusTone = (review: AiCodeReview) => {
  if (review.rollbackSuggested || review.validationStatus === 'rejected') return 'danger'
  if (review.validationStatus === 'compile_failed' || review.validationStatus === 'backtest_failed') return 'danger'
  if (review.validationStatus === 'passed') return 'success'
  return 'neutral'
}

const statusLabel = (review: AiCodeReview) => {
  if (review.rollbackSuggested) return 'Rollback suggested'
  if (review.validationVerdict) return review.validationVerdict.replace(/_/g, ' ')
  if (review.validationStatus) return review.validationStatus.replace(/_/g, ' ')
  return 'Pending review'
}

const linePrefix = (kind: UnifiedDiffLine['kind']) => {
  if (kind === 'add') return '+'
  if (kind === 'remove') return '-'
  if (kind === 'hunk') return ''
  return ' '
}

function UnifiedDiffBlock({ lines }: { lines: UnifiedDiffLine[] }) {
  if (lines.length === 0) {
    return (
      <div className="border-t border-border/55 px-3 py-4 text-xs text-muted-foreground">
        No code differences.
      </div>
    )
  }

  return (
    <div className="max-h-[42vh] overflow-auto border-t border-border/55 bg-[hsl(var(--background)/0.62)] font-mono text-[11px] leading-5">
      {lines.map((line, index) => (
        <div
          key={`${line.kind}-${index}-${line.oldLine ?? ''}-${line.newLine ?? ''}`}
          className={cn(
            'grid min-w-max grid-cols-[48px_48px_24px_minmax(0,1fr)] border-b border-transparent px-2',
            line.kind === 'add' && 'bg-[hsl(var(--tv-green)/0.10)] text-[hsl(var(--tv-green))]',
            line.kind === 'remove' && 'bg-[hsl(var(--tv-red)/0.10)] text-[hsl(var(--tv-red))]',
            line.kind === 'hunk' && 'bg-[hsl(var(--primary)/0.12)] text-primary',
            line.kind === 'context' && 'text-foreground/78'
          )}
        >
          <span className="select-none text-right text-muted-foreground/45">{line.oldLine ?? ''}</span>
          <span className="select-none text-right text-muted-foreground/45">{line.newLine ?? ''}</span>
          <span className="select-none text-center">{linePrefix(line.kind)}</span>
          <span className="whitespace-pre">{line.text}</span>
        </div>
      ))}
    </div>
  )
}

export default function AiCodeReviewPanel({
  review,
  mode,
  monacoTheme,
  onModeChange,
  onAccept,
  onRollback,
}: AiCodeReviewPanelProps) {
  const diff = useMemo(
    () => buildUnifiedCodeDiff(review.beforeCode, review.afterCode),
    [review.afterCode, review.beforeCode],
  )
  const tone = statusTone(review)

  return (
    <div className="border-b border-border/70 bg-[hsl(var(--surface-soft)/0.72)] shadow-[0_12px_30px_hsl(var(--shadow)/0.18)]">
      <div className="flex flex-wrap items-center gap-2 px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <GitCompare size={15} className="text-primary" />
          <div className="min-w-0 leading-tight">
            <div className="text-xs font-semibold text-foreground">AI changes pending</div>
            <div className="truncate text-[10px] text-muted-foreground">
              {review.action === 'set_code_patch' ? 'Patch' : 'Full update'}
              {review.symbol && review.timeframe ? ` validated on ${review.symbol} / ${review.timeframe}` : ''}
            </div>
          </div>
        </div>

        <span
          className={cn(
            'rounded-full border px-2 py-0.5 text-[10px] font-semibold capitalize',
            tone === 'success' && 'border-[hsl(var(--tv-green)/0.32)] bg-[hsl(var(--tv-green)/0.12)] text-[hsl(var(--tv-green))]',
            tone === 'danger' && 'border-[hsl(var(--tv-red)/0.34)] bg-[hsl(var(--tv-red)/0.12)] text-[hsl(var(--tv-red))]',
            tone === 'neutral' && 'border-border/70 bg-background/25 text-muted-foreground'
          )}
        >
          {statusLabel(review)}
        </span>

        <span className="font-mono text-[11px] text-muted-foreground">
          <span className="text-[hsl(var(--tv-green))]">+{diff.additions}</span>
          {' / '}
          <span className="text-[hsl(var(--tv-red))]">-{diff.deletions}</span>
        </span>

        <div className="ml-auto flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-border/70 bg-background/25 p-0.5">
            {modeLabels.map((item) => (
              <button
                key={item.mode}
                type="button"
                onClick={() => onModeChange(item.mode)}
                className={cn(
                  'rounded-md px-2.5 py-1 text-[11px] font-medium text-muted-foreground transition',
                  mode === item.mode && 'bg-[hsl(var(--primary)/0.16)] text-primary'
                )}
              >
                {item.label}
              </button>
            ))}
          </div>
          <Button variant="secondary" size="xs" onClick={onAccept} title="Keep AI changes and close review">
            <Check size={13} />
            Accept
          </Button>
          <Button variant="danger" size="xs" onClick={onRollback} title="Restore the code from before AI changes">
            <RotateCcw size={13} />
            Rollback
          </Button>
        </div>
      </div>

      {mode === 'hidden' ? (
        <div className="flex items-center gap-2 border-t border-border/50 px-3 py-1.5 text-[11px] text-muted-foreground">
          <EyeOff size={13} />
          Diff hidden. Use Unified or Split when you want to inspect the exact change.
        </div>
      ) : mode === 'split' ? (
        <div className="h-[42vh] border-t border-border/55">
          <DiffEditor
            height="100%"
            original={review.beforeCode}
            modified={review.afterCode}
            language="pine"
            theme={monacoTheme}
            options={{
              readOnly: true,
              renderSideBySide: true,
              minimap: { enabled: false },
              scrollBeyondLastLine: false,
              wordWrap: 'on',
            }}
          />
        </div>
      ) : (
        <UnifiedDiffBlock lines={diff.lines} />
      )}
    </div>
  )
}

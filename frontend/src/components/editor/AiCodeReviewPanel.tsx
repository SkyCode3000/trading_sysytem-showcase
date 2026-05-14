import { Check, GitCompare, RotateCcw } from 'lucide-react'
import { useMemo } from 'react'
import { buildUnifiedCodeDiff, type UnifiedDiffLine } from '../../features/aiChat/aiCodeReviewDiff'
import { cn } from '../../lib/cn'
import type { AiCodeReview } from '../../store/appStore.state'
import Button from '../ui/Button'
import Select from '../ui/Select'

export type AiCodeReviewMode = 'hidden' | 'unified'

type AiCodeReviewPanelProps = {
  review: AiCodeReview
  mode: AiCodeReviewMode
  onModeChange: (mode: AiCodeReviewMode) => void
}

const modeLabels: Array<{ mode: AiCodeReviewMode; label: string }> = [
  { mode: 'hidden', label: 'Editor' },
  { mode: 'unified', label: 'Review diff' },
]

const FULL_DIFF_CONTEXT_LINES = Number.MAX_SAFE_INTEGER

const statusTone = (review: AiCodeReview) => {
  if (review.rollbackSuggested || review.validationStatus === 'rejected') return 'danger'
  if (review.validationStatus === 'compile_failed' || review.validationStatus === 'backtest_failed') return 'danger'
  if (review.validationStatus === 'passed') return 'success'
  return 'neutral'
}

const statusLabel = (review: AiCodeReview) => {
  if (review.rollbackSuggested) return 'Review suggested'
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

const prefixClassName = (kind: UnifiedDiffLine['kind']) => {
  if (kind === 'add') return 'text-[#7ee787]'
  if (kind === 'remove') return 'text-[#ffa198]'
  if (kind === 'hunk') return 'text-[#79c0ff]'
  return 'text-[#6e7681]'
}

const rowClassName = (kind: UnifiedDiffLine['kind']) => {
  if (kind === 'add') return 'bg-[rgba(46,160,67,0.14)] text-[#e6edf3]'
  if (kind === 'remove') return 'bg-[rgba(248,81,73,0.15)] text-[#e6edf3]'
  if (kind === 'hunk') return 'bg-[rgba(56,139,253,0.16)] text-[#79c0ff]'
  return 'text-[#c9d1d9]'
}

const gutterClassName = (kind: UnifiedDiffLine['kind']) => {
  if (kind === 'add') return 'bg-[rgba(46,160,67,0.24)] text-[#7ee787]'
  if (kind === 'remove') return 'bg-[rgba(248,81,73,0.24)] text-[#ffa198]'
  if (kind === 'hunk') return 'bg-[rgba(56,139,253,0.12)] text-[#79c0ff]'
  return 'text-[#6e7681]'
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
    <div
      className="min-h-0 flex-1 overflow-auto border-t border-border/45 bg-[#0d1117] text-[12px] leading-5"
      style={{ fontFamily: 'ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace' }}
    >
      {lines.map((line, index) => (
        <div
          key={`${line.kind}-${index}-${line.oldLine ?? ''}-${line.newLine ?? ''}`}
          className={cn(
            'grid min-w-max grid-cols-[48px_48px_24px_minmax(0,1fr)] border-b border-[rgba(240,246,252,0.04)]',
            rowClassName(line.kind)
          )}
        >
          <span className={cn('select-none px-2 text-right', gutterClassName(line.kind))}>{line.oldLine ?? ''}</span>
          <span className={cn('select-none px-2 text-right', gutterClassName(line.kind))}>{line.newLine ?? ''}</span>
          <span className={cn('select-none text-center', prefixClassName(line.kind))}>{linePrefix(line.kind)}</span>
          <span className="whitespace-pre px-2">{line.text}</span>
        </div>
      ))}
    </div>
  )
}

export function AiCodeReviewActions({
  onAccept,
  onRollback,
}: {
  onAccept: () => void
  onRollback: () => void
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        variant="outline"
        size="xs"
        onClick={onAccept}
        title="Keep AI changes and close review"
        className="border-[hsl(var(--tv-green)/0.16)] bg-[hsl(var(--tv-green)/0.035)] text-[hsl(var(--tv-green)/0.68)] hover:border-[hsl(var(--tv-green)/0.24)] hover:bg-[hsl(var(--tv-green)/0.06)]"
      >
        <Check size={13} />
        Accept
      </Button>
      <Button
        variant="outline"
        size="xs"
        onClick={onRollback}
        title="Restore the code from before AI changes"
        className="border-[hsl(var(--tv-red)/0.16)] bg-[hsl(var(--tv-red)/0.035)] text-[hsl(var(--tv-red)/0.68)] hover:border-[hsl(var(--tv-red)/0.24)] hover:bg-[hsl(var(--tv-red)/0.06)]"
      >
        <RotateCcw size={13} />
        Rollback
      </Button>
    </div>
  )
}

export default function AiCodeReviewPanel({
  review,
  mode,
  onModeChange,
}: AiCodeReviewPanelProps) {
  const diff = useMemo(
    () => buildUnifiedCodeDiff(review.beforeCode, review.afterCode, FULL_DIFF_CONTEXT_LINES),
    [review.afterCode, review.beforeCode],
  )
  const tone = statusTone(review)

  return (
    <div
      className={cn(
        'bg-[hsl(var(--surface-soft)/0.58)] shadow-[0_10px_24px_hsl(var(--shadow)/0.12)]',
        mode === 'unified'
          ? 'flex min-h-0 flex-1 flex-col overflow-hidden'
          : 'border-b border-border/65'
      )}
    >
      <div className="flex flex-wrap items-center gap-2 px-3 py-1.5">
        <GitCompare size={14} className="text-muted-foreground/75" />

        <span
          className={cn(
            'rounded-full border px-2 py-0.5 text-[10px] font-semibold capitalize',
            tone === 'success' && 'border-[hsl(var(--tv-green)/0.16)] bg-[hsl(var(--tv-green)/0.035)] text-[hsl(var(--tv-green)/0.62)]',
            tone === 'danger' && 'border-[hsl(var(--tv-red)/0.16)] bg-[hsl(var(--tv-red)/0.035)] text-[hsl(var(--tv-red)/0.62)]',
            tone === 'neutral' && 'border-border/60 bg-background/18 text-muted-foreground'
          )}
        >
          {statusLabel(review)}
        </span>

        <span className="font-mono text-[11px] text-muted-foreground">
          <span className="text-[hsl(var(--tv-green)/0.58)]">+{diff.additions}</span>
          {' / '}
          <span className="text-[hsl(var(--tv-red)/0.58)]">-{diff.deletions}</span>
        </span>

        <div className="ml-auto flex flex-wrap items-center gap-2">
          <Select
            value={mode}
            onChange={(event) => onModeChange(event.target.value as AiCodeReviewMode)}
            aria-label="AI change display mode"
            className="h-7 w-[118px] rounded-lg border-border/65 bg-background/20 px-2.5 text-[11px] text-muted-foreground shadow-none"
            menuClassName="rounded-xl"
          >
            {modeLabels.map((item) => (
              <option key={item.mode} value={item.mode}>
                {item.label}
              </option>
            ))}
          </Select>
        </div>
      </div>

      {mode === 'unified' && (
        <UnifiedDiffBlock lines={diff.lines} />
      )}
    </div>
  )
}

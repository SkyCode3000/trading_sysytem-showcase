import { DiffEditor } from '@monaco-editor/react'
import { Check, GitCompare, RotateCcw } from 'lucide-react'
import { useMemo } from 'react'
import { buildUnifiedCodeDiff, type UnifiedDiffLine } from '../../features/aiChat/aiCodeReviewDiff'
import { cn } from '../../lib/cn'
import type { AiCodeReview } from '../../store/appStore.state'
import Button from '../ui/Button'
import Select from '../ui/Select'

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
  { mode: 'hidden', label: 'Hide diff' },
  { mode: 'unified', label: 'Unified diff' },
  { mode: 'split', label: 'Split diff' },
]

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
  if (kind === 'add') return 'text-[hsl(var(--tv-green)/0.58)]'
  if (kind === 'remove') return 'text-[hsl(var(--tv-red)/0.58)]'
  return 'text-muted-foreground/55'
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
    <div className="max-h-[42vh] overflow-auto border-t border-border/45 bg-[hsl(var(--background)/0.62)] font-mono text-[11px] leading-5">
      {lines.map((line, index) => (
        <div
          key={`${line.kind}-${index}-${line.oldLine ?? ''}-${line.newLine ?? ''}`}
          className={cn(
            'grid min-w-max grid-cols-[48px_48px_24px_minmax(0,1fr)] border-b border-transparent px-2',
            line.kind === 'add' && 'bg-[hsl(var(--tv-green)/0.026)] text-foreground/78',
            line.kind === 'remove' && 'bg-[hsl(var(--tv-red)/0.03)] text-foreground/78',
            line.kind === 'hunk' && 'bg-[hsl(var(--surface-soft)/0.45)] text-muted-foreground',
            line.kind === 'context' && 'text-foreground/72'
          )}
        >
          <span className="select-none text-right text-muted-foreground/45">{line.oldLine ?? ''}</span>
          <span className="select-none text-right text-muted-foreground/45">{line.newLine ?? ''}</span>
          <span className={cn('select-none text-center', prefixClassName(line.kind))}>{linePrefix(line.kind)}</span>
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
    <div className="border-b border-border/65 bg-[hsl(var(--surface-soft)/0.58)] shadow-[0_10px_24px_hsl(var(--shadow)/0.12)]">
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
            className="h-7 w-[124px] rounded-lg border-border/65 bg-background/20 px-2.5 text-[11px] text-muted-foreground shadow-none"
            menuClassName="rounded-xl"
          >
            {modeLabels.map((item) => (
              <option key={item.mode} value={item.mode}>
                {item.label}
              </option>
            ))}
          </Select>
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
      </div>

      {mode === 'hidden' ? (
        null
      ) : mode === 'split' ? (
        <div className="h-[42vh] border-t border-border/45">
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
              renderIndicators: false,
              renderMarginRevertIcon: false,
            }}
          />
        </div>
      ) : (
        <UnifiedDiffBlock lines={diff.lines} />
      )}
    </div>
  )
}

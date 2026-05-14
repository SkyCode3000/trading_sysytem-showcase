import { DiffEditor } from '@monaco-editor/react'
import { Check, GitCompare, RotateCcw } from 'lucide-react'
import { useMemo } from 'react'
import { buildUnifiedCodeDiff } from '../../features/aiChat/aiCodeReviewDiff'
import { cn } from '../../lib/cn'
import type { AiCodeReview } from '../../store/appStore.state'
import Button from '../ui/Button'
import Select from '../ui/Select'
import { buildMonacoTheme } from './monacoEditorTheme'
import { registerPineMonarchLanguage } from './pineMonarchLanguage'

export type AiCodeReviewMode = 'hidden' | 'unified'

type AiCodeReviewPanelProps = {
  monacoTheme: string
  review: AiCodeReview
  mode: AiCodeReviewMode
  onModeChange: (mode: AiCodeReviewMode) => void
}

const modeLabels: Array<{ mode: AiCodeReviewMode; label: string }> = [
  { mode: 'hidden', label: 'Editor' },
  { mode: 'unified', label: 'Review diff' },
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
  monacoTheme,
  review,
  mode,
  onModeChange,
}: AiCodeReviewPanelProps) {
  const diff = useMemo(
    () => buildUnifiedCodeDiff(review.beforeCode, review.afterCode, 0),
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
        <div className="min-h-0 flex-1 overflow-hidden border-t border-border/45">
          <DiffEditor
            height="100%"
            original={review.beforeCode}
            modified={review.afterCode}
            language="pine"
            theme={monacoTheme}
            options={{
              readOnly: true,
              originalEditable: false,
              renderSideBySide: false,
              hideUnchangedRegions: { enabled: false },
              renderIndicators: true,
              renderMarginRevertIcon: false,
              renderOverviewRuler: false,
              overviewRulerLanes: 0,
              overviewRulerBorder: false,
              hideCursorInOverviewRuler: true,
              minimap: {
                enabled: true,
                scale: 1,
                renderCharacters: true,
                showSlider: 'mouseover',
                side: 'right',
              },
              fontSize: 13,
              fontFamily: 'ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace',
              fontLigatures: false,
              lineHeight: 20,
              lineNumbers: 'on',
              scrollBeyondLastLine: false,
              automaticLayout: true,
              wordWrap: 'off',
              diffWordWrap: 'off',
              padding: { top: 16, bottom: 16 },
            }}
            beforeMount={(monaco) => {
              monaco.editor.defineTheme('tv-dark', buildMonacoTheme('dark-pro', 'vs-dark'))
              monaco.editor.defineTheme('tv-light', buildMonacoTheme('light-pro', 'vs'))
              monaco.editor.defineTheme('tv-contrast', buildMonacoTheme('contrast', 'hc-black'))
              registerPineMonarchLanguage(monaco)
            }}
          />
        </div>
      )}
    </div>
  )
}

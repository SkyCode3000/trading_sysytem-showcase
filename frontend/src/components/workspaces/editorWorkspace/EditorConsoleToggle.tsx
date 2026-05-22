import type { ReactNode } from 'react'
import { TerminalSquare } from 'lucide-react'
import { useI18n } from '../../../i18n'

type EditorConsoleToggleProps = {
  logCount: number
  onShow: () => void
  reviewActions?: ReactNode
}

export default function EditorConsoleToggle({
  logCount,
  onShow,
  reviewActions,
}: EditorConsoleToggleProps) {
  const { t } = useI18n()

  return (
    <div className="pt-2">
      <div className="shell-panel-soft flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2">
        <button
          type="button"
          onClick={onShow}
          className="flex min-w-0 flex-1 items-center justify-between gap-3 rounded-md text-left transition hover:text-primary"
          title={t('editor.showConsoleTitle')}
        >
          <span className="flex min-w-0 items-center gap-2 text-sm font-medium text-foreground">
            <TerminalSquare size={14} />
            <span className="truncate">{t('editor.showConsole')}</span>
          </span>
          <span className="flex-shrink-0 rounded-full border border-border/70 bg-background/60 px-2.5 py-1 text-[11px] text-muted-foreground">
            {t('editor.entries', { count: logCount })}
          </span>
        </button>
        {reviewActions ? <div className="flex-shrink-0">{reviewActions}</div> : null}
      </div>
    </div>
  )
}

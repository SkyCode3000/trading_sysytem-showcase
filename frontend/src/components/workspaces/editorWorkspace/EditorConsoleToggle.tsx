import { TerminalSquare } from 'lucide-react'

type EditorConsoleToggleProps = {
  logCount: number
  onShow: () => void
}

export default function EditorConsoleToggle({
  logCount,
  onShow,
}: EditorConsoleToggleProps) {
  return (
    <div className="pt-2">
      <button
        type="button"
        onClick={onShow}
        className="shell-panel-soft flex w-full items-center justify-between rounded-lg px-3 py-2 text-left transition hover:border-primary/25 hover:bg-[hsl(var(--surface-soft)/0.9)]"
        title="Show Pine console below editor"
      >
        <span className="flex items-center gap-2 text-sm font-medium text-foreground">
          <TerminalSquare size={14} />
          Show Pine Console
        </span>
        <span className="rounded-full border border-border/70 bg-background/60 px-2.5 py-1 text-[11px] text-muted-foreground">
          {logCount} entries
        </span>
      </button>
    </div>
  )
}

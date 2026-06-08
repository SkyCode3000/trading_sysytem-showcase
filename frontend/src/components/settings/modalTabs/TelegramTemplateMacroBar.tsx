import type { TelegramTemplateMacro } from '../../../lib/api'

type TelegramTemplateMacroBarProps = {
  macros: TelegramTemplateMacro[]
  onInsertMacro: (key: string) => void
}

export default function TelegramTemplateMacroBar({
  macros,
  onInsertMacro,
}: TelegramTemplateMacroBarProps) {
  return (
    <div className="flex flex-wrap gap-2 border-t border-border/60 bg-[hsl(var(--surface-soft)/0.26)] px-3 py-3">
      {macros.map((macro) => (
        <button
          key={macro.key}
          type="button"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => onInsertMacro(macro.key)}
          title={`{{${macro.key}}} -> ${macro.sample}`}
          className="inline-flex items-center rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.42)] px-3 py-1.5 text-xs font-semibold text-foreground transition hover:border-foreground/25 hover:bg-[hsl(var(--surface-soft)/0.68)]"
        >
          {macro.label}
        </button>
      ))}
    </div>
  )
}

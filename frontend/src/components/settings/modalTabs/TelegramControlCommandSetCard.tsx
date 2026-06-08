import { TELEGRAM_CONTROL_COMMANDS } from './TelegramControlPanelModel'

export function TelegramControlCommandSetCard() {
  return (
    <div className="rounded-[14px] border border-border/60 bg-[hsl(var(--surface-soft)/0.14)] p-3">
      <div className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
        MVP command set
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {TELEGRAM_CONTROL_COMMANDS.map((command) => (
          <span
            key={command}
            className="rounded-md border border-border/65 bg-background/25 px-2 py-1 font-mono text-[11px] text-foreground"
          >
            {command}
          </span>
        ))}
      </div>
    </div>
  )
}

export function TelegramPreviewRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-muted-foreground">{label}</span>
      <span className="min-w-0 truncate font-mono text-foreground">{value}</span>
    </div>
  )
}

export function TelegramPreviewErrorBox({ message }: { message: string }) {
  return (
    <div className="mt-3 rounded-[12px] border border-[hsl(var(--tv-red)/0.35)] bg-[hsl(var(--tv-red)/0.08)] px-3 py-2 text-xs leading-5 text-[hsl(var(--tv-red))]">
      {message}
    </div>
  )
}

export function TelegramPreviewJsonBlock({
  label,
  value,
}: {
  label: string
  value?: Record<string, unknown> | null
}) {
  if (!value) return null
  return (
    <details className="rounded-[10px] border border-border/50 bg-background/30 px-2 py-1">
      <summary className="cursor-pointer text-muted-foreground">{label}</summary>
      <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap break-words font-mono text-[11px] text-foreground">
        {JSON.stringify(value, null, 2)}
      </pre>
    </details>
  )
}

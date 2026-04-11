export const CATEGORY_LABELS: Record<string, string> = {
  strategy_compile: 'Compile',
  optimizer: 'Optimizer',
  bot_status: 'Bot',
}

export const formatRelativeTime = (timestamp: number) => {
  const diffMs = Date.now() - timestamp
  const diffSec = Math.max(0, Math.round(diffMs / 1000))
  if (diffSec < 10) return 'just now'
  if (diffSec < 60) return `${diffSec}s ago`
  const diffMin = Math.round(diffSec / 60)
  if (diffMin < 60) return `${diffMin}m ago`
  const diffHours = Math.round(diffMin / 60)
  if (diffHours < 24) return `${diffHours}h ago`
  const diffDays = Math.round(diffHours / 24)
  if (diffDays < 7) return `${diffDays}d ago`
  return new Date(timestamp).toLocaleString()
}

export const severityStyles: Record<string, string> = {
  success:
    'border-[hsl(var(--tv-green)/0.25)] bg-[hsl(var(--tv-green)/0.08)] text-[hsl(var(--tv-green))]',
  warning: 'border-amber-400/20 bg-amber-400/10 text-amber-200',
  error:
    'border-[hsl(var(--tv-red)/0.3)] bg-[hsl(var(--tv-red)/0.08)] text-[hsl(var(--tv-red))]',
  info: 'border-primary/20 bg-primary/10 text-primary/90',
}

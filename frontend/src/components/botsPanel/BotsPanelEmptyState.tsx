import { Bot, Plus } from 'lucide-react'
import Button from '../ui/Button'

interface BotsPanelEmptyStateProps {
  onOpenBuilder: () => void
}

export default function BotsPanelEmptyState({ onOpenBuilder }: BotsPanelEmptyStateProps) {
  return (
    <div className="flex h-full min-h-[280px] flex-col items-center justify-center rounded-lg border border-dashed border-border/70 bg-[hsl(var(--surface-soft)/0.12)] px-6 text-center">
      <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.24)] text-[hsl(var(--primary)/0.92)]">
        <Bot size={18} />
      </div>
      <div className="text-base font-semibold text-foreground">No bots yet</div>
      <div className="mt-2 max-w-xs text-sm text-muted-foreground">
        Create a bot from a tested script, then monitor chart, orders, fills and logs from this workspace.
      </div>
      <Button className="mt-4 rounded-lg" onClick={onOpenBuilder}>
        <Plus size={14} />
        Create Bot
      </Button>
    </div>
  )
}

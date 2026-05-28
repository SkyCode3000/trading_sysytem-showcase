import { Bot, Plus } from 'lucide-react'
import { useI18n } from '../../i18n'
import Button from '../ui/Button'

interface BotsPanelEmptyStateProps {
  canCreateBot: boolean
  onOpenBuilder: () => void
}

export default function BotsPanelEmptyState({ canCreateBot, onOpenBuilder }: BotsPanelEmptyStateProps) {
  const { t } = useI18n()
  return (
    <div className="flex h-full min-h-[280px] flex-col items-center justify-center rounded-lg border border-dashed border-border/70 bg-[hsl(var(--surface-soft)/0.12)] px-6 text-center">
      <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.24)] text-[hsl(var(--primary)/0.92)]">
        <Bot size={18} />
      </div>
      <div className="text-base font-semibold text-foreground">{t('bots.noBotsYet')}</div>
      <div className="mt-2 max-w-xs text-sm text-muted-foreground">
        {t('bots.noBotsCopy')}
      </div>
      <Button className="mt-4 rounded-lg" onClick={onOpenBuilder} disabled={!canCreateBot}>
        <Plus size={14} />
        {t('bots.createBot')}
      </Button>
    </div>
  )
}

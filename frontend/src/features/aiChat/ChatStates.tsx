import { Bot, Key } from 'lucide-react'
import { useI18n } from '../../i18n'

interface NoTokenWarningProps {
  onConfigure?: () => void
}

interface EmptyChatStateProps {
  onPromptSelect: (prompt: string) => void
}

const STARTER_PROMPT_KEYS = [
  'aiChat.starter.rsiStrategy',
  'aiChat.starter.btcTrend',
  'aiChat.starter.indicators',
] as const

export function NoTokenWarning({ onConfigure }: NoTokenWarningProps) {
  const { t } = useI18n()
  return (
    <div className="m-3 rounded-[16px] border border-primary/20 bg-primary/5 p-4 text-center">
      <Key size={20} className="mx-auto mb-2 text-primary/60" />
      <p className="text-xs font-medium text-foreground">{t('aiChat.noToken.title')}</p>
      <p className="mt-1 text-[11px] text-muted-foreground">{t('aiChat.noToken.copy')}</p>
      <button
        type="button"
        onClick={() => onConfigure?.()}
        className="mt-3 rounded-xl bg-[linear-gradient(135deg,hsl(var(--primary)),hsl(var(--tv-blue)))] px-4 py-1.5 text-xs font-medium text-primary-foreground"
      >
        {t('aiChat.noToken.configure')}
      </button>
    </div>
  )
}

export function EmptyChatState({ onPromptSelect }: EmptyChatStateProps) {
  const { t } = useI18n()
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-[14px] border border-primary/20 bg-[linear-gradient(135deg,hsl(var(--primary)/0.2),hsl(var(--tv-blue)/0.15))]">
        <Bot size={22} className="text-primary/70" />
      </div>
      <div>
        <p className="text-sm font-medium text-foreground">{t('aiChat.empty.title')}</p>
      </div>
      <div className="flex flex-wrap justify-center gap-2">
        {STARTER_PROMPT_KEYS.map((promptKey) => {
          const prompt = t(promptKey)
          return (
            <button
              key={promptKey}
              type="button"
              onClick={() => onPromptSelect(prompt)}
              className="rounded-lg border border-border/60 bg-[hsl(var(--surface-soft)/0.5)] px-3 py-1.5 text-xs text-muted-foreground hover:border-primary/30 hover:text-foreground"
            >
              {prompt}
            </button>
          )
        })}
      </div>
    </div>
  )
}

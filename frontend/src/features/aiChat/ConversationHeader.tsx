import type { RefObject } from 'react'
import { Bot, ChevronDown, Plus, Trash2 } from 'lucide-react'
import { useI18n } from '../../i18n'
import type { AiConversation } from '../../lib/apiTypes'

interface ConversationHeaderProps {
  conversations: AiConversation[]
  activeConversationId: string | null
  dropdownRef: RefObject<HTMLDivElement>
  open: boolean
  onToggle: () => void
  onSelectConversation: (conversationId: string) => void
  onCreateConversation: () => void
  onDeleteConversation: (conversationId: string) => void
}

export function ConversationHeader({
  conversations,
  activeConversationId,
  dropdownRef,
  open,
  onToggle,
  onSelectConversation,
  onCreateConversation,
  onDeleteConversation,
}: ConversationHeaderProps) {
  const { t } = useI18n()
  const safeConversations = Array.isArray(conversations) ? conversations : []
  const activeTitle =
    safeConversations.find((conversation) => conversation.id === activeConversationId)?.title ??
    t('aiChat.conversation.new')

  return (
    <div className="flex flex-shrink-0 items-center gap-2 border-b border-border/50 px-3 py-2">
      <div className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-lg bg-[linear-gradient(135deg,hsl(var(--primary)),hsl(var(--tv-blue)))]">
        <Bot size={13} className="text-primary-foreground" />
      </div>

      <div ref={dropdownRef} className="relative min-w-0 flex-1">
        <button
          type="button"
          data-testid="ai-conversation-menu-button"
          onClick={onToggle}
          className="flex w-full items-center gap-1 rounded-xl px-2 py-1 text-xs font-medium text-foreground hover:bg-[hsl(var(--surface-soft)/0.6)] truncate"
        >
          <span className="min-w-0 flex-1 truncate text-left">{activeTitle}</span>
          <ChevronDown
            size={12}
            className={`flex-shrink-0 text-muted-foreground transition-transform ${open ? 'rotate-180' : ''}`}
          />
        </button>

        {open && (
          <div className="absolute left-0 top-full z-30 mt-1 w-64 overflow-hidden rounded-[16px] border border-border/70 bg-[hsl(var(--surface)/0.98)] shadow-[0_16px_34px_hsl(var(--background)/0.34)] backdrop-blur-xl">
            <div className="flex items-center justify-between border-b border-border/40 px-3 py-2">
              <span className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
                {t('aiChat.conversation.title')}
              </span>
              <button
                type="button"
                data-testid="ai-new-conversation-button"
                onClick={onCreateConversation}
                className="flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-muted-foreground hover:bg-[hsl(var(--surface-soft)/0.6)] hover:text-foreground"
              >
                <Plus size={11} />
                {t('aiChat.conversation.newShort')}
              </button>
            </div>
            <div className="max-h-56 overflow-y-auto">
              {safeConversations.length === 0 && (
                <p className="px-3 py-3 text-xs text-muted-foreground">{t('aiChat.conversation.empty')}</p>
              )}
              {safeConversations.map((conversation) => (
                <div
                  key={conversation.id}
                  className={`group flex cursor-pointer items-center gap-2 px-3 py-2 text-xs transition ${
                    conversation.id === activeConversationId
                      ? 'bg-primary/10 text-foreground'
                      : 'text-muted-foreground hover:bg-[hsl(var(--surface-soft)/0.5)] hover:text-foreground'
                  }`}
                  onClick={() => onSelectConversation(conversation.id)}
                >
                  <span className="min-w-0 flex-1 truncate">{conversation.title}</span>
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation()
                      onDeleteConversation(conversation.id)
                    }}
                    className="hidden rounded p-0.5 text-muted-foreground hover:text-[hsl(var(--tv-red))] group-hover:block"
                  >
                    <Trash2 size={11} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

import type { RefObject } from 'react'
import { EmptyChatState } from './ChatStates'
import { MessageBubble, PlanView } from './MessageBubble'
import type { LocalMessage, Plan } from './types'

interface ChatMessagesProps {
  messages: LocalMessage[]
  currentPlan: Plan | null
  hasToken: boolean
  containerRef: RefObject<HTMLDivElement>
  endRef: RefObject<HTMLDivElement>
  onPromptSelect: (prompt: string) => void
}

export function ChatMessages({
  messages,
  currentPlan,
  hasToken,
  containerRef,
  endRef,
  onPromptSelect,
}: ChatMessagesProps) {
  return (
    <div ref={containerRef} className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
      {currentPlan && messages.length > 0 && (
        <div className="mb-3">
          <PlanView plan={currentPlan} />
        </div>
      )}
      {messages.length === 0 && hasToken && (
        <EmptyChatState onPromptSelect={onPromptSelect} />
      )}
      {messages.filter((message) => message.role !== 'system').map((message) => (
        <MessageBubble key={message.id} msg={message} />
      ))}
      <div ref={endRef} />
    </div>
  )
}

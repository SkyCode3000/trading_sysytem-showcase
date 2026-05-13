import type { ReactNode, RefObject } from 'react'
import type { SandboxTableData } from '../../lib/apiTypes'
import { EmptyChatState } from './ChatStates'
import { MessageBubble, PlanView } from './MessageBubble'
import { classifyToolResult } from './toolResultFormatting'
import type { LocalMessage, Plan } from './types'

interface ChatMessagesProps {
  messages: LocalMessage[]
  currentPlan: Plan | null
  hasToken: boolean
  containerRef: RefObject<HTMLDivElement>
  endRef: RefObject<HTMLDivElement>
  onPromptSelect: (prompt: string) => void
}

const collectToolArtifacts = (message: LocalMessage) => {
  const images = message.images ? [...message.images] : []
  const tables = message.tables ? [...message.tables] : []

  if (tables.length === 0 && message.content.trim()) {
    const display = classifyToolResult(message.name, message.content)
    if (display.kind === 'table') tables.push(display.table)
  }

  return { images, tables }
}

export function ChatMessages({
  messages,
  currentPlan,
  hasToken,
  containerRef,
  endRef,
  onPromptSelect,
}: ChatMessagesProps) {
  const renderedMessages: ReactNode[] = []
  let pendingImages: string[] = []
  let pendingTables: SandboxTableData[] = []

  for (const message of messages) {
    if (message.role === 'system') continue

    if (message.role === 'tool') {
      const { images, tables } = collectToolArtifacts(message)
      pendingImages = pendingImages.concat(images)
      pendingTables = pendingTables.concat(tables)
      continue
    }

    if (message.role !== 'assistant' && (pendingImages.length > 0 || pendingTables.length > 0)) {
      renderedMessages.push(
        <MessageBubble
          key={`pending-tool-artifacts-before-${message.id}`}
          msg={{ id: `pending-tool-artifacts-before-${message.id}`, role: 'assistant', content: '' }}
          attachedImages={pendingImages}
          attachedTables={pendingTables}
        />,
      )
      pendingImages = []
      pendingTables = []
    }

    const attachedImages = message.role === 'assistant' ? pendingImages : []
    const attachedTables = message.role === 'assistant' ? pendingTables : []
    if (message.role === 'assistant') {
      pendingImages = []
      pendingTables = []
    }

    renderedMessages.push(
      <MessageBubble
        key={message.id}
        msg={message}
        attachedImages={attachedImages}
        attachedTables={attachedTables}
      />,
    )
  }

  if (pendingImages.length > 0 || pendingTables.length > 0) {
    renderedMessages.push(
      <MessageBubble
        key="pending-tool-artifacts"
        msg={{ id: 'pending-tool-artifacts', role: 'assistant', content: '' }}
        attachedImages={pendingImages}
        attachedTables={pendingTables}
      />,
    )
  }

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
      {renderedMessages}
      <div ref={endRef} />
    </div>
  )
}

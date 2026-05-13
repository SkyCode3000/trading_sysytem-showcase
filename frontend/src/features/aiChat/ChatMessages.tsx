import type { ReactNode, RefObject } from 'react'
import type { SandboxTableData } from '../../lib/apiTypes'
import {
  buildAiDemoCockpitSnapshot,
  type AiDemoCockpitEvent,
} from './aiDemoCockpitModel'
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
  demoCockpitEnabled?: boolean
  demoCockpitStartIndex?: number | null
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
  demoCockpitEnabled = false,
  demoCockpitStartIndex = null,
}: ChatMessagesProps) {
  const renderedMessages: ReactNode[] = []
  let pendingImages: string[] = []
  let pendingTables: SandboxTableData[] = []
  let pendingCockpitEvents: AiDemoCockpitEvent[] = []

  for (let messageIndex = 0; messageIndex < messages.length; messageIndex += 1) {
    const message = messages[messageIndex]
    const cockpitActiveForMessage =
      demoCockpitEnabled &&
      demoCockpitStartIndex !== null &&
      messageIndex >= demoCockpitStartIndex

    if (message.role === 'system') continue

    if (cockpitActiveForMessage && message.role === 'assistant' && message.tool_calls?.length) {
      pendingCockpitEvents = pendingCockpitEvents.concat(
        message.tool_calls.map((toolCall) => ({
          id: toolCall.id,
          name: toolCall.function.name,
          phase: 'requested' as const,
        })),
      )

      if (!message.content.trim() && !message.isStreaming) {
        continue
      }
    }

    if (message.role === 'tool') {
      const { images, tables } = collectToolArtifacts(message)
      pendingImages = pendingImages.concat(images)
      pendingTables = pendingTables.concat(tables)
      if (cockpitActiveForMessage) {
        pendingCockpitEvents.push({
          id: message.tool_call_id ?? message.id,
          name: message.name ?? 'tool',
          phase: 'result',
          content: message.content,
          imageCount: images.length,
          tableCount: tables.length,
        })
      }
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
    const attachedDemoCockpit =
      message.role === 'assistant' && pendingCockpitEvents.length > 0
        ? buildAiDemoCockpitSnapshot(pendingCockpitEvents, !message.isStreaming)
        : null
    if (message.role === 'assistant') {
      pendingImages = []
      pendingTables = []
      pendingCockpitEvents = []
    }

    renderedMessages.push(
      <MessageBubble
        key={message.id}
        msg={message}
        attachedImages={attachedImages}
        attachedTables={attachedTables}
        attachedDemoCockpit={attachedDemoCockpit}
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

  if (demoCockpitEnabled && pendingCockpitEvents.length > 0) {
    const snapshot = buildAiDemoCockpitSnapshot(pendingCockpitEvents, false)
    if (snapshot) {
      renderedMessages.push(
        <MessageBubble
          key="pending-demo-cockpit"
          msg={{ id: 'pending-demo-cockpit', role: 'assistant', content: '' }}
          attachedDemoCockpit={snapshot}
        />,
      )
    }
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

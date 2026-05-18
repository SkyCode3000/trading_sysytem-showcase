import type { ReactNode, RefObject } from 'react'
import type { SandboxTableData } from '../../lib/apiTypes'
import {
  buildAiDemoCockpitSnapshot,
  type AiDemoCockpitEvent,
} from './aiDemoCockpitModel'
import { EmptyChatState } from './ChatStates'
import { MessageBubble, PlanView } from './MessageBubble'
import { appendToolArtifactsForRender } from './chatArtifactGrouping'
import { isUsableImagePayload } from './chatImageArtifacts'
import { classifyToolResult } from './toolResultFormatting'
import type { LocalMessage, Plan } from './types'

interface ChatMessagesProps {
  messages: LocalMessage[]
  currentPlan: Plan | null
  hasToken: boolean
  containerRef: RefObject<HTMLDivElement>
  contentRef: RefObject<HTMLDivElement>
  endRef: RefObject<HTMLDivElement>
  onPromptSelect: (prompt: string) => void
  demoCockpitEnabled?: boolean
}

const collectToolArtifacts = (message: LocalMessage) => {
  const images = message.images?.filter(isUsableImagePayload) ?? []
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
  contentRef,
  endRef,
  onPromptSelect,
  demoCockpitEnabled = false,
}: ChatMessagesProps) {
  const renderedMessages: ReactNode[] = []
  let pendingImages: string[] = []
  let pendingTables: SandboxTableData[] = []
  let pendingCockpitEvents: AiDemoCockpitEvent[] = []

  const renderPendingArtifacts = (key: string, isFinal: boolean) => {
    if (pendingImages.length === 0 && pendingTables.length === 0 && pendingCockpitEvents.length === 0) return

    const cockpitSnapshot =
      demoCockpitEnabled && pendingCockpitEvents.length > 0
        ? buildAiDemoCockpitSnapshot(pendingCockpitEvents, isFinal)
        : null

    renderedMessages.push(
      <MessageBubble
        key={key}
        msg={{ id: key, role: 'assistant', content: '' }}
        attachedImages={pendingImages}
        attachedTables={pendingTables}
        attachedDemoCockpit={cockpitSnapshot}
      />,
    )
    pendingImages = []
    pendingTables = []
    pendingCockpitEvents = []
  }

  for (const message of messages) {
    if (message.role === 'system') continue

    if (demoCockpitEnabled && message.role === 'assistant' && message.tool_calls?.length) {
      pendingCockpitEvents = pendingCockpitEvents.concat(
        message.tool_calls.map((toolCall) => ({
          id: toolCall.id,
          name: toolCall.function.name,
          phase: 'requested' as const,
        })),
      )

      if (!message.content.trim() && !message.isStreaming && !message.demoCockpit) {
        continue
      }
    }

    if (message.role === 'tool') {
      const { images, tables } = collectToolArtifacts(message)
      const pendingArtifacts = appendToolArtifactsForRender(
        { images: pendingImages, tables: pendingTables },
        { images, tables },
      )
      pendingImages = pendingArtifacts.images
      pendingTables = pendingArtifacts.tables
      if (demoCockpitEnabled) {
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

    if (message.role !== 'assistant') {
      renderPendingArtifacts(`pending-tool-artifacts-before-${message.id}`, true)
    }

    const attachedImages = message.role === 'assistant' ? pendingImages : []
    const attachedTables = message.role === 'assistant' ? pendingTables : []
    const attachedDemoCockpit =
      message.role === 'assistant' && demoCockpitEnabled && pendingCockpitEvents.length > 0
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

  renderPendingArtifacts('pending-tool-artifacts', false)

  return (
    <div
      ref={containerRef}
      data-testid="ai-chat-scroll-container"
      className="min-h-0 flex-1 overflow-y-auto px-3 py-3 [overflow-anchor:none]"
    >
      <div ref={contentRef} data-testid="ai-chat-scroll-content" className="min-h-full">
        {currentPlan && messages.length > 0 && (
          <div className="mb-3">
            <PlanView plan={currentPlan} />
          </div>
        )}
        {messages.length === 0 && hasToken && (
          <EmptyChatState onPromptSelect={onPromptSelect} />
        )}
        {renderedMessages}
        <div ref={endRef} className="h-px [overflow-anchor:auto]" />
      </div>
    </div>
  )
}

import { Bot } from 'lucide-react'
import { memo } from 'react'
import type { SandboxTableData } from '../../lib/apiTypes'
import { AiDemoCockpitCard } from './AiDemoCockpitCard'
import { AiStrategyXRayCard } from './AiStrategyXRayCard'
import type { AiDemoCockpitSnapshot } from './aiDemoCockpitModel'
import {
  parseAiMarkdown,
  stripAttachmentMarkdownReferences,
  stripInternalAiMessageWrappers,
  stripMarkdownTables,
} from './aiMarkdown'
import AiEnvelopeCards from './AiEnvelopeCards'
import MessageBubbleMarkdownRenderer from './MessageBubbleMarkdownRenderer'
import SandboxImages from './SandboxImages'
import SandboxTables from './SandboxTables'
import { focusStrategyXRayHighlight } from './messageBubbleStrategyFocus'
import type { LocalMessage } from './types'

export { default as PlanView } from './PlanView'

interface MessageBubbleProps {
  msg: LocalMessage
  attachedImages?: string[]
  attachedTables?: SandboxTableData[]
  attachedDemoCockpit?: AiDemoCockpitSnapshot | null
}

export const MessageBubble = memo(function MessageBubble({
  msg,
  attachedImages = [],
  attachedTables = [],
  attachedDemoCockpit = null,
}: MessageBubbleProps) {
  if (msg.role === 'tool') {
    return null
  }

  if (msg.role === 'system') return null

  const isUser = msg.role === 'user'
  const isAssistant = msg.role === 'assistant'
  const isStreaming = isAssistant && msg.isStreaming
  const demoCockpit = msg.demoCockpit ?? attachedDemoCockpit
  const strategyXRay = msg.strategyXRay
  const envelope = msg.envelope
  const hasEnvelopeCards = Boolean(envelope?.cards?.length)
  const hasAttachedArtifacts = attachedImages.length > 0 || attachedTables.length > 0
  const visibleContent =
    isAssistant && attachedTables.length > 0
      ? stripMarkdownTables(msg.content)
      : isAssistant
        ? stripAttachmentMarkdownReferences(msg.content)
        : msg.content
  const visibleUserContent = isUser ? stripInternalAiMessageWrappers(msg.content) : msg.content
  const skipMsgFade = isAssistant && (msg.isStreaming || msg.hasStreamed)
  const streamingChunk =
    isStreaming && !hasAttachedArtifacts && msg.streamingChunk
      ? stripAttachmentMarkdownReferences(msg.streamingChunk)
      : ''
  const baseContent =
    isStreaming && streamingChunk
      ? visibleContent.slice(0, Math.max(0, visibleContent.length - streamingChunk.length))
      : visibleContent
  const baseParts = isUser ? null : parseAiMarkdown(baseContent)
  const streamingParts = isStreaming ? parseAiMarkdown(streamingChunk) : null

  if (
    isAssistant &&
    !visibleContent.trim() &&
    !hasAttachedArtifacts &&
    !demoCockpit &&
    !strategyXRay &&
    !hasEnvelopeCards &&
    !msg.isStreaming &&
    (msg.tool_calls?.length ?? 0) > 0
  ) {
    return null
  }

  return (
    <div className={`flex ${isUser ? 'justify-end' : 'justify-start'} mb-2${skipMsgFade ? '' : ' msg-fadein'}`}>
      {!isUser && (
        <div className="mr-2 mt-1 flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full bg-[linear-gradient(135deg,hsl(var(--primary)),hsl(var(--tv-blue)))]">
          <Bot size={13} className="text-primary-foreground" />
        </div>
      )}
      <div
        className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm leading-relaxed ${
          isUser
            ? 'bg-[linear-gradient(135deg,hsl(var(--primary)/0.18),hsl(var(--tv-blue)/0.12))] border border-primary/20 text-foreground'
            : 'bg-[hsl(var(--surface-soft)/0.35)] border border-border/30 text-foreground/85'
        }`}
      >
        {isUser ? (
          <p className="whitespace-pre-wrap break-words">{visibleUserContent}</p>
        ) : (
          <div className="ai-prose ai-chat-prose break-words min-w-0">
            {demoCockpit && (
              <div className={visibleContent.trim() || hasAttachedArtifacts ? 'mb-3' : undefined}>
                <AiDemoCockpitCard snapshot={demoCockpit} />
              </div>
            )}
            {strategyXRay && (
              <div className={visibleContent.trim() || hasAttachedArtifacts || demoCockpit ? 'mb-3' : undefined}>
                <AiStrategyXRayCard
                  snapshot={strategyXRay}
                  onFocusHighlight={(highlight) => focusStrategyXRayHighlight(strategyXRay, highlight)}
                />
              </div>
            )}
            {envelope && <AiEnvelopeCards envelope={envelope} />}
            <MessageBubbleMarkdownRenderer
              baseParts={baseParts}
              streamingChunkIndex={msg.streamingChunkIndex}
              streamingParts={streamingParts}
            />
            {attachedImages.length > 0 && <SandboxImages images={attachedImages} />}
            {attachedTables.length > 0 && <SandboxTables tables={attachedTables} />}
          </div>
        )}
        {msg.isStreaming && msg.content === '' && (
          <span className="flex items-center gap-1 py-0.5">
            <span className="h-1.5 w-1.5 rounded-full bg-primary/70 animate-[bounce_1s_ease-in-out_infinite]" style={{ animationDelay: '0ms' }} />
            <span className="h-1.5 w-1.5 rounded-full bg-primary/70 animate-[bounce_1s_ease-in-out_infinite]" style={{ animationDelay: '160ms' }} />
            <span className="h-1.5 w-1.5 rounded-full bg-primary/70 animate-[bounce_1s_ease-in-out_infinite]" style={{ animationDelay: '320ms' }} />
          </span>
        )}
        {msg.isStreaming && msg.content !== '' && (
          <span className="ml-0.5 inline-block h-3.5 w-0.5 animate-[pulse_0.8s_ease-in-out_infinite] rounded-sm bg-primary/70" />
        )}
      </div>
    </div>
  )
})

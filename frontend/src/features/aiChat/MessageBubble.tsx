import { Bot } from 'lucide-react'
import { memo, useState } from 'react'
import { createPortal } from 'react-dom'
import type { SandboxTableData } from '../../lib/apiTypes'
import { parseAiMarkdown, renderInlineAiMarkdown } from './aiMarkdown'
import { formatAiToolDisplayName } from './aiToolNames'
import { MonacoCodeBlock } from './MonacoCodeBlock'
import { classifyToolResult } from './toolResultFormatting'
import type { LocalMessage, Plan, PlanStep } from './types'

function SandboxImages({ images }: { images: string[] }) {
  const [lightbox, setLightbox] = useState<string | null>(null)
  return (
    <>
      <div className="mt-2 space-y-2">
        {images.map((b64, index) => (
          <img
            key={index}
            src={`data:image/png;base64,${b64}`}
            alt={`Chart ${index + 1}`}
            className="w-full cursor-zoom-in rounded-lg border border-border/40 transition-opacity hover:opacity-90"
            onClick={() => setLightbox(b64)}
          />
        ))}
      </div>
      {lightbox && createPortal(
        <div
          className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/85 backdrop-blur-sm"
          onClick={() => setLightbox(null)}
        >
          <div className="relative" onClick={(event) => event.stopPropagation()}>
            <img
              src={`data:image/png;base64,${lightbox}`}
              alt="Chart fullscreen"
              className="max-h-[90vh] max-w-[90vw] rounded-xl border border-border/30 shadow-2xl"
            />
            <button
              onClick={() => setLightbox(null)}
              className="absolute -right-3 -top-3 flex h-7 w-7 items-center justify-center rounded-full bg-background/90 border border-border/50 text-foreground/70 hover:text-foreground shadow-lg"
            >
              x
            </button>
          </div>
        </div>,
        document.body,
      )}
    </>
  )
}

function SandboxTables({ tables }: { tables: SandboxTableData[] }) {
  return (
    <div className="mt-2 space-y-3">
      {tables.map((table, tableIndex) => (
        <div key={tableIndex} className="overflow-auto rounded-lg border border-border/40">
          {table.title && (
            <div className="border-b border-border/30 bg-[hsl(var(--surface-soft)/0.5)] px-3 py-1.5 text-[11px] font-semibold text-foreground/80">
              {table.title}
            </div>
          )}
          <table className="w-full text-left text-[11px]">
            <thead>
              <tr className="border-b border-border/30 bg-[hsl(var(--surface-soft)/0.3)]">
                {table.headers.map((header, headerIndex) => (
                  <th key={headerIndex} className="px-2 py-1.5 font-semibold text-foreground/70">{header}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {table.rows.slice(0, 100).map((row, rowIndex) => (
                <tr key={rowIndex} className="border-b border-border/20 hover:bg-[hsl(var(--surface-soft)/0.2)]">
                  {row.map((cell, cellIndex) => (
                    <td key={cellIndex} className="px-2 py-1 font-mono text-foreground/80">
                      {cell == null ? <span className="text-muted-foreground/50">-</span> : String(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {table.rows.length > 100 && (
            <div className="px-2 py-1 text-[10px] text-muted-foreground">
              Showing 100 of {table.rows.length} rows
            </div>
          )}
        </div>
      ))}
    </div>
  )
}

export function PlanView({ plan }: { plan: Plan }) {
  const statusIcon = (status: PlanStep['status']) => {
    if (status === 'done') return <span className="font-mono text-[hsl(var(--tv-green))]">[x]</span>
    if (status === 'in_progress') return <span className="animate-pulse font-mono text-primary">[&gt;]</span>
    return <span className="font-mono text-muted-foreground/50">[ ]</span>
  }

  return (
    <div className="mt-2 rounded-xl border border-primary/20 bg-[hsl(var(--primary)/0.05)] px-3 py-2">
      <div className="mb-1.5 text-[11px] font-semibold text-primary/80">{plan.title}</div>
      <div className="space-y-1">
        {plan.steps.map((step, index) => (
          <div
            key={index}
            className={`flex items-center gap-2 text-[12px] ${step.status === 'done' ? 'text-muted-foreground line-through' : 'text-foreground/85'}`}
          >
            {statusIcon(step.status)}
            <span>{step.title}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

function ToolResultContent({ content, name }: { content: string; name?: string }) {
  const [expanded, setExpanded] = useState(false)
  const display = classifyToolResult(name, content)

  if (display.kind === 'code') {
    return <MonacoCodeBlock code={display.code} lang={display.lang} />
  }

  if (display.kind === 'status') {
    return (
      <div className="mt-1 rounded-lg border border-border/40 bg-[hsl(var(--surface-soft)/0.45)] px-2 py-1.5 text-[12px] text-muted-foreground">
        {display.text}
      </div>
    )
  }

  const isLong = display.text.length > 600
  const displayed = !isLong || expanded ? display.text : `${display.text.slice(0, 600)}...`

  return (
    <div className="mt-1">
      <div
        className="ai-prose text-[12px] text-foreground/80 break-words"
        dangerouslySetInnerHTML={{ __html: renderInlineAiMarkdown(displayed) }}
      />
      {isLong && (
        <button
          type="button"
          onClick={() => setExpanded((value) => !value)}
          className="mt-1 text-[10px] text-primary/60 hover:text-primary cursor-pointer"
        >
          {expanded ? 'show less' : 'show more'}
        </button>
      )}
    </div>
  )
}

export const MessageBubble = memo(function MessageBubble({ msg }: { msg: LocalMessage }) {
  if (msg.role === 'tool') {
    const isSetCode = msg.name === 'set_code' && msg.codePreview
    return (
      <div className="msg-fadein my-1 rounded-xl border border-border/50 bg-[hsl(var(--surface-soft)/0.4)] px-3 py-2 text-xs text-muted-foreground">
        <span className="font-mono font-semibold text-primary/70">tool result</span>
        {isSetCode ? (
          <MonacoCodeBlock code={msg.codePreview!} lang="pine" />
        ) : (
          <>
            {msg.plan && <PlanView plan={msg.plan} />}
            {msg.images && msg.images.length > 0 && <SandboxImages images={msg.images} />}
            {msg.tables && msg.tables.length > 0 && <SandboxTables tables={msg.tables} />}
            {!msg.images?.length && !msg.tables?.length && !msg.plan && (
              <ToolResultContent content={msg.content} name={msg.name} />
            )}
            {(msg.images?.length || msg.tables?.length) && msg.content && (
              <details className="mt-1">
                <summary className="cursor-pointer text-[10px] text-muted-foreground/60 hover:text-muted-foreground">
                  raw output
                </summary>
                <pre className="mt-1 max-h-24 overflow-auto whitespace-pre-wrap break-all font-mono text-[10px]">
                  {msg.content}
                </pre>
              </details>
            )}
          </>
        )}
      </div>
    )
  }

  if (msg.role === 'system') return null

  const isUser = msg.role === 'user'
  const isAssistant = msg.role === 'assistant'
  const isStreaming = isAssistant && msg.isStreaming
  const skipMsgFade = isAssistant && (msg.isStreaming || msg.hasStreamed)
  const streamingChunk = isStreaming && msg.streamingChunk ? msg.streamingChunk : ''
  const baseContent =
    isStreaming && streamingChunk
      ? msg.content.slice(0, Math.max(0, msg.content.length - streamingChunk.length))
      : msg.content
  const baseParts = isUser ? null : parseAiMarkdown(baseContent)
  const streamingParts = isStreaming ? parseAiMarkdown(streamingChunk) : null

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
          <p className="whitespace-pre-wrap break-words">{msg.content}</p>
        ) : (
          <div className="ai-prose ai-chat-prose break-words min-w-0">
            {baseParts?.map((part, index) => {
              return part.kind === 'code' ? (
                <MonacoCodeBlock key={`base-${index}`} code={part.code} lang={part.lang} />
              ) : (
                <div
                  key={`base-${index}`}
                  dangerouslySetInnerHTML={{ __html: part.html }}
                />
              )
            })}
            {streamingParts?.map((part, index) => {
              const isLast = index === (streamingParts.length - 1)
              return part.kind === 'code' ? (
                <div key={`stream-${index}-${msg.streamingChunkIndex ?? 0}`} className={isLast ? 'chunk-fadein' : undefined}>
                  <MonacoCodeBlock code={part.code} lang={part.lang} />
                </div>
              ) : (
                <div
                  key={`stream-${index}-${msg.streamingChunkIndex ?? 0}`}
                  className={isLast ? 'chunk-fadein' : undefined}
                  dangerouslySetInnerHTML={{ __html: part.html }}
                />
              )
            })}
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
        {msg.tool_calls && msg.tool_calls.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1">
            {msg.tool_calls.map((toolCall) => (
              <span
                key={toolCall.id}
                className="inline-flex items-center gap-1 rounded-lg border border-primary/20 bg-primary/10 px-2 py-0.5 font-mono text-[10px] text-primary/80"
              >
                {formatAiToolDisplayName(toolCall.function.name)}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  )
})

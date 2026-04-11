import { ArrowUpToLine, Bot, Check, Copy } from 'lucide-react'
import { memo, useState } from 'react'
import { createPortal } from 'react-dom'
import { Editor, loader } from '@monaco-editor/react'
import { useAppStore } from '../../store/appStore'
import { useThemeStore } from '../../store/themeStore'
import type { SandboxTableData } from '../../lib/apiTypes'
import type { LocalMessage, Plan, PlanStep } from './types'

loader.config({ paths: { vs: '/monaco/vs' } })
function MonacoCodeBlock({ code, lang }: { code: string; lang: string }) {
  const { themeId } = useThemeStore((s) => ({ themeId: s.themeId }), (a, b) => a.themeId === b.themeId)
  const monacoTheme = themeId === 'light-pro' ? 'tv-light' : themeId === 'contrast' ? 'tv-contrast' : 'tv-dark'
  const language = lang === 'pine' || lang === '' || lang === 'pinescript' ? 'pine' : lang || 'plaintext'
  const isPine = language === 'pine'
  const lineCount = code.split('\n').length
  const height = Math.min(Math.max(lineCount * 19 + 24, 60), 520)
  const [copied, setCopied] = useState(false)
  const [sent, setSent] = useState(false)
  const setCode = useAppStore((s) => s.setCode)

  const handleCopy = () => {
    navigator.clipboard.writeText(code).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    }).catch(() => {})
  }

  const handleSendToEditor = () => {
    setCode(code)
    setSent(true)
    setTimeout(() => setSent(false), 1500)
  }

  return (
    <div className="my-2 overflow-hidden rounded-xl border border-border/50">
      {isPine && (
        <div className="flex items-center justify-between border-b border-border/40 bg-[hsl(var(--surface-soft)/0.6)] px-3 py-1">
          <span className="font-mono text-[10px] text-muted-foreground/60">pine script</span>
          <div className="flex items-center gap-1">
            <button
              onClick={handleCopy}
              title="Копировать код"
              className="flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] text-muted-foreground hover:bg-border/40 hover:text-foreground transition-colors"
            >
              {copied ? <Check size={11} className="text-green-400" /> : <Copy size={11} />}
              {copied ? 'Скопировано' : 'Копировать'}
            </button>
            <button
              onClick={handleSendToEditor}
              title="Отправить в редактор"
              className="flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] text-muted-foreground hover:bg-primary/20 hover:text-primary transition-colors"
            >
              {sent ? <Check size={11} className="text-green-400" /> : <ArrowUpToLine size={11} />}
              {sent ? 'Отправлено' : 'В редактор'}
            </button>
          </div>
        </div>
      )}
      <div style={{ height }}>
        <Editor
          height={height}
          width="100%"
          language={language}
          theme={monacoTheme}
          value={code}
          options={{
            readOnly: true,
            minimap: { enabled: false },
            fontSize: 12,
            fontFamily: 'Cascadia Code, Consolas, monospace',
            lineNumbers: 'on',
            scrollBeyondLastLine: false,
            automaticLayout: true,
            wordWrap: 'off',
            folding: false,
            lineDecorationsWidth: 0,
            overviewRulerLanes: 0,
            hideCursorInOverviewRuler: true,
            scrollbar: { vertical: 'auto', horizontal: 'auto', verticalScrollbarSize: 6, horizontalScrollbarSize: 6 },
            padding: { top: 8, bottom: 8 },
            contextmenu: false,
            domReadOnly: true,
            renderLineHighlight: 'none',
            guides: { indentation: true },
          }}
        />
      </div>
    </div>
  )
}

// ─── Markdown renderer ────────────────────────────────────────────────────────

type MdPart =
  | { kind: 'html'; html: string }
  | { kind: 'code'; code: string; lang: string }

function parseMd(text: string): MdPart[] {
  const parts: MdPart[] = []
  const re = /```(\w*)\n?([\s\S]*?)```/g
  let last = 0
  let m: RegExpExecArray | null
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) {
      parts.push({ kind: 'html', html: renderInlineMd(text.slice(last, m.index)) })
    }
    parts.push({ kind: 'code', code: m[2].replace(/\n$/, ''), lang: m[1] })
    last = m.index + m[0].length
  }
  if (last < text.length) {
    parts.push({ kind: 'html', html: renderInlineMd(text.slice(last)) })
  }
  return parts
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function renderInlineMd(text: string): string {
  return escapeHtml(text)
    .replace(/`([^`]+)`/g, '<code class="ai-inline-code">$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>')
    .replace(/^### (.+)$/gm, '<h3 class="ai-h3">$1</h3>')
    .replace(/^## (.+)$/gm, '<h2 class="ai-h2">$1</h2>')
    .replace(/^# (.+)$/gm, '<h1 class="ai-h1">$1</h1>')
    .replace(/^(\d+)\. (.+)$/gm, '<oli>$2</oli>')
    .replace(/^- (.+)$/gm, '<uli>$1</uli>')
    .replace(/(<oli>[\s\S]*?<\/oli>(\s*<oli>[\s\S]*?<\/oli>)*)/g, (m) =>
      '<ol class="ai-ol">' + m.replace(/<oli>([\s\S]*?)<\/oli>/g, '<li class="ai-li">$1</li>') + '</ol>'
    )
    .replace(/(<uli>[\s\S]*?<\/uli>(\s*<uli>[\s\S]*?<\/uli>)*)/g, (m) =>
      '<ul class="ai-ul">' + m.replace(/<uli>([\s\S]*?)<\/uli>/g, '<li class="ai-li">$1</li>') + '</ul>'
    )
    .replace(/(https?:\/\/[^\s<"]+)/g, '<a href="$1" target="_blank" rel="noopener" class="text-primary/80 underline underline-offset-2 hover:text-primary break-all">$1</a>')
    .replace(/\n{2,}/g, '</p><p class="ai-p">')
    .replace(/\n/g, '<br/>')
}

// ─── Message bubble ───────────────────────────────────────────────────────────

function SandboxImages({ images }: { images: string[] }) {
  const [lightbox, setLightbox] = useState<string | null>(null)
  return (
    <>
      <div className="mt-2 space-y-2">
        {images.map((b64, i) => (
          <img
            key={i}
            src={`data:image/png;base64,${b64}`}
            alt={`Chart ${i + 1}`}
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
          <div className="relative" onClick={(e) => e.stopPropagation()}>
            <img
              src={`data:image/png;base64,${lightbox}`}
              alt="Chart fullscreen"
              className="max-h-[90vh] max-w-[90vw] rounded-xl border border-border/30 shadow-2xl"
            />
            <button
              onClick={() => setLightbox(null)}
              className="absolute -right-3 -top-3 flex h-7 w-7 items-center justify-center rounded-full bg-background/90 border border-border/50 text-foreground/70 hover:text-foreground shadow-lg"
            >
              ✕
            </button>
          </div>
        </div>,
        document.body
      )}
    </>
  )
}

function SandboxTables({ tables }: { tables: SandboxTableData[] }) {
  return (
    <div className="mt-2 space-y-3">
      {tables.map((tbl, i) => (
        <div key={i} className="overflow-auto rounded-lg border border-border/40">
          {tbl.title && (
            <div className="border-b border-border/30 bg-[hsl(var(--surface-soft)/0.5)] px-3 py-1.5 text-[11px] font-semibold text-foreground/80">
              {tbl.title}
            </div>
          )}
          <table className="w-full text-left text-[11px]">
            <thead>
              <tr className="border-b border-border/30 bg-[hsl(var(--surface-soft)/0.3)]">
                {tbl.headers.map((h, j) => (
                  <th key={j} className="px-2 py-1.5 font-semibold text-foreground/70">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {tbl.rows.slice(0, 100).map((row, ri) => (
                <tr key={ri} className="border-b border-border/20 hover:bg-[hsl(var(--surface-soft)/0.2)]">
                  {row.map((cell, ci) => (
                    <td key={ci} className="px-2 py-1 font-mono text-foreground/80">
                      {cell == null ? <span className="text-muted-foreground/50">—</span> : String(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {tbl.rows.length > 100 && (
            <div className="px-2 py-1 text-[10px] text-muted-foreground">
              Showing 100 of {tbl.rows.length} rows
            </div>
          )}
        </div>
      ))}
    </div>
  )
}

export function PlanView({ plan }: { plan: Plan }) {
  const statusIcon = (s: PlanStep['status']) => {
    if (s === 'done') return <span className="text-[hsl(var(--tv-green))]">✓</span>
    if (s === 'in_progress') return <span className="animate-pulse text-primary">●</span>
    return <span className="text-muted-foreground/50">○</span>
  }
  return (
    <div className="mt-2 rounded-xl border border-primary/20 bg-[hsl(var(--primary)/0.05)] px-3 py-2">
      <div className="mb-1.5 text-[11px] font-semibold text-primary/80">{plan.title}</div>
      <div className="space-y-1">
        {plan.steps.map((step, i) => (
          <div key={i} className={`flex items-center gap-2 text-[12px] ${step.status === 'done' ? 'text-muted-foreground line-through' : 'text-foreground/85'}`}>
            {statusIcon(step.status)}
            <span>{step.title}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

function ToolResultContent({ content }: { content: string }) {
  const [expanded, setExpanded] = useState(false)
  const isLong = content.length > 600
  const displayed = !isLong || expanded ? content : content.slice(0, 600) + '…'
  return (
    <div className="mt-1">
      <div
        className="ai-prose text-[12px] text-foreground/80 break-words"
        dangerouslySetInnerHTML={{ __html: renderInlineMd(displayed) }}
      />
      {isLong && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="mt-1 text-[10px] text-primary/60 hover:text-primary cursor-pointer"
        >
          {expanded ? 'show less ▲' : 'show more ▼'}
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
              <ToolResultContent content={msg.content} />
            )}
            {(msg.images?.length || msg.tables?.length) && msg.content && (
              <details className="mt-1">
                <summary className="cursor-pointer text-[10px] text-muted-foreground/60 hover:text-muted-foreground">raw output</summary>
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
  const baseParts = isUser ? null : parseMd(baseContent)
  const streamingParts = isStreaming ? parseMd(streamingChunk) : null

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
          <div className="ai-prose break-words min-w-0">
            {baseParts?.map((part, i) => {
              return part.kind === 'code' ? (
                <MonacoCodeBlock key={`base-${i}`} code={part.code} lang={part.lang} />
              ) : (
                <div
                  key={`base-${i}`}
                  dangerouslySetInnerHTML={{ __html: part.html }}
                />
              )
            })}
            {streamingParts?.map((part, i) => {
              const isLast = i === (streamingParts.length - 1)
              return part.kind === 'code' ? (
                <div key={`stream-${i}-${msg.streamingChunkIndex ?? 0}`} className={isLast ? 'chunk-fadein' : undefined}>
                  <MonacoCodeBlock code={part.code} lang={part.lang} />
                </div>
              ) : (
                <div
                  key={`stream-${i}-${msg.streamingChunkIndex ?? 0}`}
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
            {msg.tool_calls.map((tc) => (
              <span
                key={tc.id}
                className="inline-flex items-center gap-1 rounded-lg border border-primary/20 bg-primary/10 px-2 py-0.5 font-mono text-[10px] text-primary/80"
              >
                ⚙ {tc.function.name}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  )
})


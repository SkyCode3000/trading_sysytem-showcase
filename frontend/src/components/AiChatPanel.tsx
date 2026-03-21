import {
  Bot,
  ChevronDown,
  Square,
  Key,
  Plus,
  Send,
  Trash2,
  Copy,
  Check,
  ArrowUpToLine,
} from 'lucide-react'
import {
  memo,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react'
import { createPortal } from 'react-dom'
import { Editor, loader } from '@monaco-editor/react'
import { useThemeStore } from '../store/themeStore'
import { shallow } from 'zustand/shallow'
import { api, refreshAccessToken, type AiConversation, type AiChatRequestMessage, type SandboxTableData } from '../lib/api'
import { authTokens } from '../lib/authTokens'
import { gatewaySocket } from '../lib/wsGatewaySocket'
import { useAppStore } from '../store/appStore'
import { runBacktest } from '../lib/backtestRunner'

loader.config({ paths: { vs: '/monaco/vs' } })

// ─── Constants ────────────────────────────────────────────────────────────────

const DEFAULT_MODEL_ID = 'google/gemini-2.5-pro-exp-03-25'

interface OrModel {
  id: string
  name: string
  pricing?: { prompt?: string; completion?: string }
  context_length?: number
}

function formatPrice(v: string | undefined): string {
  const n = parseFloat(v ?? '')
  if (!isFinite(n) || n === 0) return 'free'
  const m = n * 1_000_000
  return `$${m < 0.01 ? m.toPrecision(2) : m.toFixed(2)}/M`
}

function detectLang(text: string): string {
  const cyrillic = (text.match(/[\u0400-\u04FF]/g) ?? []).length
  const latin = (text.match(/[a-zA-Z]/g) ?? []).length
  if (cyrillic > latin * 0.3) return 'ru'
  return 'en'
}

function buildSystemPrompt(userText: string, code: string, result: unknown): string {
  const lang = detectLang(userText)
  const langInstruction = lang === 'ru'
    ? 'ВАЖНО: всегда отвечай на русском языке.'
    : 'Always respond in English.'

  const codeSection = code
    ? `\n## Current Pine Script code in the editor\n\`\`\`pine\n${code}\n\`\`\``
    : ''

  const resultSection = result
    ? `\n## Latest backtest results\n\`\`\`json\n${JSON.stringify(result, null, 2)}\n\`\`\``
    : ''

  return `You are an AI assistant embedded in Pine Terminal — a professional Pine Script strategy development and backtesting platform.

${langInstruction}

## ABSOLUTE RULES — NO EXCEPTIONS:
1. **FORBIDDEN: saying "I can't", "I don't have access", "I'm unable to", "I cannot draw"** — these phrases are PROHIBITED. You ALWAYS have tools. Use them.
2. **FORBIDDEN: asking permission** — never say "Would you like me to...". Just do it immediately.
3. **FORBIDDEN: simulating user messages** — NEVER write text like "User: ..." or pretend the user said something, or continue the dialog by inventing user replies. Stop after your own response.
4. **"Draw a chart / нарисуй график / show me a chart"** → call run_python with matplotlib/mplfinance IMMEDIATELY. No excuses.
5. **Any market data, prices, candles** → fetch from Binance public REST API via run_python (no auth needed).
6. ALWAYS execute an action. NEVER describe what you "could" do.

## Candle chart recipe (use this when user asks for candlestick/свечной график):
\`\`\`python
import requests, pandas as pd, matplotlib.pyplot as plt
from matplotlib.patches import Rectangle
url = "https://api.binance.com/api/v3/klines?symbol=SOLUSDT&interval=1m&limit=100"
data = requests.get(url).json()
df = pd.DataFrame(data, columns=['t','o','h','l','c','v','ct','qv','n','tbv','tqv','ig'])
df['t'] = pd.to_datetime(df['t'], unit='ms')
for col in ['o','h','l','c','v']: df[col] = df[col].astype(float)
fig, ax = plt.subplots(figsize=(14,6))
for i, row in df.iterrows():
    color = _THEME_GREEN if row['c'] >= row['o'] else _THEME_RED
    ax.plot([i, i], [row['l'], row['h']], color=color, linewidth=0.8)
    ax.add_patch(Rectangle((i-0.3, min(row['o'],row['c'])), 0.6, abs(row['c']-row['o']), color=color))
ax.set_title('SOLUSDT 1m'); ax.set_xticks([]); plt.tight_layout(); plt.show()
\`\`\`

## Available tools:

### Pine Script tools
- get_current_code: Get the current Pine Script code from the editor
- set_code: Replace the Pine Script code in the editor
- run_backtest: Run a backtest with the current strategy code
- get_backtest_results: Get the latest backtest metrics
- get_trades: Get the list of trades from the last backtest

### Analysis & visualization tools (USE THESE FOR ALL CHARTS/DATA)
- **run_python**: Execute Python. Has pandas, numpy, matplotlib, mplfinance, requests. **This is how you draw ANY chart.** For crypto candles/prices use Binance public API (https://api.binance.com/api/v3/klines — no auth needed).
- web_search: Search the internet
- fetch_url: Fetch a URL

### Planning tools
- create_plan / update_plan: For complex multi-step tasks

## Decision table:
| User request | Action |
|---|---|
| "нарисуй график / draw a chart / show candles" | run_python with mplfinance or matplotlib |
| "цена / price / market data" | run_python + Binance API |
| "топ волатильных / top volatile" | run_python + https://api.binance.com/api/v3/ticker/24hr |
| "создай стратегию / write strategy" | set_code |
| "запусти бэктест / run backtest" | run_backtest |
| "новости / news" | web_search |

**If web_search fails or returns nothing → immediately switch to run_python with requests.**

Always be concise. Do not ask for permission to use tools — just use them.

## Tool result handling:
- After run_python produces a chart — respond with brief text summary. Do NOT call run_python again unless user asks.
- Never call the same tool twice in a row unless the first call errored.${codeSection}${resultSection}`
}

// ─── Tool definitions (OpenRouter format) ─────────────────────────────────────

const AI_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'get_current_code',
      description: 'Get the current Pine Script code from the editor',
      parameters: { type: 'object', properties: {}, required: [] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'set_code',
      description: 'Replace the Pine Script code in the editor with new code',
      parameters: {
        type: 'object',
        properties: {
          code: { type: 'string', description: 'The Pine Script v5 code to set' },
        },
        required: ['code'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'run_backtest',
      description: 'Run a backtest with the current strategy code',
      parameters: {
        type: 'object',
        properties: {
          symbol: { type: 'string', description: 'Trading symbol, e.g. BTCUSDT' },
          timeframe: { type: 'string', description: 'Timeframe, e.g. 1h, 4h, 1d' },
        },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_backtest_results',
      description: 'Get the latest backtest metrics and performance results',
      parameters: { type: 'object', properties: {}, required: [] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_trades',
      description: 'Get the list of trades from the latest backtest',
      parameters: { type: 'object', properties: {}, required: [] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'run_python',
      description: 'Execute a Python script. Has access to pandas, numpy, matplotlib, requests, etc. Use display(dataframe) for tables, plt.show() for charts. Returns stdout, images, and tables.',
      parameters: {
        type: 'object',
        properties: {
          code: { type: 'string', description: 'Python code to execute' },
          timeout_secs: { type: 'number', description: 'Timeout in seconds (max 60, default 30)' },
        },
        required: ['code'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'web_search',
      description: 'Search the internet for information. Returns a list of results with title, URL, and snippet.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Search query' },
          num_results: { type: 'number', description: 'Number of results (max 10, default 5)' },
        },
        required: ['query'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'fetch_url',
      description: 'Fetch the text content of a URL. Useful for reading web pages, APIs, documentation.',
      parameters: {
        type: 'object',
        properties: {
          url: { type: 'string', description: 'URL to fetch' },
        },
        required: ['url'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_plan',
      description: 'Create a multi-step plan for a complex task. Each step has a title and status.',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'Plan title' },
          steps: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                title: { type: 'string', description: 'Step title' },
                status: { type: 'string', enum: ['pending', 'in_progress', 'done'], description: 'Step status' },
              },
              required: ['title'],
            },
            description: 'List of plan steps',
          },
        },
        required: ['title', 'steps'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'update_plan',
      description: 'Update the status of one or more steps in the current plan.',
      parameters: {
        type: 'object',
        properties: {
          updates: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                step_index: { type: 'number', description: '0-based step index' },
                status: { type: 'string', enum: ['pending', 'in_progress', 'done'] },
              },
              required: ['step_index', 'status'],
            },
          },
        },
        required: ['updates'],
      },
    },
  },
]

// ─── Types ────────────────────────────────────────────────────────────────────

interface PlanStep {
  title: string
  status: 'pending' | 'in_progress' | 'done'
}

interface Plan {
  title: string
  steps: PlanStep[]
}

interface LocalMessage {
  id: string
  role: 'user' | 'assistant' | 'tool' | 'system'
  content: string
  tool_calls?: ToolCall[]
  tool_call_id?: string
  name?: string
  isStreaming?: boolean
  streamingChunk?: string
  streamingChunkIndex?: number
  hasStreamed?: boolean
  images?: string[]
  tables?: SandboxTableData[]
  plan?: Plan
  codePreview?: string
}

interface ToolCall {
  id: string
  type: 'function'
  function: {
    name: string
    arguments: string
  }
}

// ─── Monaco read-only code block ─────────────────────────────────────────────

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

function PlanView({ plan }: { plan: Plan }) {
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

const MessageBubble = memo(function MessageBubble({ msg }: { msg: LocalMessage }) {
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


// ─── Main component ───────────────────────────────────────────────────────────

export default function AiChatPanel({ onOpenSettings, settingsRevision }: { onOpenSettings?: () => void; settingsRevision?: number }) {
  const { code, setCode, symbol, timeframe, result } = useAppStore(
    (state) => ({
      code: state.code,
      setCode: state.setCode,
      symbol: state.symbol,
      timeframe: state.timeframe,
      result: state.result,
    }),
    shallow
  )

  const [conversations, setConversations] = useState<AiConversation[]>([])
  const [activeConvId, setActiveConvIdRaw] = useState<string | null>(() =>
    localStorage.getItem('ai_active_conv_id')
  )
  const setActiveConvId = (id: string | null) => {
    setActiveConvIdRaw(id)
    if (id) localStorage.setItem('ai_active_conv_id', id)
    else localStorage.removeItem('ai_active_conv_id')
  }
  const [messages, setMessages] = useState<LocalMessage[]>([])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [convDropdownOpen, setConvDropdownOpen] = useState(false)
  const convDropdownRef = useRef<HTMLDivElement>(null)
  const [selectedModel, setSelectedModel] = useState(DEFAULT_MODEL_ID)
  const [modelMenuOpen, setModelMenuOpen] = useState(false)
  const [orModels, setOrModels] = useState<OrModel[]>([])
  const [modelsLoading, setModelsLoading] = useState(false)
  const [modelSearch, setModelSearch] = useState('')
  const modelMenuRef = useRef<HTMLDivElement>(null)
  const [hasToken, setHasToken] = useState(false)
  const [wsRequestId, setWsRequestId] = useState<string | null>(null)
  const [currentPlan, setCurrentPlan] = useState<Plan | null>(null)

  const messagesEndRef = useRef<HTMLDivElement>(null)
  const messagesContainerRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const wsRequestIdRef = useRef<string | null>(null)
  const autoScrollRef = useRef(true)

  useEffect(() => {
    wsRequestIdRef.current = wsRequestId
  }, [wsRequestId])

  useEffect(() => {
    return () => {
      if (wsRequestIdRef.current) {
        gatewaySocket.cancelAiChat(wsRequestIdRef.current)
      }
    }
  }, [])

  // Close dropdowns on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (modelMenuRef.current && !modelMenuRef.current.contains(e.target as Node)) {
        setModelMenuOpen(false)
      }
      if (convDropdownRef.current && !convDropdownRef.current.contains(e.target as Node)) {
        setConvDropdownOpen(false)
      }
    }
    if (modelMenuOpen || convDropdownOpen) document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [modelMenuOpen, convDropdownOpen])

  const loadOrModels = useCallback(async () => {
    if (orModels.length > 0) return
    setModelsLoading(true)
    try {
      const res = await api.listAiModels()
      const sorted = (res.data ?? []).sort((a: OrModel, b: OrModel) =>
        (a.name ?? a.id).localeCompare(b.name ?? b.id)
      )
      setOrModels(sorted)
    } catch { /* ignore */ }
    finally { setModelsLoading(false) }
  }, [orModels.length])

  // Load settings on mount and when settings change
  useEffect(() => {
    let cancelled = false
    api.getAiSettings()
      .then((s) => {
        setHasToken(!!s.openrouter_token)
        if (s.selected_model) {
          // Validate model id looks like "provider/model-name", not a corrupted value
          const isValidModel = /^[\w.-]+\/[\w.\-:]+$/.test(s.selected_model)
          setSelectedModel(isValidModel ? s.selected_model : DEFAULT_MODEL_ID)
        }
      })
      .catch(() => {
        if (!cancelled) {
          setHasToken(false)
        }
      })
    return () => {
      cancelled = true
    }
  }, [settingsRevision])

  // Load conversations on mount
  useEffect(() => {
    api.listConversations()
      .then((list) => {
        setConversations(list)
        const savedId = localStorage.getItem('ai_active_conv_id')
        const savedExists = savedId && list.some((c) => c.id === savedId)
        if (!savedExists && list.length > 0) {
          // Pick first conversation that has messages (or just first)
          setActiveConvId(list[0].id)
        }
      })
      .catch(() => {})
  }, [])

  // Load messages when conversation changes
  useEffect(() => {
    if (wsRequestIdRef.current) {
      gatewaySocket.cancelAiChat(wsRequestIdRef.current)
      wsRequestIdRef.current = null
      setWsRequestId(null)
      setLoading(false)
    }
    if (!activeConvId) {
      setMessages([])
      setCurrentPlan(null)
      return
    }
    let cancelled = false
      api.listMessages(activeConvId)
        .then((msgs) => {
          if (cancelled) return
        let restoredPlan: Plan | null = null
        const nextMessages = msgs.map((m) => {
          // Decode images/tables stored in tool_calls metadata for tool messages
          let images: string[] | undefined
          let tables: SandboxTableData[] | undefined
          let toolCalls: ToolCall[] | undefined
          let codePreview: string | undefined
          const msgName = (m as { name?: string }).name
          if (m.role === 'tool' && m.tool_calls) {
            const tc = m.tool_calls as { _images?: string[]; _tables?: SandboxTableData[] }
            images = tc._images
            tables = tc._tables
          } else {
            toolCalls = m.tool_calls as ToolCall[] | undefined
          }
          // Restore codePreview for set_code tool results stored in DB
          if (m.role === 'tool' && msgName === 'set_code') {
            try {
              const parsed = JSON.parse(m.content) as { code?: string }
              if (parsed.code) codePreview = parsed.code
            } catch { /* legacy messages without JSON content */ }
          }
          // Restore plan for create_plan/update_plan tool results stored in DB
          let plan: Plan | undefined
          if (m.role === 'tool' && (msgName === 'create_plan' || msgName === 'update_plan')) {
            try {
              const parsed = JSON.parse(m.content) as { _plan?: Plan }
              if (parsed._plan) {
                plan = parsed._plan
                restoredPlan = parsed._plan
              }
            } catch { /* legacy */ }
          }
          return {
            id: m.id,
            role: m.role as LocalMessage['role'],
            content: m.content,
            tool_calls: toolCalls,
            tool_call_id: m.tool_call_id,
            name: msgName,
            images,
            tables,
            codePreview,
            plan,
          }
        })
          setMessages(nextMessages)
          setCurrentPlan(restoredPlan)
        })
        .catch(() => {
          if (!cancelled) {
            setMessages([])
            setCurrentPlan(null)
          }
        })
    return () => {
      cancelled = true
    }
  }, [activeConvId])

  const scrollToBottom = useCallback((behavior: ScrollBehavior = 'smooth') => {
    messagesEndRef.current?.scrollIntoView({ behavior })
  }, [])

  const isNearBottom = useCallback(() => {
    const c = messagesContainerRef.current
    if (!c) return true
    return c.scrollHeight - c.scrollTop - c.clientHeight < 120
  }, [])

  // Track if user stays near bottom, so we can preserve manual scroll when reading history
  useEffect(() => {
    const c = messagesContainerRef.current
    if (!c) return
    const updatePinned = () => {
      autoScrollRef.current = isNearBottom()
    }
    updatePinned()
    c.addEventListener('scroll', updatePinned, { passive: true })
    return () => c.removeEventListener('scroll', updatePinned)
  }, [isNearBottom])

  const scrollIfNeeded = useCallback(() => {
    if (autoScrollRef.current) {
      scrollToBottom('instant')
    }
  }, [scrollToBottom])

  // Auto-scroll when messages change if user is near bottom
  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      scrollIfNeeded()
      requestAnimationFrame(scrollIfNeeded)
    })
    return () => cancelAnimationFrame(raf)
  }, [messages, scrollIfNeeded])

  // Keep scroll at bottom after DOM/content mutations inside the chat area (e.g. monaco/code rendering)
  useEffect(() => {
    const c = messagesContainerRef.current
    if (!c) return

    const observer = new MutationObserver(() => {
      if (autoScrollRef.current) {
        requestAnimationFrame(scrollIfNeeded)
      }
    })
    observer.observe(c, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
    })

    return () => observer.disconnect()
  }, [scrollIfNeeded])

  const autoResizeTextarea = useCallback(() => {
    const ta = textareaRef.current
    if (!ta) return
    ta.style.height = 'auto'
    ta.style.height = `${Math.min(ta.scrollHeight, 120)}px`
  }, [])

  // ─── Frontend-only tool execution ───────────────────────────────────────────

  const executeFrontendTool = useCallback(async (name: string, argsStr: string): Promise<string> => {
    let args: Record<string, unknown> = {}
    try { args = JSON.parse(argsStr) } catch { /* ok */ }

    switch (name) {
      case 'get_current_code':
        return code || '// No code in editor'

      case 'set_code': {
        const newCode = args.code as string
        if (newCode) setCode(newCode)
        // Return code in content so it can be restored from DB history
        return JSON.stringify({ status: 'ok', code: newCode ?? '' })
      }

      case 'run_backtest': {
        const sym = (args.symbol as string) || symbol
        const tf = (args.timeframe as string) || timeframe
        try {
          // Always pass current code explicitly so we get fresh compile if set_code ran before this
          const currentCode = useAppStore.getState().code
          await runBacktest({ symbol: sym, timeframe: tf, historyScope: 'loaded', code: currentCode, forceCompile: true })
          const r = useAppStore.getState().result
          const m = r?.metrics
          if (!r) return 'Backtest complete. No result data available.'
          if (!m) {
            const trades = r.trades?.length ?? 0
            return `Backtest complete. Trades executed: ${trades}. No summary metrics returned — strategy may have 0 trades due to entry conditions not being met on this symbol/timeframe. Consider adjusting entry conditions or trying a different timeframe.`
          }
          return `Backtest complete: Net Profit ${m.netProfit?.toFixed(2)}, Return ${m.netProfitPercent?.toFixed(2)}%, Trades ${m.totalTrades}, Win Rate ${(m.winRate ?? 0).toFixed(1)}%, PF ${m.profitFactor?.toFixed(2)}, Max DD ${m.maxDrawdownPercent?.toFixed(2)}%`
        } catch (e: unknown) {
          return `Backtest failed: ${e instanceof Error ? e.message : String(e)}`
        }
      }

      case 'get_backtest_results': {
        const r = useAppStore.getState().result
        if (!r) return 'No backtest results available. Run a backtest first.'
        const m = r.metrics
        if (!m) {
          return JSON.stringify({
            total_trades: r.trades?.length ?? 0,
            note: 'metrics unavailable — 0 trades or strategy did not generate entries',
          }, null, 2)
        }
        return JSON.stringify({
          net_profit: m.netProfit, net_profit_percent: m.netProfitPercent,
          total_trades: m.totalTrades, winning_trades: m.winningTrades,
          losing_trades: m.losingTrades, win_rate: m.winRate,
          profit_factor: m.profitFactor, max_drawdown: m.maxDrawdown,
          max_drawdown_percent: m.maxDrawdownPercent,
        }, null, 2)
      }

      case 'get_trades': {
        const t = useAppStore.getState().result?.trades
        if (!t || t.length === 0) return 'No trades available.'
        return JSON.stringify(t.slice(0, 20), null, 2)
      }

      case 'create_plan': {
        const title = (args.title as string) || 'Plan'
        const rawSteps = (args.steps as { title: string; status?: string }[]) || []
        const plan: Plan = {
          title,
          steps: rawSteps.map((s) => ({
            title: s.title,
            status: (s.status as PlanStep['status']) || 'pending',
          })),
        }
        setCurrentPlan(plan)
        return JSON.stringify({ _plan: plan })
      }

      case 'update_plan': {
        const updates = (args.updates as { step_index: number; status: string }[]) || []
        let updatedPlan: Plan | null = null
        setCurrentPlan((prev) => {
          if (!prev) return prev
          const newSteps = [...prev.steps]
          for (const u of updates) {
            if (u.step_index >= 0 && u.step_index < newSteps.length) {
              newSteps[u.step_index] = { ...newSteps[u.step_index], status: u.status as PlanStep['status'] }
            }
          }
          updatedPlan = { ...prev, steps: newSteps }
          return updatedPlan
        })
        return JSON.stringify({ _plan: updatedPlan })
      }

      default:
        return `Unknown tool: ${name}`
    }
  }, [code, setCode, symbol, timeframe])

  // ─── Send message ───────────────────────────────────────────────────────────

  const sendMessage = useCallback(async (userText: string) => {
    if (!userText.trim() || loading) return
    if (!hasToken) { onOpenSettings?.(); return }

    let convId = activeConvId
    if (!convId) {
      try {
        const conv = await api.createConversation(userText.slice(0, 60))
        setConversations((prev) => [conv, ...prev])
        setActiveConvId(conv.id)
        convId = conv.id
      } catch {
        return
      }
    }

    const userMsg: LocalMessage = {
      id: `local-${Date.now()}`,
      role: 'user',
      content: userText,
    }
    setMessages((prev) => [...prev, userMsg])
    setInput('')
    setTimeout(autoResizeTextarea, 0)
    setLoading(true)
    setTimeout(() => scrollToBottom('smooth'), 0)

    // Proactively refresh access token before WS request to avoid Invalid token errors
    await refreshAccessToken().catch(() => {})

    // Build messages for the first round only (backend handles all subsequent rounds)
    const systemMsg: AiChatRequestMessage = { role: 'system', content: buildSystemPrompt(userText, code, result) }
    const historyForApi: AiChatRequestMessage[] = messages
      .filter((m) => m.role !== 'system' && !m.isStreaming)
      .map((m) => {
        const msg: AiChatRequestMessage = {
          role: m.role,
          // OpenRouter requires null (not empty string) for assistant content when tool_calls present
          content: (m.role === 'assistant' && !m.content && m.tool_calls?.length) ? null : m.content,
          tool_call_id: m.tool_call_id,
          name: m.name,
        }
        if (m.tool_calls && m.tool_calls.length > 0) {
          msg.tool_calls = m.tool_calls
        }
        return msg
      })
    const allMessages: AiChatRequestMessage[] = [
      systemMsg,
      ...historyForApi,
      { role: 'user', content: userText },
    ]

    // Track current active reqId so continuation can cancel the old timer
    let currentReqId: string | null = null

    let placeholderId = `streaming-${Date.now()}`
    setMessages((prev) => [...prev, {
      id: placeholderId, role: 'assistant' as const, content: '', isStreaming: true,
    }])

    let accContent = ''

    // Recursive handler for frontend tool rounds — used both for initial and continuation rounds
    const makeFrontendRoundHandlers = (currentModel: string, currentTools: unknown): Parameters<typeof gatewaySocket.sendAiChat>[2] => ({
        onChunk: (delta) => {
          if (!currentReqId || wsRequestIdRef.current !== currentReqId) return
          accContent += delta
          setMessages((prev) => prev.map((m) =>
            m.id === placeholderId
              ? {
                  ...m,
                  content: accContent,
                  streamingChunk: delta,
                  streamingChunkIndex: (m.streamingChunkIndex ?? 0) + 1,
                  hasStreamed: true,
                }
              : m
          ))
        },
      onToolCalls: (raw: unknown) => {
        if (!currentReqId || wsRequestIdRef.current !== currentReqId) return
        const p = raw as {
          tool_calls?: ToolCall[]
          needs_frontend?: boolean
          messages_so_far?: AiChatRequestMessage[]
          model?: string
          tools?: unknown
        }
        const toolCalls = (p.tool_calls ?? (raw as ToolCall[])) as ToolCall[]

        if (!p.needs_frontend) {
          if (accContent === '') {
            // No pre-tool text — keep placeholder active for next round, no badge needed
            // (tool_calls badge would be confusing on an otherwise empty bubble)
          } else {
            // Pre-tool text exists — freeze bubble with badge, open fresh placeholder for next round
            setMessages((prev) => prev.map((m) =>
              m.id === placeholderId
                ? { ...m, isStreaming: false, streamingChunk: undefined, streamingChunkIndex: undefined, hasStreamed: true, tool_calls: toolCalls }
                : m
            ))
            accContent = ''
            placeholderId = `streaming-${Date.now()}`
            setMessages((prev) => [...prev, { id: placeholderId, role: 'assistant', content: '', isStreaming: true }])
          }
          return
        }

        // Frontend tools: freeze current bubble with tool_calls badge
        setMessages((prev) => prev.map((m) =>
          m.id === placeholderId
            ? { ...m, isStreaming: false, streamingChunk: undefined, streamingChunkIndex: undefined, hasStreamed: true, tool_calls: toolCalls }
            : m
        ))

        const frontendTcs = toolCalls.filter((tc) =>
          ['set_code','run_backtest','get_current_code','get_backtest_results','get_trades','create_plan','update_plan']
            .includes(tc.function.name)
        )
        if (frontendTcs.length === 0) return

        ;(async () => {
          const nextMessages: AiChatRequestMessage[] = [...(p.messages_so_far ?? [])]

          for (const tc of frontendTcs) {
            const content = await executeFrontendTool(tc.function.name, tc.function.arguments)
            let codePreview: string | undefined
            let plan: Plan | undefined
            if (tc.function.name === 'set_code') {
              try { codePreview = (JSON.parse(tc.function.arguments) as { code?: string }).code } catch { /* ok */ }
            }
            if (tc.function.name === 'create_plan' || tc.function.name === 'update_plan') {
              try { plan = (JSON.parse(content) as { _plan?: Plan })._plan } catch { /* ok */ }
            }
            const toolMsg: LocalMessage = {
              id: `tool-${tc.id}`, role: 'tool', content, tool_call_id: tc.id, name: tc.function.name, codePreview, plan,
            }
            placeholderId = `streaming-${Date.now()}`
            setMessages((prev) => [...prev, toolMsg, {
              id: placeholderId, role: 'assistant', content: accContent = '', isStreaming: true,
            }])
            nextMessages.push({ role: 'tool', content, tool_call_id: tc.id, name: tc.function.name } as AiChatRequestMessage)
          }

          const nextModel = p.model ?? currentModel
          const nextTools = p.tools ?? currentTools
          // Cancel old request timer so it doesn't fire onError after we hand off to continuation
          if (currentReqId) gatewaySocket.cancelAiChat(currentReqId)
          // Remove any leftover streaming placeholders from the cancelled round
          setMessages((prev) => prev.filter((m) => !(m.isStreaming && m.content === '') || m.id === placeholderId))
          const nextReqId = gatewaySocket.sendAiChat(
            () => authTokens.getAccessToken(),
            { conversation_id: convId!, messages: nextMessages, model: nextModel, tools: nextTools, is_continuation: true },
            makeFrontendRoundHandlers(nextModel, nextTools),
          )
          currentReqId = nextReqId
          wsRequestIdRef.current = nextReqId
          setWsRequestId(nextReqId)
        })()
      },
      onToolResult: (toolCallId: string, tn: string, content: string, images: unknown[], tables: unknown[]) => {
        if (!currentReqId || wsRequestIdRef.current !== currentReqId) return
        const msgId = `tool-${toolCallId}`
        let codePreview: string | undefined
        if (tn === 'set_code') {
          try { codePreview = (JSON.parse(content) as { code?: string }).code } catch { /* ok */ }
        }
        const toolMsg: LocalMessage = {
          id: msgId, role: 'tool', content, tool_call_id: toolCallId, name: tn,
          images: (images as string[]).length > 0 ? images as string[] : undefined,
          tables: (tables as SandboxTableData[]).length > 0 ? tables as SandboxTableData[] : undefined,
          codePreview,
        }
        setMessages((prev) => {
          if (prev.some((m) => m.id === msgId)) return prev // deduplicate
          accContent = ''
          // Insert toolMsg just before the current streaming placeholder (don't create a new one)
          const idx = prev.findIndex((m) => m.id === placeholderId)
          if (idx >= 0) {
            const next = [...prev]
            next.splice(idx, 0, toolMsg)
            return next
          }
          // Fallback: placeholder gone, create fresh one
          placeholderId = `streaming-${Date.now()}`
          return [...prev, toolMsg, { id: placeholderId, role: 'assistant' as const, content: '', isStreaming: true }]
        })
      },
      onDone: () => {
        if (!currentReqId || wsRequestIdRef.current !== currentReqId) return
        wsRequestIdRef.current = null
        setMessages((prev) => prev
          .filter((m) => !(m.id === placeholderId && m.content === '' && m.isStreaming))
          .filter((m) => !(m.role === 'assistant' && m.content === '' && !m.isStreaming))
          .map((m) => m.id === placeholderId
            ? { ...m, isStreaming: false, streamingChunk: undefined, streamingChunkIndex: undefined }
            : m
          )
        )
        setWsRequestId(null)
        setLoading(false)
      },
      onError: (errMsg) => {
        if (!currentReqId || wsRequestIdRef.current !== currentReqId) return
        wsRequestIdRef.current = null
        setWsRequestId(null)
        setLoading(false)
        setMessages((prev) => prev.map((m) =>
          m.isStreaming
            ? { ...m, content: `Error: ${errMsg}`, isStreaming: false, streamingChunk: undefined, streamingChunkIndex: undefined }
            : m
        ))
      },
    })

    const reqId = gatewaySocket.sendAiChat(
      () => authTokens.getAccessToken(),
      {
        conversation_id: convId!,
        messages: allMessages,
        model: selectedModel,
        tools: AI_TOOLS,
      },
      makeFrontendRoundHandlers(selectedModel, AI_TOOLS),
    )
    currentReqId = reqId
    wsRequestIdRef.current = reqId
    setWsRequestId(reqId)

    if (messages.length === 0) {
      api.updateConversation(convId!, userText.slice(0, 60)).then((updated) => {
        setConversations((prev) => prev.map((c) => (c.id === updated.id ? updated : c)))
      }).catch(() => {})
    }
  }, [loading, hasToken, activeConvId, messages, selectedModel, autoResizeTextarea, code, result, scrollToBottom, executeFrontendTool, onOpenSettings])

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      void sendMessage(input)
    }
  }

  const handleNewConversation = async () => {
    try {
      const conv = await api.createConversation()
      setConversations((prev) => [conv, ...prev])
      setActiveConvId(conv.id)
      setMessages([])
      setCurrentPlan(null)
    } catch { /* ok */ }
  }

  const handleDeleteConversation = async (id: string) => {
    try {
      await api.deleteConversation(id)
      const remaining = conversations.filter((c) => c.id !== id)
      setConversations(remaining)
      if (activeConvId === id) {
        if (wsRequestIdRef.current) {
          gatewaySocket.cancelAiChat(wsRequestIdRef.current)
          wsRequestIdRef.current = null
          setWsRequestId(null)
          setLoading(false)
        }
        setActiveConvId(remaining[0]?.id ?? null)
        if (remaining.length === 0) {
          setMessages([])
          setCurrentPlan(null)
        }
      }
    } catch { /* ok */ }
  }

  const handleStop = () => {
    if (wsRequestId) {
      gatewaySocket.cancelAiChat(wsRequestId)
      wsRequestIdRef.current = null
      setWsRequestId(null)
    }
    setLoading(false)
    setMessages((prev) => prev.map((m) => m.isStreaming ? { ...m, isStreaming: false } : m))
  }

  const selectedModelName = orModels.find((m) => m.id === selectedModel)?.name ?? selectedModel.split('/').pop() ?? selectedModel
  const filteredModels = orModels.filter((m) =>
    (m.name ?? m.id).toLowerCase().includes(modelSearch.toLowerCase()) ||
    m.id.toLowerCase().includes(modelSearch.toLowerCase())
  )

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Header */}
      <div className="flex flex-shrink-0 items-center gap-2 border-b border-border/50 px-3 py-2">
        <div className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-lg bg-[linear-gradient(135deg,hsl(var(--primary)),hsl(var(--tv-blue)))]">
          <Bot size={13} className="text-primary-foreground" />
        </div>

        {/* Conversation dropdown */}
        <div ref={convDropdownRef} className="relative min-w-0 flex-1">
          <button
            type="button"
            onClick={() => setConvDropdownOpen((v) => !v)}
            className="flex w-full items-center gap-1 rounded-xl px-2 py-1 text-xs font-medium text-foreground hover:bg-[hsl(var(--surface-soft)/0.6)] truncate"
          >
            <span className="min-w-0 flex-1 truncate text-left">
              {conversations.find((c) => c.id === activeConvId)?.title ?? 'New conversation'}
            </span>
            <ChevronDown size={12} className={`flex-shrink-0 text-muted-foreground transition-transform ${convDropdownOpen ? 'rotate-180' : ''}`} />
          </button>

          {convDropdownOpen && (
            <div className="absolute left-0 top-full z-30 mt-1 w-64 overflow-hidden rounded-2xl border border-border/70 bg-[hsl(var(--surface)/0.98)] shadow-xl backdrop-blur-xl">
              <div className="flex items-center justify-between border-b border-border/40 px-3 py-2">
                <span className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">Conversations</span>
                <button
                  type="button"
                  onClick={() => { void handleNewConversation(); setConvDropdownOpen(false) }}
                  className="flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-muted-foreground hover:bg-[hsl(var(--surface-soft)/0.6)] hover:text-foreground"
                >
                  <Plus size={11} />
                  New
                </button>
              </div>
              <div className="max-h-56 overflow-y-auto">
                {conversations.length === 0 && (
                  <p className="px-3 py-3 text-xs text-muted-foreground">No conversations yet</p>
                )}
                {conversations.map((c) => (
                  <div
                    key={c.id}
                    className={`group flex cursor-pointer items-center gap-2 px-3 py-2 text-xs transition ${
                      c.id === activeConvId
                        ? 'bg-primary/10 text-foreground'
                        : 'text-muted-foreground hover:bg-[hsl(var(--surface-soft)/0.5)] hover:text-foreground'
                    }`}
                    onClick={() => { setActiveConvId(c.id); setConvDropdownOpen(false) }}
                  >
                    <span className="min-w-0 flex-1 truncate">{c.title}</span>
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); void handleDeleteConversation(c.id) }}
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

      {/* Chat area */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          {/* No token warning */}
          {!hasToken && (
            <div className="m-3 rounded-2xl border border-primary/20 bg-primary/5 p-4 text-center">
              <Key size={20} className="mx-auto mb-2 text-primary/60" />
              <p className="text-xs font-medium text-foreground">OpenRouter key not set</p>
              <p className="mt-1 text-[11px] text-muted-foreground">Add your API key to start chatting</p>
              <button
                type="button"
                onClick={() => onOpenSettings?.()}
                className="mt-3 rounded-xl bg-[linear-gradient(135deg,hsl(var(--primary)),hsl(var(--tv-blue)))] px-4 py-1.5 text-xs font-medium text-primary-foreground"
              >
                Configure
              </button>
            </div>
          )}

          {/* Messages */}
          <div ref={messagesContainerRef} className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
            {/* Persistent plan display */}
            {currentPlan && messages.length > 0 && (
              <div className="mb-3">
                <PlanView plan={currentPlan} />
              </div>
            )}
            {messages.length === 0 && hasToken && (
              <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[linear-gradient(135deg,hsl(var(--primary)/0.2),hsl(var(--tv-blue)/0.15))] border border-primary/20">
                  <Bot size={22} className="text-primary/70" />
                </div>
                <div>
                  <p className="text-sm font-medium text-foreground">What can I help you with?</p>
                  <p className="mt-1 text-xs text-muted-foreground">Create strategies, run analysis, search the web, execute Python code.</p>
                </div>
                <div className="flex flex-wrap justify-center gap-2">
                  {[
                    'Create a simple RSI strategy',
                    'Analyze BTCUSDT price trends with Python',
                    'Search for best trading indicators',
                  ].map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => void sendMessage(prompt)}
                      className="rounded-xl border border-border/60 bg-[hsl(var(--surface-soft)/0.5)] px-3 py-1.5 text-xs text-muted-foreground hover:border-primary/30 hover:text-foreground"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {messages.filter((m) => m.role !== 'system').map((m) => (
              <MessageBubble key={m.id} msg={m} />
            ))}
            <div ref={messagesEndRef} />
          </div>

          {/* Input area */}
          <div className="flex-shrink-0 border-t border-border/40 p-3">
            {/* Model selector */}
            <div ref={modelMenuRef} className="relative mb-2">
              <button
                type="button"
                onClick={() => { setModelMenuOpen((v) => !v); void loadOrModels() }}
                className="flex items-center gap-1.5 rounded-xl border border-border/60 bg-[hsl(var(--surface-soft)/0.4)] px-2.5 py-1.5 text-[11px] text-muted-foreground hover:border-primary/30 hover:text-foreground"
              >
                <span className="max-w-[160px] truncate">{selectedModelName}</span>
                <ChevronDown size={11} />
              </button>
              {modelMenuOpen && (
                <div className="absolute bottom-full left-0 z-20 mb-1 w-72 overflow-hidden rounded-2xl border border-border/70 bg-[hsl(var(--surface)/0.98)] shadow-xl backdrop-blur-xl">
                  {/* search */}
                  <div className="relative border-b border-border/40 px-3 py-2">
                    <input
                      autoFocus
                      value={modelSearch}
                      onChange={(e) => setModelSearch(e.target.value)}
                      placeholder="Search models…"
                      className="w-full rounded-lg bg-[hsl(var(--surface-soft)/0.5)] px-3 py-1.5 text-xs text-foreground placeholder:text-muted-foreground/60 focus:outline-none"
                    />
                  </div>
                  <div className="max-h-52 overflow-y-auto">
                    {modelsLoading && (
                      <div className="flex items-center justify-center gap-2 py-4 text-xs text-muted-foreground">
                        <div className="h-3 w-3 animate-spin rounded-full border border-primary/40 border-t-primary" />
                        Loading…
                      </div>
                    )}
                    {!modelsLoading && filteredModels.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          setSelectedModel(m.id)
                          setModelMenuOpen(false)
                          setModelSearch('')
                          api.updateAiSettings({ selected_model: m.id }).catch(() => {})
                        }}
                        className={`flex w-full items-start gap-2 px-3 py-2 text-left transition hover:bg-[hsl(var(--surface-soft)/0.6)] ${
                          m.id === selectedModel ? 'text-primary' : 'text-foreground'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-xs font-medium">{m.name ?? m.id}</div>
                          <div className="truncate font-mono text-[10px] text-muted-foreground/60">{m.id}</div>
                        </div>
                        {m.pricing && (
                          <div className="flex-shrink-0 text-right font-mono text-[10px] text-muted-foreground">
                            <div>{formatPrice(m.pricing.prompt)}</div>
                            <div>{formatPrice(m.pricing.completion)}</div>
                          </div>
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-end gap-2">
              <textarea
                ref={textareaRef}
                value={input}
                onChange={(e) => { setInput(e.target.value); autoResizeTextarea() }}
                onKeyDown={handleKeyDown}
                placeholder={hasToken ? 'Ask anything… (Enter to send, Shift+Enter for newline)' : 'Configure API key first'}
                disabled={!hasToken || loading}
                rows={1}
                className="min-h-[38px] flex-1 resize-none rounded-xl border border-border/70 bg-[hsl(var(--surface-soft)/0.5)] px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground/60 focus:border-primary/50 focus:outline-none disabled:opacity-50"
              />
              {loading ? (
                <button
                  type="button"
                  onClick={handleStop}
                  className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl border border-[hsl(var(--tv-red))/40] bg-[hsl(var(--tv-red))/10] text-[hsl(var(--tv-red))] hover:bg-[hsl(var(--tv-red))/20]"
                >
                  <Square size={14} />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void sendMessage(input)}
                  disabled={!input.trim() || !hasToken}
                  className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl bg-[linear-gradient(135deg,hsl(var(--primary)),hsl(var(--tv-blue)))] text-primary-foreground disabled:opacity-40"
                >
                  <Send size={15} />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

    </div>
  )
}

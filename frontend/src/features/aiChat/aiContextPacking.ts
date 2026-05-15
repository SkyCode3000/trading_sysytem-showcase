import type { AiChatRequestMessage } from '../../lib/apiTypes'
import { stripInternalAiMessageWrappers } from './aiMarkdown'
import type { LocalMessage, ToolCall } from './types'

export interface AiRuntimeContext {
  code?: string
  result?: unknown
  resultRangeLabel?: string | null
  symbol?: string
  themeId?: string
  timeframe?: string
}

const MAX_RECENT_MESSAGES = 6
const MAX_RECENT_MESSAGE_CHARS = 900
const MAX_HISTORY_SUMMARY_CHARS = 1_600
const MAX_HISTORY_SUMMARY_ITEMS = 14
const MAX_SYSTEM_CHARS = 5_500
const MAX_CURRENT_USER_CHARS = 8_000
const MAX_TOOL_SUMMARY_CHARS = 320

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const normalizeText = (text: string) =>
  text
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()

const oneLine = (text: string) => normalizeText(text).replace(/\s+/g, ' ').trim()
const cleanConversationText = (text: string) => stripInternalAiMessageWrappers(text)

export const clipText = (text: string, maxChars: number) => {
  const normalized = normalizeText(text)
  if (normalized.length <= maxChars) return normalized
  const kept = Math.max(0, maxChars - 48)
  return `${normalized.slice(0, kept).trimEnd()} [trimmed ${normalized.length - kept} chars]`
}

const stableHash = (text: string) => {
  let hash = 0x811c9dc5
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}

const countMatches = (text: string, pattern: RegExp) => {
  const matches = text.match(pattern)
  return matches ? matches.length : 0
}

const firstMatchingLine = (lines: string[], pattern: RegExp) =>
  lines.find((line) => pattern.test(line.trim()))?.trim()

const compactNumber = (value: unknown) => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined
  if (Math.abs(value) >= 1000) return value.toFixed(0)
  if (Math.abs(value) >= 100) return value.toFixed(1)
  return value.toFixed(2)
}

const metricLine = (label: string, value: unknown, suffix = '') => {
  const formatted = compactNumber(value)
  return formatted == null ? undefined : `${label} ${formatted}${suffix}`
}

export const describeCodePayload = (code: string) => {
  const trimmed = normalizeText(code)
  if (!trimmed) return { chars: 0, lines: 0, hash: 'empty' }
  return {
    chars: trimmed.length,
    lines: trimmed.split('\n').length,
    hash: stableHash(trimmed),
  }
}

export const buildSetCodeToolResult = (code: string) => {
  const descriptor = describeCodePayload(code)
  return JSON.stringify({
    status: 'ok',
    code_chars: descriptor.chars,
    code_lines: descriptor.lines,
    code_hash: descriptor.hash,
  })
}

const compactTrade = (trade: unknown) => {
  if (!isRecord(trade)) return trade
  return {
    id: trade.id,
    direction: trade.direction,
    entry_bar: trade.entryBar,
    exit_bar: trade.exitBar,
    entry_price: trade.entryPrice,
    exit_price: trade.exitPrice,
    qty: trade.qty,
    pnl: trade.pnl,
    commission: trade.commission,
    max_drawdown_percent: trade.maxDrawdownPercent,
    max_runup_percent: trade.maxRunupPercent,
    entry_id: trade.entryId,
    exit_id: trade.exitId,
  }
}

export const buildTradesToolResult = (trades: unknown[]) => {
  if (trades.length === 0) return 'No trades available.'
  const first = trades.slice(0, 5)
  const last = trades.length > 10 ? trades.slice(-5) : trades.slice(5)
  return JSON.stringify({
    total_trades: trades.length,
    sample: [...first, ...last].map(compactTrade),
    note: trades.length > 10 ? 'Showing first 5 and last 5 trades to save tokens.' : 'Showing all trades.',
  }, null, 2)
}

const buildCodeSnapshot = (code?: string) => {
  const trimmed = normalizeText(code ?? '')
  if (!trimmed) return 'Editor code: empty.'

  const lines = trimmed.split('\n')
  const declaration = firstMatchingLine(lines, /^\s*(strategy|indicator|library)\s*\(/)
  const counterEntries: Array<[string, number]> = [
    ['inputs', countMatches(trimmed, /\binput(?:\.\w+)?\s*\(/g)],
    ['entries', countMatches(trimmed, /\bstrategy\.entry\s*\(/g)],
    ['exits', countMatches(trimmed, /\bstrategy\.exit\s*\(/g)],
    ['orders', countMatches(trimmed, /\bstrategy\.order\s*\(/g)],
    ['plots', countMatches(trimmed, /\bplot(?:shape|char|arrow|bar|candle)?\s*\(/g)],
    ['security', countMatches(trimmed, /\brequest\.security\s*\(/g)],
  ]
  const counters = counterEntries
    .filter(([, count]) => count > 0)
    .map(([name, count]) => `${name}:${count}`)
    .join(', ')

  const descriptor = describeCodePayload(trimmed)
  return [
    `Editor code: loaded (${descriptor.lines} lines, ${descriptor.chars} chars, hash ${descriptor.hash}).`,
    declaration ? `Declaration: ${clipText(declaration, 180)}` : undefined,
    counters ? `Detected calls: ${counters}.` : undefined,
    'Exact source is not attached by default; call get_current_code for edits or explanations of current strategy internals, entry/exit logic, indicators, or filters.',
  ]
    .filter(Boolean)
    .join('\n')
}

const buildBacktestSnapshot = (result?: unknown) => {
  const record = isRecord(result) ? result : null
  if (!record) return 'Backtest: none loaded.'

  const metrics = isRecord(record.metrics) ? record.metrics : null
  const trades = Array.isArray(record.trades) ? record.trades : []
  const equityCurve = Array.isArray(record.equityCurve) ? record.equityCurve : []
  const syminfo = isRecord(record.syminfo) ? record.syminfo : null
  const symbol = typeof syminfo?.ticker === 'string' ? syminfo.ticker : undefined

  const metricParts = metrics
    ? [
        metricLine('net', metrics.netProfit),
        metricLine('ret', metrics.netProfitPercent, '%'),
        metricLine('trades', metrics.totalTrades),
        metricLine('win', metrics.winRate, '%'),
        metricLine('pf', metrics.profitFactor),
        metricLine('dd', metrics.maxDrawdownPercent, '%'),
        metricLine('sharpe', metrics.sharpeRatio),
      ].filter(Boolean)
    : []

  return [
    `Backtest: loaded${symbol ? ` for ${symbol}` : ''}.`,
    metricParts.length ? `Metrics: ${metricParts.join(', ')}.` : 'Metrics: unavailable.',
    `Artifacts: trades ${trades.length}, equity points ${equityCurve.length}.`,
  ].join('\n')
}

const buildRuntimeContext = (context?: AiRuntimeContext) =>
  [
    '## Compact runtime context',
    'Token economy mode is active: rely on this snapshot, then fetch exact code/results only when needed for the answer or action.',
    context?.symbol || context?.timeframe
      ? `Workspace: symbol ${context.symbol || 'unknown'}, timeframe ${context.timeframe || 'unknown'}.`
      : undefined,
    context?.resultRangeLabel ? `Visible report range: ${context.resultRangeLabel}.` : undefined,
    context?.themeId ? `UI theme: ${context.themeId}.` : undefined,
    buildCodeSnapshot(context?.code),
    buildBacktestSnapshot(context?.result),
  ]
    .filter(Boolean)
    .join('\n')

const buildLatestRequestGuard = () =>
  [
    '## Latest request contract',
    'The final user message is the authoritative task for this turn.',
    'Use earlier chat only as background when the final message explicitly refers to it.',
    'Do not carry over the previous chart metric, dataset, symbol, timeframe, output type, or action when the final message asks for something different.',
    'For market visuals, choose the metric from the final message: volume/liquidity means traded volume or quoteVolume; volatility means price range, ATR, or absolute move; price means price; news means current sources.',
  ].join('\n')

const summarizeToolCalls = (toolCalls?: ToolCall[]) => {
  if (!toolCalls?.length) return ''
  return toolCalls.map((toolCall) => toolCall.function.name).join(', ')
}

const summarizePlanTool = (content: string) => {
  try {
    const parsed = JSON.parse(content) as { _plan?: { title?: string; steps?: unknown[] } }
    if (parsed._plan) {
      return `plan "${parsed._plan.title ?? 'Plan'}" with ${parsed._plan.steps?.length ?? 0} steps`
    }
  } catch {
    // Fall through to generic clipping.
  }
  return undefined
}

const summarizeSetCodeTool = (content: string) => {
  try {
    const parsed = JSON.parse(content) as {
      code?: string
      code_chars?: number
      code_lines?: number
      code_hash?: string
    }
    if (parsed.code) {
      const descriptor = describeCodePayload(parsed.code)
      return `code updated (${descriptor.lines} lines, ${descriptor.chars} chars, hash ${descriptor.hash})`
    }
    if (typeof parsed.code_chars === 'number' || typeof parsed.code_lines === 'number') {
      return `code updated (${parsed.code_lines ?? '?'} lines, ${parsed.code_chars ?? '?'} chars, hash ${parsed.code_hash ?? '?'})`
    }
  } catch {
    // Fall through to generic clipping.
  }
  return undefined
}

const summarizeMessage = (message: LocalMessage) => {
  if (message.role === 'tool') {
    const special =
      message.name === 'set_code'
        ? summarizeSetCodeTool(message.content)
        : message.name === 'create_plan' || message.name === 'update_plan'
          ? summarizePlanTool(message.content)
          : undefined
    return `tool ${message.name ?? 'unknown'}: ${special ?? clipText(oneLine(message.content), MAX_TOOL_SUMMARY_CHARS)}`
  }

  const toolCalls = summarizeToolCalls(message.tool_calls)
  const content = clipText(oneLine(cleanConversationText(message.content)), MAX_TOOL_SUMMARY_CHARS)
  if (toolCalls && content) return `${message.role}: ${content} (tool calls: ${toolCalls})`
  if (toolCalls) return `${message.role}: tool calls ${toolCalls}`
  return `${message.role}: ${content}`
}

const selectableHistoryMessage = (message: LocalMessage) =>
  (message.role === 'user' || message.role === 'assistant') &&
  !message.excludeFromAiContext &&
  !message.isStreaming &&
  (cleanConversationText(message.content).trim() || message.tool_calls?.length)

const selectRecentMessageIndexes = (history: LocalMessage[]) => {
  const selected = new Set<number>()
  for (let index = history.length - 1; index >= 0; index -= 1) {
    if (selected.size >= MAX_RECENT_MESSAGES) break
    if (selectableHistoryMessage(history[index])) {
      selected.add(index)
    }
  }
  return selected
}

const buildHistorySummary = (history: LocalMessage[], recentIndexes: Set<number>) => {
  const summarized = history
    .map((message, index) => ({ message, index }))
    .filter(({ message, index }) => (
      !recentIndexes.has(index) &&
      message.role !== 'system' &&
      !message.isStreaming &&
      (cleanConversationText(message.content).trim() || message.tool_calls?.length)
    ))

  if (summarized.length === 0) return ''

  const tail = summarized.slice(-MAX_HISTORY_SUMMARY_ITEMS)
  const omitted = summarized.length - tail.length
  const lines = tail.map(({ message }) => `- ${summarizeMessage(message)}`)
  const prefix = omitted > 0 ? [`- ${omitted} older messages omitted.`] : []
  return clipText(
    ['## Older conversation, compressed', ...prefix, ...lines].join('\n'),
    MAX_HISTORY_SUMMARY_CHARS,
  )
}

const buildRecentMessages = (history: LocalMessage[], recentIndexes: Set<number>): AiChatRequestMessage[] =>
  history
    .map((message, index) => ({ message, index }))
    .filter(({ message, index }) => recentIndexes.has(index) && selectableHistoryMessage(message))
    .map(({ message }) => {
      const toolCalls = summarizeToolCalls(message.tool_calls)
      const cleanedContent = cleanConversationText(message.content)
      const content = cleanedContent.trim()
        ? clipText(cleanedContent, MAX_RECENT_MESSAGE_CHARS)
        : toolCalls
          ? `Called tools: ${toolCalls}.`
          : ''
      return {
        role: message.role,
        content,
      }
    })
    .filter((message) => message.content)

export const buildCompactAiMessages = (
  systemContent: string,
  history: LocalMessage[],
  userText: string,
  context?: AiRuntimeContext,
): AiChatRequestMessage[] => {
  const recentIndexes = selectRecentMessageIndexes(history)
  const compactSystem = clipText(
    [
      systemContent,
      buildLatestRequestGuard(),
      buildRuntimeContext(context),
      buildHistorySummary(history, recentIndexes),
    ]
      .filter(Boolean)
      .join('\n\n'),
    MAX_SYSTEM_CHARS,
  )

  return [
    { role: 'system', content: compactSystem },
    ...buildRecentMessages(history, recentIndexes),
    { role: 'user', content: clipText(userText, MAX_CURRENT_USER_CHARS) },
  ]
}

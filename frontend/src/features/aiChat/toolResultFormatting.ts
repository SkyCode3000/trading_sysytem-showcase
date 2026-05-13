import type { SandboxTableData } from '../../lib/apiTypes'

export type ToolResultDisplay =
  | { kind: 'code'; code: string; lang: string }
  | { kind: 'status'; text: string }
  | { kind: 'table'; table: SandboxTableData }
  | { kind: 'text'; text: string }

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const parseJson = (content: string) => {
  try {
    return JSON.parse(content) as unknown
  } catch {
    return undefined
  }
}

const looksLikeJson = (content: string) => {
  const trimmed = content.trim()
  return (trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'))
}

const looksLikePine = (toolName: string | undefined, content: string) => {
  const trimmed = content.trim()
  if (!trimmed || trimmed === '// No code in editor') return false
  return (
    toolName === 'get_current_code' ||
    /^\/\/@version\s*=/.test(trimmed) ||
    /\b(strategy|indicator|library)\s*\(/.test(trimmed)
  )
}

const friendlyToolStatus = (toolName: string | undefined, value: unknown) => {
  if (!isRecord(value)) return undefined
  if (toolName === 'switch_chart' && value.status === 'ok') {
    const symbol = typeof value.symbol === 'string' ? value.symbol : 'selected symbol'
    const timeframe = typeof value.timeframe === 'string' ? value.timeframe : null
    return `Chart switched to ${timeframe ? `${symbol} / ${timeframe}` : symbol}.`
  }
  if (value.status !== 'error') return undefined
  const error = typeof value.error === 'string' ? value.error : 'tool_failed'
  if (toolName === 'set_code_patch' && error === 'find_not_found') {
    return 'Patch target was not found in the current code. Refreshing the source and retrying with an exact replacement.'
  }
  if (toolName === 'set_code_patch' && error === 'code_hash_mismatch') {
    return 'Editor code changed since the patch was prepared. Refreshing the source before retrying.'
  }
  if (toolName === 'set_code_patch' && error === 'no_replacements') {
    return 'Patch contained no replacements. Waiting for a corrected patch.'
  }
  if (toolName === 'set_code' && error === 'empty_code') {
    return 'No code was provided to the editor update tool.'
  }
  return `Tool could not complete: ${error.replace(/_/g, ' ')}.`
}

const splitMarkdownRow = (line: string) => {
  const trimmed = line.trim()
  const withoutLeading = trimmed.startsWith('|') ? trimmed.slice(1) : trimmed
  const withoutTrailing = withoutLeading.endsWith('|') ? withoutLeading.slice(0, -1) : withoutLeading
  return withoutTrailing.split('|').map((cell) => cell.trim())
}

const isMarkdownSeparator = (line: string) => {
  const cells = splitMarkdownRow(line)
  return cells.length >= 2 && cells.every((cell) => /^:?-{3,}:?$/.test(cell.replace(/\s/g, '')))
}

const parseMarkdownTable = (content: string): SandboxTableData | undefined => {
  const lines = content.trim().split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
  if (lines.length < 3 || !lines[0].includes('|') || !isMarkdownSeparator(lines[1])) return undefined
  const headers = splitMarkdownRow(lines[0])
  const rows = lines
    .slice(2)
    .filter((line) => line.includes('|'))
    .map(splitMarkdownRow)
    .filter((row) => row.length === headers.length)
  return rows.length > 0 ? { headers, rows } : undefined
}

const TABLE_HINT_HEADER_PATTERN =
  /\b(symbol|pair|price|change|volume|score|rank|timeframe|return|profit|drawdown|win|trades|quote)\b/i

const parseWhitespaceTable = (content: string): SandboxTableData | undefined => {
  const lines = content.trim().split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
  if (lines.length < 3) return undefined
  if (/traceback|stderr:|module not found|error:/i.test(lines.slice(0, 3).join('\n'))) return undefined

  const headers = lines[0].split(/\s+/)
  if (headers.length < 2 || !TABLE_HINT_HEADER_PATTERN.test(headers.join(' '))) return undefined

  const rows = lines.slice(1).map((line) => line.split(/\s+/)).filter((row) => row.length === headers.length)
  if (rows.length < 2) return undefined
  return { headers, rows }
}

const parseTextTable = (content: string): SandboxTableData | undefined =>
  parseMarkdownTable(content) ?? parseWhitespaceTable(content)

export const classifyToolResult = (
  toolName: string | undefined,
  content: string,
): ToolResultDisplay => {
  const trimmed = content.trim()
  const parsed = parseJson(trimmed)
  const status = friendlyToolStatus(toolName, parsed)
  if (status) return { kind: 'status', text: status }

  if (looksLikePine(toolName, trimmed)) {
    return { kind: 'code', code: trimmed, lang: 'pine' }
  }

  if (parsed !== undefined) {
    return { kind: 'code', code: JSON.stringify(parsed, null, 2), lang: 'json' }
  }

  if (looksLikeJson(trimmed)) {
    return { kind: 'code', code: trimmed, lang: 'json' }
  }

  const table = parseTextTable(trimmed)
  if (table) return { kind: 'table', table }

  return { kind: 'text', text: content }
}

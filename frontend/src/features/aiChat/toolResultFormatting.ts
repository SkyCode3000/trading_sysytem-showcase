export type ToolResultDisplay =
  | { kind: 'code'; code: string; lang: string }
  | { kind: 'status'; text: string }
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
  if (!isRecord(value) || value.status !== 'error') return undefined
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

  return { kind: 'text', text: content }
}

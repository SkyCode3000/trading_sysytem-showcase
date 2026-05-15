import type { AiMessage, SandboxTableData } from '../../lib/apiTypes'
import { stripInternalAiMessageWrappers } from './aiMarkdown'
import type { LocalMessage, Plan, ToolCall } from './types'

export function restoreLocalMessages(messages: AiMessage[]): {
  messages: LocalMessage[]
  restoredPlan: Plan | null
} {
  let restoredPlan: Plan | null = null
  const localMessages = messages.map((message) => {
    let images: string[] | undefined
    let tables: SandboxTableData[] | undefined
    let toolCalls: ToolCall[] | undefined
    let codePreview: string | undefined
    const msgName = (message as { name?: string }).name

    if (message.role === 'tool' && message.tool_calls) {
      const toolCallMetadata = message.tool_calls as { _images?: string[]; _tables?: SandboxTableData[] }
      images = toolCallMetadata._images
      tables = toolCallMetadata._tables
    } else {
      toolCalls = message.tool_calls as ToolCall[] | undefined
    }

    if (message.role === 'tool' && msgName === 'set_code') {
      try {
        const parsed = JSON.parse(message.content) as { code?: string }
        if (parsed.code) codePreview = parsed.code
      } catch {
        // Legacy messages may store plain text tool output.
      }
    }

    let plan: Plan | undefined
    if (message.role === 'tool' && (msgName === 'create_plan' || msgName === 'update_plan')) {
      try {
        const parsed = JSON.parse(message.content) as { _plan?: Plan }
        if (parsed._plan) {
          plan = parsed._plan
          restoredPlan = parsed._plan
        }
      } catch {
        // Legacy messages may store plain text tool output.
      }
    }

    return {
      id: message.id,
      role: message.role as LocalMessage['role'],
      content:
        message.role === 'user'
          ? stripInternalAiMessageWrappers(message.content)
          : message.content,
      tool_calls: toolCalls,
      tool_call_id: message.tool_call_id,
      name: msgName,
      images,
      tables,
      codePreview,
      plan,
    }
  })

  return {
    messages: localMessages,
    restoredPlan,
  }
}

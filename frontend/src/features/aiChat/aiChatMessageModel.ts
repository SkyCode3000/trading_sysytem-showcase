import type { AiChatRequestMessage, SandboxTableData } from '../../lib/apiTypes'
import type { LocalMessage, Plan, ToolCall } from './types'

const FRONTEND_TOOL_NAMES = new Set([
  'set_code',
  'run_backtest',
  'get_current_code',
  'get_backtest_results',
  'get_trades',
  'create_plan',
  'update_plan',
])

export const buildConversationTitle = (text: string) => text.slice(0, 60)

export const createStreamingMessageId = () => `streaming-${Date.now()}`

export const createLocalUserMessage = (content: string): LocalMessage => ({
  id: `local-${Date.now()}`,
  role: 'user',
  content,
})

export const createStreamingAssistantMessage = (id = createStreamingMessageId()): LocalMessage => ({
  id,
  role: 'assistant',
  content: '',
  isStreaming: true,
})

export const buildInitialAiMessages = (
  systemContent: string,
  history: LocalMessage[],
  userText: string,
): AiChatRequestMessage[] => {
  const historyForApi: AiChatRequestMessage[] = history
    .filter((message) => message.role !== 'system' && !message.isStreaming)
    .map((message) => {
      const apiMessage: AiChatRequestMessage = {
        role: message.role,
        content:
          message.role === 'assistant' && !message.content && message.tool_calls?.length ? null : message.content,
        tool_call_id: message.tool_call_id,
        name: message.name,
      }
      if (message.tool_calls && message.tool_calls.length > 0) {
        apiMessage.tool_calls = message.tool_calls
      }
      return apiMessage
    })

  return [{ role: 'system', content: systemContent }, ...historyForApi, { role: 'user', content: userText }]
}

export const isFrontendToolCall = (toolCall: ToolCall) => FRONTEND_TOOL_NAMES.has(toolCall.function.name)

export const parseSetCodePreview = (payload: string) => {
  try {
    return (JSON.parse(payload) as { code?: string }).code
  } catch {
    return undefined
  }
}

export const parsePlanPayload = (payload: string): Plan | undefined => {
  try {
    return (JSON.parse(payload) as { _plan?: Plan })._plan
  } catch {
    return undefined
  }
}

export const createFrontendToolMessage = (toolCall: ToolCall, content: string): LocalMessage => ({
  id: `tool-${toolCall.id}`,
  role: 'tool',
  content,
  tool_call_id: toolCall.id,
  name: toolCall.function.name,
  codePreview: toolCall.function.name === 'set_code' ? parseSetCodePreview(toolCall.function.arguments) : undefined,
  plan:
    toolCall.function.name === 'create_plan' || toolCall.function.name === 'update_plan'
      ? parsePlanPayload(content)
      : undefined,
})

export const createToolResultMessage = (
  toolCallId: string,
  name: string,
  content: string,
  images: unknown[],
  tables: unknown[],
): LocalMessage => ({
  id: `tool-${toolCallId}`,
  role: 'tool',
  content,
  tool_call_id: toolCallId,
  name,
  images: (images as string[]).length > 0 ? (images as string[]) : undefined,
  tables: (tables as SandboxTableData[]).length > 0 ? (tables as SandboxTableData[]) : undefined,
  codePreview: name === 'set_code' ? parseSetCodePreview(content) : undefined,
})

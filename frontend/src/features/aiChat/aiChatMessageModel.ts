import type { SandboxTableData } from '../../lib/apiTypes'
import { buildCompactAiMessages, type AiRuntimeContext } from './aiContextPacking'
import type { AiDemoCockpitSnapshot } from './aiDemoCockpitModel'
import type { LocalMessage, Plan, ToolCall } from './types'

const FRONTEND_TOOL_NAMES = new Set([
  'set_code',
  'set_code_patch',
  'run_backtest',
  'get_current_code',
  'get_backtest_results',
  'get_trades',
  'switch_chart',
  'create_plan',
  'update_plan',
])

export const buildConversationTitle = (text: string) => text.slice(0, 60)

export const createStreamingMessageId = () => `streaming-${Date.now()}`

export const createLocalUserMessage = (
  content: string,
  options?: { excludeFromAiContext?: boolean },
): LocalMessage => ({
  id: `local-${Date.now()}`,
  role: 'user',
  content,
  excludeFromAiContext: options?.excludeFromAiContext,
})

export const createStreamingAssistantMessage = (id = createStreamingMessageId()): LocalMessage => ({
  id,
  role: 'assistant',
  content: '',
  isStreaming: true,
})

export const createDemoCockpitMessage = (demoCockpit: AiDemoCockpitSnapshot): LocalMessage => ({
  id: `demo-cockpit-${Date.now()}`,
  role: 'assistant',
  content: '',
  excludeFromAiContext: true,
  demoCockpit,
})

export const buildInitialAiMessages = (
  systemContent: string,
  history: LocalMessage[],
  userText: string,
  context?: AiRuntimeContext,
) => buildCompactAiMessages(systemContent, history, userText, context)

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

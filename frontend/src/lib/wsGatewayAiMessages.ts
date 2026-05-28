export type AiChatStreamHandlers = {
  onChunk: (delta: string) => void
  onToolCalls?: (toolCalls: unknown) => void
  onToolResult?: (toolCallId: string, toolName: string, content: string, images: unknown[], tables: unknown[]) => void
  onDone: (envelope?: unknown) => void
  onError: (message: string) => void
}

type HandleAiGatewayMessageArgs = {
  type: string
  payloadObj: Record<string, unknown> | null
  aiRequests: Map<string, AiChatStreamHandlers>
  clearAiRequest: (requestId: string) => void
}

const readRequestId = (payloadObj: Record<string, unknown> | null) =>
  payloadObj && typeof payloadObj.request_id === 'string' ? payloadObj.request_id : null

export const handleAiGatewayMessage = ({
  type,
  payloadObj,
  aiRequests,
  clearAiRequest,
}: HandleAiGatewayMessageArgs) => {
  if (!type.startsWith('ai_')) return false
  if (!payloadObj) return false

  if (type === 'ai_chunk') {
    const reqId = readRequestId(payloadObj)
    const delta = typeof payloadObj.delta === 'string' ? payloadObj.delta : ''
    if (reqId) aiRequests.get(reqId)?.onChunk(delta)
    return true
  }

  if (type === 'ai_tool_calls') {
    const reqId = readRequestId(payloadObj)
    if (reqId) aiRequests.get(reqId)?.onToolCalls?.(payloadObj)
    return true
  }

  if (type === 'ai_tool_result') {
    const reqId = readRequestId(payloadObj)
    if (reqId) {
      const toolCallId = typeof payloadObj.tool_call_id === 'string' ? payloadObj.tool_call_id : ''
      const toolName = typeof payloadObj.tool_name === 'string' ? payloadObj.tool_name : ''
      const content = typeof payloadObj.content === 'string' ? payloadObj.content : ''
      const images = Array.isArray(payloadObj.images) ? payloadObj.images : []
      const tables = Array.isArray(payloadObj.tables) ? payloadObj.tables : []
      aiRequests.get(reqId)?.onToolResult?.(toolCallId, toolName, content, images, tables)
    }
    return true
  }

  if (type === 'ai_done') {
    const reqId = readRequestId(payloadObj)
    if (reqId) {
      aiRequests.get(reqId)?.onDone(payloadObj.envelope)
      clearAiRequest(reqId)
    }
    return true
  }

  if (type === 'ai_error') {
    const reqId = readRequestId(payloadObj)
    const message = typeof payloadObj.message === 'string' ? payloadObj.message : 'AI error'
    if (reqId) {
      aiRequests.get(reqId)?.onError(message)
      clearAiRequest(reqId)
    }
    return true
  }

  return false
}

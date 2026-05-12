import { useCallback, type Dispatch, type MutableRefObject, type SetStateAction } from 'react'
import { refreshAccessToken } from '../../lib/api'
import type { AiChatRequestMessage, AiConversation } from '../../lib/apiTypes'
import { authTokens } from '../../lib/authTokens'
import { gatewaySocket } from '../../lib/wsGatewaySocket'
import type { BacktestResult } from '../../store/appStore'
import {
  buildConversationTitle,
  buildInitialAiMessages,
  createFrontendToolMessage,
  createLocalUserMessage,
  createStreamingAssistantMessage,
  createStreamingMessageId,
  createToolResultMessage,
  isFrontendToolCall,
} from './aiChatMessageModel'
import { buildSystemPrompt, getAiModeConfig, selectAiResponseMode, selectAiToolsForPrompt } from './prompt'
import type { LocalMessage, ToolCall } from './types'

interface UseAiChatSendMessageArgs {
  activeConvId: string | null
  autoResizeTextarea: () => void
  code: string
  createConversation: (title?: string) => Promise<AiConversation>
  executeFrontendTool: (name: string, args: string) => Promise<string>
  hasToken: boolean
  loading: boolean
  messages: LocalMessage[]
  onOpenSettings?: () => void
  result: BacktestResult | null
  resultRangeLabel?: string | null
  scrollToBottom: (behavior?: ScrollBehavior) => void
  selectedModel: string
  symbol: string
  setInput: Dispatch<SetStateAction<string>>
  setLoading: Dispatch<SetStateAction<boolean>>
  setMessages: Dispatch<SetStateAction<LocalMessage[]>>
  setWsRequestId: Dispatch<SetStateAction<string | null>>
  timeframe: string
  updateConversationTitle: (id: string, title: string) => Promise<void>
  wsRequestIdRef: MutableRefObject<string | null>
}

export function useAiChatSendMessage({
  activeConvId,
  autoResizeTextarea,
  code,
  createConversation,
  executeFrontendTool,
  hasToken,
  loading,
  messages,
  onOpenSettings,
  result,
  resultRangeLabel,
  scrollToBottom,
  selectedModel,
  symbol,
  setInput,
  setLoading,
  setMessages,
  setWsRequestId,
  timeframe,
  updateConversationTitle,
  wsRequestIdRef,
}: UseAiChatSendMessageArgs) {
  return useCallback(async (userText: string) => {
    if (!userText.trim() || loading) return
    if (!hasToken) {
      onOpenSettings?.()
      return
    }

    let convId = activeConvId
    if (!convId) {
      try {
        const conv = await createConversation(buildConversationTitle(userText))
        convId = conv.id
      } catch {
        return
      }
    }

    setMessages((prev) => [...prev, createLocalUserMessage(userText)])
    setInput('')
    setTimeout(autoResizeTextarea, 0)
    setLoading(true)
    setTimeout(() => scrollToBottom('smooth'), 0)

    await refreshAccessToken().catch(() => {})

    const recentToolContext = messages
      .slice(-4)
      .map((message) => [
        message.content,
        message.name,
        message.tool_calls?.map((toolCall) => toolCall.function.name).join(' '),
      ].filter(Boolean).join(' '))
      .join('\n')
    const aiMode = selectAiResponseMode(userText, recentToolContext)
    const modeConfig = getAiModeConfig(aiMode)
    const selectedTools = selectAiToolsForPrompt(userText, recentToolContext, aiMode)
    const allMessages = buildInitialAiMessages(buildSystemPrompt(userText, aiMode), messages, userText, {
      code,
      result,
      resultRangeLabel,
      symbol,
      timeframe,
    })
    let currentReqId: string | null = null
    let placeholderId = createStreamingMessageId()
    let accContent = ''

    setMessages((prev) => [...prev, createStreamingAssistantMessage(placeholderId)])

    const makeFrontendRoundHandlers = (
      currentModel: string,
      currentTools: unknown,
      currentMaxTokens: number,
    ): Parameters<typeof gatewaySocket.sendAiChat>[2] => ({
      onChunk: (delta) => {
        if (!currentReqId || wsRequestIdRef.current !== currentReqId) return
        accContent += delta
        setMessages((prev) =>
          prev.map((message) =>
            message.id === placeholderId
              ? {
                  ...message,
                  content: accContent,
                  streamingChunk: delta,
                  streamingChunkIndex: (message.streamingChunkIndex ?? 0) + 1,
                  hasStreamed: true,
                }
              : message,
          ),
        )
      },
      onToolCalls: (raw: unknown) => {
        if (!currentReqId || wsRequestIdRef.current !== currentReqId) return
        const payload = raw as {
          tool_calls?: ToolCall[]
          needs_frontend?: boolean
          messages_so_far?: AiChatRequestMessage[]
          model?: string
          tools?: unknown
        }
        const toolCalls = (payload.tool_calls ?? (raw as ToolCall[])) as ToolCall[]
        const frontendToolCalls = toolCalls.filter(isFrontendToolCall)

        if (!payload.needs_frontend) {
          if (accContent !== '') {
            setMessages((prev) =>
              prev.map((message) =>
                message.id === placeholderId
                  ? {
                      ...message,
                      content: toolCalls.length > 0 ? '' : accContent,
                      isStreaming: false,
                      streamingChunk: undefined,
                      streamingChunkIndex: undefined,
                      hasStreamed: true,
                      tool_calls: toolCalls,
                    }
                  : message,
              ),
            )
            accContent = ''
            placeholderId = createStreamingMessageId()
            setMessages((prev) => [...prev, createStreamingAssistantMessage(placeholderId)])
          }
          return
        }

        setMessages((prev) =>
          prev.map((message) =>
            message.id === placeholderId
              ? {
                  ...message,
                  content: frontendToolCalls.length > 0 ? '' : accContent,
                  isStreaming: false,
                  streamingChunk: undefined,
                  streamingChunkIndex: undefined,
                  hasStreamed: true,
                  tool_calls: toolCalls,
                }
              : message,
          ),
        )

        if (frontendToolCalls.length === 0) return

        ;(async () => {
          const nextMessages: AiChatRequestMessage[] = [...(payload.messages_so_far ?? [])]

          for (const toolCall of frontendToolCalls) {
            const content = await executeFrontendTool(toolCall.function.name, toolCall.function.arguments)
            placeholderId = createStreamingMessageId()
            accContent = ''
            setMessages((prev) => [
              ...prev,
              createFrontendToolMessage(toolCall, content),
              createStreamingAssistantMessage(placeholderId),
            ])
            nextMessages.push({
              role: 'tool',
              content,
              tool_call_id: toolCall.id,
              name: toolCall.function.name,
            } as AiChatRequestMessage)
          }

          const nextModel = payload.model ?? currentModel
          const nextTools = payload.tools ?? currentTools
          if (currentReqId) gatewaySocket.cancelAiChat(currentReqId)
          setMessages((prev) =>
            prev.filter((message) => !(message.isStreaming && message.content === '') || message.id === placeholderId),
          )
          const nextReqId = gatewaySocket.sendAiChat(
            () => authTokens.getAccessToken(),
            {
              conversation_id: convId!,
              messages: nextMessages,
              model: nextModel,
              tools: nextTools,
              max_tokens: currentMaxTokens,
              is_continuation: true,
            },
            makeFrontendRoundHandlers(nextModel, nextTools, currentMaxTokens),
          )
          currentReqId = nextReqId
          wsRequestIdRef.current = nextReqId
          setWsRequestId(nextReqId)
        })()
      },
      onToolResult: (toolCallId: string, name: string, content: string, images: unknown[], tables: unknown[]) => {
        if (!currentReqId || wsRequestIdRef.current !== currentReqId) return
        const messageId = `tool-${toolCallId}`
        const toolMessage = createToolResultMessage(toolCallId, name, content, images, tables)
        setMessages((prev) => {
          if (prev.some((message) => message.id === messageId)) return prev
          accContent = ''
          const placeholderIndex = prev.findIndex((message) => message.id === placeholderId)
          if (placeholderIndex >= 0) {
            const next = [...prev]
            next.splice(placeholderIndex, 0, toolMessage)
            return next
          }
          placeholderId = createStreamingMessageId()
          return [...prev, toolMessage, createStreamingAssistantMessage(placeholderId)]
        })
      },
      onDone: () => {
        if (!currentReqId || wsRequestIdRef.current !== currentReqId) return
        wsRequestIdRef.current = null
        setMessages((prev) =>
          prev
            .filter((message) => !(message.id === placeholderId && message.content === '' && message.isStreaming))
            .filter((message) => !(message.role === 'assistant' && message.content === '' && !message.isStreaming))
            .map((message) =>
              message.id === placeholderId
                ? {
                    ...message,
                    isStreaming: false,
                    streamingChunk: undefined,
                    streamingChunkIndex: undefined,
                  }
                : message,
            ),
        )
        setWsRequestId(null)
        setLoading(false)
      },
      onError: (errMsg) => {
        if (!currentReqId || wsRequestIdRef.current !== currentReqId) return
        wsRequestIdRef.current = null
        setWsRequestId(null)
        setLoading(false)
        setMessages((prev) =>
          prev.map((message) =>
            message.isStreaming
              ? {
                  ...message,
                  content: `Error: ${errMsg}`,
                  isStreaming: false,
                  streamingChunk: undefined,
                  streamingChunkIndex: undefined,
                }
              : message,
          ),
        )
      },
    })

    const reqId = gatewaySocket.sendAiChat(
      () => authTokens.getAccessToken(),
      {
        conversation_id: convId!,
        messages: allMessages,
        model: selectedModel,
        tools: selectedTools,
        max_tokens: modeConfig.maxTokens,
      },
      makeFrontendRoundHandlers(selectedModel, selectedTools, modeConfig.maxTokens),
    )
    currentReqId = reqId
    wsRequestIdRef.current = reqId
    setWsRequestId(reqId)

    if (messages.length === 0) {
      updateConversationTitle(convId!, buildConversationTitle(userText)).catch(() => {})
    }
  }, [
    activeConvId,
    autoResizeTextarea,
    code,
    createConversation,
    executeFrontendTool,
    hasToken,
    loading,
    messages,
    onOpenSettings,
    result,
    resultRangeLabel,
    scrollToBottom,
    selectedModel,
    symbol,
    setInput,
    setLoading,
    setMessages,
    setWsRequestId,
    timeframe,
    updateConversationTitle,
    wsRequestIdRef,
  ])
}

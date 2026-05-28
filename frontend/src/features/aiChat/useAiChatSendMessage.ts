import { useCallback, type Dispatch, type MutableRefObject, type SetStateAction } from 'react'
import { refreshAccessToken } from '../../lib/api'
import type { AiChatRequestMessage, AiConversation, AiResponseEnvelope } from '../../lib/apiTypes'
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

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

const isAiResponseEnvelope = (value: unknown): value is AiResponseEnvelope => {
  if (!isRecord(value)) return false
  const usage = value.usage
  return typeof value.summary === 'string' && isRecord(usage) && typeof usage.policy === 'string'
}

const canUseLocalAiRouteWithoutToken = (text: string) =>
  /\b(risk|positions?|portfolio|pnl|exposure|drawdown)\b/i.test(text)

interface UseAiChatSendMessageArgs {
  activeConvId: string | null
  autoResizeTextarea: () => void
  code: string
  createConversation: (title?: string) => Promise<AiConversation>
  executeFrontendTool: (name: string, args: string) => Promise<string>
  aiInFlightRef: MutableRefObject<boolean>
  hasToken: boolean
  loading: boolean
  messages: LocalMessage[]
  onOpenSettings?: () => void
  result: BacktestResult | null
  resultRangeLabel?: string | null
  scrollToBottom: (behavior?: ScrollBehavior) => void
  selectedModel: string
  symbol: string
  setAiInFlight: Dispatch<SetStateAction<boolean>>
  setInput: Dispatch<SetStateAction<string>>
  setLoading: Dispatch<SetStateAction<boolean>>
  setMessages: Dispatch<SetStateAction<LocalMessage[]>>
  setWsRequestId: Dispatch<SetStateAction<string | null>>
  themeId: string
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
  aiInFlightRef,
  hasToken,
  loading,
  messages,
  onOpenSettings,
  result,
  resultRangeLabel,
  scrollToBottom,
  selectedModel,
  symbol,
  setAiInFlight,
  setInput,
  setLoading,
  setMessages,
  setWsRequestId,
  themeId,
  timeframe,
  updateConversationTitle,
  wsRequestIdRef,
}: UseAiChatSendMessageArgs) {
  return useCallback(async (userText: string) => {
    const promptText = userText.trim()
    if (!promptText || loading || aiInFlightRef.current || wsRequestIdRef.current) return
    if (!hasToken && !canUseLocalAiRouteWithoutToken(promptText)) {
      onOpenSettings?.()
      return
    }

    const releaseAiRequest = () => {
      aiInFlightRef.current = false
      setAiInFlight(false)
      setLoading(false)
    }

    aiInFlightRef.current = true
    setAiInFlight(true)
    setLoading(true)

    let convId = activeConvId
    if (!convId) {
      try {
        const conv = await createConversation(buildConversationTitle(promptText))
        convId = conv.id
      } catch {
        releaseAiRequest()
        return
      }
    }
    if (!aiInFlightRef.current) return

    setMessages((prev) => [...prev, createLocalUserMessage(promptText)])
    setInput('')
    setTimeout(autoResizeTextarea, 0)
    setTimeout(() => scrollToBottom('smooth'), 0)

    await refreshAccessToken().catch(() => {})
    if (!aiInFlightRef.current) return

    const recentToolContext = messages
      .slice(-4)
      .map((message) => [
        message.content,
        message.name,
        message.tool_calls?.map((toolCall) => toolCall.function.name).join(' '),
      ].filter(Boolean).join(' '))
      .join('\n')
    const aiMode = selectAiResponseMode(promptText, recentToolContext)
    const modeConfig = getAiModeConfig(aiMode)
    const selectedTools = selectAiToolsForPrompt(promptText, recentToolContext, aiMode)
    const allMessages = buildInitialAiMessages(buildSystemPrompt(promptText, aiMode), messages, promptText, {
      code,
      result,
      resultRangeLabel,
      symbol,
      themeId,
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

          try {
            for (const toolCall of frontendToolCalls) {
              if (!aiInFlightRef.current) return
              const content = await executeFrontendTool(toolCall.function.name, toolCall.function.arguments)
              if (!aiInFlightRef.current) return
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
          } catch (error) {
            if (!aiInFlightRef.current) return
            wsRequestIdRef.current = null
            setWsRequestId(null)
            releaseAiRequest()
            const errorMessage = error instanceof Error ? error.message : 'Frontend tool failed'
            setMessages((prev) =>
              prev.map((message) =>
                message.isStreaming
                  ? {
                      ...message,
                      content: `Error: ${errorMessage}`,
                      isStreaming: false,
                      streamingChunk: undefined,
                      streamingChunkIndex: undefined,
                    }
                  : message,
              ),
            )
            return
          }

          if (!aiInFlightRef.current) return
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
              theme_id: themeId,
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
      onDone: (envelope) => {
        if (!currentReqId || wsRequestIdRef.current !== currentReqId) return
        const safeEnvelope = isAiResponseEnvelope(envelope) ? envelope : undefined
        const hasEnvelopePayload = Boolean(
          safeEnvelope &&
            (safeEnvelope.summary.trim() ||
              (safeEnvelope.cards?.length ?? 0) > 0 ||
              (safeEnvelope.actions?.length ?? 0) > 0 ||
              (safeEnvelope.citations?.length ?? 0) > 0),
        )
        wsRequestIdRef.current = null
        setMessages((prev) =>
          prev
            .filter((message) => !(message.id === placeholderId && message.content === '' && message.isStreaming && !hasEnvelopePayload))
            .filter((message) => !(
              message.role === 'assistant' &&
              message.content === '' &&
              !message.isStreaming &&
              !message.demoCockpit &&
              !message.envelope &&
              !(message.id === placeholderId && hasEnvelopePayload)
            ))
            .map((message) =>
              message.id === placeholderId
                ? {
                    ...message,
                    content: message.content || safeEnvelope?.summary || '',
                    isStreaming: false,
                    streamingChunk: undefined,
                    streamingChunkIndex: undefined,
                    envelope: safeEnvelope,
                  }
                : message,
            ),
        )
        setWsRequestId(null)
        releaseAiRequest()
      },
      onError: (errMsg) => {
        if (!currentReqId || wsRequestIdRef.current !== currentReqId) return
        wsRequestIdRef.current = null
        setWsRequestId(null)
        releaseAiRequest()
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

    let reqId: string
    try {
      reqId = gatewaySocket.sendAiChat(
        () => authTokens.getAccessToken(),
        {
          conversation_id: convId!,
          messages: allMessages,
          model: selectedModel,
          tools: selectedTools,
          max_tokens: modeConfig.maxTokens,
          theme_id: themeId,
        },
        makeFrontendRoundHandlers(selectedModel, selectedTools, modeConfig.maxTokens),
      )
    } catch (error) {
      releaseAiRequest()
      setMessages((prev) =>
        prev.map((message) =>
          message.id === placeholderId
            ? {
                ...message,
                content: error instanceof Error ? `Error: ${error.message}` : 'Error: failed to send AI request',
                isStreaming: false,
                streamingChunk: undefined,
                streamingChunkIndex: undefined,
              }
            : message,
        ),
      )
      return
    }
    currentReqId = reqId
    wsRequestIdRef.current = reqId
    setWsRequestId(reqId)

    if (messages.length === 0) {
      updateConversationTitle(convId!, buildConversationTitle(promptText)).catch(() => {})
    }
  }, [
    activeConvId,
    autoResizeTextarea,
    code,
    createConversation,
    executeFrontendTool,
    aiInFlightRef,
    hasToken,
    loading,
    messages,
    onOpenSettings,
    result,
    resultRangeLabel,
    scrollToBottom,
    selectedModel,
    symbol,
    setAiInFlight,
    setInput,
    setLoading,
    setMessages,
    setWsRequestId,
    themeId,
    timeframe,
    updateConversationTitle,
    wsRequestIdRef,
  ])
}

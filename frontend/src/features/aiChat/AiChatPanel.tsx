import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react'
import { shallow } from 'zustand/shallow'
import { refreshAccessToken } from '../../lib/api'
import type { AiChatRequestMessage } from '../../lib/apiTypes'
import { authTokens } from '../../lib/authTokens'
import { gatewaySocket } from '../../lib/wsGatewaySocket'
import { useAppStore } from '../../store/appStore'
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
import { ChatComposer } from './ChatComposer'
import { ChatMessages } from './ChatMessages'
import { NoTokenWarning } from './ChatStates'
import { ConversationHeader } from './ConversationHeader'
import { AI_TOOLS, buildSystemPrompt } from './prompt'
import { useAiMenuDismiss } from './useAiMenuDismiss'
import type { ToolCall } from './types'
import { useAiConversationData } from './useAiConversationData'
import { useAiModelSettings } from './useAiModelSettings'
import { useChatAutoScroll } from './useChatAutoScroll'
import { useFrontendToolExecutor } from './useFrontendToolExecutor'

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

  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [convDropdownOpen, setConvDropdownOpen] = useState(false)
  const convDropdownRef = useRef<HTMLDivElement>(null)
  const [wsRequestId, setWsRequestId] = useState<string | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const wsRequestIdRef = useRef<string | null>(null)
  const cancelActiveRequest = useCallback(() => {
    if (wsRequestIdRef.current) {
      gatewaySocket.cancelAiChat(wsRequestIdRef.current)
      wsRequestIdRef.current = null
      setWsRequestId(null)
      setLoading(false)
    }
  }, [])
  const {
    conversations,
    activeConvId,
    setActiveConvId,
    messages,
    setMessages,
    currentPlan,
    setCurrentPlan,
    createConversation,
    updateConversationTitle,
    deleteConversation,
  } = useAiConversationData({ cancelActiveRequest })
  const {
    hasToken,
    modelMenuOpen,
    modelMenuRef,
    modelSearch,
    models,
    modelsLoading,
    selectedModel,
    loadModels,
    selectModel,
    setModelMenuOpen,
    setModelSearch,
  } = useAiModelSettings(settingsRevision)
  const {
    messagesContainerRef,
    messagesEndRef,
    scrollToBottom,
  } = useChatAutoScroll(messages)
  useAiMenuDismiss({
    convDropdownOpen,
    convDropdownRef,
    modelMenuOpen,
    modelMenuRef,
    setConvDropdownOpen,
    setModelMenuOpen,
  })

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

  const autoResizeTextarea = useCallback(() => {
    const ta = textareaRef.current
    if (!ta) return
    ta.style.height = 'auto'
    ta.style.height = `${Math.min(ta.scrollHeight, 120)}px`
  }, [])

  const executeFrontendTool = useFrontendToolExecutor({
    code,
    setCode,
    symbol,
    timeframe,
    setCurrentPlan,
  })
  const sendMessage = useCallback(async (userText: string) => {
    if (!userText.trim() || loading) return
    if (!hasToken) { onOpenSettings?.(); return }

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

    // Proactively refresh access token before WS request to avoid Invalid token errors
    await refreshAccessToken().catch(() => {})

    const allMessages = buildInitialAiMessages(buildSystemPrompt(userText, code, result), messages, userText)

    // Track current active reqId so continuation can cancel the old timer
    let currentReqId: string | null = null

    let placeholderId = createStreamingMessageId()
    setMessages((prev) => [...prev, createStreamingAssistantMessage(placeholderId)])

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
            placeholderId = createStreamingMessageId()
            setMessages((prev) => [...prev, createStreamingAssistantMessage(placeholderId)])
          }
          return
        }

        // Frontend tools: freeze current bubble with tool_calls badge
        setMessages((prev) => prev.map((m) =>
          m.id === placeholderId
            ? { ...m, isStreaming: false, streamingChunk: undefined, streamingChunkIndex: undefined, hasStreamed: true, tool_calls: toolCalls }
            : m
        ))

        const frontendTcs = toolCalls.filter(isFrontendToolCall)
        if (frontendTcs.length === 0) return

        ;(async () => {
          const nextMessages: AiChatRequestMessage[] = [...(p.messages_so_far ?? [])]

          for (const tc of frontendTcs) {
            const content = await executeFrontendTool(tc.function.name, tc.function.arguments)
            placeholderId = createStreamingMessageId()
            accContent = ''
            setMessages((prev) => [
              ...prev,
              createFrontendToolMessage(tc, content),
              createStreamingAssistantMessage(placeholderId),
            ])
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
        const toolMsg = createToolResultMessage(toolCallId, tn, content, images, tables)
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
          placeholderId = createStreamingMessageId()
          return [...prev, toolMsg, createStreamingAssistantMessage(placeholderId)]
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
      updateConversationTitle(convId!, buildConversationTitle(userText)).catch(() => {})
    }
  }, [
    loading,
    hasToken,
    activeConvId,
    messages,
    selectedModel,
    autoResizeTextarea,
    code,
    result,
    scrollToBottom,
    executeFrontendTool,
    onOpenSettings,
    setMessages,
    createConversation,
    updateConversationTitle,
  ])

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      void sendMessage(input)
    }
  }

  const handleNewConversation = async () => {
    try {
      await createConversation()
    } catch { /* ok */ }
  }

  const handleDeleteConversation = async (id: string) => {
    try {
      await deleteConversation(id)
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

  return (
    <div className="flex h-full min-h-0 flex-col">
      <ConversationHeader
        conversations={conversations}
        activeConversationId={activeConvId}
        dropdownRef={convDropdownRef}
        open={convDropdownOpen}
        onToggle={() => setConvDropdownOpen((value) => !value)}
        onSelectConversation={(conversationId) => {
          setActiveConvId(conversationId)
          setConvDropdownOpen(false)
        }}
        onCreateConversation={() => {
          void handleNewConversation()
          setConvDropdownOpen(false)
        }}
        onDeleteConversation={(conversationId) => void handleDeleteConversation(conversationId)}
      />
      {/* Chat area */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          {!hasToken && <NoTokenWarning onConfigure={onOpenSettings} />}
          <ChatMessages
            messages={messages}
            currentPlan={currentPlan}
            hasToken={hasToken}
            containerRef={messagesContainerRef}
            endRef={messagesEndRef}
            onPromptSelect={(prompt) => void sendMessage(prompt)}
          />

          <ChatComposer
            input={input}
            hasToken={hasToken}
            loading={loading}
            textareaRef={textareaRef}
            modelMenuRef={modelMenuRef}
            modelMenuOpen={modelMenuOpen}
            selectedModel={selectedModel}
            models={models}
            modelsLoading={modelsLoading}
            modelSearch={modelSearch}
            onToggleModelMenu={() => { setModelMenuOpen((value) => !value); void loadModels() }}
            onModelSearchChange={setModelSearch}
            onSelectModel={selectModel}
            onInputChange={(value) => {
              setInput(value)
              autoResizeTextarea()
            }}
            onKeyDown={handleKeyDown}
            onStop={handleStop}
            onSend={() => void sendMessage(input)}
          />
        </div>
      </div>

    </div>
  )
}

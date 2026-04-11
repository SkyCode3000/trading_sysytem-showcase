import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react'
import { shallow } from 'zustand/shallow'
import { api, refreshAccessToken } from '../../lib/api'
import type { AiChatRequestMessage, AiConversation, SandboxTableData } from '../../lib/apiTypes'
import { authTokens } from '../../lib/authTokens'
import { gatewaySocket } from '../../lib/wsGatewaySocket'
import { useAppStore } from '../../store/appStore'
import { ChatComposer } from './ChatComposer'
import { ChatMessages } from './ChatMessages'
import { NoTokenWarning } from './ChatStates'
import { ConversationHeader } from './ConversationHeader'
import { restoreLocalMessages } from './messageHistory'
import { AI_TOOLS, buildSystemPrompt } from './prompt'
import { useAiMenuDismiss } from './useAiMenuDismiss'
import type { LocalMessage, Plan, ToolCall } from './types'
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

  const [conversations, setConversations] = useState<AiConversation[]>([])
  const [activeConvId, setActiveConvIdRaw] = useState<string | null>(() =>
    localStorage.getItem('ai_active_conv_id')
  )
  const setActiveConvId = (id: string | null) => {
    setActiveConvIdRaw(id)
    if (id) localStorage.setItem('ai_active_conv_id', id)
    else localStorage.removeItem('ai_active_conv_id')
  }
  const [messages, setMessages] = useState<LocalMessage[]>([])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [convDropdownOpen, setConvDropdownOpen] = useState(false)
  const convDropdownRef = useRef<HTMLDivElement>(null)
  const [wsRequestId, setWsRequestId] = useState<string | null>(null)
  const [currentPlan, setCurrentPlan] = useState<Plan | null>(null)

  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const wsRequestIdRef = useRef<string | null>(null)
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

  // Load conversations on mount
  useEffect(() => {
    api.listConversations()
      .then((list) => {
        setConversations(list)
        const savedId = localStorage.getItem('ai_active_conv_id')
        const savedExists = savedId && list.some((c) => c.id === savedId)
        if (!savedExists && list.length > 0) {
          // Pick first conversation that has messages (or just first)
          setActiveConvId(list[0].id)
        }
      })
      .catch(() => {})
  }, [])

  // Load messages when conversation changes
  useEffect(() => {
    if (wsRequestIdRef.current) {
      gatewaySocket.cancelAiChat(wsRequestIdRef.current)
      wsRequestIdRef.current = null
      setWsRequestId(null)
      setLoading(false)
    }
    if (!activeConvId) {
      setMessages([])
      setCurrentPlan(null)
      return
    }
    let cancelled = false
    api.listMessages(activeConvId)
      .then((msgs) => {
        if (cancelled) return
        const { messages: nextMessages, restoredPlan } = restoreLocalMessages(msgs)
        setMessages(nextMessages)
        setCurrentPlan(restoredPlan)
      })
      .catch(() => {
        if (!cancelled) {
          setMessages([])
          setCurrentPlan(null)
        }
      })
    return () => {
      cancelled = true
    }
  }, [activeConvId])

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
        const conv = await api.createConversation(userText.slice(0, 60))
        setConversations((prev) => [conv, ...prev])
        setActiveConvId(conv.id)
        convId = conv.id
      } catch {
        return
      }
    }

    const userMsg: LocalMessage = {
      id: `local-${Date.now()}`,
      role: 'user',
      content: userText,
    }
    setMessages((prev) => [...prev, userMsg])
    setInput('')
    setTimeout(autoResizeTextarea, 0)
    setLoading(true)
    setTimeout(() => scrollToBottom('smooth'), 0)

    // Proactively refresh access token before WS request to avoid Invalid token errors
    await refreshAccessToken().catch(() => {})

    // Build messages for the first round only (backend handles all subsequent rounds)
    const systemMsg: AiChatRequestMessage = { role: 'system', content: buildSystemPrompt(userText, code, result) }
    const historyForApi: AiChatRequestMessage[] = messages
      .filter((m) => m.role !== 'system' && !m.isStreaming)
      .map((m) => {
        const msg: AiChatRequestMessage = {
          role: m.role,
          // OpenRouter requires null (not empty string) for assistant content when tool_calls present
          content: (m.role === 'assistant' && !m.content && m.tool_calls?.length) ? null : m.content,
          tool_call_id: m.tool_call_id,
          name: m.name,
        }
        if (m.tool_calls && m.tool_calls.length > 0) {
          msg.tool_calls = m.tool_calls
        }
        return msg
      })
    const allMessages: AiChatRequestMessage[] = [
      systemMsg,
      ...historyForApi,
      { role: 'user', content: userText },
    ]

    // Track current active reqId so continuation can cancel the old timer
    let currentReqId: string | null = null

    let placeholderId = `streaming-${Date.now()}`
    setMessages((prev) => [...prev, {
      id: placeholderId, role: 'assistant' as const, content: '', isStreaming: true,
    }])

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
            placeholderId = `streaming-${Date.now()}`
            setMessages((prev) => [...prev, { id: placeholderId, role: 'assistant', content: '', isStreaming: true }])
          }
          return
        }

        // Frontend tools: freeze current bubble with tool_calls badge
        setMessages((prev) => prev.map((m) =>
          m.id === placeholderId
            ? { ...m, isStreaming: false, streamingChunk: undefined, streamingChunkIndex: undefined, hasStreamed: true, tool_calls: toolCalls }
            : m
        ))

        const frontendTcs = toolCalls.filter((tc) =>
          ['set_code','run_backtest','get_current_code','get_backtest_results','get_trades','create_plan','update_plan']
            .includes(tc.function.name)
        )
        if (frontendTcs.length === 0) return

        ;(async () => {
          const nextMessages: AiChatRequestMessage[] = [...(p.messages_so_far ?? [])]

          for (const tc of frontendTcs) {
            const content = await executeFrontendTool(tc.function.name, tc.function.arguments)
            let codePreview: string | undefined
            let plan: Plan | undefined
            if (tc.function.name === 'set_code') {
              try { codePreview = (JSON.parse(tc.function.arguments) as { code?: string }).code } catch { /* ok */ }
            }
            if (tc.function.name === 'create_plan' || tc.function.name === 'update_plan') {
              try { plan = (JSON.parse(content) as { _plan?: Plan })._plan } catch { /* ok */ }
            }
            const toolMsg: LocalMessage = {
              id: `tool-${tc.id}`, role: 'tool', content, tool_call_id: tc.id, name: tc.function.name, codePreview, plan,
            }
            placeholderId = `streaming-${Date.now()}`
            setMessages((prev) => [...prev, toolMsg, {
              id: placeholderId, role: 'assistant', content: accContent = '', isStreaming: true,
            }])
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
        let codePreview: string | undefined
        if (tn === 'set_code') {
          try { codePreview = (JSON.parse(content) as { code?: string }).code } catch { /* ok */ }
        }
        const toolMsg: LocalMessage = {
          id: msgId, role: 'tool', content, tool_call_id: toolCallId, name: tn,
          images: (images as string[]).length > 0 ? images as string[] : undefined,
          tables: (tables as SandboxTableData[]).length > 0 ? tables as SandboxTableData[] : undefined,
          codePreview,
        }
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
          placeholderId = `streaming-${Date.now()}`
          return [...prev, toolMsg, { id: placeholderId, role: 'assistant' as const, content: '', isStreaming: true }]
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
      api.updateConversation(convId!, userText.slice(0, 60)).then((updated) => {
        setConversations((prev) => prev.map((c) => (c.id === updated.id ? updated : c)))
      }).catch(() => {})
    }
  }, [loading, hasToken, activeConvId, messages, selectedModel, autoResizeTextarea, code, result, scrollToBottom, executeFrontendTool, onOpenSettings])

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      void sendMessage(input)
    }
  }

  const handleNewConversation = async () => {
    try {
      const conv = await api.createConversation()
      setConversations((prev) => [conv, ...prev])
      setActiveConvId(conv.id)
      setMessages([])
      setCurrentPlan(null)
    } catch { /* ok */ }
  }

  const handleDeleteConversation = async (id: string) => {
    try {
      await api.deleteConversation(id)
      const remaining = conversations.filter((c) => c.id !== id)
      setConversations(remaining)
      if (activeConvId === id) {
        if (wsRequestIdRef.current) {
          gatewaySocket.cancelAiChat(wsRequestIdRef.current)
          wsRequestIdRef.current = null
          setWsRequestId(null)
          setLoading(false)
        }
        setActiveConvId(remaining[0]?.id ?? null)
        if (remaining.length === 0) {
          setMessages([])
          setCurrentPlan(null)
        }
      }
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

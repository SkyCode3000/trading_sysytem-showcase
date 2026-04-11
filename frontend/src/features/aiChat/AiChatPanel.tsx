import {
  Bot,
  Square,
  Key,
  Send,
} from 'lucide-react'
import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react'
import { shallow } from 'zustand/shallow'
import { api, refreshAccessToken, type AiConversation, type AiChatRequestMessage, type SandboxTableData } from '../../lib/api'
import { authTokens } from '../../lib/authTokens'
import { gatewaySocket } from '../../lib/wsGatewaySocket'
import { useAppStore } from '../../store/appStore'
import { runBacktest } from '../../lib/backtestRunner'
import Textarea from '../../components/ui/Textarea'
import { ConversationHeader } from './ConversationHeader'
import { MessageBubble, PlanView } from './MessageBubble'
import { ModelSelector } from './ModelSelector'
import { AI_TOOLS, DEFAULT_MODEL_ID, buildSystemPrompt } from './prompt'
import type { LocalMessage, OrModel, Plan, PlanStep, ToolCall } from './types'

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
  const [selectedModel, setSelectedModel] = useState(DEFAULT_MODEL_ID)
  const [modelMenuOpen, setModelMenuOpen] = useState(false)
  const [orModels, setOrModels] = useState<OrModel[]>([])
  const [modelsLoading, setModelsLoading] = useState(false)
  const [modelSearch, setModelSearch] = useState('')
  const modelMenuRef = useRef<HTMLDivElement>(null)
  const [hasToken, setHasToken] = useState(false)
  const [wsRequestId, setWsRequestId] = useState<string | null>(null)
  const [currentPlan, setCurrentPlan] = useState<Plan | null>(null)

  const messagesEndRef = useRef<HTMLDivElement>(null)
  const messagesContainerRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const wsRequestIdRef = useRef<string | null>(null)
  const autoScrollRef = useRef(true)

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

  // Close dropdowns on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (modelMenuRef.current && !modelMenuRef.current.contains(e.target as Node)) {
        setModelMenuOpen(false)
      }
      if (convDropdownRef.current && !convDropdownRef.current.contains(e.target as Node)) {
        setConvDropdownOpen(false)
      }
    }
    if (modelMenuOpen || convDropdownOpen) document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [modelMenuOpen, convDropdownOpen])

  const loadOrModels = useCallback(async () => {
    if (orModels.length > 0) return
    setModelsLoading(true)
    try {
      const res = await api.listAiModels()
      const sorted = (res.data ?? []).sort((a: OrModel, b: OrModel) =>
        (a.name ?? a.id).localeCompare(b.name ?? b.id)
      )
      setOrModels(sorted)
    } catch { /* ignore */ }
    finally { setModelsLoading(false) }
  }, [orModels.length])

  // Load settings on mount and when settings change
  useEffect(() => {
    let cancelled = false
    api.getAiSettings()
      .then((s) => {
        setHasToken(!!s.openrouter_token)
        if (s.selected_model) {
          // Validate model id looks like "provider/model-name", not a corrupted value
          const isValidModel = /^[\w.-]+\/[\w.\-:]+$/.test(s.selected_model)
          setSelectedModel(isValidModel ? s.selected_model : DEFAULT_MODEL_ID)
        }
      })
      .catch(() => {
        if (!cancelled) {
          setHasToken(false)
        }
      })
    return () => {
      cancelled = true
    }
  }, [settingsRevision])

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
        let restoredPlan: Plan | null = null
        const nextMessages = msgs.map((m) => {
          // Decode images/tables stored in tool_calls metadata for tool messages
          let images: string[] | undefined
          let tables: SandboxTableData[] | undefined
          let toolCalls: ToolCall[] | undefined
          let codePreview: string | undefined
          const msgName = (m as { name?: string }).name
          if (m.role === 'tool' && m.tool_calls) {
            const tc = m.tool_calls as { _images?: string[]; _tables?: SandboxTableData[] }
            images = tc._images
            tables = tc._tables
          } else {
            toolCalls = m.tool_calls as ToolCall[] | undefined
          }
          // Restore codePreview for set_code tool results stored in DB
          if (m.role === 'tool' && msgName === 'set_code') {
            try {
              const parsed = JSON.parse(m.content) as { code?: string }
              if (parsed.code) codePreview = parsed.code
            } catch { /* legacy messages without JSON content */ }
          }
          // Restore plan for create_plan/update_plan tool results stored in DB
          let plan: Plan | undefined
          if (m.role === 'tool' && (msgName === 'create_plan' || msgName === 'update_plan')) {
            try {
              const parsed = JSON.parse(m.content) as { _plan?: Plan }
              if (parsed._plan) {
                plan = parsed._plan
                restoredPlan = parsed._plan
              }
            } catch { /* legacy */ }
          }
          return {
            id: m.id,
            role: m.role as LocalMessage['role'],
            content: m.content,
            tool_calls: toolCalls,
            tool_call_id: m.tool_call_id,
            name: msgName,
            images,
            tables,
            codePreview,
            plan,
          }
        })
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

  const scrollToBottom = useCallback((behavior: ScrollBehavior = 'smooth') => {
    messagesEndRef.current?.scrollIntoView({ behavior })
  }, [])

  const isNearBottom = useCallback(() => {
    const c = messagesContainerRef.current
    if (!c) return true
    return c.scrollHeight - c.scrollTop - c.clientHeight < 120
  }, [])

  // Track if user stays near bottom, so we can preserve manual scroll when reading history
  useEffect(() => {
    const c = messagesContainerRef.current
    if (!c) return
    const updatePinned = () => {
      autoScrollRef.current = isNearBottom()
    }
    updatePinned()
    c.addEventListener('scroll', updatePinned, { passive: true })
    return () => c.removeEventListener('scroll', updatePinned)
  }, [isNearBottom])

  const scrollIfNeeded = useCallback(() => {
    if (autoScrollRef.current) {
      scrollToBottom('instant')
    }
  }, [scrollToBottom])

  // Auto-scroll when messages change if user is near bottom
  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      scrollIfNeeded()
      requestAnimationFrame(scrollIfNeeded)
    })
    return () => cancelAnimationFrame(raf)
  }, [messages, scrollIfNeeded])

  // Keep scroll at bottom after DOM/content mutations inside the chat area (e.g. monaco/code rendering)
  useEffect(() => {
    const c = messagesContainerRef.current
    if (!c) return

    const observer = new MutationObserver(() => {
      if (autoScrollRef.current) {
        requestAnimationFrame(scrollIfNeeded)
      }
    })
    observer.observe(c, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
    })

    return () => observer.disconnect()
  }, [scrollIfNeeded])

  const autoResizeTextarea = useCallback(() => {
    const ta = textareaRef.current
    if (!ta) return
    ta.style.height = 'auto'
    ta.style.height = `${Math.min(ta.scrollHeight, 120)}px`
  }, [])

  // ─── Frontend-only tool execution ───────────────────────────────────────────

  const executeFrontendTool = useCallback(async (name: string, argsStr: string): Promise<string> => {
    let args: Record<string, unknown> = {}
    try { args = JSON.parse(argsStr) } catch { /* ok */ }

    switch (name) {
      case 'get_current_code':
        return code || '// No code in editor'

      case 'set_code': {
        const newCode = args.code as string
        if (newCode) setCode(newCode)
        // Return code in content so it can be restored from DB history
        return JSON.stringify({ status: 'ok', code: newCode ?? '' })
      }

      case 'run_backtest': {
        const sym = (args.symbol as string) || symbol
        const tf = (args.timeframe as string) || timeframe
        try {
          // Always pass current code explicitly so we get fresh compile if set_code ran before this
          const currentCode = useAppStore.getState().code
          await runBacktest({ symbol: sym, timeframe: tf, historyScope: 'loaded', code: currentCode, forceCompile: true })
          const r = useAppStore.getState().result
          const m = r?.metrics
          if (!r) return 'Backtest complete. No result data available.'
          if (!m) {
            const trades = r.trades?.length ?? 0
            return `Backtest complete. Trades executed: ${trades}. No summary metrics returned — strategy may have 0 trades due to entry conditions not being met on this symbol/timeframe. Consider adjusting entry conditions or trying a different timeframe.`
          }
          return `Backtest complete: Net Profit ${m.netProfit?.toFixed(2)}, Return ${m.netProfitPercent?.toFixed(2)}%, Trades ${m.totalTrades}, Win Rate ${(m.winRate ?? 0).toFixed(1)}%, PF ${m.profitFactor?.toFixed(2)}, Max DD ${m.maxDrawdownPercent?.toFixed(2)}%`
        } catch (e: unknown) {
          return `Backtest failed: ${e instanceof Error ? e.message : String(e)}`
        }
      }

      case 'get_backtest_results': {
        const r = useAppStore.getState().result
        if (!r) return 'No backtest results available. Run a backtest first.'
        const m = r.metrics
        if (!m) {
          return JSON.stringify({
            total_trades: r.trades?.length ?? 0,
            note: 'metrics unavailable — 0 trades or strategy did not generate entries',
          }, null, 2)
        }
        return JSON.stringify({
          net_profit: m.netProfit, net_profit_percent: m.netProfitPercent,
          total_trades: m.totalTrades, winning_trades: m.winningTrades,
          losing_trades: m.losingTrades, win_rate: m.winRate,
          profit_factor: m.profitFactor, max_drawdown: m.maxDrawdown,
          max_drawdown_percent: m.maxDrawdownPercent,
        }, null, 2)
      }

      case 'get_trades': {
        const t = useAppStore.getState().result?.trades
        if (!t || t.length === 0) return 'No trades available.'
        return JSON.stringify(t.slice(0, 20), null, 2)
      }

      case 'create_plan': {
        const title = (args.title as string) || 'Plan'
        const rawSteps = (args.steps as { title: string; status?: string }[]) || []
        const plan: Plan = {
          title,
          steps: rawSteps.map((s) => ({
            title: s.title,
            status: (s.status as PlanStep['status']) || 'pending',
          })),
        }
        setCurrentPlan(plan)
        return JSON.stringify({ _plan: plan })
      }

      case 'update_plan': {
        const updates = (args.updates as { step_index: number; status: string }[]) || []
        let updatedPlan: Plan | null = null
        setCurrentPlan((prev) => {
          if (!prev) return prev
          const newSteps = [...prev.steps]
          for (const u of updates) {
            if (u.step_index >= 0 && u.step_index < newSteps.length) {
              newSteps[u.step_index] = { ...newSteps[u.step_index], status: u.status as PlanStep['status'] }
            }
          }
          updatedPlan = { ...prev, steps: newSteps }
          return updatedPlan
        })
        return JSON.stringify({ _plan: updatedPlan })
      }

      default:
        return `Unknown tool: ${name}`
    }
  }, [code, setCode, symbol, timeframe])

  // ─── Send message ───────────────────────────────────────────────────────────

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
          {/* No token warning */}
          {!hasToken && (
            <div className="m-3 rounded-[16px] border border-primary/20 bg-primary/5 p-4 text-center">
              <Key size={20} className="mx-auto mb-2 text-primary/60" />
              <p className="text-xs font-medium text-foreground">OpenRouter key not set</p>
              <p className="mt-1 text-[11px] text-muted-foreground">Add your API key to start chatting</p>
              <button
                type="button"
                onClick={() => onOpenSettings?.()}
                className="mt-3 rounded-xl bg-[linear-gradient(135deg,hsl(var(--primary)),hsl(var(--tv-blue)))] px-4 py-1.5 text-xs font-medium text-primary-foreground"
              >
                Configure
              </button>
            </div>
          )}

          {/* Messages */}
          <div ref={messagesContainerRef} className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
            {/* Persistent plan display */}
            {currentPlan && messages.length > 0 && (
              <div className="mb-3">
                <PlanView plan={currentPlan} />
              </div>
            )}
            {messages.length === 0 && hasToken && (
              <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-[14px] border border-primary/20 bg-[linear-gradient(135deg,hsl(var(--primary)/0.2),hsl(var(--tv-blue)/0.15))]">
                  <Bot size={22} className="text-primary/70" />
                </div>
                <div>
                  <p className="text-sm font-medium text-foreground">What can I help you with?</p>
                </div>
                <div className="flex flex-wrap justify-center gap-2">
                  {[
                    'Create a simple RSI strategy',
                    'Analyze BTCUSDT price trends with Python',
                    'Search for best trading indicators',
                  ].map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => void sendMessage(prompt)}
                        className="rounded-lg border border-border/60 bg-[hsl(var(--surface-soft)/0.5)] px-3 py-1.5 text-xs text-muted-foreground hover:border-primary/30 hover:text-foreground"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {messages.filter((m) => m.role !== 'system').map((m) => (
              <MessageBubble key={m.id} msg={m} />
            ))}
            <div ref={messagesEndRef} />
          </div>

          {/* Input area */}
          <div className="flex-shrink-0 border-t border-border/40 p-3">
            <ModelSelector
              menuRef={modelMenuRef}
              open={modelMenuOpen}
              selectedModel={selectedModel}
              models={orModels}
              loading={modelsLoading}
              search={modelSearch}
              onToggle={() => { setModelMenuOpen((v) => !v); void loadOrModels() }}
              onSearchChange={setModelSearch}
              onSelectModel={(modelId) => {
                setSelectedModel(modelId)
                setModelMenuOpen(false)
                setModelSearch('')
                api.updateAiSettings({ selected_model: modelId }).catch(() => {})
              }}
            />
            <div className="flex items-end gap-2">
              <Textarea
                ref={textareaRef}
                value={input}
                onChange={(e) => { setInput(e.target.value); autoResizeTextarea() }}
                onKeyDown={handleKeyDown}
                placeholder={hasToken ? 'Ask anything… (Enter to send, Shift+Enter for newline)' : 'Configure API key first'}
                disabled={!hasToken || loading}
                rows={1}
                className="min-h-[38px] flex-1 resize-none border-border/70 bg-[hsl(var(--surface-soft)/0.5)] disabled:opacity-50"
              />
              {loading ? (
                <button
                  type="button"
                  onClick={handleStop}
                  className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl border border-[hsl(var(--tv-red))/40] bg-[hsl(var(--tv-red))/10] text-[hsl(var(--tv-red))] hover:bg-[hsl(var(--tv-red))/20]"
                >
                  <Square size={14} />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void sendMessage(input)}
                  disabled={!input.trim() || !hasToken}
                  className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl bg-[linear-gradient(135deg,hsl(var(--primary)),hsl(var(--tv-blue)))] text-primary-foreground disabled:opacity-40"
                >
                  <Send size={15} />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

    </div>
  )
}

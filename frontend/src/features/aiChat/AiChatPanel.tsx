import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react'
import { shallow } from 'zustand/shallow'
import { gatewaySocket } from '../../lib/wsGatewaySocket'
import {
  buildStrategyXRaySnapshot,
  buildStrategyXRaySourceKey,
  parseStrategyXRayCommand,
} from '../../lib/strategyXRay'
import { useAppStore } from '../../store/appStore'
import { useThemeStore } from '../../store/themeStore'
import { ChatComposer } from './ChatComposer'
import { ChatMessages } from './ChatMessages'
import { NoTokenWarning } from './ChatStates'
import { ConversationHeader } from './ConversationHeader'
import { parseAiCodeReviewChatCommand } from './aiCodeReviewCommand'
import { parseAiDemoCockpitCommand } from './aiDemoCockpitModel'
import { useAiChatSendMessage } from './useAiChatSendMessage'
import { useAiConversationData } from './useAiConversationData'
import { useAiMenuDismiss } from './useAiMenuDismiss'
import { useAiModelSettings } from './useAiModelSettings'
import { useChatAutoScroll } from './useChatAutoScroll'
import { useFrontendToolExecutor } from './useFrontendToolExecutor'

interface AiChatPanelProps {
  onOpenSettings?: () => void
  settingsRevision?: number
}

const DEMO_COCKPIT_STORAGE_KEY = 'ai_demo_cockpit_enabled'

const readDemoCockpitDefault = () =>
  localStorage.getItem(DEMO_COCKPIT_STORAGE_KEY) !== 'false'

export default function AiChatPanel({ onOpenSettings, settingsRevision }: AiChatPanelProps) {
  const {
    aiBacktestContext,
    aiCodeReview,
    code,
    setAiCodeReview,
    setCode,
    symbol,
    timeframe,
    result,
    strategyXRay,
    setStrategyXRay,
  } = useAppStore(
    (state) => ({
      aiBacktestContext: state.aiBacktestContext,
      aiCodeReview: state.aiCodeReview,
      code: state.code,
      setAiCodeReview: state.setAiCodeReview,
      setCode: state.setCode,
      symbol: state.symbol,
      timeframe: state.timeframe,
      result: state.result,
      strategyXRay: state.strategyXRay,
      setStrategyXRay: state.setStrategyXRay,
    }),
    shallow,
  )
  const aiResult = aiBacktestContext?.result ?? result
  const aiSymbol = aiBacktestContext?.symbol ?? symbol
  const aiTimeframe = aiBacktestContext?.timeframe ?? timeframe
  const { themeId } = useThemeStore((state) => ({ themeId: state.themeId }), shallow)
  const xRaySourceKey = useMemo(() => buildStrategyXRaySourceKey({
    code,
    result: aiResult,
    symbol: aiSymbol,
    timeframe: aiTimeframe,
  }), [aiResult, aiSymbol, aiTimeframe, code])
  const strategyXRayActive = strategyXRay?.sourceKey === xRaySourceKey

  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [convDropdownOpen, setConvDropdownOpen] = useState(false)
  const convDropdownRef = useRef<HTMLDivElement>(null)
  const [wsRequestId, setWsRequestId] = useState<string | null>(null)
  const [aiInFlight, setAiInFlight] = useState(false)
  const [demoCockpitEnabled, setDemoCockpitEnabled] = useState(readDemoCockpitDefault)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const wsRequestIdRef = useRef<string | null>(null)
  const aiInFlightRef = useRef(false)

  const cancelActiveRequest = useCallback(() => {
    const requestId = wsRequestIdRef.current
    aiInFlightRef.current = false
    setAiInFlight(false)
    if (!requestId) {
      setLoading(false)
      return
    }
    gatewaySocket.cancelAiChat(requestId)
    wsRequestIdRef.current = null
    setWsRequestId(null)
    setLoading(false)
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
    messagesContentRef,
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
    const textarea = textareaRef.current
    if (!textarea) return
    textarea.style.height = 'auto'
    textarea.style.height = `${Math.min(textarea.scrollHeight, 120)}px`
  }, [])

  const executeFrontendTool = useFrontendToolExecutor({
    code,
    setCode,
    symbol: aiSymbol,
    timeframe: aiTimeframe,
    setCurrentPlan,
  })

  const sendMessage = useAiChatSendMessage({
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
    result: aiResult,
    resultRangeLabel: aiBacktestContext?.rangeLabel ?? null,
    scrollToBottom,
    selectedModel,
    symbol: aiSymbol,
    setAiInFlight,
    setInput,
    setLoading,
    setMessages,
    setWsRequestId,
    themeId,
    timeframe: aiTimeframe,
    updateConversationTitle,
    wsRequestIdRef,
  })

  const setDemoCockpitMode = useCallback((enabled: boolean, commandText?: string) => {
    setDemoCockpitEnabled(enabled)
    localStorage.setItem(DEMO_COCKPIT_STORAGE_KEY, enabled ? 'true' : 'false')
    if (commandText) {
      setInput('')
      setTimeout(autoResizeTextarea, 0)
    }
  }, [
    autoResizeTextarea,
  ])

  const runStrategyXRay = useCallback((commandText?: string) => {
    const clearCommand = () => {
      if (!commandText) return
      setInput('')
      setTimeout(autoResizeTextarea, 0)
    }

    if (strategyXRayActive) {
      setStrategyXRay(null)
      setMessages((prev) => prev.filter((message) => message.strategyXRay?.sourceKey !== xRaySourceKey))
      clearCommand()
      return
    }

    const existingSnapshot = [...messages]
      .reverse()
      .find((message) => message.strategyXRay?.sourceKey === xRaySourceKey)
      ?.strategyXRay

    const snapshot = existingSnapshot ?? buildStrategyXRaySnapshot({
      code,
      result: aiResult,
      symbol: aiSymbol,
      timeframe: aiTimeframe,
    })
    setStrategyXRay(snapshot)

    if (!existingSnapshot) {
      setMessages((prev) => {
        if (prev.some((message) => message.strategyXRay?.sourceKey === snapshot.sourceKey)) {
          return prev
        }
        return [
          ...prev,
          {
            id: snapshot.id,
            role: 'assistant',
            content: '',
            excludeFromAiContext: true,
            strategyXRay: snapshot,
          },
        ]
      })
      setTimeout(() => scrollToBottom('smooth'), 0)
    }
    clearCommand()
  }, [
    aiResult,
    aiSymbol,
    aiTimeframe,
    autoResizeTextarea,
    code,
    messages,
    scrollToBottom,
    setMessages,
    setStrategyXRay,
    strategyXRayActive,
    xRaySourceKey,
  ])

  const submitMessage = useCallback((text: string) => {
    const promptText = text.trim()
    const latestAssistantText = [...messages]
      .reverse()
      .find((message) => message.role === 'assistant' && message.content.trim())
      ?.content ?? ''
    const reviewCommand = aiCodeReview
      ? parseAiCodeReviewChatCommand(promptText, latestAssistantText)
      : null
    if (reviewCommand && aiCodeReview) {
      const now = Date.now()
      if (reviewCommand === 'rollback') {
        setCode(aiCodeReview.beforeCode)
        setAiCodeReview(null)
      } else {
        setAiCodeReview(null)
      }
      setInput('')
      setTimeout(autoResizeTextarea, 0)
      setMessages((prev) => [
        ...prev,
        {
          id: `local-review-user-${now}`,
          role: 'user',
          content: promptText,
        },
        {
          id: `local-review-assistant-${now}`,
          role: 'assistant',
          content: reviewCommand === 'rollback'
            ? 'Rolled back AI changes: restored the code from before the last edit.'
            : 'Accepted AI changes: kept the current editor code and closed review mode.',
        },
      ])
      setTimeout(() => scrollToBottom('smooth'), 0)
      return
    }

    const command = parseAiDemoCockpitCommand(text)
    if (command) {
      setDemoCockpitMode(command === 'enable', text.trim())
      return
    }
    if (parseStrategyXRayCommand(text)) {
      runStrategyXRay(text.trim())
      return
    }
    void sendMessage(text)
  }, [
    aiCodeReview,
    autoResizeTextarea,
    messages,
    runStrategyXRay,
    scrollToBottom,
    sendMessage,
    setAiCodeReview,
    setCode,
    setDemoCockpitMode,
    setMessages,
  ])

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      submitMessage(input)
    }
  }

  const handleNewConversation = async () => {
    try {
      await createConversation()
    } catch {
      // Keep the current chat usable when creation fails.
    }
  }

  const handleDeleteConversation = async (id: string) => {
    try {
      await deleteConversation(id)
    } catch {
      // Keep local state intact when delete fails.
    }
  }

  const handleStop = () => {
    const requestId = wsRequestIdRef.current
    aiInFlightRef.current = false
    setAiInFlight(false)
    if (requestId) {
      gatewaySocket.cancelAiChat(requestId)
      wsRequestIdRef.current = null
      setWsRequestId(null)
    }
    setLoading(false)
    setMessages((prev) => prev.map((message) => (message.isStreaming ? { ...message, isStreaming: false } : message)))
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
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          {!hasToken && <NoTokenWarning onConfigure={onOpenSettings} />}
          <ChatMessages
            messages={messages}
            currentPlan={currentPlan}
            hasToken={hasToken}
            containerRef={messagesContainerRef}
            contentRef={messagesContentRef}
            endRef={messagesEndRef}
            onPromptSelect={submitMessage}
            demoCockpitEnabled={demoCockpitEnabled}
          />

          <ChatComposer
            input={input}
            hasToken={hasToken}
            loading={loading || aiInFlight || Boolean(wsRequestId)}
            textareaRef={textareaRef}
            modelMenuRef={modelMenuRef}
            modelMenuOpen={modelMenuOpen}
            selectedModel={selectedModel}
            models={models}
            modelsLoading={modelsLoading}
            modelSearch={modelSearch}
            demoCockpitEnabled={demoCockpitEnabled}
            strategyXRayActive={strategyXRayActive}
            onRunStrategyXRay={() => runStrategyXRay()}
            onToggleModelMenu={() => {
              setModelMenuOpen((value) => !value)
              void loadModels()
            }}
            onToggleDemoCockpit={() => setDemoCockpitMode(!demoCockpitEnabled)}
            onModelSearchChange={setModelSearch}
            onSelectModel={selectModel}
            onInputChange={(value) => {
              setInput(value)
              autoResizeTextarea()
            }}
            onKeyDown={handleKeyDown}
            onStop={handleStop}
            onSend={() => submitMessage(input)}
          />
        </div>
      </div>
    </div>
  )
}

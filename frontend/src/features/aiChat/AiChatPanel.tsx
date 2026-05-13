import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react'
import { shallow } from 'zustand/shallow'
import { gatewaySocket } from '../../lib/wsGatewaySocket'
import { useAppStore } from '../../store/appStore'
import { ChatComposer } from './ChatComposer'
import { ChatMessages } from './ChatMessages'
import { NoTokenWarning } from './ChatStates'
import { ConversationHeader } from './ConversationHeader'
import {
  createManualDemoCockpitSnapshot,
  parseAiDemoCockpitCommand,
} from './aiDemoCockpitModel'
import {
  createDemoCockpitMessage,
  createLocalUserMessage,
} from './aiChatMessageModel'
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

export default function AiChatPanel({ onOpenSettings, settingsRevision }: AiChatPanelProps) {
  const { aiBacktestContext, code, setCode, symbol, timeframe, result } = useAppStore(
    (state) => ({
      aiBacktestContext: state.aiBacktestContext,
      code: state.code,
      setCode: state.setCode,
      symbol: state.symbol,
      timeframe: state.timeframe,
      result: state.result,
    }),
    shallow,
  )
  const aiResult = aiBacktestContext?.result ?? result
  const aiSymbol = aiBacktestContext?.symbol ?? symbol
  const aiTimeframe = aiBacktestContext?.timeframe ?? timeframe

  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [convDropdownOpen, setConvDropdownOpen] = useState(false)
  const convDropdownRef = useRef<HTMLDivElement>(null)
  const [wsRequestId, setWsRequestId] = useState<string | null>(null)
  const [aiInFlight, setAiInFlight] = useState(false)
  const [demoCockpitEnabled, setDemoCockpitEnabled] = useState(false)
  const [demoCockpitStartIndex, setDemoCockpitStartIndex] = useState<number | null>(null)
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
    timeframe: aiTimeframe,
    updateConversationTitle,
    wsRequestIdRef,
  })

  const setDemoCockpitMode = useCallback((enabled: boolean, commandText?: string) => {
    const snapshot = createManualDemoCockpitSnapshot(enabled)
    const additions = [
      ...(commandText ? [createLocalUserMessage(commandText, { excludeFromAiContext: true })] : []),
      createDemoCockpitMessage(snapshot),
    ]

    setDemoCockpitEnabled(enabled)
    setDemoCockpitStartIndex(enabled ? messages.length + additions.length : null)
    setMessages((prev) => [...prev, ...additions])
    if (commandText) {
      setInput('')
      setTimeout(autoResizeTextarea, 0)
    }
    setTimeout(() => scrollToBottom('smooth'), 0)
  }, [
    autoResizeTextarea,
    messages.length,
    scrollToBottom,
    setMessages,
  ])

  const submitMessage = useCallback((text: string) => {
    const command = parseAiDemoCockpitCommand(text)
    if (command) {
      setDemoCockpitMode(command === 'enable', text.trim())
      return
    }
    if (demoCockpitEnabled) {
      setDemoCockpitStartIndex(activeConvId ? messages.length : 0)
    }
    void sendMessage(text)
  }, [activeConvId, demoCockpitEnabled, messages.length, sendMessage, setDemoCockpitMode])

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
            endRef={messagesEndRef}
            onPromptSelect={submitMessage}
            demoCockpitEnabled={demoCockpitEnabled}
            demoCockpitStartIndex={demoCockpitStartIndex}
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

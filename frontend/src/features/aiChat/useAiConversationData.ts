import { useCallback, useEffect, useState } from 'react'
import { api } from '../../lib/api'
import type { AiConversation } from '../../lib/apiTypes'
import { restoreLocalMessages } from './messageHistory'
import type { LocalMessage, Plan } from './types'

type UseAiConversationDataArgs = {
  cancelActiveRequest: () => void
}

export function useAiConversationData({ cancelActiveRequest }: UseAiConversationDataArgs) {
  const [conversations, setConversations] = useState<AiConversation[]>([])
  const [activeConvId, setActiveConvIdRaw] = useState<string | null>(() =>
    localStorage.getItem('ai_active_conv_id'),
  )
  const [messages, setMessages] = useState<LocalMessage[]>([])
  const [currentPlan, setCurrentPlan] = useState<Plan | null>(null)

  const setActiveConvId = useCallback((id: string | null) => {
    setActiveConvIdRaw(id)
    if (id) localStorage.setItem('ai_active_conv_id', id)
    else localStorage.removeItem('ai_active_conv_id')
  }, [])

  useEffect(() => {
    api
      .listConversations()
      .then((list) => {
        setConversations(list)
        const savedId = localStorage.getItem('ai_active_conv_id')
        const savedExists = savedId && list.some((conversation) => conversation.id === savedId)
        if (!savedExists && list.length > 0) {
          setActiveConvId(list[0].id)
        }
      })
      .catch(() => {})
  }, [setActiveConvId])

  useEffect(() => {
    cancelActiveRequest()
    if (!activeConvId) {
      setMessages([])
      setCurrentPlan(null)
      return
    }

    let cancelled = false
    api
      .listMessages(activeConvId)
      .then((items) => {
        if (cancelled) return
        const { messages: nextMessages, restoredPlan } = restoreLocalMessages(items)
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
  }, [activeConvId, cancelActiveRequest])

  const createConversation = useCallback(
    async (title?: string) => {
      const conversation = await api.createConversation(title)
      setConversations((prev) => [conversation, ...prev])
      setActiveConvId(conversation.id)
      setMessages([])
      setCurrentPlan(null)
      return conversation
    },
    [setActiveConvId],
  )

  const updateConversationTitle = useCallback(async (id: string, title: string) => {
    const updated = await api.updateConversation(id, title)
    setConversations((prev) => prev.map((conversation) => (conversation.id === updated.id ? updated : conversation)))
  }, [])

  const deleteConversation = useCallback(
    async (id: string) => {
      await api.deleteConversation(id)
      const remaining = conversations.filter((conversation) => conversation.id !== id)
      setConversations(remaining)
      if (activeConvId === id) {
        cancelActiveRequest()
        setActiveConvId(remaining[0]?.id ?? null)
        if (remaining.length === 0) {
          setMessages([])
          setCurrentPlan(null)
        }
      }
    },
    [activeConvId, cancelActiveRequest, conversations, setActiveConvId],
  )

  return {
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
  }
}

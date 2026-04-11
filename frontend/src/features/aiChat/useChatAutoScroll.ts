import { useCallback, useEffect, useRef } from 'react'
import type { LocalMessage } from './types'

export function useChatAutoScroll(messages: LocalMessage[]) {
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const messagesContainerRef = useRef<HTMLDivElement>(null)
  const autoScrollRef = useRef(true)

  const scrollToBottom = useCallback((behavior: ScrollBehavior = 'smooth') => {
    messagesEndRef.current?.scrollIntoView({ behavior })
  }, [])

  const isNearBottom = useCallback(() => {
    const container = messagesContainerRef.current
    if (!container) return true
    return container.scrollHeight - container.scrollTop - container.clientHeight < 120
  }, [])

  useEffect(() => {
    const container = messagesContainerRef.current
    if (!container) return
    const updatePinned = () => {
      autoScrollRef.current = isNearBottom()
    }
    updatePinned()
    container.addEventListener('scroll', updatePinned, { passive: true })
    return () => container.removeEventListener('scroll', updatePinned)
  }, [isNearBottom])

  const scrollIfNeeded = useCallback(() => {
    if (autoScrollRef.current) {
      scrollToBottom('instant')
    }
  }, [scrollToBottom])

  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      scrollIfNeeded()
      requestAnimationFrame(scrollIfNeeded)
    })
    return () => cancelAnimationFrame(raf)
  }, [messages, scrollIfNeeded])

  useEffect(() => {
    const container = messagesContainerRef.current
    if (!container) return

    const observer = new MutationObserver(() => {
      if (autoScrollRef.current) {
        requestAnimationFrame(scrollIfNeeded)
      }
    })
    observer.observe(container, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
    })

    return () => observer.disconnect()
  }, [scrollIfNeeded])

  return {
    messagesContainerRef,
    messagesEndRef,
    scrollToBottom,
  }
}

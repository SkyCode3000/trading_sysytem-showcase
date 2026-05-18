import { useCallback, useEffect, useLayoutEffect, useRef } from 'react'
import type { LocalMessage } from './types'

const BOTTOM_LOCK_THRESHOLD_PX = 160
const SETTLE_FRAME_COUNT = 3

export function useChatAutoScroll(messages: LocalMessage[]) {
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const messagesContainerRef = useRef<HTMLDivElement>(null)
  const autoScrollRef = useRef(true)
  const frameRef = useRef<number | null>(null)

  const cancelScheduledScroll = useCallback(() => {
    if (frameRef.current === null) return
    cancelAnimationFrame(frameRef.current)
    frameRef.current = null
  }, [])

  const scrollToBottom = useCallback((behavior: ScrollBehavior = 'smooth') => {
    const container = messagesContainerRef.current
    if (!container) return

    const top = Math.max(0, container.scrollHeight - container.clientHeight)
    if (behavior === 'smooth') {
      container.scrollTo({ top, behavior })
    } else {
      container.scrollTop = top
    }
    autoScrollRef.current = true
  }, [])

  const isNearBottom = useCallback(() => {
    const container = messagesContainerRef.current
    if (!container) return true
    return container.scrollHeight - container.scrollTop - container.clientHeight < BOTTOM_LOCK_THRESHOLD_PX
  }, [])

  const schedulePinnedScroll = useCallback((behavior: ScrollBehavior = 'instant') => {
    if (!autoScrollRef.current) return
    cancelScheduledScroll()

    let remainingFrames = SETTLE_FRAME_COUNT
    const tick = () => {
      if (!autoScrollRef.current) {
        frameRef.current = null
        return
      }
      scrollToBottom(behavior)
      remainingFrames -= 1
      if (remainingFrames > 0) {
        frameRef.current = requestAnimationFrame(tick)
      } else {
        frameRef.current = null
      }
    }
    frameRef.current = requestAnimationFrame(tick)
  }, [cancelScheduledScroll, scrollToBottom])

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

  useLayoutEffect(() => {
    schedulePinnedScroll('instant')
  }, [messages, schedulePinnedScroll])

  useEffect(() => {
    const container = messagesContainerRef.current
    if (!container) return

    const observer = new MutationObserver(() => {
      schedulePinnedScroll('instant')
    })
    observer.observe(container, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
    })

    return () => observer.disconnect()
  }, [schedulePinnedScroll])

  useEffect(() => cancelScheduledScroll, [cancelScheduledScroll])

  return {
    messagesContainerRef,
    messagesEndRef,
    scrollToBottom,
  }
}

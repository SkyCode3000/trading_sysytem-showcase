import { useCallback, useEffect, useLayoutEffect, useRef } from 'react'
import {
  resolveBottomScrollTop,
  shouldKeepAutoScrollPinned,
} from './aiChatAutoScrollModel'
import type { LocalMessage } from './types'

const BOTTOM_LOCK_THRESHOLD_PX = 160
const SETTLE_FRAME_COUNT = 3
const PROGRAMMATIC_SCROLL_GUARD_MS = 900

export function useChatAutoScroll(messages: LocalMessage[]) {
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const messagesContainerRef = useRef<HTMLDivElement>(null)
  const messagesContentRef = useRef<HTMLDivElement>(null)
  const autoScrollRef = useRef(true)
  const frameRef = useRef<number | null>(null)
  const programmaticScrollUntilRef = useRef(0)

  const cancelScheduledScroll = useCallback(() => {
    if (frameRef.current === null) return
    cancelAnimationFrame(frameRef.current)
    frameRef.current = null
  }, [])

  const releaseProgrammaticScroll = useCallback(() => {
    programmaticScrollUntilRef.current = 0
    cancelScheduledScroll()
  }, [cancelScheduledScroll])

  const scrollToBottom = useCallback((behavior: ScrollBehavior = 'smooth') => {
    const container = messagesContainerRef.current
    if (!container) return

    const top = resolveBottomScrollTop({
      scrollHeight: container.scrollHeight,
      scrollTop: container.scrollTop,
      clientHeight: container.clientHeight,
    })
    programmaticScrollUntilRef.current = performance.now() + (
      behavior === 'smooth' ? PROGRAMMATIC_SCROLL_GUARD_MS : 120
    )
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
    return shouldKeepAutoScrollPinned({
      metrics: {
        scrollHeight: container.scrollHeight,
        scrollTop: container.scrollTop,
        clientHeight: container.clientHeight,
      },
      thresholdPx: BOTTOM_LOCK_THRESHOLD_PX,
      now: performance.now(),
      programmaticScrollUntil: programmaticScrollUntilRef.current,
    })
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
    const releaseForUserIntent = () => {
      programmaticScrollUntilRef.current = 0
    }
    updatePinned()
    container.addEventListener('scroll', updatePinned, { passive: true })
    container.addEventListener('wheel', releaseForUserIntent, { passive: true })
    container.addEventListener('touchstart', releaseForUserIntent, { passive: true })
    container.addEventListener('pointerdown', releaseForUserIntent, { passive: true })
    return () => {
      container.removeEventListener('scroll', updatePinned)
      container.removeEventListener('wheel', releaseForUserIntent)
      container.removeEventListener('touchstart', releaseForUserIntent)
      container.removeEventListener('pointerdown', releaseForUserIntent)
    }
  }, [isNearBottom])

  useLayoutEffect(() => {
    schedulePinnedScroll('instant')
  }, [messages, schedulePinnedScroll])

  useEffect(() => {
    const content = messagesContentRef.current
    if (!content) return

    const resizeObserver = new ResizeObserver(() => {
      schedulePinnedScroll('instant')
    })
    resizeObserver.observe(content)

    return () => resizeObserver.disconnect()
  }, [schedulePinnedScroll])

  useEffect(() => {
    const container = messagesContentRef.current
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

  useEffect(() => releaseProgrammaticScroll, [releaseProgrammaticScroll])

  return {
    messagesContainerRef,
    messagesContentRef,
    messagesEndRef,
    scrollToBottom,
  }
}

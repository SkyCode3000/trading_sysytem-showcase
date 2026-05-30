import { useEffect, useRef } from 'react'
import { toUserFacingErrorMessage } from './errorMessages'
import { useAppStore } from '../store/appStore'

export const useGlobalErrorBridge = (
  message: string | null | undefined,
  clearMessage?: () => void,
) => {
  const setGlobalError = useAppStore((state) => state.setGlobalError)
  const lastPublishedRef = useRef<string | null>(null)

  useEffect(() => {
    if (!message) {
      lastPublishedRef.current = null
      return
    }
    const userFacingMessage = toUserFacingErrorMessage(message) ?? message
    if (lastPublishedRef.current !== userFacingMessage) {
      lastPublishedRef.current = userFacingMessage
      setGlobalError(userFacingMessage)
    }
    clearMessage?.()
  }, [clearMessage, message, setGlobalError])
}

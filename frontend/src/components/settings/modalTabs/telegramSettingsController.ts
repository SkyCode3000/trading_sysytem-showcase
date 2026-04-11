import { useEffect, useState } from 'react'
import type { TelegramSettingsResponse } from '../../../lib/api'
import { api } from '../../../lib/api'

export function useTelegramSettingsController() {
  const [token, setToken] = useState('')
  const [showToken, setShowToken] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [settings, setSettings] = useState<TelegramSettingsResponse | null>(null)

  useEffect(() => {
    let cancelled = false
    api
      .getTelegramSettings()
      .then((response) => {
        if (cancelled) return
        setSettings(response)
        setToken(response.bot_token ?? '')
      })
      .catch(() => {
        if (!cancelled) setError('Failed to load Telegram settings')
      })
    return () => {
      cancelled = true
    }
  }, [])

  const handleSave = async () => {
    setSaving(true)
    setSaved(false)
    setError(null)
    try {
      const response = await api.updateTelegramSettings({ bot_token: token })
      setSettings(response)
      setToken(response.bot_token ?? '')
      setSaved(true)
      window.setTimeout(() => setSaved(false), 2200)
    } catch {
      setError('Failed to save Telegram settings')
    } finally {
      setSaving(false)
    }
  }

  return {
    token,
    setToken,
    showToken,
    setShowToken,
    saving,
    saved,
    error,
    personalReady: settings?.personal_bot_configured ?? false,
    fallbackReady: settings?.default_bot_available ?? false,
    deliveryReady: settings?.delivery_available ?? false,
    handleSave,
  }
}

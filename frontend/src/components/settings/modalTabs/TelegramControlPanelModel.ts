export const TELEGRAM_CONTROL_COMMANDS = [
  '/help',
  '/strategies',
  '/status <strategy_id>',
  '/bot_status <bot_id>',
  '/scan_run <strategy_id>',
  '/jobs',
  '/confirm <id>',
]

export const TELEGRAM_CONTROL_AI_MODES = [
  { id: 'answer', label: 'Answer' },
  { id: 'summarize', label: 'Summarize' },
  { id: 'explain', label: 'Explain' },
  { id: 'route', label: 'Route' },
  { id: 'draft', label: 'Draft' },
]

export function formatTelegramControlExpiry(seconds: number | null) {
  if (!seconds) return 'no expiry'

  const expiresAt = new Date(seconds * 1000)
  if (Number.isNaN(expiresAt.getTime())) return 'invalid expiry'

  return expiresAt.toLocaleString()
}

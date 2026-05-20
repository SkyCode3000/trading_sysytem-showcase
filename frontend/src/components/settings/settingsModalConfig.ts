import { Info, Key, Palette, Send, User, type LucideIcon } from 'lucide-react'

export const DEFAULT_MODEL_ID = 'google/gemini-2.5-pro-exp-03-25'

export interface OrModel {
  id: string
  name: string
  description?: string
  context_length?: number
  pricing?: {
    prompt?: string
    completion?: string
  }
}

export type SettingsTab = 'account' | 'llm' | 'telegram' | 'about' | 'appearance'

export const TABS: { id: SettingsTab; label: string; description: string; icon: LucideIcon }[] = [
  { id: 'account', label: 'Account', description: 'Identity and active workspace session', icon: User },
  { id: 'llm', label: 'LLM', description: 'Model routing and API credentials', icon: Key },
  { id: 'telegram', label: 'Telegram', description: 'Bot token and delivery source', icon: Send },
  { id: 'about', label: 'About', description: 'Developer contact and product credits', icon: Info },
  { id: 'appearance', label: 'Appearance', description: 'Theme and visual workspace mode', icon: Palette },
]

export function formatPrice(usdPerToken: string | undefined): string {
  const n = parseFloat(usdPerToken ?? '')
  if (!isFinite(n) || n === 0) return 'free'
  const perM = n * 1_000_000
  return `$${perM < 0.01 ? perM.toPrecision(2) : perM.toFixed(2)}/M`
}

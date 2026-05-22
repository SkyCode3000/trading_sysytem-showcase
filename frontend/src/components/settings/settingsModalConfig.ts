import { Info, Key, Palette, Send, User, type LucideIcon } from 'lucide-react'
import type { TranslationKey } from '../../i18n'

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

export const TABS: {
  id: SettingsTab
  label: string
  labelKey: TranslationKey
  description: string
  descriptionKey: TranslationKey
  icon: LucideIcon
}[] = [
  {
    id: 'account',
    label: 'Account',
    labelKey: 'settings.tab.account.label',
    description: 'Identity and active workspace session',
    descriptionKey: 'settings.tab.account.description',
    icon: User,
  },
  {
    id: 'llm',
    label: 'LLM',
    labelKey: 'settings.tab.llm.label',
    description: 'Model routing and API credentials',
    descriptionKey: 'settings.tab.llm.description',
    icon: Key,
  },
  {
    id: 'telegram',
    label: 'Telegram',
    labelKey: 'settings.tab.telegram.label',
    description: 'Bot token and delivery source',
    descriptionKey: 'settings.tab.telegram.description',
    icon: Send,
  },
  {
    id: 'about',
    label: 'About',
    labelKey: 'settings.tab.about.label',
    description: 'Developer contact and product credits',
    descriptionKey: 'settings.tab.about.description',
    icon: Info,
  },
  {
    id: 'appearance',
    label: 'Appearance',
    labelKey: 'settings.tab.appearance.label',
    description: 'Theme and visual workspace mode',
    descriptionKey: 'settings.tab.appearance.description',
    icon: Palette,
  },
]

export function formatPrice(usdPerToken: string | undefined, freeLabel = 'free'): string {
  const n = parseFloat(usdPerToken ?? '')
  if (!isFinite(n) || n === 0) return freeLabel
  const perM = n * 1_000_000
  return `$${perM < 0.01 ? perM.toPrecision(2) : perM.toFixed(2)}/M`
}

import type { AiResponseMode } from './types'

export const DEFAULT_MODEL_ID = 'google/gemini-2.5-pro-exp-03-25'
export const DEFAULT_AI_RESPONSE_MODE: AiResponseMode = 'economy'

export const AI_MODE_CONFIG: Record<AiResponseMode, {
  label: string
  maxTokens: number
  description: string
}> = {
  economy: {
    label: 'Economy',
    maxTokens: 800,
    description: 'Shortest answers and intent-based tools.',
  },
  balanced: {
    label: 'Balanced',
    maxTokens: 1_600,
    description: 'More room for reasoning while keeping tools scoped.',
  },
  power: {
    label: 'Power',
    maxTokens: 4_096,
    description: 'Largest answer budget and all tools available.',
  },
}

export function getAiModeConfig(mode: AiResponseMode) {
  return AI_MODE_CONFIG[mode] ?? AI_MODE_CONFIG[DEFAULT_AI_RESPONSE_MODE]
}

export function formatPrice(v: string | undefined): string {
  const n = parseFloat(v ?? '')
  if (!isFinite(n) || n === 0) return 'free'
  const m = n * 1_000_000
  return `$${m < 0.01 ? m.toPrecision(2) : m.toFixed(2)}/M`
}

import type { AiResponseEnvelope } from '../aiTypes'



export interface TelegramControlAiSourceRef {
  kind: string
  id: string
  label?: string | null
}

export interface TelegramControlAiPreviewRequest {
  text: string
  mode?: 'answer' | 'summarize' | 'explain' | 'route' | 'draft' | 'clarify' | 'refuse' | string
  context_scope?: 'public_safe' | 'user_private' | 'owner_private' | string
  conversation_id?: string | null
  request_id?: string | null
  source_refs?: TelegramControlAiSourceRef[]
  safe_context?: Record<string, unknown> | null
}

export interface TelegramControlAiIntentResult {
  mode: string
  confidence: number
  answer?: string | null
  proposed_capability_id?: string | null
  proposed_payload?: Record<string, unknown> | null
  requires_confirmation: boolean
  safety_flags: string[]
  source_refs: TelegramControlAiSourceRef[]
  redacted_preview: string
}

export interface TelegramControlAiPreviewResponse {
  source: string
  envelope: AiResponseEnvelope
  intent: TelegramControlAiIntentResult
  audit?: {
    surface: string
    task: string
    request_id?: string | null
    conversation_id?: string | null
    context_hash?: string | null
  }
}

export interface TelegramControlAiRunSummary {
  id: string
  surface: string
  task: string
  provider: string
  model?: string | null
  request_id?: string | null
  conversation_id?: string | null
  context_hash?: string | null
  source: string
  status: string
  intent_mode?: string | null
  proposed_capability_id?: string | null
  requires_confirmation: boolean
  safety_flags: Record<string, unknown>
  usage?: Record<string, unknown> | null
  latency_ms?: number | null
  error_code?: string | null
  error?: string | null
  redacted_preview?: string | null
  created_at: string
}

export interface TelegramControlAiRunsResponse {
  runs: TelegramControlAiRunSummary[]
}

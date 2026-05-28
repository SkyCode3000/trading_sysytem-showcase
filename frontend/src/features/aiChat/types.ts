import type { AiResponseEnvelope, SandboxTableData } from '../../lib/apiTypes'
import type { StrategyXRaySnapshot } from '../../lib/strategyXRay'
import type { AiDemoCockpitSnapshot } from './aiDemoCockpitModel'

export interface OrModel {
  id: string
  name: string
  pricing?: { prompt?: string; completion?: string }
  context_length?: number
}

export type AiResponseMode = 'economy' | 'balanced' | 'power'

export interface PlanStep {
  title: string
  status: 'pending' | 'in_progress' | 'done'
}

export interface Plan {
  title: string
  steps: PlanStep[]
}

export interface ToolCall {
  id: string
  type: 'function'
  function: {
    name: string
    arguments: string
  }
}

export interface LocalMessage {
  id: string
  role: 'user' | 'assistant' | 'tool' | 'system'
  content: string
  excludeFromAiContext?: boolean
  tool_calls?: ToolCall[]
  tool_call_id?: string
  name?: string
  isStreaming?: boolean
  streamingChunk?: string
  streamingChunkIndex?: number
  hasStreamed?: boolean
  images?: string[]
  tables?: SandboxTableData[]
  plan?: Plan
  codePreview?: string
  demoCockpit?: AiDemoCockpitSnapshot
  strategyXRay?: StrategyXRaySnapshot
  envelope?: AiResponseEnvelope
}

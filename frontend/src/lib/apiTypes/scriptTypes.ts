export interface ScriptSummaryResponse {
  id: string
  name: string
  kind: string
  is_public: boolean
  version: number
  created_at: number
  updated_at: number
}

export interface ScriptResponse extends ScriptSummaryResponse {
  code: string
}

export type StrategyResponse = ScriptResponse

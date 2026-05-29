export interface SandboxTableData {
  headers: string[]
  rows: unknown[][]
  title?: string
}

export interface RunPythonResponse {
  stdout: string
  stderr: string
  exit_code: number | null
  images: string[]
  tables: SandboxTableData[]
  error: string | null
}

export interface WebFetchResponse {
  content: string
  status: number
  content_type: string | null
  error: string | null
}

export interface WebSearchResult {
  title: string
  url: string
  snippet: string
}

export interface WebSearchResponse {
  results: WebSearchResult[]
  error: string | null
}

export interface AiSettingsResponse {
  openrouter_token?: string | null
  selected_model?: string | null
  token_configured?: boolean
  effective_model?: string | null
  effective_token_source?: string
  can_use_project_gateway?: boolean
  project_gateway_available?: boolean
  using_project_gateway?: boolean
  personal_token_configured?: boolean
  project_model?: string | null
  project_model_source?: string
}

export interface AdminAiSettingsResponse {
  project_openrouter_token_configured: boolean
  project_openrouter_token_source: string
  selected_model: string
  selected_model_source: string
}

export interface AiConversation {
  id: string
  title: string
  created_at: number
  updated_at: number
}

export interface AiMessage {
  id: string
  role: 'user' | 'assistant' | 'tool' | 'system'
  content: string
  tool_calls?: unknown
  tool_call_id?: string
  name?: string
  created_at: number
}

export interface AiChatRequestMessage {
  role: string
  content: string | null
  tool_calls?: unknown
  tool_call_id?: string
  name?: string
}

export interface AiResponseEnvelopeUsage {
  policy: string
  estimated_tokens: number
  input_tokens?: number | null
  output_tokens?: number | null
  total_tokens?: number | null
  estimated_cost_usd?: number | null
}

export interface AiResponseEnvelope {
  summary: string
  details?: string | null
  cards?: unknown[]
  actions?: unknown[]
  buttons?: unknown[]
  artifacts?: unknown[]
  citations?: unknown[]
  risk_flags?: string[]
  usage: AiResponseEnvelopeUsage
}

export interface AiChatResponse {
  message: AiMessage
  usage?: unknown
  envelope: AiResponseEnvelope
}

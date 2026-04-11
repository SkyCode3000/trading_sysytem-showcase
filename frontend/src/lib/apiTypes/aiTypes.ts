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

export interface AiChatResponse {
  message: AiMessage
  usage?: unknown
}

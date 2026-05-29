import { client } from '../apiClient'
import type {
  AiChatRequestMessage,
  AiChatResponse,
  AiConversation,
  AiMessage,
  AdminAiSettingsResponse,
  AiSettingsResponse,
  RunPythonResponse,
  WebFetchResponse,
  WebSearchResponse,
} from '../apiTypes'

type AiModelListResponse = {
  data: {
    id: string
    name: string
    description?: string
    context_length?: number
    pricing?: { prompt?: string; completion?: string }
  }[]
}

export const aiApi = {
  async getAiSettings(): Promise<AiSettingsResponse> {
    const res = await client.get<AiSettingsResponse>('/v1/ai/settings')
    return res.data
  },

  async updateAiSettings(payload: {
    openrouter_token?: string
    selected_model?: string
  }): Promise<AiSettingsResponse> {
    const res = await client.put<AiSettingsResponse>('/v1/ai/settings', payload)
    return res.data
  },

  async listAiModels(): Promise<AiModelListResponse> {
    const res = await client.get<AiModelListResponse>('/v1/ai/models')
    return res.data
  },

  async getAdminAiSettings(): Promise<AdminAiSettingsResponse> {
    const res = await client.get<AdminAiSettingsResponse>('/v1/admin/ai/settings')
    return res.data
  },

  async updateAdminAiSettings(payload: {
    openrouter_token?: string | null
    selected_model?: string | null
    clear_openrouter_token?: boolean
  }): Promise<AdminAiSettingsResponse> {
    const res = await client.put<AdminAiSettingsResponse>('/v1/admin/ai/settings', payload)
    return res.data
  },

  async listConversations(): Promise<AiConversation[]> {
    const res = await client.get<{ conversations: AiConversation[] }>('/v1/ai/conversations')
    return Array.isArray(res.data.conversations) ? res.data.conversations : []
  },

  async createConversation(title?: string): Promise<AiConversation> {
    const res = await client.post<AiConversation>('/v1/ai/conversations', {
      title: title ?? 'New Conversation',
    })
    return res.data
  },

  async updateConversation(id: string, title: string): Promise<AiConversation> {
    const res = await client.patch<AiConversation>(`/v1/ai/conversations/${id}`, { title })
    return res.data
  },

  async deleteConversation(id: string): Promise<void> {
    await client.delete(`/v1/ai/conversations/${id}`)
  },

  async listMessages(conversationId: string): Promise<AiMessage[]> {
    const res = await client.get<{ messages: AiMessage[] }>(
      `/v1/ai/conversations/${conversationId}/messages`
    )
    return Array.isArray(res.data.messages) ? res.data.messages : []
  },

  async addMessage(
    conversationId: string,
    msg: {
      role: string
      content: string
      tool_calls?: unknown
      tool_call_id?: string
      name?: string
    }
  ): Promise<AiMessage> {
    const res = await client.post<AiMessage>(`/v1/ai/conversations/${conversationId}/messages`, msg)
    return res.data
  },

  async aiChat(payload: {
    conversation_id: string
    messages: AiChatRequestMessage[]
    model: string
    tools?: unknown
    max_tokens?: number
    theme_id?: string
  }): Promise<AiChatResponse> {
    const res = await client.post<AiChatResponse>('/v1/ai/chat', payload, { timeout: 120000 })
    return res.data
  },

  async runPython(code: string, timeoutSecs = 30, themeId?: string): Promise<RunPythonResponse> {
    const res = await client.post<RunPythonResponse>(
      '/v1/sandbox/run-python',
      {
        code,
        timeout_secs: timeoutSecs,
        theme_id: themeId,
      },
      { timeout: 90000 }
    )
    return res.data
  },

  async webFetch(url: string): Promise<WebFetchResponse> {
    const res = await client.post<WebFetchResponse>('/v1/sandbox/web-fetch', { url }, { timeout: 20000 })
    return res.data
  },

  async webSearch(query: string, numResults = 5): Promise<WebSearchResponse> {
    const res = await client.post<WebSearchResponse>(
      '/v1/sandbox/web-search',
      {
        query,
        num_results: numResults,
      },
      { timeout: 15000 }
    )
    return res.data
  },
}

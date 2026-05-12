import { API_BASE_URL, client } from '../apiClient'
import type {
  ScriptCompileStatus,
  ScriptResponse,
  ScriptSummaryResponse,
} from '../apiTypes'

export type ScriptListParams = {
  ids?: string[]
  kind?: 'strategy' | 'indicator' | 'library'
  limit?: number
  offset?: number
  quality?: 'cpu_gpu_parity'
  query?: string
  scope?: 'my' | 'library' | 'visible'
}

export const scriptApi = {
  async listScripts(params?: ScriptListParams): Promise<ScriptSummaryResponse[]> {
    const res = await client.get<ScriptSummaryResponse[]>('/v1/scripts', {
      params: params
        ? {
            ids: params.ids && params.ids.length > 0 ? params.ids.join(',') : undefined,
            kind: params.kind,
            limit: params.limit,
            offset: params.offset,
            quality: params.quality,
            q: params.query,
            scope: params.scope,
          }
        : undefined,
    })
    return res.data
  },

  async getScript(id: string): Promise<ScriptResponse> {
    const res = await client.get<ScriptResponse>(`/v1/scripts/${id}`)
    return res.data
  },

  async saveScript(
    name: string,
    code: string,
    id?: string,
    options?: { kind?: string; is_public?: boolean; inputs_schema?: Record<string, unknown> }
  ): Promise<ScriptResponse> {
    const res = await client.post<ScriptResponse>('/v1/scripts', {
      id,
      name,
      code,
      kind: options?.kind,
      is_public: options?.is_public,
      inputs_schema: options?.inputs_schema,
    })
    return res.data
  },

  async getScriptCompileStatus(id: string): Promise<ScriptCompileStatus> {
    const res = await client.get<ScriptCompileStatus>(`/v1/scripts/${id}/compile`)
    return res.data
  },

  async queueScriptCompile(id: string): Promise<ScriptCompileStatus> {
    const res = await client.post<ScriptCompileStatus>(`/v1/scripts/${id}/compile`)
    return res.data
  },

  scriptArtifactUrl(id: string, artifactId: string): string {
    return `${API_BASE_URL}/v1/scripts/${id}/artifacts/${artifactId}`
  },

  async deleteScript(id: string): Promise<void> {
    await client.delete(`/v1/scripts/${id}`)
  },

  async importLibraryScript(id: string): Promise<ScriptResponse> {
    const res = await client.post<ScriptResponse>(`/v1/scripts/${id}/import`)
    return res.data
  },
}

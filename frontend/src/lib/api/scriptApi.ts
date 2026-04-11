import { API_BASE_URL, client } from '../apiClient'
import type {
  ScriptResponse,
  ScriptSummaryResponse,
  StrategyCompileStatus,
} from '../apiTypes'

export type ScriptListParams = {
  ids?: string[]
  limit?: number
  offset?: number
  query?: string
}

export const scriptApi = {
  async listScripts(params?: ScriptListParams): Promise<ScriptSummaryResponse[]> {
    const res = await client.get<ScriptSummaryResponse[]>('/v1/scripts', {
      params: params
        ? {
            ids: params.ids && params.ids.length > 0 ? params.ids.join(',') : undefined,
            limit: params.limit,
            offset: params.offset,
            q: params.query,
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

  async listStrategies(params?: ScriptListParams): Promise<ScriptSummaryResponse[]> {
    return this.listScripts(params)
  },

  async getStrategy(id: string): Promise<ScriptResponse> {
    return this.getScript(id)
  },

  async saveStrategy(
    name: string,
    code: string,
    id?: string,
    options?: { kind?: string; is_public?: boolean; inputs_schema?: Record<string, unknown> }
  ): Promise<ScriptResponse> {
    return this.saveScript(name, code, id, options)
  },

  async getScriptCompileStatus(id: string): Promise<StrategyCompileStatus> {
    const res = await client.get<StrategyCompileStatus>(`/v1/scripts/${id}/compile`)
    return res.data
  },

  async getStrategyCompileStatus(id: string): Promise<StrategyCompileStatus> {
    return this.getScriptCompileStatus(id)
  },

  async queueScriptCompile(id: string): Promise<StrategyCompileStatus> {
    const res = await client.post<StrategyCompileStatus>(`/v1/scripts/${id}/compile`)
    return res.data
  },

  async queueStrategyCompile(id: string): Promise<StrategyCompileStatus> {
    return this.queueScriptCompile(id)
  },

  scriptArtifactUrl(id: string, artifactId: string): string {
    return `${API_BASE_URL}/v1/scripts/${id}/artifacts/${artifactId}`
  },

  strategyArtifactUrl(id: string, artifactId: string): string {
    return this.scriptArtifactUrl(id, artifactId)
  },

  async deleteScript(id: string): Promise<void> {
    await client.delete(`/v1/scripts/${id}`)
  },

  async deleteStrategy(id: string): Promise<void> {
    await this.deleteScript(id)
  },
}

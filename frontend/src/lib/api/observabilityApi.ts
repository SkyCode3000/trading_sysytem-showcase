import { client } from '../apiClient'
import type {
  AdminServerLogsResponse,
  AdminSqlQueriesResponse,
} from '../observability'

export type ServerLogsQuery = {
  limit?: number
  level?: string
  target?: string
  search?: string
}

export type SqlQueriesQuery = {
  limit?: number
  search?: string
  operation?: string
  success?: boolean
  sort?: 'timestamp' | 'duration_ms' | 'rows_affected' | 'rows_returned' | 'operation'
  direction?: 'asc' | 'desc'
}

export const observabilityApi = {
  async listServerLogs(query: ServerLogsQuery = {}): Promise<AdminServerLogsResponse> {
    const response = await client.get<AdminServerLogsResponse>('/v1/admin/observability/logs', {
      params: query,
    })
    return response.data
  },

  async listSqlQueries(query: SqlQueriesQuery = {}): Promise<AdminSqlQueriesResponse> {
    const response = await client.get<AdminSqlQueriesResponse>('/v1/admin/observability/sql', {
      params: query,
    })
    return response.data
  },
}

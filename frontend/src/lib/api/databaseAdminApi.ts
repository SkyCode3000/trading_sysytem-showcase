import { client } from '../apiClient'
import type {
  AdminDatabaseCreateRowRequest,
  AdminDatabaseDeleteRowRequest,
  AdminDatabaseMutationResponse,
  AdminDatabaseRowsQuery,
  AdminDatabaseRowsResponse,
  AdminDatabaseTablesResponse,
  AdminDatabaseUpdateCellRequest,
} from '../apiTypes'

const tableRowsPath = (schema: string, table: string) =>
  `/v1/admin/database/tables/${encodeURIComponent(schema)}/${encodeURIComponent(table)}/rows`

export const databaseAdminApi = {
  async listDatabaseTables(): Promise<AdminDatabaseTablesResponse> {
    const response = await client.get<AdminDatabaseTablesResponse>('/v1/admin/database/tables')
    return response.data
  },

  async listDatabaseRows(
    schema: string,
    table: string,
    query: AdminDatabaseRowsQuery = {},
  ): Promise<AdminDatabaseRowsResponse> {
    const response = await client.get<AdminDatabaseRowsResponse>(tableRowsPath(schema, table), {
      params: query,
    })
    return response.data
  },

  async updateDatabaseCell(
    schema: string,
    table: string,
    request: AdminDatabaseUpdateCellRequest,
  ): Promise<AdminDatabaseMutationResponse> {
    const response = await client.patch<AdminDatabaseMutationResponse>(
      tableRowsPath(schema, table),
      request,
    )
    return response.data
  },

  async createDatabaseRow(
    schema: string,
    table: string,
    request: AdminDatabaseCreateRowRequest,
  ): Promise<AdminDatabaseMutationResponse> {
    const response = await client.post<AdminDatabaseMutationResponse>(
      tableRowsPath(schema, table),
      request,
    )
    return response.data
  },

  async deleteDatabaseRow(
    schema: string,
    table: string,
    request: AdminDatabaseDeleteRowRequest,
  ): Promise<AdminDatabaseMutationResponse> {
    const response = await client.delete<AdminDatabaseMutationResponse>(tableRowsPath(schema, table), {
      data: request,
    })
    return response.data
  },
}

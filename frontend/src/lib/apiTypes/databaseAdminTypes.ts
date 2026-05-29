export type AdminDatabaseTableSummary = {
  schema: string
  table: string
  table_type: string
  readable: boolean
  writable: boolean
  estimated_rows: number
  total_size_bytes: number
  primary_key: string[]
  comment?: string | null
}

export type AdminDatabaseColumn = {
  name: string
  data_type: string
  udt_name: string
  ordinal_position: number
  nullable: boolean
  default_value?: string | null
  primary_key: boolean
  identity: boolean
  generated: boolean
  editable: boolean
  insertable: boolean
  comment?: string | null
}

export type AdminDatabaseRow = {
  row: Record<string, unknown>
  primary_key?: Record<string, unknown> | null
}

export type AdminDatabaseTablesResponse = {
  generated_at: string
  tables: AdminDatabaseTableSummary[]
}

export type AdminDatabaseRowsResponse = {
  generated_at: string
  table: AdminDatabaseTableSummary
  columns: AdminDatabaseColumn[]
  rows: AdminDatabaseRow[]
  total_rows: number
  limit: number
  offset: number
  sort?: string | null
  direction: string
  search?: string | null
}

export type AdminDatabaseRowsQuery = {
  limit?: number
  offset?: number
  sort?: string
  direction?: 'asc' | 'desc'
  search?: string
}

export type AdminDatabaseUpdateCellRequest = {
  primary_key: Record<string, unknown>
  column: string
  value: unknown
}

export type AdminDatabaseCreateRowRequest = {
  values: Record<string, unknown>
}

export type AdminDatabaseDeleteRowRequest = {
  primary_key: Record<string, unknown>
}

export type AdminDatabaseMutationResponse = {
  table: AdminDatabaseTableSummary
  columns: AdminDatabaseColumn[]
  row: AdminDatabaseRow
}

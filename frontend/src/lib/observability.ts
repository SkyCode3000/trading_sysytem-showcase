export type ServerLogEntry = {
  id: number
  timestamp: string
  level: string
  target: string
  message: string
  fields: Record<string, unknown>
  file?: string | null
  line?: number | null
}

export type SqlQueryEntry = {
  id: number
  timestamp: string
  level: string
  target: string
  operation: string
  statement: string
  summary?: string | null
  duration_ms?: number | null
  rows_affected?: number | null
  rows_returned?: number | null
  success: boolean
  error?: string | null
  fields: Record<string, unknown>
}

export type ServerLogSnapshot = {
  limit: number
  entries: ServerLogEntry[]
}

export type SqlQuerySnapshot = {
  limit: number
  entries: SqlQueryEntry[]
}

export type AdminServerLogsResponse = {
  generated_at: string
  limit: number
  entries: ServerLogEntry[]
}

export type AdminSqlQueriesResponse = {
  generated_at: string
  limit: number
  sort: string
  direction: string
  entries: SqlQueryEntry[]
}

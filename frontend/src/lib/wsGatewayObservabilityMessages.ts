import type {
  ServerLogEntry,
  ServerLogSnapshot,
  SqlQueryEntry,
  SqlQuerySnapshot,
} from './observability'

export type ServerLogsTarget = {
  handlers: {
    onSnapshot: (snapshot: ServerLogSnapshot) => void
    onEntry: (entry: ServerLogEntry) => void
    onError?: (message: string) => void
  }
} | null

export type SqlQueriesTarget = {
  handlers: {
    onSnapshot: (snapshot: SqlQuerySnapshot) => void
    onEntry: (entry: SqlQueryEntry) => void
    onError?: (message: string) => void
  }
} | null

export const handleObservabilityGatewayMessage = ({
  payloadObj,
  serverLogs,
  sqlQueries,
  type,
}: {
  payloadObj: Record<string, unknown> | null
  serverLogs: ServerLogsTarget
  sqlQueries: SqlQueriesTarget
  type: string
}) => {
  if (type === 'server_logs_snapshot' && payloadObj && payloadObj.snapshot) {
    serverLogs?.handlers.onSnapshot(payloadObj.snapshot as ServerLogSnapshot)
    return true
  }

  if (type === 'server_log_entry' && payloadObj && payloadObj.entry) {
    serverLogs?.handlers.onEntry(payloadObj.entry as ServerLogEntry)
    return true
  }

  if (type === 'sql_queries_snapshot' && payloadObj && payloadObj.snapshot) {
    sqlQueries?.handlers.onSnapshot(payloadObj.snapshot as SqlQuerySnapshot)
    return true
  }

  if (type === 'sql_query_entry' && payloadObj && payloadObj.entry) {
    sqlQueries?.handlers.onEntry(payloadObj.entry as SqlQueryEntry)
    return true
  }

  return false
}

import type { AdminDatabaseColumn, AdminDatabaseTableSummary } from '../../../lib/apiTypes'

export const PAGE_SIZE_OPTIONS = [50, 100, 200, 500]

export type EditingCell = {
  rowIndex: number
  columnName: string
  draft: string
}

export type NewRowState = {
  open: boolean
  draft: Record<string, string>
  touched: Record<string, boolean>
}

export const tableKey = (table: AdminDatabaseTableSummary) => `${table.schema}.${table.table}`

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value && typeof value === 'object' && !Array.isArray(value))

export const formatCount = (value: number | null | undefined) =>
  typeof value === 'number' && Number.isFinite(value)
    ? new Intl.NumberFormat().format(value)
    : '0'

export function valueToDraft(value: unknown) {
  if (value === null || value === undefined) return 'null'
  if (typeof value === 'object') return JSON.stringify(value, null, 2)
  return String(value)
}

export function formatCellValue(value: unknown) {
  if (value === null || value === undefined) return 'NULL'
  if (typeof value === 'object') return JSON.stringify(value, null, 2)
  return String(value)
}

export function parseDraftValue(raw: string, column: AdminDatabaseColumn): unknown {
  const trimmed = raw.trim()
  if (trimmed.toLowerCase() === 'null') return null
  if (isBoolean(column)) {
    if (['true', '1', 'yes', 'on'].includes(trimmed.toLowerCase())) return true
    if (['false', '0', 'no', 'off'].includes(trimmed.toLowerCase())) return false
    throw new Error(`${column.name} expects a boolean`)
  }
  if (isNumber(column)) {
    const parsed = Number(trimmed)
    if (!Number.isFinite(parsed)) throw new Error(`${column.name} expects a number`)
    return parsed
  }
  if (isJsonish(column) || isArray(column)) {
    try {
      return JSON.parse(trimmed || 'null')
    } catch {
      throw new Error(`${column.name} expects valid JSON`)
    }
  }
  return raw
}

function isBoolean(column: AdminDatabaseColumn) {
  return column.udt_name === 'bool' || column.data_type.toLowerCase() === 'boolean'
}

function isNumber(column: AdminDatabaseColumn) {
  const dataType = column.data_type.toLowerCase()
  return [
    'smallint',
    'integer',
    'bigint',
    'decimal',
    'numeric',
    'real',
    'double precision',
    'smallserial',
    'serial',
    'bigserial',
  ].some((item) => dataType === item || dataType.startsWith(`${item}(`))
}

function isJsonish(column: AdminDatabaseColumn) {
  return column.udt_name === 'json' || column.udt_name === 'jsonb'
}

function isArray(column: AdminDatabaseColumn) {
  return column.udt_name.startsWith('_') || column.data_type.endsWith('[]')
}

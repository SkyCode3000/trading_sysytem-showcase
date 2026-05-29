import {
  ChevronLeft,
  ChevronRight,
  Plus,
  RefreshCw,
  Search,
} from 'lucide-react'
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react'
import { api } from '../../../lib/api'
import type {
  AdminDatabaseColumn,
  AdminDatabaseRow,
  AdminDatabaseRowsResponse,
  AdminDatabaseTableSummary,
} from '../../../lib/apiTypes'
import Button from '../../ui/Button'
import Input from '../../ui/Input'
import Select from '../../ui/Select'
import { EmptyBlock, LoadingBlock, StatusBanner } from './AdminPrimitives'
import DatabaseColumnCards from './DatabaseColumnCards'
import { RelationPill } from './DatabaseManagerCells'
import DatabaseRowCreator from './DatabaseRowCreator'
import DatabaseRowsGrid from './DatabaseRowsGrid'
import DatabaseTablesSidebar from './DatabaseTablesSidebar'
import SqlHistoryPanel from './SqlHistoryPanel'
import {
  PAGE_SIZE_OPTIONS,
  formatCount,
  isRecord,
  parseDraftValue,
  tableKey,
  valueToDraft,
  type EditingCell,
  type NewRowState,
} from './databaseManagerUtils'
import { formatBytes } from '../../systemMonitor/monitorFormatting'

export default function DatabaseManagerPanel({ canManage }: { canManage: boolean }) {
  const [tables, setTables] = useState<AdminDatabaseTableSummary[]>([])
  const [selectedKey, setSelectedKey] = useState<string | null>(null)
  const [rowsResponse, setRowsResponse] = useState<AdminDatabaseRowsResponse | null>(null)
  const [loadingTables, setLoadingTables] = useState(true)
  const [loadingRows, setLoadingRows] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<string | null>(null)
  const [tableQuery, setTableQuery] = useState('')
  const [searchDraft, setSearchDraft] = useState('')
  const [search, setSearch] = useState('')
  const [pageSize, setPageSize] = useState(100)
  const [page, setPage] = useState(0)
  const [sort, setSort] = useState<string | undefined>(undefined)
  const [direction, setDirection] = useState<'asc' | 'desc'>('asc')
  const [editing, setEditing] = useState<EditingCell | null>(null)
  const [savingCell, setSavingCell] = useState(false)
  const [savingRow, setSavingRow] = useState(false)
  const [newRow, setNewRow] = useState<NewRowState>({ open: false, draft: {}, touched: {} })
  const editInputRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null)

  const selectedTable = useMemo(
    () => tables.find((item) => tableKey(item) === selectedKey) ?? null,
    [selectedKey, tables],
  )
  const columns = rowsResponse?.columns ?? []
  const rows = rowsResponse?.rows ?? []
  const pageCount = Math.max(1, Math.ceil((rowsResponse?.total_rows ?? 0) / pageSize))
  const canMutateSelected = Boolean(canManage && selectedTable?.writable)
  const insertableColumns = columns.filter((column) => column.insertable)

  const filteredTables = useMemo(() => {
    const normalized = tableQuery.trim().toLowerCase()
    if (!normalized) return tables
    return tables.filter((item) =>
      [item.schema, item.table, item.table_type, item.primary_key.join(' '), item.comment ?? '']
        .join(' ')
        .toLowerCase()
        .includes(normalized),
    )
  }, [tableQuery, tables])

  const loadTables = useCallback(async () => {
    setLoadingTables(true)
    setError(null)
    try {
      const response = await api.listDatabaseTables()
      setTables(response.tables)
      setSelectedKey((current) => {
        if (current && response.tables.some((item) => tableKey(item) === current)) return current
        return response.tables[0] ? tableKey(response.tables[0]) : null
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load database tables')
    } finally {
      setLoadingTables(false)
    }
  }, [])

  const loadRows = useCallback(async () => {
    if (!selectedTable) {
      setRowsResponse(null)
      return
    }
    setLoadingRows(true)
    setError(null)
    try {
      const response = await api.listDatabaseRows(selectedTable.schema, selectedTable.table, {
        direction,
        limit: pageSize,
        offset: page * pageSize,
        search: search || undefined,
        sort,
      })
      setRowsResponse(response)
      setSort(response.sort ?? undefined)
      setDirection(response.direction === 'desc' ? 'desc' : 'asc')
      setEditing(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load table rows')
    } finally {
      setLoadingRows(false)
    }
  }, [direction, page, pageSize, search, selectedTable, sort])

  useEffect(() => {
    void loadTables()
  }, [loadTables])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setPage(0)
      setSearch(searchDraft.trim())
    }, 350)
    return () => window.clearTimeout(timer)
  }, [searchDraft])

  useEffect(() => {
    void loadRows()
  }, [loadRows])

  useEffect(() => {
    setPage(0)
    setEditing(null)
    setNewRow({ open: false, draft: {}, touched: {} })
  }, [selectedKey])

  useEffect(() => {
    if (editing) {
      window.setTimeout(() => editInputRef.current?.focus(), 0)
    }
  }, [editing])

  const selectTable = (table: AdminDatabaseTableSummary) => {
    setSelectedKey(tableKey(table))
    setSearchDraft('')
    setSearch('')
    setSort(undefined)
    setDirection('asc')
  }

  const toggleSort = (column: AdminDatabaseColumn) => {
    setPage(0)
    setSort((current) => {
      if (current !== column.name) {
        setDirection('asc')
        return column.name
      }
      setDirection((currentDirection) => (currentDirection === 'asc' ? 'desc' : 'asc'))
      return current
    })
  }

  const startEdit = (rowIndex: number, column: AdminDatabaseColumn) => {
    if (!canMutateSelected || !column.editable) return
    const row = rows[rowIndex]
    if (!isRecord(row?.primary_key)) return
    setEditing({
      rowIndex,
      columnName: column.name,
      draft: valueToDraft(row.row[column.name]),
    })
  }

  const cancelEdit = () => {
    setEditing(null)
    setSavingCell(false)
  }

  const saveEdit = async () => {
    if (!editing || !selectedTable) return
    const column = columns.find((item) => item.name === editing.columnName)
    const row = rows[editing.rowIndex]
    if (!column || !row || !isRecord(row.primary_key)) return
    setSavingCell(true)
    setError(null)
    setFeedback(null)
    try {
      const value = parseDraftValue(editing.draft, column)
      const response = await api.updateDatabaseCell(selectedTable.schema, selectedTable.table, {
        column: column.name,
        primary_key: row.primary_key,
        value,
      })
      setRowsResponse((current) =>
        current
          ? {
              ...current,
              columns: response.columns,
              rows: current.rows.map((item, index) =>
                index === editing.rowIndex ? response.row : item,
              ),
            }
          : current,
      )
      setFeedback(`${column.name} saved`)
      setEditing(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save cell')
    } finally {
      setSavingCell(false)
    }
  }

  const deleteRow = async (row: AdminDatabaseRow) => {
    if (!selectedTable || !isRecord(row.primary_key)) return
    const ok = window.confirm(`Delete row from ${selectedTable.schema}.${selectedTable.table}?`)
    if (!ok) return
    setSavingRow(true)
    setError(null)
    setFeedback(null)
    try {
      await api.deleteDatabaseRow(selectedTable.schema, selectedTable.table, {
        primary_key: row.primary_key,
      })
      setRowsResponse((current) =>
        current
          ? {
              ...current,
              rows: current.rows.filter((item) => item !== row),
              total_rows: Math.max(0, current.total_rows - 1),
            }
          : current,
      )
      setFeedback('Row deleted')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete row')
    } finally {
      setSavingRow(false)
    }
  }

  const openCreateRow = () => {
    setNewRow({ open: true, draft: {}, touched: {} })
  }

  const updateNewRowDraft = (column: string, value: string) => {
    setNewRow((current) => ({
      ...current,
      draft: { ...current.draft, [column]: value },
      touched: { ...current.touched, [column]: true },
    }))
  }

  const createRow = async () => {
    if (!selectedTable) return
    setSavingRow(true)
    setError(null)
    setFeedback(null)
    try {
      const values: Record<string, unknown> = {}
      for (const column of insertableColumns) {
        if (!newRow.touched[column.name]) continue
        const raw = newRow.draft[column.name] ?? ''
        if (!raw.trim()) continue
        values[column.name] = parseDraftValue(raw, column)
      }
      const response = await api.createDatabaseRow(selectedTable.schema, selectedTable.table, {
        values,
      })
      setRowsResponse((current) =>
        current
          ? {
              ...current,
              columns: response.columns,
              rows: [response.row, ...current.rows].slice(0, current.limit),
              total_rows: current.total_rows + 1,
            }
          : current,
      )
      setNewRow({ open: false, draft: {}, touched: {} })
      setFeedback('Row created')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create row')
    } finally {
      setSavingRow(false)
    }
  }

  const handleEditKeyDown = (event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      cancelEdit()
      return
    }
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      void saveEdit()
    }
  }

  return (
    <div className="space-y-4">
      <SqlHistoryPanel />

      <div className="grid min-h-[680px] gap-4 xl:grid-cols-[320px_minmax(0,1fr)]">
        <DatabaseTablesSidebar
          filteredTables={filteredTables}
          loadingTables={loadingTables}
          selectedKey={selectedKey}
          tableQuery={tableQuery}
          onLoadTables={() => void loadTables()}
          onSelectTable={selectTable}
          onTableQueryChange={setTableQuery}
        />

        <section className="min-w-0 rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.15)]">
        {error ? <StatusBanner tone="danger" message={error} onClose={() => setError(null)} /> : null}
        {feedback ? (
          <StatusBanner tone="success" message={feedback} onClose={() => setFeedback(null)} />
        ) : null}

        {!selectedTable ? (
          <EmptyBlock label="Select a database table" />
        ) : (
          <>
            <div className="border-b border-border/60 p-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="break-all text-lg font-semibold text-foreground">
                      {selectedTable.schema}.{selectedTable.table}
                    </div>
                    <RelationPill table={selectedTable} />
                  </div>
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                    <span>{formatCount(rowsResponse?.total_rows ?? selectedTable.estimated_rows)} rows</span>
                    <span>{formatBytes(selectedTable.total_size_bytes)}</span>
                    {selectedTable.primary_key.length > 0 ? (
                      <span>Primary key: {selectedTable.primary_key.join(', ')}</span>
                    ) : (
                      <span>No primary key</span>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => void loadRows()}
                    disabled={loadingRows}
                  >
                    <RefreshCw size={14} className={loadingRows ? 'animate-spin' : undefined} />
                    Reload
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={openCreateRow}
                    disabled={!canMutateSelected || insertableColumns.length === 0 || savingRow}
                  >
                    <Plus size={14} />
                    Row
                  </Button>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <div className="relative min-w-[240px] flex-1">
                  <Search
                    size={14}
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                  />
                  <Input
                    value={searchDraft}
                    onChange={(event) => setSearchDraft(event.target.value)}
                    placeholder="Search rows"
                    className="pl-8"
                    aria-label="Search table rows"
                  />
                </div>
                <div className="w-28">
                  <Select
                    value={String(pageSize)}
                    onChange={(event) => {
                      setPageSize(Number(event.target.value))
                      setPage(0)
                    }}
                    aria-label="Rows per page"
                  >
                    {PAGE_SIZE_OPTIONS.map((value) => (
                      <option key={value} value={value}>
                        {value}
                      </option>
                    ))}
                  </Select>
                </div>
                <div className="flex items-center gap-1">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setPage((current) => Math.max(0, current - 1))}
                    disabled={page <= 0 || loadingRows}
                  >
                    <ChevronLeft size={14} />
                  </Button>
                  <div className="min-w-24 text-center text-xs text-muted-foreground">
                    {page + 1} / {pageCount}
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setPage((current) => Math.min(pageCount - 1, current + 1))}
                    disabled={page >= pageCount - 1 || loadingRows}
                  >
                    <ChevronRight size={14} />
                  </Button>
                </div>
              </div>
            </div>

            {newRow.open ? (
              <DatabaseRowCreator
                columns={insertableColumns}
                newRow={newRow}
                savingRow={savingRow}
                onCancel={() => setNewRow({ open: false, draft: {}, touched: {} })}
                onCreate={() => void createRow()}
                onDraftChange={updateNewRowDraft}
              />
            ) : null}

            <div className="overflow-x-auto">
              {loadingRows && !rowsResponse ? (
                <LoadingBlock label="Loading rows" />
              ) : rows.length === 0 ? (
                <EmptyBlock label="No rows" />
              ) : (
                <DatabaseRowsGrid
                  canMutateSelected={canMutateSelected}
                  columns={columns}
                  direction={direction}
                  editing={editing}
                  editInputRef={editInputRef}
                  rows={rows}
                  savingCell={savingCell}
                  savingRow={savingRow}
                  sort={sort}
                  onCancelEdit={cancelEdit}
                  onDeleteRow={(row) => void deleteRow(row)}
                  onEditDraftChange={(next) =>
                    setEditing((current) => (current ? { ...current, draft: next } : current))
                  }
                  onEditKeyDown={handleEditKeyDown}
                  onSaveEdit={() => void saveEdit()}
                  onStartEdit={startEdit}
                  onToggleSort={toggleSort}
                />
              )}
            </div>

            <DatabaseColumnCards columns={columns} />
          </>
        )}
        </section>
      </div>
    </div>
  )
}

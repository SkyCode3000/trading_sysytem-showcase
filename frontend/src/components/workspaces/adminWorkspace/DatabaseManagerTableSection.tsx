import { ChevronLeft, ChevronRight, Plus, RefreshCw, Search } from 'lucide-react'
import Button from '../../ui/Button'
import Input from '../../ui/Input'
import Select from '../../ui/Select'
import { EmptyBlock, LoadingBlock, StatusBanner } from './AdminPrimitives'
import DatabaseColumnCards from './DatabaseColumnCards'
import { RelationPill } from './DatabaseManagerCells'
import DatabaseRowCreator from './DatabaseRowCreator'
import DatabaseRowsGrid from './DatabaseRowsGrid'
import { PAGE_SIZE_OPTIONS, formatCount } from './databaseManagerUtils'
import { formatBytes } from '../../systemMonitor/monitorFormatting'
import type { DatabaseManagerController } from './useDatabaseManagerController'

type DatabaseManagerTableSectionProps = {
  controller: DatabaseManagerController
}

export default function DatabaseManagerTableSection({ controller }: DatabaseManagerTableSectionProps) {
  const {
    canMutateSelected,
    cancelEdit,
    closeCreateRow,
    columns,
    createRow,
    deleteRow,
    direction,
    editInputRef,
    editing,
    error,
    feedback,
    handleEditKeyDown,
    insertableColumns,
    loadRows,
    loadingRows,
    newRow,
    openCreateRow,
    page,
    pageCount,
    pageSize,
    rows,
    rowsResponse,
    saveEdit,
    savingCell,
    savingRow,
    searchDraft,
    selectedTable,
    setEditing,
    setError,
    setFeedback,
    setPage,
    setPageSize,
    setSearchDraft,
    sort,
    startEdit,
    toggleSort,
    updateNewRowDraft,
  } = controller

  return (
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
              onCancel={closeCreateRow}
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
  )
}

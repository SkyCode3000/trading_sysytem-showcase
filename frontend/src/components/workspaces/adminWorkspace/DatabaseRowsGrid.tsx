import { Trash2 } from 'lucide-react'
import type { KeyboardEvent, MutableRefObject } from 'react'
import type { AdminDatabaseColumn, AdminDatabaseRow } from '../../../lib/apiTypes'
import { cn } from '../../../lib/cn'
import Button from '../../ui/Button'
import { CellEditor, CellValue, ColumnPill } from './DatabaseManagerCells'
import type { EditingCell } from './databaseManagerUtils'
import { isRecord } from './databaseManagerUtils'

type DatabaseRowsGridProps = {
  canMutateSelected: boolean
  columns: AdminDatabaseColumn[]
  direction: 'asc' | 'desc'
  editing: EditingCell | null
  editInputRef: MutableRefObject<HTMLInputElement | HTMLTextAreaElement | null>
  rows: AdminDatabaseRow[]
  savingCell: boolean
  savingRow: boolean
  sort: string | undefined
  onCancelEdit: () => void
  onDeleteRow: (row: AdminDatabaseRow) => void
  onEditDraftChange: (value: string) => void
  onEditKeyDown: (event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => void
  onSaveEdit: () => void
  onStartEdit: (rowIndex: number, column: AdminDatabaseColumn) => void
  onToggleSort: (column: AdminDatabaseColumn) => void
}

export default function DatabaseRowsGrid({
  canMutateSelected,
  columns,
  direction,
  editing,
  editInputRef,
  rows,
  savingCell,
  savingRow,
  sort,
  onCancelEdit,
  onDeleteRow,
  onEditDraftChange,
  onEditKeyDown,
  onSaveEdit,
  onStartEdit,
  onToggleSort,
}: DatabaseRowsGridProps) {
  return (
    <table className="w-full min-w-[1100px] text-left text-xs">
      <thead className="border-b border-border/60 bg-background/30 text-[11px] uppercase tracking-[0.12em] text-muted-foreground">
        <tr>
          <th className="sticky left-0 z-10 w-20 bg-background/95 px-3 py-2 font-semibold">
            Actions
          </th>
          {columns.map((column) => (
            <th key={column.name} className="min-w-[180px] px-3 py-2 font-semibold">
              <button
                type="button"
                onClick={() => onToggleSort(column)}
                className="flex max-w-[240px] items-center gap-2 truncate text-left hover:text-foreground"
              >
                <span className="truncate">{column.name}</span>
                {sort === column.name ? (
                  <span className="text-primary">{direction === 'asc' ? 'ASC' : 'DESC'}</span>
                ) : null}
              </button>
              <div className="mt-1 flex flex-wrap gap-1 normal-case tracking-normal">
                <ColumnPill label={column.data_type} />
                {column.primary_key ? <ColumnPill label="PK" tone="primary" /> : null}
                {!column.nullable ? <ColumnPill label="required" /> : null}
              </div>
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="divide-y divide-border/50">
        {rows.map((row, rowIndex) => (
          <tr key={rowIndex} className="align-top hover:bg-[hsl(var(--surface-soft)/0.18)]">
            <td className="sticky left-0 z-10 bg-background/95 px-3 py-2">
              <Button
                variant="danger"
                size="xs"
                title="Delete row"
                onClick={() => onDeleteRow(row)}
                disabled={!canMutateSelected || !isRecord(row.primary_key) || savingRow}
              >
                <Trash2 size={13} />
              </Button>
            </td>
            {columns.map((column) => {
              const activeEdit = editing?.rowIndex === rowIndex && editing.columnName === column.name
              const value = row.row[column.name]
              return (
                <td
                  key={column.name}
                  onDoubleClick={() => onStartEdit(rowIndex, column)}
                  className={cn(
                    'max-w-[360px] px-3 py-2',
                    column.editable && canMutateSelected && isRecord(row.primary_key)
                      ? 'cursor-text'
                      : 'cursor-default',
                  )}
                >
                  {activeEdit ? (
                    <CellEditor
                      refSetter={(node) => {
                        editInputRef.current = node
                      }}
                      column={column}
                      disabled={savingCell}
                      value={editing.draft}
                      onCancel={onCancelEdit}
                      onChange={onEditDraftChange}
                      onKeyDown={onEditKeyDown}
                      onSave={onSaveEdit}
                    />
                  ) : (
                    <CellValue value={value} />
                  )}
                </td>
              )
            })}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

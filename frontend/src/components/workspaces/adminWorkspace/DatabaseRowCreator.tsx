import { Check, X } from 'lucide-react'
import type { AdminDatabaseColumn } from '../../../lib/apiTypes'
import Button from '../../ui/Button'
import Input from '../../ui/Input'
import type { NewRowState } from './databaseManagerUtils'

type DatabaseRowCreatorProps = {
  columns: AdminDatabaseColumn[]
  newRow: NewRowState
  savingRow: boolean
  onCancel: () => void
  onCreate: () => void
  onDraftChange: (column: string, value: string) => void
}

export default function DatabaseRowCreator({
  columns,
  newRow,
  savingRow,
  onCancel,
  onCreate,
  onDraftChange,
}: DatabaseRowCreatorProps) {
  return (
    <div className="border-b border-border/60 p-3">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div className="text-sm font-semibold text-foreground">New row</div>
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" onClick={onCancel} disabled={savingRow}>
            <X size={14} />
            Cancel
          </Button>
          <Button variant="primary" size="sm" onClick={onCreate} disabled={savingRow}>
            <Check size={14} />
            Create
          </Button>
        </div>
      </div>
      <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
        {columns.map((column) => (
          <label key={column.name} className="block">
            <span className="mb-1 block truncate text-[11px] font-medium text-muted-foreground">
              {column.name}
            </span>
            <Input
              value={newRow.draft[column.name] ?? ''}
              onChange={(event) => onDraftChange(column.name, event.target.value)}
              placeholder={column.default_value ? 'default' : column.nullable ? 'null or value' : 'value'}
              disabled={savingRow}
              aria-label={`New value for ${column.name}`}
            />
          </label>
        ))}
      </div>
    </div>
  )
}

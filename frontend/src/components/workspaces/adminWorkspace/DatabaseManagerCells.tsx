import { Check, X } from 'lucide-react'
import type { KeyboardEvent } from 'react'
import type { AdminDatabaseColumn, AdminDatabaseTableSummary } from '../../../lib/apiTypes'
import Button from '../../ui/Button'
import Input from '../../ui/Input'
import { formatCellValue } from './databaseManagerUtils'

export function RelationPill({ table }: { table: AdminDatabaseTableSummary }) {
  return (
    <span
      className={
        table.writable
          ? 'rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary'
          : 'rounded-full border border-border/70 px-2 py-0.5 text-[11px] font-medium text-muted-foreground'
      }
    >
      {table.table_type.replace(/_/g, ' ')}
    </span>
  )
}

export function ColumnPill({
  label,
  tone = 'default',
}: {
  label: string
  tone?: 'default' | 'primary'
}) {
  return (
    <span
      className={
        tone === 'primary'
          ? 'rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary'
          : 'rounded-full border border-border/60 px-2 py-0.5 text-[10px] font-medium text-muted-foreground'
      }
    >
      {label}
    </span>
  )
}

export function CellValue({ value }: { value: unknown }) {
  const rendered = formatCellValue(value)
  const empty = value === null || value === undefined
  return (
    <div
      className={
        empty
          ? 'min-h-6 truncate font-mono text-[11px] italic text-muted-foreground'
          : 'min-h-6 whitespace-pre-wrap break-words font-mono text-[11px] text-foreground'
      }
      title={rendered}
    >
      {rendered}
    </div>
  )
}

export function CellEditor({
  refSetter,
  column,
  disabled,
  value,
  onCancel,
  onChange,
  onKeyDown,
  onSave,
}: {
  refSetter: (node: HTMLInputElement | HTMLTextAreaElement | null) => void
  column: AdminDatabaseColumn
  disabled: boolean
  value: string
  onCancel: () => void
  onChange: (value: string) => void
  onKeyDown: (event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => void
  onSave: () => void
}) {
  const multiline =
    column.data_type.toLowerCase().includes('json') ||
    value.length > 120 ||
    value.includes('\n')

  return (
    <div className="min-w-[220px]">
      {multiline ? (
        <textarea
          ref={refSetter}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={onKeyDown}
          disabled={disabled}
          className="min-h-24 w-full rounded-md border border-border bg-background px-2 py-1 font-mono text-xs outline-none focus:border-primary"
        />
      ) : (
        <Input
          ref={refSetter}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={onKeyDown}
          disabled={disabled}
          className="font-mono text-xs"
        />
      )}
      <EditorActions disabled={disabled} onCancel={onCancel} onSave={onSave} />
    </div>
  )
}

function EditorActions({
  disabled,
  onCancel,
  onSave,
}: {
  disabled: boolean
  onCancel: () => void
  onSave: () => void
}) {
  return (
    <div className="mt-2 flex gap-1">
      <Button variant="primary" size="xs" onClick={onSave} disabled={disabled}>
        <Check size={13} />
      </Button>
      <Button variant="secondary" size="xs" onClick={onCancel} disabled={disabled}>
        <X size={13} />
      </Button>
    </div>
  )
}

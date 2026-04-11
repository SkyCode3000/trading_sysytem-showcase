import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react'
import type { OptimizerResultsSortKey, OptimizerResultsSortState } from './resultsTree'

interface GridOptimizerResultsSortHeaderProps {
  sortKey: OptimizerResultsSortKey
  label: string
  align?: 'left' | 'right'
  tableSort: OptimizerResultsSortState
  onToggleSort: (key: OptimizerResultsSortKey) => void
}

export default function GridOptimizerResultsSortHeader({
  sortKey,
  label,
  align = 'left',
  tableSort,
  onToggleSort,
}: GridOptimizerResultsSortHeaderProps) {
  const isActive = tableSort.key === sortKey
  const SortIcon = isActive ? (tableSort.direction === 'asc' ? ArrowUp : ArrowDown) : ArrowUpDown

  return (
    <button
      type="button"
      onClick={() => onToggleSort(sortKey)}
      className={`inline-flex items-center gap-1.5 text-[12px] font-semibold tracking-[0.01em] transition-colors hover:text-foreground ${
        align === 'right' ? 'ml-auto justify-end text-right' : 'justify-start text-left'
      } ${isActive ? 'text-foreground' : 'text-muted-foreground'}`}
      aria-label={`Sort by ${label}`}
    >
      <span>{label}</span>
      <SortIcon size={12} className={`shrink-0 ${isActive ? 'opacity-100' : 'opacity-70'}`} />
    </button>
  )
}

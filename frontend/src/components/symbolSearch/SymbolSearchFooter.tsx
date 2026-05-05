import Button from '../ui/Button'

type SymbolSearchFooterProps = {
  marketCount: number
  onCancel: () => void
  onConfirm: () => void
  selectedCount: number
}

export default function SymbolSearchFooter({
  marketCount,
  onCancel,
  onConfirm,
  selectedCount,
}: SymbolSearchFooterProps) {
  return (
    <div className="flex items-center justify-between gap-3 border-t border-border/60 px-5 py-3">
      <div className="text-xs text-muted-foreground">
        {selectedCount} selected across {marketCount} markets
      </div>
      <div className="flex items-center gap-2">
        <Button variant="secondary" size="sm" onClick={onCancel}>
          Cancel
        </Button>
        <Button variant="primary" size="sm" onClick={onConfirm}>
          Apply selection
        </Button>
      </div>
    </div>
  )
}

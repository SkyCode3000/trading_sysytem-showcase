import SymbolSearchModal from '../../components/SymbolSearchModal'

type GridOptimizerBuilderSymbolModalProps = {
  availableSymbols: string[]
  handleClearSymbols: () => void
  handleConfirmSymbols: () => void
  handleSelectAllSymbols: () => void
  onClose: () => void
  open: boolean
  symbolDraft: string[]
  toggleDraftSymbol: (symbol: string) => void
}

export default function GridOptimizerBuilderSymbolModal({
  availableSymbols,
  handleClearSymbols,
  handleConfirmSymbols,
  handleSelectAllSymbols,
  onClose,
  open,
  symbolDraft,
  toggleDraftSymbol,
}: GridOptimizerBuilderSymbolModalProps) {
  return (
    <SymbolSearchModal
      mode="multiple"
      open={open}
      symbols={availableSymbols}
      selectedSymbols={symbolDraft}
      onToggle={toggleDraftSymbol}
      onConfirm={handleConfirmSymbols}
      onClose={onClose}
      onSelectAll={handleSelectAllSymbols}
      onClear={handleClearSymbols}
      title={`Select Pairs (${symbolDraft.length} selected)`}
    />
  )
}

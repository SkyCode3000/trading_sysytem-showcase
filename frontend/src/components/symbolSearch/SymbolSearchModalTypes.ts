export type SymbolSearchModalSingleProps = {
  mode?: 'single'
  open: boolean
  symbols: string[]
  activeSymbol: string
  onSelect: (symbol: string) => void
  onClose: () => void
  title?: string
}

export type SymbolSearchModalMultiProps = {
  mode: 'multiple'
  open: boolean
  symbols: string[]
  selectedSymbols: string[]
  onToggle: (symbol: string) => void
  onConfirm: () => void
  onClose: () => void
  onSelectAll?: () => void
  onClear?: () => void
  title?: string
}

export type SymbolSearchModalProps = SymbolSearchModalSingleProps | SymbolSearchModalMultiProps

export const isMultiSymbolSearchModalProps = (
  props: SymbolSearchModalProps,
): props is SymbolSearchModalMultiProps => props.mode === 'multiple'

export const isSingleSymbolSearchModalProps = (
  props: SymbolSearchModalProps,
): props is SymbolSearchModalSingleProps => props.mode !== 'multiple'

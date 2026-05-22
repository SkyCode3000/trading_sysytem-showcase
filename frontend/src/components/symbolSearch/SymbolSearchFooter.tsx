import Button from '../ui/Button'
import { useI18n } from '../../i18n'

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
  const { t } = useI18n()

  return (
    <div className="flex items-center justify-between gap-3 border-t border-border/60 px-5 py-3">
      <div className="text-xs text-muted-foreground">
        {t('symbolSearch.selectedAcrossMarkets', { selected: selectedCount, markets: marketCount })}
      </div>
      <div className="flex items-center gap-2">
        <Button variant="secondary" size="sm" onClick={onCancel}>
          {t('common.cancel')}
        </Button>
        <Button variant="primary" size="sm" onClick={onConfirm}>
          {t('symbolSearch.applySelection')}
        </Button>
      </div>
    </div>
  )
}

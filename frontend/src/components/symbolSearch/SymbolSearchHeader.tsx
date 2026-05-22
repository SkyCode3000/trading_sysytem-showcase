import { X } from 'lucide-react'
import { useI18n } from '../../i18n'
import IconButton from '../ui/IconButton'

type SymbolSearchHeaderProps = {
  countLabel: string
  onClose: () => void
  title: string
}

export default function SymbolSearchHeader({
  countLabel,
  onClose,
  title,
}: SymbolSearchHeaderProps) {
  const { t } = useI18n()

  return (
    <div className="flex items-center justify-between gap-4 border-b border-border/60 px-5 py-4">
      <div className="min-w-0">
        <div className="truncate text-[18px] font-semibold text-foreground">{title}</div>
      </div>
      <div className="flex items-center gap-2">
        <div className="rounded-full border border-border/70 bg-[hsl(var(--surface-soft)/0.42)] px-2.5 py-1 text-[11px] text-muted-foreground">
          {countLabel}
        </div>
        <IconButton
          icon={<X size={15} />}
          onClick={onClose}
          title={t('common.close')}
          className="h-9 w-9 rounded-[11px]"
        />
      </div>
    </div>
  )
}

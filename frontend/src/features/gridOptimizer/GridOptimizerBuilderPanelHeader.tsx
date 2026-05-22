import { X } from 'lucide-react'
import Button from '../../components/ui/Button'
import { PanelHeader, PanelTitle } from '../../components/ui/Panel'
import { useI18n } from '../../i18n'
import { cn } from '../../lib/cn'
import type { OptimizerModalMode } from './types'

type GridOptimizerBuilderPanelHeaderProps = {
  editingScheduleId: string | null
  optimizerMode: OptimizerModalMode
  onClose: () => void
  presentation: 'modal' | 'panel'
  showCloseButton: boolean
}

export default function GridOptimizerBuilderPanelHeader({
  editingScheduleId,
  optimizerMode,
  onClose,
  presentation,
  showCloseButton,
}: GridOptimizerBuilderPanelHeaderProps) {
  const { t } = useI18n()

  return (
    <PanelHeader
      className={cn(
        'border-b border-border/65 bg-[hsl(var(--surface-soft)/0.14)] px-4 py-2.5',
        presentation === 'panel' && 'border-b border-border/55 bg-transparent px-5 pb-3 pt-3',
      )}
    >
      <div className="flex w-full min-w-0 flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <PanelTitle>
            {optimizerMode === 'schedule'
              ? editingScheduleId
                ? t('scan.builder.editPlan')
                : t('scan.builder.newPlan')
              : t('scan.builder.newRun')}
          </PanelTitle>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {showCloseButton ? (
            presentation === 'panel' ? (
              <Button type="button" variant="ghost" size="sm" onClick={onClose} className="h-9 rounded-[12px] px-3">
                {t('common.close')}
              </Button>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px] border border-border/70 text-muted-foreground transition hover:border-border hover:bg-[hsl(var(--surface-soft)/0.45)] hover:text-foreground"
                aria-label={t('scan.builder.closeAria')}
              >
                <X size={16} />
              </button>
            )
          ) : null}
        </div>
      </div>
    </PanelHeader>
  )
}

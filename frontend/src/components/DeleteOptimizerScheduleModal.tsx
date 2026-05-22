import { Trash2 } from 'lucide-react'
import type { OptimizerSchedule } from '../lib/api'
import { useI18n } from '../i18n'
import Button from './ui/Button'
import Modal from './ui/Modal'

type DeleteOptimizerScheduleModalProps = {
  schedule: OptimizerSchedule | null
  isDeleting: boolean
  onClose: () => void
  onDelete: () => void
}

export default function DeleteOptimizerScheduleModal({
  schedule,
  isDeleting,
  onClose,
  onDelete,
}: DeleteOptimizerScheduleModalProps) {
  const { t } = useI18n()
  const scheduleName = schedule?.name ?? t('modal.deleteSchedule.fallback')

  return (
    <Modal
      open={schedule != null}
      onClose={() => {
        if (isDeleting) return
        onClose()
      }}
      ariaLabel={t('modal.deleteSchedule.title')}
      panelClassName="w-[500px] max-w-[92vw] overflow-hidden p-0"
    >
      <div className="flex flex-col">
        <div className="border-b border-border/70 px-5 py-4">
          <div className="text-base font-semibold text-foreground">{t('modal.deleteSchedule.title')}</div>
        </div>
        <div className="space-y-3 px-5 py-4">
          <div className="text-sm text-foreground">
            {t('modal.deleteSchedule.message', { name: scheduleName })}
          </div>
          <div className="rounded-[14px] border border-[hsl(var(--tv-red)/0.2)] bg-[hsl(var(--tv-red)/0.08)] px-3 py-2 text-xs leading-5 text-muted-foreground">
            {t('modal.deleteSchedule.warning')}
          </div>
        </div>
        <div className="flex items-center justify-end gap-2 border-t border-border/70 px-5 py-4">
          <Button variant="secondary" size="sm" onClick={onClose} disabled={isDeleting}>
            {t('common.keep')}
          </Button>
          <Button variant="danger" size="sm" onClick={onDelete} disabled={isDeleting}>
            <Trash2 size={14} />
            {isDeleting ? t('common.deleting') : t('modal.deleteSchedule.deleteButton')}
          </Button>
        </div>
      </div>
    </Modal>
  )
}

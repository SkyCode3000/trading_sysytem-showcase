import Button from './ui/Button'
import Modal from './ui/Modal'
import { Trash2 } from 'lucide-react'
import { OptimizerRunSummary } from '../lib/api'
import { useI18n } from '../i18n'

interface DeleteRunModalProps {
  deleteCandidate: OptimizerRunSummary | null
  isDeletingRun: boolean
  onClose: () => void
  onDelete: () => void
}

export default function DeleteRunModal({
  deleteCandidate,
  isDeletingRun,
  onClose,
  onDelete,
}: DeleteRunModalProps) {
  const { t } = useI18n()
  const runName = deleteCandidate?.name ?? deleteCandidate?.id.slice(0, 8) ?? ''

  return (
    <Modal
      open={deleteCandidate != null}
      onClose={() => {
        if (isDeletingRun) return
        onClose()
      }}
      ariaLabel={t('modal.deleteRun.title')}
      panelClassName="w-[480px] max-w-[92vw] p-0 overflow-hidden"
    >
      <div className="flex flex-col">
        <div className="border-b border-border/70 px-5 py-4">
          <div className="text-base font-semibold text-foreground">{t('modal.deleteRun.title')}</div>
        </div>
        <div className="px-5 py-4 text-sm text-foreground">
          {t('modal.deleteRun.message', { name: runName })}
        </div>
        <div className="flex items-center justify-end gap-2 border-t border-border/70 px-5 py-4">
          <Button
            variant="secondary"
            size="sm"
            onClick={onClose}
            disabled={isDeletingRun}
          >
            {t('common.keep')}
          </Button>
          <Button
            variant="danger"
            size="sm"
            onClick={onDelete}
            disabled={isDeletingRun}
          >
            <Trash2 size={14} />
            {isDeletingRun ? t('common.deleting') : t('common.delete')}
          </Button>
        </div>
      </div>
    </Modal>
  )
}

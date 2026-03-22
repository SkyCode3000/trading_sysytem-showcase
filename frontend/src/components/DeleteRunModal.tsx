import Button from './ui/Button'
import Modal from './ui/Modal'
import { Trash2 } from 'lucide-react'
import { OptimizerRunSummary } from '../lib/api'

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
  return (
    <Modal
      open={deleteCandidate != null}
      onClose={() => {
        if (isDeletingRun) return
        onClose()
      }}
      ariaLabel="Delete optimizer run"
      panelClassName="w-[480px] max-w-[92vw] p-0 overflow-hidden"
    >
      <div className="flex flex-col">
        <div className="border-b border-border/70 px-5 py-4">
          <div className="text-base font-semibold text-foreground">Delete optimizer run</div>
          <div className="mt-1 text-sm text-muted-foreground">
            This removes the run from history. Active runs must be canceled first.
          </div>
        </div>
        <div className="px-5 py-4 text-sm text-foreground">
          Delete <strong>{deleteCandidate?.name ?? deleteCandidate?.id.slice(0, 8)}</strong>?
        </div>
        <div className="flex items-center justify-end gap-2 border-t border-border/70 px-5 py-4">
          <Button
            variant="secondary"
            size="sm"
            onClick={onClose}
            disabled={isDeletingRun}
          >
            Keep
          </Button>
          <Button
            variant="danger"
            size="sm"
            onClick={onDelete}
            disabled={isDeletingRun}
          >
            <Trash2 size={14} />
            {isDeletingRun ? 'Deleting...' : 'Delete'}
          </Button>
        </div>
      </div>
    </Modal>
  )
}

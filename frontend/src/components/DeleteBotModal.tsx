import { Trash2 } from 'lucide-react'
import type { BotResponse } from '../lib/api'
import Button from './ui/Button'
import Modal from './ui/Modal'

type DeleteBotModalProps = {
  bot: BotResponse | null
  isDeleting: boolean
  onClose: () => void
  onDelete: () => void
}

export default function DeleteBotModal({
  bot,
  isDeleting,
  onClose,
  onDelete,
}: DeleteBotModalProps) {
  return (
    <Modal
      open={bot != null}
      onClose={() => {
        if (isDeleting) return
        onClose()
      }}
      ariaLabel="Delete bot"
      panelClassName="w-[460px] max-w-[92vw] overflow-hidden p-0"
    >
      <div className="flex flex-col">
        <div className="border-b border-border/70 px-5 py-4">
          <div className="text-base font-semibold text-foreground">Delete bot</div>
        </div>
        <div className="px-5 py-4 text-sm text-foreground">
          Delete <strong>{bot ? `${bot.symbol} ${bot.timeframe}` : 'this bot'}</strong>?
        </div>
        <div className="flex items-center justify-end gap-2 border-t border-border/70 px-5 py-4">
          <Button variant="secondary" size="sm" onClick={onClose} disabled={isDeleting}>
            Keep
          </Button>
          <Button variant="danger" size="sm" onClick={onDelete} disabled={isDeleting}>
            <Trash2 size={14} />
            {isDeleting ? 'Deleting...' : 'Delete'}
          </Button>
        </div>
      </div>
    </Modal>
  )
}

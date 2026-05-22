import { Trash2 } from 'lucide-react'
import type { BotResponse } from '../lib/api'
import { useI18n } from '../i18n'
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
  const { t } = useI18n()
  const botName = bot ? `${bot.symbol} ${bot.timeframe}` : t('modal.deleteBot.fallback')

  return (
    <Modal
      open={bot != null}
      onClose={() => {
        if (isDeleting) return
        onClose()
      }}
      ariaLabel={t('modal.deleteBot.title')}
      panelClassName="w-[460px] max-w-[92vw] overflow-hidden p-0"
    >
      <div className="flex flex-col">
        <div className="border-b border-border/70 px-5 py-4">
          <div className="text-base font-semibold text-foreground">{t('modal.deleteBot.title')}</div>
        </div>
        <div className="px-5 py-4 text-sm text-foreground">
          {t('modal.deleteBot.message', { name: botName })}
        </div>
        <div className="flex items-center justify-end gap-2 border-t border-border/70 px-5 py-4">
          <Button variant="secondary" size="sm" onClick={onClose} disabled={isDeleting}>
            {t('common.keep')}
          </Button>
          <Button variant="danger" size="sm" onClick={onDelete} disabled={isDeleting}>
            <Trash2 size={14} />
            {isDeleting ? t('common.deleting') : t('common.delete')}
          </Button>
        </div>
      </div>
    </Modal>
  )
}

import Button from '../../ui/Button'
import Modal from '../../ui/Modal'
import type { TradingViewPreviewLightboxState } from './tradingViewLibraryModel'
import { useI18n } from '../../../i18n'

interface TradingViewLibraryPreviewLightboxProps {
  preview: TradingViewPreviewLightboxState
  onClose: () => void
}

export default function TradingViewLibraryPreviewLightbox({
  preview,
  onClose,
}: TradingViewLibraryPreviewLightboxProps) {
  const { t } = useI18n()

  return (
    <Modal
      open={Boolean(preview)}
      onClose={onClose}
      ariaLabel={preview ? t('modal.tvPreview.ariaFor', { name: preview.alt }) : t('modal.tvPreview.ariaFallback')}
      overlayClassName="bg-[hsl(var(--shadow)/0.82)] md:p-4"
      panelClassName="h-[min(820px,calc(100dvh-2rem))] w-full max-w-6xl overflow-hidden rounded-lg border border-border/70 bg-[hsl(var(--surface)/0.96)]"
    >
      {preview ? (
        <div className="flex h-full min-h-0 flex-col">
          <div className="flex items-center justify-between gap-3 border-b border-border/70 px-5 py-4">
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold text-foreground">
                {preview.alt}
              </div>
              <div className="text-xs text-muted-foreground">{t('modal.tvPreview.title')}</div>
            </div>
            <Button variant="secondary" size="sm" onClick={onClose}>
              {t('common.close')}
            </Button>
          </div>
          <div className="flex-1 overflow-auto bg-[hsl(var(--background)/0.28)] p-3 sm:p-4">
            <img
              src={preview.src}
              alt={preview.alt}
              className="mx-auto block max-h-[calc(100dvh-10rem)] w-auto max-w-full rounded-lg border border-border/60 object-contain shadow-[0_18px_42px_hsl(var(--shadow)/0.28)]"
              referrerPolicy="no-referrer"
            />
          </div>
        </div>
      ) : null}
    </Modal>
  )
}

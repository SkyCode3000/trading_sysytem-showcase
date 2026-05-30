import { AlertCircle, X } from 'lucide-react'
import { useI18n } from '../../i18n'

type AppGlobalErrorToastProps = {
  message: string | null
  onClose: () => void
}

export default function AppGlobalErrorToast({
  message,
  onClose,
}: AppGlobalErrorToastProps) {
  const { t } = useI18n()

  if (!message) return null

  return (
    <div
      className="pointer-events-none fixed inset-x-3 top-[4.75rem] z-[90] flex justify-end sm:inset-x-auto sm:right-4 sm:w-[min(30rem,calc(100vw-2rem))]"
      role="alert"
      aria-live="assertive"
    >
      <div className="pointer-events-auto flex max-h-32 w-full items-start gap-3 overflow-hidden rounded-lg border border-[hsl(var(--tv-red)/0.34)] bg-[hsl(var(--panel-bg)/0.96)] px-3 py-3 text-xs text-destructive shadow-[0_18px_40px_hsl(var(--shadow)/0.34)] backdrop-blur-md">
        <AlertCircle size={16} className="mt-0.5 shrink-0" />
        <div className="min-w-0 flex-1 overflow-auto pr-1 leading-5">{message}</div>
        <button
          type="button"
          onClick={onClose}
          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-[hsl(var(--tv-red)/0.26)] text-destructive transition hover:bg-[hsl(var(--tv-red)/0.12)]"
          title={t('common.close')}
          aria-label={t('common.close')}
        >
          <X size={14} />
        </button>
      </div>
    </div>
  )
}

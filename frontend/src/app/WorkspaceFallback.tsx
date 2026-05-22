import { useI18n } from '../i18n'

export default function WorkspaceFallback() {
  const { t } = useI18n()

  return (
    <div className="flex-1 min-h-0 px-4 pb-4">
      <div className="shell-panel flex h-full items-center justify-center rounded-lg">
        <div className="text-center">
          <div className="section-kicker mb-3">{t('fallback.eyebrow')}</div>
          <div className="text-lg font-semibold text-foreground">{t('fallback.title')}</div>
          <div className="mt-2 text-sm text-muted-foreground">
            {t('fallback.copy')}
          </div>
        </div>
      </div>
    </div>
  )
}

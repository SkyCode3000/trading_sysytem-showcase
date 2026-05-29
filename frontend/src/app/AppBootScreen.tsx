import { useI18n } from '../i18n'

type AppBootScreenProps = {
  eyebrow?: string
  title?: string
  copy?: string
}

export default function AppBootScreen({
  eyebrow,
  title,
  copy,
}: AppBootScreenProps) {
  const { t } = useI18n()
  const resolvedEyebrow = eyebrow ?? t('boot.eyebrow')
  const resolvedTitle = title ?? t('boot.title')
  const resolvedCopy = copy ?? t('boot.copy')

  return (
    <div className="app-shell flex h-[100dvh] w-screen items-center justify-center px-6">
      <div className="shell-panel rounded-lg px-8 py-6 text-center">
        <div className="section-kicker mb-3">{resolvedEyebrow}</div>
        <div className="text-lg font-semibold text-foreground">{resolvedTitle}</div>
        <div className="mt-2 text-sm text-muted-foreground">{resolvedCopy}</div>
      </div>
    </div>
  )
}

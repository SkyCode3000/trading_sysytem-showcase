import type { StyleSettings } from '../../store/appStore'
import { useI18n } from '../../i18n'
import { SettingsCheckbox } from './SettingsControls'

type StyleInputValuesSectionProps = {
  sectionLabelClass: string
  settings: StyleSettings
  setStyleSetting: <K extends keyof StyleSettings>(key: K, value: StyleSettings[K]) => void
}

export default function StyleInputValuesSection({
  sectionLabelClass,
  settings,
  setStyleSetting,
}: StyleInputValuesSectionProps) {
  const { t } = useI18n()
  return (
    <div>
      <div className={`px-4 py-2 ${sectionLabelClass}`}>{t('settings.style.inputValues')}</div>
      <div className="px-4 py-3">
        <SettingsCheckbox
          checked={settings.inputsInStatusLine}
          onChange={(checked) => setStyleSetting('inputsInStatusLine', checked)}
          layout="card"
        >
          {t('settings.style.inputsInStatusLine')}
        </SettingsCheckbox>
      </div>
    </div>
  )
}

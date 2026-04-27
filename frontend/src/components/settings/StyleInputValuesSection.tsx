import type { StyleSettings } from '../../store/appStore'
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
  return (
    <div>
      <div className={`px-4 py-2 ${sectionLabelClass}`}>Input Values</div>
      <div className="px-4 py-3">
        <SettingsCheckbox
          checked={settings.inputsInStatusLine}
          onChange={(checked) => setStyleSetting('inputsInStatusLine', checked)}
          layout="card"
        >
          Inputs in status line
        </SettingsCheckbox>
      </div>
    </div>
  )
}

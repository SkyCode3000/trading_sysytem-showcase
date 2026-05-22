import type { StyleSettings } from '../../store/appStore'
import { useI18n } from '../../i18n'
import Select from '../ui/Select'
import { SettingsCheckbox } from './SettingsControls'

type StyleOutputValuesSectionProps = {
  baseInputClass: string
  sectionLabelClass: string
  settings: StyleSettings
  setStyleSetting: <K extends keyof StyleSettings>(key: K, value: StyleSettings[K]) => void
}

export default function StyleOutputValuesSection({
  baseInputClass,
  sectionLabelClass,
  settings,
  setStyleSetting,
}: StyleOutputValuesSectionProps) {
  const { t } = useI18n()
  return (
    <div>
      <div className={`px-4 py-2 ${sectionLabelClass}`}>{t('settings.style.outputValues')}</div>
      <div className="space-y-3 px-4 py-3">
        <div className="flex items-center justify-between">
          <span className="text-[13px] text-[hsl(var(--foreground))]">{t('settings.style.precision')}</span>
          <Select
            value={settings.precision}
            onChange={(e) => setStyleSetting('precision', e.target.value)}
            className={`${baseInputClass} h-8 w-28 py-0`}
          >
            <option value="Default">{t('settings.common.default')}</option>
            <option value="0">0</option>
            <option value="1">1</option>
            <option value="2">2</option>
            <option value="3">3</option>
            <option value="4">4</option>
            <option value="5">5</option>
            <option value="6">6</option>
            <option value="7">7</option>
            <option value="8">8</option>
          </Select>
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <SettingsCheckbox
            checked={settings.labelsOnPriceScale}
            onChange={(checked) => setStyleSetting('labelsOnPriceScale', checked)}
            layout="card"
          >
            {t('settings.style.labelsOnPriceScale')}
          </SettingsCheckbox>
          <SettingsCheckbox
            checked={settings.valuesInStatusLine}
            onChange={(checked) => setStyleSetting('valuesInStatusLine', checked)}
            layout="card"
          >
            {t('settings.style.valuesInStatusLine')}
          </SettingsCheckbox>
        </div>
      </div>
    </div>
  )
}

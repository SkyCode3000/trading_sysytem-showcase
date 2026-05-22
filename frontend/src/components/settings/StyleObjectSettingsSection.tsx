import type { StyleSettings } from '../../store/appStore'
import { useI18n } from '../../i18n'
import { SettingsCheckbox } from './SettingsControls'

type StyleObjectSettingsSectionProps = {
  sectionLabelClass: string
  settings: StyleSettings
  setStyleSetting: <K extends keyof StyleSettings>(key: K, value: StyleSettings[K]) => void
  hasLineObjects: boolean
  hasTradeObjects: boolean
  hasLabelObjects: boolean
  hasBoxObjects: boolean
  hasTableObjects: boolean
}

export default function StyleObjectSettingsSection({
  sectionLabelClass,
  settings,
  setStyleSetting,
  hasLineObjects,
  hasTradeObjects,
  hasLabelObjects,
  hasBoxObjects,
  hasTableObjects,
}: StyleObjectSettingsSectionProps) {
  const { t } = useI18n()
  return (
    <div>
      <div className={`px-4 py-2 ${sectionLabelClass}`}>{t('settings.style.graphicObjects')}</div>
      <div className="grid grid-cols-2 gap-2.5 px-4 py-3" data-testid="style-graphic-objects-grid">
        <SettingsCheckbox
          checked={settings.showLines}
          onChange={(checked) => setStyleSetting('showLines', checked)}
          disabled={!hasLineObjects}
          layout="card"
        >
          {t('settings.style.lines')}
        </SettingsCheckbox>
        <SettingsCheckbox
          checked={settings.showTrades}
          onChange={(checked) => setStyleSetting('showTrades', checked)}
          disabled={!hasTradeObjects}
          layout="card"
        >
          {t('settings.style.tradesOnChart')}
        </SettingsCheckbox>
        <SettingsCheckbox
          checked={settings.showSignalLabels}
          onChange={(checked) => setStyleSetting('showSignalLabels', checked)}
          disabled={!hasLabelObjects}
          layout="card"
        >
          {t('settings.style.signalLabels')}
        </SettingsCheckbox>
        <SettingsCheckbox
          checked={settings.showBoxes}
          onChange={(checked) => setStyleSetting('showBoxes', checked)}
          disabled={!hasBoxObjects}
          layout="card"
        >
          {t('settings.style.boxes')}
        </SettingsCheckbox>
        <SettingsCheckbox
          checked={settings.showTables}
          onChange={(checked) => setStyleSetting('showTables', checked)}
          disabled={!hasTableObjects}
          layout="card"
        >
          {t('settings.style.tables')}
        </SettingsCheckbox>
        <SettingsCheckbox
          checked={settings.showQuantity}
          onChange={(checked) => setStyleSetting('showQuantity', checked)}
          disabled={!hasTradeObjects || !settings.showTrades}
          layout="card"
        >
          {t('settings.style.quantity')}
        </SettingsCheckbox>
      </div>
    </div>
  )
}

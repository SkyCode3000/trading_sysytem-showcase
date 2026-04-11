import type { StyleSettings } from '../../store/appStore'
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
  return (
    <div>
      <div className={`px-4 py-2 ${sectionLabelClass}`}>Graphic Objects</div>
      <div className="space-y-3 px-4 py-3">
        <SettingsCheckbox
          checked={settings.showLines}
          onChange={(checked) => setStyleSetting('showLines', checked)}
          disabled={!hasLineObjects}
        >
          Lines
        </SettingsCheckbox>
        <SettingsCheckbox
          checked={settings.showTrades}
          onChange={(checked) => setStyleSetting('showTrades', checked)}
          disabled={!hasTradeObjects}
        >
          Trades on chart
        </SettingsCheckbox>
        <SettingsCheckbox
          checked={settings.showSignalLabels}
          onChange={(checked) => setStyleSetting('showSignalLabels', checked)}
          disabled={!hasLabelObjects}
        >
          Signal labels
        </SettingsCheckbox>
        <SettingsCheckbox
          checked={settings.showBoxes}
          onChange={(checked) => setStyleSetting('showBoxes', checked)}
          disabled={!hasBoxObjects}
        >
          Boxes
        </SettingsCheckbox>
        <SettingsCheckbox
          checked={settings.showTables}
          onChange={(checked) => setStyleSetting('showTables', checked)}
          disabled={!hasTableObjects}
        >
          Tables
        </SettingsCheckbox>
        <SettingsCheckbox
          checked={settings.showQuantity}
          onChange={(checked) => setStyleSetting('showQuantity', checked)}
          disabled={!hasTradeObjects || !settings.showTrades}
        >
          Quantity
        </SettingsCheckbox>
      </div>
    </div>
  )
}

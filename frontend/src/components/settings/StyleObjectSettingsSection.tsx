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
      <div className="grid grid-cols-2 gap-2.5 px-4 py-3" data-testid="style-graphic-objects-grid">
        <SettingsCheckbox
          checked={settings.showLines}
          onChange={(checked) => setStyleSetting('showLines', checked)}
          disabled={!hasLineObjects}
          layout="card"
        >
          Lines
        </SettingsCheckbox>
        <SettingsCheckbox
          checked={settings.showTrades}
          onChange={(checked) => setStyleSetting('showTrades', checked)}
          disabled={!hasTradeObjects}
          layout="card"
        >
          Trades on chart
        </SettingsCheckbox>
        <SettingsCheckbox
          checked={settings.showSignalLabels}
          onChange={(checked) => setStyleSetting('showSignalLabels', checked)}
          disabled={!hasLabelObjects}
          layout="card"
        >
          Signal labels
        </SettingsCheckbox>
        <SettingsCheckbox
          checked={settings.showBoxes}
          onChange={(checked) => setStyleSetting('showBoxes', checked)}
          disabled={!hasBoxObjects}
          layout="card"
        >
          Boxes
        </SettingsCheckbox>
        <SettingsCheckbox
          checked={settings.showTables}
          onChange={(checked) => setStyleSetting('showTables', checked)}
          disabled={!hasTableObjects}
          layout="card"
        >
          Tables
        </SettingsCheckbox>
        <SettingsCheckbox
          checked={settings.showQuantity}
          onChange={(checked) => setStyleSetting('showQuantity', checked)}
          disabled={!hasTradeObjects || !settings.showTrades}
          layout="card"
        >
          Quantity
        </SettingsCheckbox>
      </div>
    </div>
  )
}

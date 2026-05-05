import { DEFAULT_STYLE_SETTINGS, useAppStore } from '../../store/appStore'
import { shallow } from 'zustand/shallow'
import StyleInputValuesSection from './StyleInputValuesSection'
import StyleObjectSettingsSection from './StyleObjectSettingsSection'
import StyleOutputValuesSection from './StyleOutputValuesSection'
import StylePlotOutputsSection from './StylePlotOutputsSection'

export default function StyleTab() {
  const { result, styleSettings, setStyleSetting, plotStyles, setPlotStyle } = useAppStore(
    (state) => ({
      result: state.result,
      styleSettings: state.styleSettings,
      setStyleSetting: state.setStyleSetting,
      plotStyles: state.plotStyles,
      setPlotStyle: state.setPlotStyle,
    }),
    shallow
  )

  const plots = result?.plotDefinitions || []
  const settings = styleSettings || DEFAULT_STYLE_SETTINGS
  const hasLineObjects =
    (result?.lines?.length ?? 0) > 0 ||
    (result?.polylines?.length ?? 0) > 0 ||
    (result?.linefills?.length ?? 0) > 0 ||
    (result?.hlines?.length ?? 0) > 0
  const hasTradeObjects = (result?.trades?.length ?? 0) > 0
  const hasLabelObjects = (result?.labels?.length ?? 0) > 0
  const hasBoxObjects = (result?.boxes?.length ?? 0) > 0
  const hasTableObjects = (result?.tables?.length ?? 0) > 0

  const baseInputClass =
    'h-8 rounded-[6px] border border-[hsl(var(--border))] bg-[hsl(var(--accent))] px-2.5 text-[13px] text-[hsl(var(--foreground))] shadow-[inset_0_1px_0_0_hsl(var(--foreground)/0.06)] focus:border-[hsl(var(--primary))] focus:outline-none focus-visible:ring-0 focus-visible:ring-offset-0'
  const sectionLabelClass = 'text-[11px] text-[hsl(var(--muted-foreground))] uppercase tracking-wide'

  return (
    <div className="divide-y divide-[hsl(var(--border))]">
      <StylePlotOutputsSection
        plots={plots}
        plotStyles={plotStyles}
        setPlotStyle={setPlotStyle}
      />

      <StyleObjectSettingsSection
        sectionLabelClass={sectionLabelClass}
        settings={settings}
        setStyleSetting={setStyleSetting}
        hasLineObjects={hasLineObjects}
        hasTradeObjects={hasTradeObjects}
        hasLabelObjects={hasLabelObjects}
        hasBoxObjects={hasBoxObjects}
        hasTableObjects={hasTableObjects}
      />

      <StyleOutputValuesSection
        baseInputClass={baseInputClass}
        sectionLabelClass={sectionLabelClass}
        settings={settings}
        setStyleSetting={setStyleSetting}
      />

      <StyleInputValuesSection
        sectionLabelClass={sectionLabelClass}
        settings={settings}
        setStyleSetting={setStyleSetting}
      />
    </div>
  )
}

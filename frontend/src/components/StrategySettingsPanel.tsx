import { useEffect, useState } from 'react'
import { runBacktest } from '../lib/backtestRunner'
import { useAppStore } from '../store/appStore'
import InputsTab from './settings/InputsTab'
import PerformanceTab from './settings/PerformanceTab'
import PropertiesTab from './settings/PropertiesTab'
import { SettingsCheckbox } from './settings/SettingsControls'
import StyleTab from './settings/StyleTab'
import Button from './ui/Button'

type SettingsTab = 'inputs' | 'properties' | 'style' | 'performance'

const TABS: { id: SettingsTab; label: string }[] = [
  { id: 'inputs', label: 'Inputs' },
  { id: 'properties', label: 'Properties' },
  { id: 'style', label: 'Style' },
  { id: 'performance', label: 'Performance' },
]

export default function StrategySettingsPanel() {
  const [activeTab, setActiveTab] = useState<SettingsTab>('inputs')
  const {
    inputsSchema,
    snapshotStrategySettings,
    applyStrategySettings,
    resetStrategySettings,
    autoRecalculateInputs,
    setAutoRecalculateInputs,
  } = useAppStore((state) => ({
    inputsSchema: state.inputsSchema,
    snapshotStrategySettings: state.snapshotStrategySettings,
    applyStrategySettings: state.applyStrategySettings,
    resetStrategySettings: state.resetStrategySettings,
    autoRecalculateInputs: state.autoRecalculateInputs,
    setAutoRecalculateInputs: state.setAutoRecalculateInputs,
  }))

  useEffect(() => {
    snapshotStrategySettings()
  }, [snapshotStrategySettings, inputsSchema])

  return (
    <div
      className="flex h-full min-h-0 flex-col overflow-hidden bg-transparent text-[hsl(var(--foreground))]"
      data-testid="strategy-settings-panel"
    >
      <div className="shrink-0 px-5 pt-3">
        <div className="flex flex-wrap gap-2 rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.28)] p-1.5">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`rounded-md border px-3 py-2 text-[13px] font-medium transition-all ${
                activeTab === tab.id
                  ? 'border-[hsl(var(--primary)/0.22)] bg-[hsl(var(--surface-soft)/0.9)] text-[hsl(var(--primary)/0.92)] shadow-[0_10px_24px_hsl(var(--shadow)/0.14)]'
                  : 'border-transparent bg-transparent text-[hsl(var(--muted-foreground))] hover:border-border/70 hover:bg-[hsl(var(--surface-soft)/0.72)] hover:text-[hsl(var(--foreground))]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-1 pt-3">
        {activeTab === 'inputs' && <InputsTab />}
        {activeTab === 'properties' && <PropertiesTab />}
        {activeTab === 'style' && <StyleTab />}
        {activeTab === 'performance' && <PerformanceTab />}
      </div>

      <div
        className="flex shrink-0 items-center justify-between border-t border-border/70 px-5 py-4"
        data-testid="strategy-settings-footer"
      >
        <Button type="button" onClick={() => resetStrategySettings()} variant="outline" size="sm">
          Defaults
          <svg viewBox="0 0 10 6" className="h-2 w-2" fill="none">
            <path d="M1 1l4 4 4-4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </Button>
        <div className="flex flex-wrap items-center justify-end gap-3">
          <SettingsCheckbox
            checked={autoRecalculateInputs}
            onChange={setAutoRecalculateInputs}
            className="rounded-xl border border-border/70 bg-[hsl(var(--surface-soft)/0.38)] px-3 py-2"
            labelClassName="text-[12px] font-medium"
          >
            Auto recalculate
          </SettingsCheckbox>
          <Button
            type="button"
            onClick={() => {
              applyStrategySettings()
              void runBacktest()
            }}
            variant="primary"
            size="sm"
          >
            Apply changes
          </Button>
        </div>
      </div>
    </div>
  )
}

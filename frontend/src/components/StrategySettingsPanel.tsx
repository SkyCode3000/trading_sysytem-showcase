import { useEffect, useState } from 'react'
import InputsTab from './settings/InputsTab'
import PropertiesTab from './settings/PropertiesTab'
import StyleTab from './settings/StyleTab'
import VisibilityTab from './settings/VisibilityTab'
import PerformanceTab from './settings/PerformanceTab'
import { useAppStore } from '../store/appStore'
import { runBacktest } from '../lib/backtestRunner'

type SettingsTab = 'inputs' | 'properties' | 'style' | 'visibility' | 'performance'

const TABS: { id: SettingsTab; label: string }[] = [
  { id: 'inputs', label: 'Inputs' },
  { id: 'properties', label: 'Properties' },
  { id: 'style', label: 'Style' },
  { id: 'visibility', label: 'Visibility' },
  { id: 'performance', label: 'Performance' },
]

export default function StrategySettingsPanel() {
  const [activeTab, setActiveTab] = useState<SettingsTab>('inputs')
  const {
    scriptMetadata,
    currentStrategy,
    inputsSchema,
    snapshotStrategySettings,
    restoreStrategySettings,
    applyStrategySettings,
    resetStrategySettings,
  } = useAppStore((state) => ({
    scriptMetadata: state.scriptMetadata,
    currentStrategy: state.currentStrategy,
    inputsSchema: state.inputsSchema,
    snapshotStrategySettings: state.snapshotStrategySettings,
    restoreStrategySettings: state.restoreStrategySettings,
    applyStrategySettings: state.applyStrategySettings,
    resetStrategySettings: state.resetStrategySettings,
  }))

  // const title = scriptMetadata?.title || currentStrategy?.name || 'SMA Crossover'

  useEffect(() => {
    snapshotStrategySettings()
  }, [snapshotStrategySettings, inputsSchema, scriptMetadata?.title, currentStrategy?.id])

  return (
    <div className="h-full flex flex-col bg-[hsl(var(--panel-bg))] text-[hsl(var(--foreground))]">
      {/* Header */}
      
      {/* Tab navigation */}
      <div className="px-4">
        <div className="flex gap-6 border-b border-[hsl(var(--border))]">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`relative pb-2 text-[13px] font-medium transition-colors ${
                activeTab === tab.id
                  ? 'text-[hsl(var(--foreground))]'
                  : 'text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))]'
              }`}
            >
              {tab.label}
              {activeTab === tab.id && (
                <div className="absolute -bottom-[1px] left-0 right-0 mx-1 h-[2px] rounded bg-[hsl(var(--primary))]" />
              )}
            </button>
          ))}
        </div>
      </div>

      {/* Tab content */}
      <div className="flex-1 overflow-y-auto">
        {activeTab === 'inputs' && <InputsTab />}
        {activeTab === 'properties' && <PropertiesTab />}
        {activeTab === 'style' && <StyleTab />}
        {activeTab === 'visibility' && <VisibilityTab />}
        {activeTab === 'performance' && <PerformanceTab />}
      </div>

      {/* Footer */}
      <div className="border-t border-[hsl(var(--border))] px-4 py-3 flex items-center justify-between">
        <button
          type="button"
          onClick={() => resetStrategySettings()}
          className="flex h-8 items-center gap-2 rounded-[6px] border border-[hsl(var(--border))] bg-[hsl(var(--accent))] px-3 text-[13px] text-[hsl(var(--foreground))] hover:bg-[hsl(var(--muted))]"
        >
          Defaults
          <svg viewBox="0 0 10 6" className="h-2 w-2" fill="none">
            <path d="M1 1l4 4 4-4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => restoreStrategySettings()}
            className="h-8 rounded-[6px] border border-[hsl(var(--border))] bg-[hsl(var(--accent))] px-4 text-[13px] text-[hsl(var(--foreground))] hover:bg-[hsl(var(--muted))]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              applyStrategySettings()
              void runBacktest()
            }}
            className="h-8 rounded-[6px] border border-[hsl(var(--primary))] bg-[hsl(var(--primary))] px-4 text-[13px] text-[hsl(var(--primary-foreground))] hover:opacity-90"
          >
            Ok
          </button>
        </div>
      </div>
    </div>
  )
}

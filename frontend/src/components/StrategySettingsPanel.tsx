import { useEffect, useState } from 'react'
import { runBacktest } from '../lib/backtestRunner'
import { useAppStore } from '../store/appStore'
import InputsTab from './settings/InputsTab'
import PerformanceTab from './settings/PerformanceTab'
import PropertiesTab from './settings/PropertiesTab'
import StyleTab from './settings/StyleTab'
import VisibilityTab from './settings/VisibilityTab'
import Button from './ui/Button'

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

  const title = scriptMetadata?.title || currentStrategy?.name || 'Strategy settings'

  useEffect(() => {
    snapshotStrategySettings()
  }, [snapshotStrategySettings, inputsSchema, scriptMetadata?.title, currentStrategy?.id])

  return (
    <div className="h-full flex flex-col bg-transparent text-[hsl(var(--foreground))]">
      <div className="border-b border-border/70 px-5 py-4">
        <div className="section-kicker">Strategy controls</div>
        <div className="mt-1 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-2xl font-semibold text-foreground">{title}</h2>
            <p className="mt-2 max-w-sm text-sm text-muted-foreground">
              Tune logic, risk, styling and runtime behavior without leaving the build workspace.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <span className="surface-chip">
              <strong>{inputsSchema.length}</strong> inputs
            </span>
            <span className="surface-chip">
              <strong>Live</strong> backtest apply
            </span>
          </div>
        </div>
      </div>

      <div className="px-5 pt-4">
        <div className="flex flex-wrap gap-2">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`rounded-full border px-3 py-2 text-[13px] font-medium transition-all ${
                activeTab === tab.id
                  ? 'border-primary/35 bg-primary/12 text-primary'
                  : 'border-border/80 bg-[hsl(var(--surface-soft)/0.5)] text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-1 pt-4">
        {activeTab === 'inputs' && <InputsTab />}
        {activeTab === 'properties' && <PropertiesTab />}
        {activeTab === 'style' && <StyleTab />}
        {activeTab === 'visibility' && <VisibilityTab />}
        {activeTab === 'performance' && <PerformanceTab />}
      </div>

      <div className="flex items-center justify-between border-t border-border/70 px-5 py-4">
        <Button type="button" onClick={() => resetStrategySettings()} variant="outline" size="sm">
          Defaults
          <svg viewBox="0 0 10 6" className="h-2 w-2" fill="none">
            <path d="M1 1l4 4 4-4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </Button>
        <div className="flex items-center gap-2">
          <Button type="button" onClick={() => restoreStrategySettings()} variant="secondary" size="sm">
            Cancel
          </Button>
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

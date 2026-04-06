import { createPortal } from 'react-dom'
import type { ComponentType, Dispatch, SetStateAction } from 'react'
import type { InputSchemaItem, OptimizerExecutionMode } from '../../lib/api'
import { ChevronDown, ChevronUp, Loader2, Search, X, Zap } from 'lucide-react'
import Button from '../ui/Button'
import IconButton from '../ui/IconButton'
import { NumericInput } from '../settings/SettingsControls'
import { resolveInputParamType } from '../../lib/pineInputs'
import { formatDateInputValue as formatOptimizerDateInputValue } from './utils'
import Modal from '../ui/Modal'
import { Panel, PanelContent, PanelHeader, PanelTitle } from '../ui/Panel'

type OptimizerSelectOption = string | number | boolean
type RangePresetId = '1w' | '1m' | '3m' | '1y' | 'all'

type FloatingMenuState = {
  open: boolean
  setOpen: Dispatch<SetStateAction<boolean>>
  style: { top: number; left: number; width: number } | null
  containerRef: { current: HTMLDivElement | null }
  triggerRef: { current: HTMLButtonElement | null }
  popoverRef: { current: HTMLDivElement | null }
}

type DateTimePickerComponent = ComponentType<{
  value: string
  onChange: (value: string) => void
  placeholder?: string
  prefixLabel?: string
}>

type ParamOverride = {
  enabled: boolean
  kind: 'numeric' | 'select' | 'readonly'
  min?: number
  max?: number
  step?: number
  options?: OptimizerSelectOption[]
}

interface GridOptimizerRunModalProps {
  open: boolean
  onClose: () => void
  strategies: Array<{ id: string; name: string; code: string }>
  selectedStrategyId: string | null
  selectedStrategy: { id: string; name: string; code: string } | null
  setSelectedStrategyId: (strategyId: string) => void
  scopeSummaryRows: Array<{ label: string; value: string; description?: string }>
  optimizerSpaceEstimate: {
    inputCombinations: bigint
    marketSlots: bigint
    totalConfigs: bigint
    exceedsBackendLimit: boolean
    isLarge: boolean
  }
  optimizerSpaceTopContributors: string
  preparedOptimizerOverrides: {
    enabled: Array<{ id: string; label: string; count: number }>
    invalidReasons: string[]
  }
  selectedSymbols: string[]
  availableSymbols: string[]
  showSymbolModal: boolean
  setShowSymbolModal: Dispatch<SetStateAction<boolean>>
  symbolQuery: string
  setSymbolQuery: Dispatch<SetStateAction<string>>
  symbolDraft: string[]
  filteredSymbols: string[]
  handleSelectAllSymbols: () => void
  handleClearSymbols: () => void
  toggleDraftSymbol: (symbol: string) => void
  handleConfirmSymbols: () => void
  selectedTimeframes: string[]
  availableTimeframes: string[]
  setSelectedTimeframes: Dispatch<SetStateAction<string[]>>
  toggleTimeframe: (timeframe: string) => void
  rangeFrom: string
  setRangeFrom: (value: string) => void
  rangeTo: string
  setRangeTo: (value: string) => void
  showParams: boolean
  setShowParams: Dispatch<SetStateAction<boolean>>
  isLoadingInputs: boolean
  inputSchema: InputSchemaItem[]
  paramOverrides: Record<string, ParamOverride>
  setParamEnabled: (inputId: string, enabled: boolean) => void
  updateNumericOverride: (inputId: string, field: 'min' | 'max' | 'step', value: number) => void
  toggleSelectOption: (inputId: string, option: OptimizerSelectOption, exclusive: boolean) => void
  execModes: Array<{ value: OptimizerExecutionMode; label: string; description: string; disabled: boolean }>
  execMode: OptimizerExecutionMode
  setExecMode: Dispatch<SetStateAction<OptimizerExecutionMode>>
  gpuModeStatus: { disabled: boolean; summary: string; details: string[] }
  topK: number
  setTopK: Dispatch<SetStateAction<number>>
  sortBy: string
  setSortBy: Dispatch<SetStateAction<string>>
  runStatus: string | null
  handleRun: () => void
  isRunning: boolean
  isRunBlockedByPreflight: boolean
  handleCancel: () => void
  error: string | null
  runError: string | null
  resultsCount: number
  totalConfigs: number
  executionTime: number
  strategyMenu: FloatingMenuState
  modeMenu: FloatingMenuState
  sortMenu: FloatingMenuState
  DateTimePicker: DateTimePickerComponent
  formatPresetCount: (value: number | bigint) => string
  buildSelectOptions: (input: InputSchemaItem) => OptimizerSelectOption[]
  isBooleanInputType: (value: string) => boolean
  optionValueKey: (value: OptimizerSelectOption) => string
  optionLabel: (value: OptimizerSelectOption) => string
  sortOptions: Array<{ value: string; label: string }>
}

const Popover = ({ menu, children }: { menu: FloatingMenuState; children: React.ReactNode }) => {
  if (!menu.open || !menu.style) return null
  return createPortal(
    <div
      ref={menu.popoverRef}
      style={{ position: 'fixed', top: menu.style.top, left: menu.style.left, width: menu.style.width, zIndex: 60 }}
      className="shell-panel rounded-[20px] border border-[hsl(var(--panel-border))] bg-[hsl(var(--panel-bg))] shadow-xl"
    >
      {children}
    </div>,
    document.body
  )
}

const RANGE_PRESETS: Array<{ id: RangePresetId; label: string }> = [
  { id: '1w', label: '1W' },
  { id: '1m', label: '1M' },
  { id: '3m', label: '3M' },
  { id: '1y', label: '1Y' },
  { id: 'all', label: 'All' },
]

export default function GridOptimizerRunModal(props: GridOptimizerRunModalProps) {
  const {
    open, onClose, strategies, selectedStrategyId, selectedStrategy, setSelectedStrategyId,
    scopeSummaryRows, optimizerSpaceEstimate, optimizerSpaceTopContributors, preparedOptimizerOverrides,
    selectedSymbols, availableSymbols, showSymbolModal, setShowSymbolModal, symbolQuery, setSymbolQuery,
    symbolDraft, filteredSymbols, handleSelectAllSymbols, handleClearSymbols, toggleDraftSymbol, handleConfirmSymbols,
    selectedTimeframes, availableTimeframes, setSelectedTimeframes, toggleTimeframe,
    rangeFrom, setRangeFrom, rangeTo, setRangeTo, showParams, setShowParams, isLoadingInputs, inputSchema,
    paramOverrides, setParamEnabled, updateNumericOverride, toggleSelectOption, execModes, execMode, setExecMode,
    gpuModeStatus, topK, setTopK, sortBy, setSortBy, runStatus, handleRun, isRunning, isRunBlockedByPreflight,
    handleCancel, error, runError, resultsCount, totalConfigs, executionTime, strategyMenu,
    modeMenu, sortMenu, DateTimePicker, formatPresetCount, buildSelectOptions,
    isBooleanInputType, optionValueKey, optionLabel, sortOptions,
  } = props

  if (!open) return null

  const formatInteger = (value: number) => new Intl.NumberFormat('en-US').format(Math.floor(value))
  const applyRangePreset = (presetId: RangePresetId) => {
    if (presetId === 'all') {
      setRangeFrom('')
      setRangeTo('')
      return
    }

    const to = new Date()
    to.setSeconds(0, 0)
    const from = new Date(to)

    if (presetId === '1w') {
      from.setDate(from.getDate() - 7)
    } else if (presetId === '1m') {
      from.setMonth(from.getMonth() - 1)
    } else if (presetId === '3m') {
      from.setMonth(from.getMonth() - 3)
    } else if (presetId === '1y') {
      from.setFullYear(from.getFullYear() - 1)
    }

    setRangeFrom(formatOptimizerDateInputValue(from))
    setRangeTo(formatOptimizerDateInputValue(to))
  }

  const renderSpinEdit = (
    value: number,
    onChange: (next: number) => void,
    options?: {
      min?: number
      max?: number
      step?: number
      fallbackValue?: number
      className?: string
      align?: 'left' | 'center' | 'right'
    }
  ) => (
    <NumericInput
      value={value}
      onChange={onChange}
      min={options?.min}
      max={options?.max}
      step={options?.step ?? 1}
      fallbackValue={options?.fallbackValue ?? value}
      showStepper
      stepperVisibility="always"
      className={options?.className ?? 'w-full'}
      align={options?.align ?? 'left'}
    />
  )

  const executionControlsPanel = (
    <Panel>
      <PanelContent className="space-y-3">
        <div className="grid grid-cols-1 gap-3 xl:grid-cols-[minmax(0,1.25fr)_auto_auto] xl:items-end">
          <div className="space-y-2">
            <label className="block text-sm font-semibold">Execution mode</label>
            <div ref={modeMenu.containerRef} className="relative">
              <button
                type="button"
                ref={modeMenu.triggerRef}
                onClick={() => modeMenu.setOpen((prev) => !prev)}
                className="flex h-11 w-full items-center justify-between rounded-xl border border-border/85 bg-[hsl(var(--surface-soft)/0.72)] px-3.5 text-sm"
                aria-expanded={modeMenu.open}
              >
                <span>{execModes.find((mode) => mode.value === execMode)?.label ?? 'Mode'}</span>
                <ChevronDown size={16} className="text-muted-foreground" />
              </button>
              <Popover menu={modeMenu}>
                <div className="max-h-60 overflow-auto py-1">
                  {execModes.map((mode) => (
                    <button
                      key={mode.value}
                      type="button"
                      onClick={() => {
                        if (mode.disabled) return
                        setExecMode(mode.value)
                        modeMenu.setOpen(false)
                      }}
                      disabled={mode.disabled}
                      className={`w-full px-3 py-2 text-left text-sm transition ${
                        execMode === mode.value ? 'bg-[hsl(var(--surface-soft)/0.45)]' : 'hover:bg-[hsl(var(--surface-soft)/0.35)]'
                      } ${mode.disabled ? 'cursor-not-allowed text-muted-foreground/55' : ''}`}
                    >
                      <div className="font-medium">{mode.label}</div>
                      <div className="mt-0.5 text-xs text-muted-foreground">{mode.description}</div>
                    </button>
                  ))}
                </div>
              </Popover>
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-sm font-semibold">Top K</label>
            {renderSpinEdit(topK, (next) => setTopK(Math.max(1, Math.trunc(next))), {
              min: 1,
              step: 1,
              fallbackValue: 20,
              className: 'w-full min-w-[112px]',
            })}
          </div>

          <div className="space-y-2">
            <label className="block text-sm font-semibold">Sort by</label>
            <div ref={sortMenu.containerRef} className="relative">
              <button
                type="button"
                ref={sortMenu.triggerRef}
                onClick={() => sortMenu.setOpen((prev) => !prev)}
                className="flex h-11 min-w-[210px] items-center justify-between rounded-xl border border-border/85 bg-[hsl(var(--surface-soft)/0.72)] px-3.5 text-sm"
                aria-expanded={sortMenu.open}
              >
                <span>{sortOptions.find((option) => option.value === sortBy)?.label ?? 'Sort by'}</span>
                <ChevronDown size={16} className="text-muted-foreground" />
              </button>
              <Popover menu={sortMenu}>
                <div className="max-h-60 overflow-auto py-1">
                  {sortOptions.map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => {
                        setSortBy(option.value)
                        sortMenu.setOpen(false)
                      }}
                      className={`w-full px-3 py-2 text-left text-sm transition ${
                        sortBy === option.value ? 'bg-[hsl(var(--surface-soft)/0.45)]' : 'hover:bg-[hsl(var(--surface-soft)/0.35)]'
                      }`}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </Popover>
            </div>
          </div>
        </div>

        {gpuModeStatus.disabled && (
          <div className="rounded-xl border border-border/70 bg-[hsl(var(--surface-soft)/0.42)] px-3 py-2">
            <div className="text-xs font-semibold text-foreground">Why GPU optimization is disabled</div>
            <div className="mt-1 text-xs text-muted-foreground">{gpuModeStatus.summary}</div>
            <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
              {gpuModeStatus.details.map((detail, index) => (
                <li key={`${index}-${detail}`}>{detail}</li>
              ))}
            </ul>
          </div>
        )}
      </PanelContent>
    </Panel>
  )

  const runActionPanel = (
    <div className="flex flex-wrap items-center gap-3">
      {runStatus && (
        <div className="text-sm text-muted-foreground">
          Status: <span className="text-foreground">{runStatus}</span>
        </div>
      )}
      <Button
        onClick={handleRun}
        disabled={isRunning || !selectedStrategy || isRunBlockedByPreflight}
        variant="primary"
        size="md"
        className="min-h-[44px] flex-1"
      >
        <Zap size={16} />
        {isRunning ? 'Queued...' : 'Run Optimization'}
      </Button>
      {isRunning && <Button onClick={handleCancel} variant="outline" size="md">Cancel</Button>}
    </div>
  )

  const compactScopeRows = scopeSummaryRows.filter(
    (row) => row.label !== 'Strategy' && row.label !== 'Total jobs'
  )

  const compactSummaryStrip = compactScopeRows.length > 0 ? (
    <div className="flex flex-wrap gap-2">
      {compactScopeRows.map((row) => (
        <div
          key={row.label}
          className="inline-flex max-w-full items-center gap-2 rounded-full border border-border/70 bg-[hsl(var(--surface-soft)/0.4)] px-3 py-1.5 text-xs"
        >
          <span className="uppercase tracking-[0.14em] text-muted-foreground">{row.label}</span>
          <span className="truncate font-medium text-foreground">{row.value}</span>
        </div>
      ))}
    </div>
  ) : null

  const preflightNotice = preparedOptimizerOverrides.invalidReasons.length > 0 ? (
    <div className="rounded-xl border border-[hsl(var(--tv-red)/0.4)] bg-[hsl(var(--tv-red)/0.12)] px-3 py-2 text-xs text-[hsl(var(--tv-red))]">
      <div className="font-semibold">Fix invalid parameter ranges before launch</div>
      <ul className="mt-2 space-y-1">
        {preparedOptimizerOverrides.invalidReasons.map((reason) => (
          <li key={reason}>{reason}</li>
        ))}
      </ul>
    </div>
  ) : preparedOptimizerOverrides.enabled.length === 0 ? (
    <div className="rounded-xl border border-border/70 bg-[hsl(var(--surface-soft)/0.35)] px-3 py-2 text-xs text-muted-foreground">
      Enable at least one parameter to generate optimization presets.
    </div>
  ) : optimizerSpaceEstimate.exceedsBackendLimit ? (
    <div className="rounded-xl border border-[hsl(var(--tv-red)/0.4)] bg-[hsl(var(--tv-red)/0.12)] px-3 py-2 text-xs text-[hsl(var(--tv-red))]">
      Estimated {formatPresetCount(optimizerSpaceEstimate.inputCombinations)} combinations x {formatPresetCount(optimizerSpaceEstimate.marketSlots)} slots = {formatPresetCount(optimizerSpaceEstimate.totalConfigs)} configs. {optimizerSpaceTopContributors ? `Main contributors: ${optimizerSpaceTopContributors}` : ''}
    </div>
  ) : (
    <div className="rounded-xl border border-border/70 bg-[hsl(var(--surface-soft)/0.35)] px-3 py-2 text-xs text-muted-foreground">
      {optimizerSpaceTopContributors ? `Main contributors: ${optimizerSpaceTopContributors}` : 'Grid size looks valid.'}
    </div>
  )

  const launchReviewPanel = (
    <div className="shrink-0 border-t border-border/70 bg-[hsl(var(--panel-bg))] px-4 pb-4 pt-3">
      <div className="rounded-[22px] border border-border/80 bg-[hsl(var(--panel-bg)/0.97)] shadow-[0_-14px_32px_hsl(var(--shadow)/0.18)]">
        <div className="border-b border-border/70 px-4 py-3">
          <div className="text-sm font-semibold text-foreground">Review & Launch</div>
        </div>
        <div className="space-y-3 px-4 py-3">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <div className="shell-panel-soft rounded-[18px] p-3">
              <div className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">Input combinations</div>
              <div className="mt-2 text-base font-semibold text-foreground">{formatPresetCount(optimizerSpaceEstimate.inputCombinations)}</div>
            </div>
            <div className="shell-panel-soft rounded-[18px] p-3">
              <div className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">Symbol/timeframe slots</div>
              <div className="mt-2 text-base font-semibold text-foreground">{formatPresetCount(optimizerSpaceEstimate.marketSlots)}</div>
              <div className="mt-1 text-xs text-muted-foreground">{selectedSymbols.length} symbols x {selectedTimeframes.length} timeframes</div>
            </div>
            <div className="shell-panel-soft rounded-[18px] p-3">
              <div className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">Estimated total configs</div>
              <div className="mt-2 text-base font-semibold text-foreground">{formatPresetCount(optimizerSpaceEstimate.totalConfigs)}</div>
            </div>
          </div>
          {preflightNotice}
          {(error || runError) && (
            <div className="rounded border border-[hsl(var(--tv-red)/0.4)] bg-[hsl(var(--tv-red)/0.15)] p-3 text-sm text-[hsl(var(--tv-red))]">
              {error ?? runError}
            </div>
          )}
          {compactSummaryStrip}
          {runActionPanel}
        </div>
      </div>
    </div>
  )

  const body = (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-[hsl(var(--shadow)/0.72)] px-4 py-6" onClick={onClose}>
        <div className="w-[min(1100px,96vw)] max-h-[92vh]" onClick={(event) => event.stopPropagation()}>
          <Panel className="flex max-h-[92vh] flex-col overflow-hidden">
            <PanelHeader className="border-b border-border/70 px-5 py-4">
              <div className="min-w-0">
                <PanelTitle>New Optimizer Run</PanelTitle>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border/70 text-muted-foreground transition hover:border-border hover:bg-[hsl(var(--surface-soft)/0.45)] hover:text-foreground"
                aria-label="Close optimizer run modal"
              >
                <X size={16} />
              </button>
            </PanelHeader>
            <PanelContent className="flex-1 space-y-4 overflow-auto px-4 pt-4 pb-4">
              <Panel>
                <PanelContent className="space-y-2">
                  <div className="text-sm font-semibold">Strategy source</div>
                  <div ref={strategyMenu.containerRef} className="relative">
                    <button type="button" ref={strategyMenu.triggerRef} onClick={() => strategyMenu.setOpen((prev) => !prev)} className="flex h-11 w-full items-center justify-between rounded-xl border border-border/85 bg-[hsl(var(--surface-soft)/0.72)] px-3.5 text-sm" aria-expanded={strategyMenu.open}>
                      <span className="truncate">{selectedStrategy?.name ?? 'Select a strategy'}</span>
                      <ChevronDown size={16} className="text-muted-foreground" />
                    </button>
                    <Popover menu={strategyMenu}>
                      <div className="border-b border-border/70 px-3 py-2 text-[11px] text-muted-foreground">{strategies.length} strategies</div>
                      <div className="max-h-60 overflow-auto py-1">
                        {strategies.map((strategy) => (
                          <button key={strategy.id} type="button" onClick={() => { setSelectedStrategyId(strategy.id); strategyMenu.setOpen(false) }} className={`w-full px-3 py-2 text-left text-sm transition ${strategy.id === selectedStrategyId ? 'bg-[hsl(var(--surface-soft)/0.45)]' : 'hover:bg-[hsl(var(--surface-soft)/0.35)]'}`}>
                            {strategy.name}
                          </button>
                        ))}
                      </div>
                    </Popover>
                  </div>
                  </PanelContent>
                </Panel>

                {executionControlsPanel}

              <Panel>
                <PanelContent className="space-y-4">
                  <div className="space-y-2">
                    <label className="block text-sm font-semibold">Symbols</label>
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex min-h-[36px] flex-wrap items-center gap-2 text-xs">
                        {selectedSymbols.length === 0 ? (
                          <span className="text-muted-foreground">No symbols selected</span>
                        ) : (
                          selectedSymbols.map((symbol) => (
                            <span
                              key={symbol}
                              className="rounded-full border border-border bg-secondary/60 px-2 py-1"
                            >
                              {symbol}
                            </span>
                          ))
                        )}
                      </div>
                      <Button
                        type="button"
                        variant="secondary"
                        size="md"
                        className="h-9 px-3 text-sm"
                        onClick={() => setShowSymbolModal(true)}
                      >
                        Select
                      </Button>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-3">
                      <label className="block text-sm font-semibold">Timeframes</label>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => setSelectedTimeframes(availableTimeframes)}
                          className="text-[11px] font-medium text-foreground transition hover:text-primary"
                        >
                          All
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedTimeframes([])}
                          className="text-[11px] font-medium text-muted-foreground transition hover:text-foreground"
                        >
                          Clear
                        </button>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {availableTimeframes.map((timeframe) => {
                        const selected = selectedTimeframes.includes(timeframe)
                        return (
                          <button
                            key={timeframe}
                            type="button"
                            onClick={() => toggleTimeframe(timeframe)}
                            className={`inline-flex items-center rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                              selected
                                ? 'border-[hsl(var(--primary))] bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))]'
                                : 'border-[hsl(var(--border))] bg-[hsl(var(--accent))] text-[hsl(var(--foreground))] hover:border-primary/30 hover:text-foreground'
                            }`}
                          >
                            <span>{timeframe}</span>
                          </button>
                        )
                      })}
                    </div>
                  </div>
                </PanelContent>
              </Panel>

              <Panel>
                <PanelContent className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="text-sm font-semibold">Date range</div>
                    <div className="flex flex-wrap items-center gap-2">
                      {RANGE_PRESETS.map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => applyRangePreset(preset.id)}
                          className="rounded-full border border-border/75 bg-[hsl(var(--surface-soft)/0.52)] px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground transition hover:border-primary/30 hover:text-foreground"
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                    <DateTimePicker
                      value={rangeFrom}
                      onChange={setRangeFrom}
                      prefixLabel="From"
                      placeholder="Start date & time"
                    />
                    <DateTimePicker
                      value={rangeTo}
                      onChange={setRangeTo}
                      prefixLabel="To"
                      placeholder="End date & time"
                    />
                  </div>
                </PanelContent>
              </Panel>

              <Panel>
                <PanelHeader className="flex-row items-center justify-between gap-3 px-4 py-3"><div><PanelTitle>Parameter grid</PanelTitle></div><button type="button" onClick={() => setShowParams((prev) => !prev)} className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">{isLoadingInputs ? <Loader2 size={16} className="animate-spin" /> : showParams ? <ChevronUp size={16} /> : <ChevronDown size={16} />}{showParams ? 'Hide' : 'Show'}</button></PanelHeader>
                {showParams && <PanelContent className="space-y-3 border-t border-border">{inputSchema.map((input) => { const override = paramOverrides[input.id]; const options = buildSelectOptions(input); const inputType = resolveInputParamType(input); const isBoolean = isBooleanInputType(inputType); const numericStep = input.step || (inputType === 'float' || inputType === 'price' ? 0.1 : 1); return <div key={input.id} className="grid gap-3 md:grid-cols-[minmax(0,1fr)_auto] md:items-start"><label className="flex items-start gap-2"><input type="checkbox" checked={override?.enabled ?? false} disabled={!override || override.kind === 'readonly'} onChange={(event) => setParamEnabled(input.id, event.target.checked)} className="mt-1 rounded" /><span className="text-sm leading-snug">{input.title || input.id}</span></label>{override?.enabled && override.kind === 'numeric' && <div className="grid grid-cols-[110px_20px_110px_36px_86px] items-center gap-2 text-sm">{renderSpinEdit(override.min ?? 0, (next) => updateNumericOverride(input.id, 'min', next), { min: input.min, max: input.max, step: numericStep, fallbackValue: override.min ?? 0, className: 'w-full' })}<span className="text-xs text-muted-foreground">to</span>{renderSpinEdit(override.max ?? 100, (next) => updateNumericOverride(input.id, 'max', next), { min: input.min, max: input.max, step: numericStep, fallbackValue: override.max ?? 100, className: 'w-full' })}<span className="text-xs text-muted-foreground">step</span>{renderSpinEdit(override.step ?? 1, (next) => updateNumericOverride(input.id, 'step', next), { min: input.step ? Math.min(input.step, override.step ?? input.step) : undefined, step: numericStep, fallbackValue: override.step ?? 1, className: 'w-full' })}</div>}{override?.enabled && override.kind === 'select' && <div className="flex flex-wrap items-center gap-1.5">{options.map((option) => { const selected = (override.options ?? []).some((item) => optionValueKey(item) === optionValueKey(option)); return <button key={optionValueKey(option)} type="button" onClick={() => toggleSelectOption(input.id, option, isBoolean)} className={`rounded-full border px-3 py-1.5 text-xs transition ${selected ? 'border-[hsl(var(--primary))] bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))]' : 'border-[hsl(var(--border))] bg-[hsl(var(--accent))] text-[hsl(var(--foreground))]'}`}>{optionLabel(option)}</button> })}</div>}{(!override || override.kind === 'readonly') && <div className="text-xs text-muted-foreground">Fixed in strategy inputs</div>}</div> })}</PanelContent>}
              </Panel>

              {(resultsCount > 0 || totalConfigs > 0 || executionTime > 0) && <Panel><PanelContent className="grid grid-cols-1 gap-3 md:grid-cols-3"><div className="shell-panel-soft rounded-[20px] p-4"><div className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">Returned results</div><div className="mt-2 text-lg font-semibold text-foreground">{formatInteger(resultsCount)}</div></div><div className="shell-panel-soft rounded-[20px] p-4"><div className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">Total configs</div><div className="mt-2 text-lg font-semibold text-foreground">{totalConfigs > 0 ? formatInteger(totalConfigs) : '--'}</div></div><div className="shell-panel-soft rounded-[20px] p-4"><div className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">Execution time</div><div className="mt-2 text-lg font-semibold text-foreground">{executionTime > 0 ? `${formatInteger(executionTime)} ms` : '--'}</div></div></PanelContent></Panel>}
            </PanelContent>
            {launchReviewPanel}
          </Panel>
        </div>
      </div>

      <Modal open={showSymbolModal} onClose={() => setShowSymbolModal(false)} ariaLabel="Select pairs" panelClassName="h-[620px] w-[760px] max-w-[95vw] overflow-hidden p-0">
        <div className="flex h-full flex-col"><div className="flex items-center justify-between border-b border-[hsl(var(--panel-border))] px-5 py-4"><div><div className="text-sm font-semibold text-foreground">Select Pairs ({symbolDraft.length} selected)</div><div className="text-xs text-muted-foreground">Choose spot pairs for the optimizer.</div></div><IconButton icon={<X size={18} />} onClick={() => setShowSymbolModal(false)} title="Close" /></div><div className="px-5 py-3"><div className="flex items-center gap-2 rounded-md border border-border bg-background/70 px-3 py-2"><Search size={16} className="text-muted-foreground" /><input type="text" value={symbolQuery} onChange={(event) => setSymbolQuery(event.target.value)} placeholder="Search symbol" className="w-full bg-transparent text-sm text-foreground outline-none" /></div></div><div className="flex items-center justify-between px-5 pb-2 text-xs text-muted-foreground"><span>{filteredSymbols.length} shown of {availableSymbols.length}</span><div className="flex items-center gap-3"><button type="button" onClick={handleSelectAllSymbols} className="text-foreground hover:text-primary">Select all</button><button type="button" onClick={handleClearSymbols} className="text-muted-foreground hover:text-foreground">Clear</button></div></div><div className="min-h-0 flex-1 px-5 pb-4"><div className="h-full overflow-hidden rounded-md border border-border bg-background/40"><div className="sticky top-0 z-10 grid grid-cols-[36px_1fr] items-center gap-2 border-b border-border bg-[hsl(var(--panel-bg))] px-3 py-2 text-[11px] uppercase tracking-wide text-muted-foreground"><span /><span>Symbol</span></div><div className="max-h-full overflow-auto">{filteredSymbols.length === 0 ? <div className="px-3 py-4 text-sm text-muted-foreground">No matches.</div> : filteredSymbols.map((symbol) => <label key={symbol} className={`grid cursor-pointer grid-cols-[36px_1fr] items-center gap-2 border-b border-border/50 px-3 py-2 text-sm last:border-b-0 ${symbolDraft.includes(symbol) ? 'bg-secondary/60' : 'hover:bg-secondary/40'}`}><input type="checkbox" checked={symbolDraft.includes(symbol)} onChange={() => toggleDraftSymbol(symbol)} className="rounded" /><span>{symbol}</span></label>)}</div></div></div><div className="flex items-center justify-between border-t border-border px-5 py-4"><div className="text-xs text-muted-foreground">{symbolDraft.length} selected</div><div className="flex items-center gap-2"><Button variant="secondary" size="sm" onClick={() => setShowSymbolModal(false)}>Cancel</Button><Button variant="primary" size="sm" onClick={handleConfirmSymbols}>Confirm</Button></div></div></div>
      </Modal>
    </>
  )

  return createPortal(body, document.body)
}

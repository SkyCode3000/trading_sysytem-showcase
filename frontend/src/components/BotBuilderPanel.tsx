import { ChevronRight, Loader2, Search } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { BotResponse, InputSchemaItem, ScriptSummaryResponse } from '../lib/api'
import { api } from '../lib/api'
import { cn } from '../lib/cn'
import { loadSymbols, loadTimeframes, peekCachedTimeframes } from '../lib/marketMetadata'
import {
  colorValueToHex,
  getInputSelectOptions,
  hexToColorValue,
  localInputValueToTimestamp,
  resolveInputParamType,
  resolveTypedInputOptionValue,
  timestampToLocalInputValue,
} from '../lib/pineInputs'
import { loadScript, loadScripts, peekCachedScripts } from '../lib/strategyCatalog'
import StrategySearchModal from './StrategySearchModal'
import SymbolSearchModal from './SymbolSearchModal'
import Button from './ui/Button'
import ColorInput from './ui/ColorInput'
import Input from './ui/Input'
import { Panel, PanelContent, PanelHeader, PanelTitle } from './ui/Panel'
import Select from './ui/Select'
import Textarea from './ui/Textarea'
import { NumericInput } from './settings/SettingsControls'

const DEFAULT_SYMBOL = 'BTCUSDT'
const DEFAULT_TIMEFRAME = '1h'
const DEFAULT_HISTORY_LIMIT = 500

export type BotBuilderSeed = {
  strategyId?: string | null
  symbol?: string
  timeframe?: string
  inputs?: Record<string, unknown>
  historyLimit?: number
}

type BotBuilderPanelProps = {
  seed?: BotBuilderSeed | null
  onCreated: (bot: BotResponse) => void
  onCancel: () => void
}

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value)

const parseHistoryLimit = (seed?: BotBuilderSeed | null) =>
  isFiniteNumber(seed?.historyLimit) ? Math.max(100, Math.trunc(seed.historyLimit)) : DEFAULT_HISTORY_LIMIT

const normalizeSeedInputs = (seed?: BotBuilderSeed | null) =>
  seed?.inputs && typeof seed.inputs === 'object' ? seed.inputs : {}

const formatCount = (value: number) => value.toLocaleString(undefined)

const formatTimeframeLabel = (timeframe: string) => timeframe.toUpperCase()

const pickerButtonClassName =
  'group flex min-h-12 w-full items-center justify-between gap-3 rounded-[14px] border border-border/80 bg-[hsl(var(--surface-soft)/0.42)] px-3.5 py-3 text-left transition hover:border-primary/16 hover:bg-[hsl(var(--surface-soft)/0.7)]'

function FieldLabel({ children }: { children: React.ReactNode }) {
  return (
    <div className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
      {children}
    </div>
  )
}

function SummaryChip({ label, value }: { label: string; value: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-border/75 bg-[hsl(var(--surface-soft)/0.36)] px-2.5 py-1 text-[11px] text-muted-foreground">
      <span className="uppercase tracking-[0.12em]">{label}</span>
      <span className="font-medium text-foreground">{value}</span>
    </span>
  )
}

function InputCard({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}) {
  return (
    <div className="rounded-[16px] border border-border/70 bg-[hsl(var(--surface-soft)/0.2)] p-3.5">
      <div className="mb-2.5 text-sm font-medium text-foreground">{label}</div>
      {children}
    </div>
  )
}

function BooleanPills({
  value,
  onChange,
}: {
  value: boolean
  onChange: (nextValue: boolean) => void
}) {
  return (
    <div className="inline-flex items-center gap-1 rounded-[12px] border border-border/75 bg-[hsl(var(--surface-soft)/0.42)] p-1">
      {[true, false].map((option) => {
        const selected = value === option
        return (
          <button
            key={String(option)}
            type="button"
            onClick={() => onChange(option)}
            className={cn(
              'rounded-[9px] px-3 py-1.5 text-[11px] font-medium transition',
              selected
                ? 'bg-[hsl(var(--surface)/0.96)] text-[hsl(var(--primary)/0.92)] shadow-[0_0_0_1px_hsl(var(--primary)/0.14)]'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {option ? 'True' : 'False'}
          </button>
        )
      })}
    </div>
  )
}

function SummaryRow({
  label,
  value,
}: {
  label: string
  value: string
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-[12px] border border-border/60 bg-[hsl(var(--surface-soft)/0.2)] px-3 py-2.5">
      <span className="text-xs uppercase tracking-[0.12em] text-muted-foreground">{label}</span>
      <span className="truncate text-sm font-medium text-foreground">{value}</span>
    </div>
  )
}

export default function BotBuilderPanel({ seed, onCreated, onCancel }: BotBuilderPanelProps) {
  const [strategies, setStrategies] = useState<ScriptSummaryResponse[]>(() => peekCachedScripts() ?? [])
  const [symbols, setSymbols] = useState<string[]>([])
  const [availableInputTimeframes, setAvailableInputTimeframes] = useState<string[]>(
    () => peekCachedTimeframes() ?? [],
  )
  const [strategyId, setStrategyId] = useState<string | null>(seed?.strategyId ?? null)
  const [symbol, setSymbol] = useState<string>(seed?.symbol ?? DEFAULT_SYMBOL)
  const [timeframe, setTimeframe] = useState<string>(seed?.timeframe ?? DEFAULT_TIMEFRAME)
  const [historyLimit, setHistoryLimit] = useState<number>(() => parseHistoryLimit(seed))
  const [inputSchema, setInputSchema] = useState<InputSchemaItem[]>([])
  const [inputValues, setInputValues] = useState<Record<string, unknown>>({})
  const [isLoadingSetup, setIsLoadingSetup] = useState(false)
  const [isLoadingInputs, setIsLoadingInputs] = useState(false)
  const [isCreating, setIsCreating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [showStrategyModal, setShowStrategyModal] = useState(false)
  const [showSymbolModal, setShowSymbolModal] = useState(false)

  const seedInputsRef = useRef<Record<string, unknown>>(normalizeSeedInputs(seed))
  const seedStrategyIdRef = useRef<string | null>(seed?.strategyId ?? null)

  const selectedStrategy = useMemo(
    () => strategies.find((strategy) => strategy.id === strategyId) ?? null,
    [strategies, strategyId],
  )

  const timeframeOptions = useMemo(
    () =>
      availableInputTimeframes.length > 0
        ? availableInputTimeframes
        : ['1m', '3m', '5m', '15m', '30m', '1h', '2h', '4h', '6h', '8h', '12h', '1d', '3d', '1w', '1M'],
    [availableInputTimeframes],
  )

  useEffect(() => {
    let cancelled = false

    const loadSetup = async () => {
      setIsLoadingSetup(true)
      try {
        const [strategiesRes, symbolsRes, timeframesRes] = await Promise.all([
          loadScripts({ maxAgeMs: 60_000 }),
          loadSymbols({ maxAgeMs: 60_000 }),
          loadTimeframes({ maxAgeMs: 60_000 }).catch(() => peekCachedTimeframes() ?? []),
        ])

        if (cancelled) return

        setStrategies(strategiesRes)
        setSymbols(symbolsRes)
        setAvailableInputTimeframes(timeframesRes)

        setStrategyId((current) => {
          if (current && strategiesRes.some((strategy) => strategy.id === current)) {
            return current
          }
          return strategiesRes[0]?.id ?? null
        })

        if (symbolsRes.length > 0) {
          setSymbol((current) => (symbolsRes.includes(current) ? current : symbolsRes[0]))
        }

        setTimeframe((current) =>
          timeframesRes.length > 0 && !timeframesRes.includes(current) ? timeframesRes[0] : current,
        )
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load bot builder data')
        }
      } finally {
        if (!cancelled) {
          setIsLoadingSetup(false)
        }
      }
    }

    void loadSetup()
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    let cancelled = false

    const loadInputs = async () => {
      if (!selectedStrategy) {
        setInputSchema([])
        setInputValues({})
        return
      }

      setIsLoadingInputs(true)
      setError(null)

      try {
        const script = await loadScript(selectedStrategy.id)
        const response = await api.extractInputs(script.code)
        if (cancelled) return

        setInputSchema(response.inputs)
        const defaults = Object.fromEntries(response.inputs.map((input) => [input.id, input.default_value]))
        const nextValues =
          selectedStrategy.id === seedStrategyIdRef.current
            ? { ...defaults, ...seedInputsRef.current }
            : defaults

        seedInputsRef.current = {}
        seedStrategyIdRef.current = null
        setInputValues(nextValues)

        if (!response.is_strategy) {
          setError('Selected script is not a strategy. Bot entries will be ignored.')
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load strategy inputs')
        }
      } finally {
        if (!cancelled) {
          setIsLoadingInputs(false)
        }
      }
    }

    void loadInputs()
    return () => {
      cancelled = true
    }
  }, [selectedStrategy])

  const updateInputValue = (id: string, value: unknown) => {
    setInputValues((previous) => ({ ...previous, [id]: value }))
  }

  const handleCreate = async () => {
    if (!strategyId) {
      setError('Select a strategy first.')
      return
    }

    setIsCreating(true)
    setError(null)
    try {
      const bot = await api.createBot({
        strategy_id: strategyId,
        symbol,
        timeframe,
        mode: 'strategy',
        config: {
          inputs: inputValues,
          history_limit: historyLimit,
        },
      })
      onCreated(bot)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create bot')
    } finally {
      setIsCreating(false)
    }
  }

  return (
    <>
      <div className="flex h-full min-h-0 flex-col">
        <div className="flex items-center justify-between gap-4 border-b border-border/60 px-5 py-4">
          <div className="min-w-0">
            <div className="truncate text-[18px] font-semibold text-foreground">
              {seed ? 'New Bot From Setup' : 'New Bot'}
            </div>
          </div>
          <Button variant="ghost" size="sm" onClick={onCancel} disabled={isCreating} className="rounded-full">
            Close
          </Button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
            <div className="space-y-4">
              <Panel>
                <PanelHeader className="px-4 py-3">
                  <PanelTitle className="text-sm">Strategy source</PanelTitle>
                </PanelHeader>
                <PanelContent className="px-4 py-4">
                  <button
                    type="button"
                    onClick={() => setShowStrategyModal(true)}
                    className={pickerButtonClassName}
                  >
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-foreground">
                        {selectedStrategy?.name ?? 'Select strategy'}
                      </div>
                      <div className="mt-1 truncate text-xs text-muted-foreground">
                        {selectedStrategy ? 'Saved strategy' : 'Choose the strategy that drives this bot'}
                      </div>
                    </div>
                    <ChevronRight size={15} className="text-muted-foreground transition group-hover:text-foreground" />
                  </button>
                </PanelContent>
              </Panel>

              <Panel className="min-h-0">
                <PanelHeader className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    <PanelTitle className="text-sm">Strategy Inputs</PanelTitle>
                    {isLoadingInputs ? (
                      <div className="inline-flex items-center gap-2 text-xs text-muted-foreground">
                        <Loader2 size={13} className="animate-spin" />
                        Loading inputs
                      </div>
                    ) : null}
                  </div>
                </PanelHeader>
                <PanelContent className="min-h-0 px-4 py-4">
                  {isLoadingSetup ? (
                    <div className="flex min-h-[220px] items-center justify-center text-sm text-muted-foreground">
                      Loading bot builder...
                    </div>
                  ) : inputSchema.length === 0 ? (
                    <div className="rounded-[16px] border border-dashed border-border/70 bg-[hsl(var(--surface-soft)/0.16)] px-4 py-10 text-center">
                      <div className="text-sm font-medium text-foreground">No editable inputs</div>
                      <div className="mt-1 text-xs text-muted-foreground">
                        This strategy does not expose configurable trader-facing inputs.
                      </div>
                    </div>
                  ) : (
                    <div className="grid gap-3 lg:grid-cols-2">
                      {inputSchema.map((input) => {
                        const value = inputValues[input.id] ?? input.default_value
                        const label = input.title || input.id
                        const inputType = resolveInputParamType(input)
                        const selectOptions = getInputSelectOptions(inputType, input.options)
                        const timeframeSelectOptions =
                          inputType === 'timeframe'
                            ? selectOptions.length > 0
                              ? selectOptions
                              : availableInputTimeframes
                            : selectOptions
                        const symbolOptions = input.options ?? []
                        const symbolListId = `bot-input-symbol-${input.id}`

                        if (inputType === 'bool' || inputType === 'boolean') {
                          return (
                            <InputCard key={input.id} label={label}>
                              <BooleanPills
                                value={Boolean(value)}
                                onChange={(nextValue) => updateInputValue(input.id, nextValue)}
                              />
                            </InputCard>
                          )
                        }

                        if (inputType === 'timeframe' && timeframeSelectOptions.length > 0) {
                          return (
                            <InputCard key={input.id} label={label}>
                              <Select
                                value={String(value)}
                                onChange={(event) =>
                                  updateInputValue(
                                    input.id,
                                    resolveTypedInputOptionValue(timeframeSelectOptions, event.target.value),
                                  )
                                }
                                className="w-full px-2 py-1 text-sm"
                              >
                                {timeframeSelectOptions.map((option) => (
                                  <option key={String(option)} value={String(option)}>
                                    {String(option)}
                                  </option>
                                ))}
                              </Select>
                            </InputCard>
                          )
                        }

                        if (selectOptions.length > 0) {
                          return (
                            <InputCard key={input.id} label={label}>
                              <Select
                                value={String(value)}
                                onChange={(event) =>
                                  updateInputValue(
                                    input.id,
                                    resolveTypedInputOptionValue(selectOptions, event.target.value),
                                  )
                                }
                                className="w-full px-2 py-1 text-sm"
                              >
                                {selectOptions.map((option) => (
                                  <option key={String(option)} value={String(option)}>
                                    {String(option)}
                                  </option>
                                ))}
                              </Select>
                            </InputCard>
                          )
                        }

                        if (inputType === 'symbol') {
                          if (symbolOptions.length > 0) {
                            return (
                              <InputCard key={input.id} label={label}>
                                <Select
                                  value={String(value)}
                                  onChange={(event) =>
                                    updateInputValue(
                                      input.id,
                                      resolveTypedInputOptionValue(symbolOptions, event.target.value),
                                    )
                                  }
                                  className="w-full px-2 py-1 text-sm"
                                >
                                  {symbolOptions.map((option) => (
                                    <option key={String(option)} value={String(option)}>
                                      {String(option)}
                                    </option>
                                  ))}
                                </Select>
                              </InputCard>
                            )
                          }

                          return (
                            <InputCard key={input.id} label={label}>
                              <div>
                                <Input
                                  type="text"
                                  list={symbols.length > 0 ? symbolListId : undefined}
                                  value={String(value ?? '')}
                                  onChange={(event) => updateInputValue(input.id, event.target.value)}
                                  size="sm"
                                  className="font-mono"
                                />
                                {symbols.length > 0 ? (
                                  <datalist id={symbolListId}>
                                    {symbols.map((item) => (
                                      <option key={item} value={item} />
                                    ))}
                                  </datalist>
                                ) : null}
                              </div>
                            </InputCard>
                          )
                        }

                        if (inputType === 'color') {
                          return (
                            <InputCard key={input.id} label={label}>
                              <ColorInput
                                value={colorValueToHex(value)}
                                onChange={(nextColor) => updateInputValue(input.id, hexToColorValue(nextColor))}
                                className="h-9"
                                ariaLabel={label}
                              />
                            </InputCard>
                          )
                        }

                        if (inputType === 'time') {
                          return (
                            <InputCard key={input.id} label={label}>
                              <Input
                                type="datetime-local"
                                value={timestampToLocalInputValue(value)}
                                onChange={(event) =>
                                  updateInputValue(
                                    input.id,
                                    localInputValueToTimestamp(event.target.value, value),
                                  )
                                }
                                size="sm"
                              />
                            </InputCard>
                          )
                        }

                        if (inputType === 'session') {
                          return (
                            <InputCard key={input.id} label={label}>
                              <Input
                                type="text"
                                value={String(value ?? '')}
                                onChange={(event) => updateInputValue(input.id, event.target.value)}
                                placeholder="0930-1600"
                                size="sm"
                                className="font-mono"
                              />
                            </InputCard>
                          )
                        }

                        if (inputType === 'text_area') {
                          return (
                            <InputCard key={input.id} label={label}>
                              <Textarea
                                value={String(value ?? '')}
                                onChange={(event) => updateInputValue(input.id, event.target.value)}
                                className="min-h-[108px]"
                              />
                            </InputCard>
                          )
                        }

                        const numericValue = typeof value === 'number' ? value : Number(value)
                        const isNumeric = Number.isFinite(numericValue)

                        if (isNumeric || inputType === 'price') {
                          return (
                            <InputCard key={input.id} label={label}>
                              <NumericInput
                                value={isNumeric ? numericValue : Number(input.default_value ?? 0)}
                                min={input.min}
                                max={input.max}
                                step={input.step ?? (inputType === 'price' ? 0.1 : 1)}
                                fallbackValue={typeof input.default_value === 'number' ? input.default_value : 0}
                                size="md"
                                stepperVisibility="always"
                                align="right"
                                onChange={(nextValue) => updateInputValue(input.id, nextValue)}
                                className="w-full"
                              />
                            </InputCard>
                          )
                        }

                        return (
                          <InputCard key={input.id} label={label}>
                            <Input
                              type="text"
                              value={String(value ?? '')}
                              onChange={(event) => updateInputValue(input.id, event.target.value)}
                              size="sm"
                            />
                          </InputCard>
                        )
                      })}
                    </div>
                  )}
                </PanelContent>
              </Panel>
            </div>

            <div className="space-y-4">
              <Panel>
                <PanelHeader className="px-4 py-3">
                  <PanelTitle className="text-sm">Market</PanelTitle>
                </PanelHeader>
                <PanelContent className="space-y-4 px-4 py-4">
                  <div>
                    <FieldLabel>Symbol</FieldLabel>
                    <button
                      type="button"
                      onClick={() => setShowSymbolModal(true)}
                      className={pickerButtonClassName}
                    >
                      <div className="min-w-0">
                        <div className="font-mono text-sm font-semibold text-foreground">{symbol}</div>
                        <div className="mt-1 text-xs text-muted-foreground">Exchange market</div>
                      </div>
                      <Search size={14} className="text-muted-foreground transition group-hover:text-foreground" />
                    </button>
                  </div>

                  <div>
                    <FieldLabel>Timeframe</FieldLabel>
                    <div className="flex flex-wrap gap-2">
                      {timeframeOptions.map((option) => {
                        const selected = timeframe === option
                        return (
                          <button
                            key={option}
                            type="button"
                            onClick={() => setTimeframe(option)}
                            className={cn(
                              'inline-flex items-center rounded-[12px] border px-3 py-1.5 text-xs font-medium transition',
                              selected
                                ? 'border-[hsl(var(--primary)/0.22)] bg-[hsl(var(--surface-soft)/0.9)] text-[hsl(var(--primary)/0.92)]'
                                : 'border-border/80 bg-[hsl(var(--surface-soft)/0.42)] text-foreground/88 hover:border-primary/16 hover:text-foreground',
                            )}
                          >
                            {option}
                          </button>
                        )
                      })}
                    </div>
                  </div>

                  <div>
                    <FieldLabel>Warmup bars</FieldLabel>
                    <NumericInput
                      value={historyLimit}
                      onChange={(value) => setHistoryLimit(Math.max(100, Math.trunc(value)))}
                      min={100}
                      step={50}
                      fallbackValue={DEFAULT_HISTORY_LIMIT}
                      size="md"
                      stepperVisibility="always"
                      align="right"
                      className="w-full"
                    />
                    <div className="mt-2 text-xs text-muted-foreground">
                      Realtime ticks with {formatCount(historyLimit)} preload bars before the first decision.
                    </div>
                  </div>
                </PanelContent>
              </Panel>

              <Panel>
                <PanelHeader className="px-4 py-3">
                  <PanelTitle className="text-sm">Ready to create</PanelTitle>
                </PanelHeader>
                <PanelContent className="space-y-3 px-4 py-4">
                  <SummaryRow label="Strategy" value={selectedStrategy?.name ?? 'Not selected'} />
                  <SummaryRow label="Market" value={`${symbol} / ${formatTimeframeLabel(timeframe)}`} />
                  <SummaryRow label="Warmup" value={`${formatCount(historyLimit)} bars`} />
                  <SummaryRow label="Inputs" value={formatCount(inputSchema.length)} />

                  {error ? (
                    <div
                      className="rounded-[14px] border border-[hsl(var(--tv-red)/0.3)] bg-[hsl(var(--tv-red)/0.1)] px-3 py-3 text-xs text-[hsl(var(--tv-red))]"
                      role="alert"
                    >
                      {error}
                    </div>
                  ) : null}

                  <div className="flex flex-wrap gap-2 pt-1">
                    <SummaryChip label="Mode" value="Realtime" />
                    <SummaryChip label="Feed" value="Tick-driven" />
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-2">
                    <Button
                      variant="secondary"
                      size="md"
                      onClick={onCancel}
                      disabled={isCreating}
                      className="min-w-[108px] whitespace-nowrap"
                    >
                      Cancel
                    </Button>
                    <Button
                      onClick={handleCreate}
                      disabled={isCreating || !strategyId || isLoadingSetup || isLoadingInputs}
                      variant="primary"
                      size="md"
                      className="min-w-[144px] whitespace-nowrap"
                    >
                      {isCreating ? 'Creating...' : 'Create Bot'}
                    </Button>
                  </div>
                </PanelContent>
              </Panel>
            </div>
          </div>
        </div>
      </div>

      <StrategySearchModal
        open={showStrategyModal}
        strategies={strategies}
        activeStrategyId={strategyId}
        onSelect={(nextStrategyId) => {
          setStrategyId(nextStrategyId)
          setShowStrategyModal(false)
        }}
        onClose={() => setShowStrategyModal(false)}
        title="Strategy source"
      />

      <SymbolSearchModal
        open={showSymbolModal}
        symbols={symbols}
        activeSymbol={symbol}
        onSelect={(nextSymbol) => {
          setSymbol(nextSymbol)
          setShowSymbolModal(false)
        }}
        onClose={() => setShowSymbolModal(false)}
        title="Select Symbol"
      />
    </>
  )
}

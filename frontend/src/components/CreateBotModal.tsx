import { Loader2, Search, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { InputSchemaItem, StrategyResponse } from '../lib/api'
import {
  colorValueToHex,
  getInputSelectOptions,
  hexToColorValue,
  localInputValueToTimestamp,
  resolveInputParamType,
  resolveTypedInputOptionValue,
  timestampToLocalInputValue,
} from '../lib/pineInputs'
import Button from './ui/Button'
import Checkbox from './ui/Checkbox'
import ColorInput from './ui/ColorInput'
import IconButton from './ui/IconButton'
import Input from './ui/Input'
import Modal from './ui/Modal'
import Select from './ui/Select'
import Textarea from './ui/Textarea'
import { Panel, PanelContent, PanelHeader, PanelTitle } from './ui/Panel'
import { NumericInput } from './settings/SettingsControls'
import SymbolSearchModal from './SymbolSearchModal'

type CreateBotModalProps = {
  open: boolean
  onClose: () => void
  onCreate: () => void
  isCreating: boolean
  isLoadingInputs: boolean
  error: string | null
  strategies: StrategyResponse[]
  strategyId: string | null
  setStrategyId: (value: string | null) => void
  symbols: string[]
  symbol: string
  setSymbol: (value: string) => void
  timeframe: string
  setTimeframe: (value: string) => void
  pollInterval: number
  setPollInterval: (value: number) => void
  historyLimit: number
  setHistoryLimit: (value: number) => void
  inputSchema: InputSchemaItem[]
  inputValues: Record<string, unknown>
  updateInputValue: (id: string, value: unknown) => void
  availableInputTimeframes: string[]
}

export default function CreateBotModal({
  open,
  onClose,
  onCreate,
  isCreating,
  isLoadingInputs,
  error,
  strategies,
  strategyId,
  setStrategyId,
  symbols,
  symbol,
  setSymbol,
  timeframe,
  setTimeframe,
  pollInterval,
  setPollInterval,
  historyLimit,
  setHistoryLimit,
  inputSchema,
  inputValues,
  updateInputValue,
  availableInputTimeframes,
}: CreateBotModalProps) {
  const [showSymbolModal, setShowSymbolModal] = useState(false)
  const selectedStrategy = useMemo(
    () => strategies.find((strategy) => strategy.id === strategyId) ?? null,
    [strategies, strategyId]
  )
  const timeframeOptions = useMemo(
    () =>
      availableInputTimeframes.length > 0
        ? availableInputTimeframes
        : ['1m', '3m', '5m', '15m', '30m', '1h', '2h', '4h', '6h', '8h', '12h', '1d', '3d', '1w', '1M'],
    [availableInputTimeframes]
  )

  return (
    <>
      <Modal
        open={open}
        onClose={() => {
          if (isCreating) return
          onClose()
        }}
        ariaLabel="Create bot"
        panelClassName="w-[920px] max-w-[95vw] overflow-hidden p-0"
      >
        <div className="flex max-h-[90vh] flex-col">
        <div className="flex items-center justify-between border-b border-border/70 px-5 py-4">
          <div className="text-base font-semibold text-foreground">Create Bot</div>
          <IconButton
            icon={<X size={16} />}
            onClick={onClose}
            disabled={isCreating}
            title="Close"
            className="h-9 w-9 rounded-xl"
          />
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">
          <div className="space-y-4">
            <Panel>
              <PanelHeader>
                <PanelTitle>Strategy</PanelTitle>
              </PanelHeader>
              <PanelContent>
                <Select
                  value={strategyId ?? ''}
                  onChange={(event) => setStrategyId(event.target.value || null)}
                  className="w-full px-2 py-1 text-sm"
                >
                  {strategies.length === 0 ? (
                    <option value="" disabled>
                      No strategies available
                    </option>
                  ) : (
                    strategies.map((strategy) => (
                      <option key={strategy.id} value={strategy.id}>
                        {strategy.name}
                      </option>
                    ))
                  )}
                </Select>
              </PanelContent>
            </Panel>

            <div className="grid gap-4 lg:grid-cols-2">
              <Panel>
                <PanelHeader>
                  <PanelTitle>Market</PanelTitle>
                </PanelHeader>
                <PanelContent className="space-y-3">
                  <div>
                    <label className="text-xs text-muted-foreground">Symbol</label>
                    <button
                      type="button"
                      onClick={() => setShowSymbolModal(true)}
                      className="mt-1 flex h-11 w-full items-center justify-between rounded-xl border border-border/80 bg-[hsl(var(--surface-soft)/0.72)] px-3.5 text-sm text-foreground transition hover:border-primary/25 hover:bg-[hsl(var(--surface-soft)/0.92)]"
                    >
                      <span className="font-mono">{symbol}</span>
                      <Search size={14} className="text-muted-foreground" />
                    </button>
                  </div>
                  <div>
                    <label className="text-xs text-muted-foreground">Timeframe</label>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {timeframeOptions.map((option) => {
                        const selected = timeframe === option
                        return (
                          <button
                            key={option}
                            type="button"
                            onClick={() => setTimeframe(option)}
                            className={`inline-flex items-center rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                              selected
                                ? 'border-[hsl(var(--primary))] bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))]'
                                : 'border-[hsl(var(--border))] bg-[hsl(var(--accent))] text-[hsl(var(--foreground))] hover:border-primary/30 hover:text-foreground'
                            }`}
                          >
                            {option}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                </PanelContent>
              </Panel>

              <Panel>
                <PanelHeader>
                  <PanelTitle>Runtime</PanelTitle>
                </PanelHeader>
                <PanelContent className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs text-muted-foreground">Poll (ms)</label>
                    <NumericInput
                      value={pollInterval}
                      onChange={(value) => setPollInterval(Math.trunc(value))}
                      min={1000}
                      step={500}
                      fallbackValue={5000}
                      stepperVisibility="always"
                      align="right"
                      className="mt-1 w-full"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-muted-foreground">History</label>
                    <NumericInput
                      value={historyLimit}
                      onChange={(value) => setHistoryLimit(Math.trunc(value))}
                      min={100}
                      step={50}
                      fallbackValue={500}
                      stepperVisibility="always"
                      align="right"
                      className="mt-1 w-full"
                    />
                  </div>
                </PanelContent>
              </Panel>
            </div>

            <Panel>
              <PanelHeader>
                <PanelTitle>Strategy Inputs</PanelTitle>
                {isLoadingInputs ? (
                  <div className="inline-flex items-center gap-2 text-xs text-muted-foreground">
                    <Loader2 size={14} className="animate-spin" />
                    Loading
                  </div>
                ) : null}
              </PanelHeader>
              <PanelContent>
                {inputSchema.length === 0 ? (
                  <div className="text-sm text-muted-foreground">No editable inputs.</div>
                ) : (
                  <div className="grid grid-cols-[minmax(0,1fr)_minmax(150px,190px)] items-center gap-x-4 gap-y-2 [grid-auto-rows:minmax(40px,auto)]">
                    {inputSchema.map((input) => {
                      const value = inputValues[input.id] ?? input.default_value
                      const label = input.title || input.id
                      const inputType = resolveInputParamType(input)
                      const selectOptions = getInputSelectOptions(inputType, input.options)
                      const timeframeOptions =
                        inputType === 'timeframe'
                          ? selectOptions.length > 0
                            ? selectOptions
                            : availableInputTimeframes
                          : selectOptions
                      const symbolOptions = input.options ?? []
                      const symbolListId = `bot-input-symbol-${input.id}`

                      if (inputType === 'bool' || inputType === 'boolean') {
                        return (
                          <div key={input.id} className="contents">
                            <div className="flex min-h-[40px] items-center text-sm leading-5 text-foreground">{label}</div>
                            <div className="flex min-h-[40px] items-center justify-end">
                              <Checkbox
                                checked={Boolean(value)}
                                onChange={(checked) => updateInputValue(input.id, checked)}
                                aria-label={label}
                              />
                            </div>
                          </div>
                        )
                      }

                      if (inputType === 'timeframe' && timeframeOptions.length > 0) {
                        return (
                          <div key={input.id} className="contents">
                            <div className="flex min-h-[40px] items-center text-sm leading-5 text-foreground">{label}</div>
                            <Select
                              value={String(value)}
                              onChange={(event) =>
                                updateInputValue(
                                  input.id,
                                  resolveTypedInputOptionValue(timeframeOptions, event.target.value)
                                )
                              }
                              className="w-full px-2 py-1 text-sm"
                            >
                              {timeframeOptions.map((option) => (
                                <option key={String(option)} value={String(option)}>
                                  {String(option)}
                                </option>
                              ))}
                            </Select>
                          </div>
                        )
                      }

                      if (selectOptions.length > 0) {
                        return (
                          <div key={input.id} className="contents">
                            <div className="flex min-h-[40px] items-center text-sm leading-5 text-foreground">{label}</div>
                            <Select
                              value={String(value)}
                              onChange={(event) =>
                                updateInputValue(
                                  input.id,
                                  resolveTypedInputOptionValue(selectOptions, event.target.value)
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
                          </div>
                        )
                      }

                      if (inputType === 'symbol') {
                        if (symbolOptions.length > 0) {
                          return (
                            <div key={input.id} className="contents">
                              <div className="flex min-h-[40px] items-center text-sm leading-5 text-foreground">{label}</div>
                              <Select
                                value={String(value)}
                                onChange={(event) =>
                                  updateInputValue(
                                    input.id,
                                    resolveTypedInputOptionValue(symbolOptions, event.target.value)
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
                            </div>
                          )
                        }

                        return (
                          <div key={input.id} className="contents">
                            <div className="flex min-h-[40px] items-center text-sm leading-5 text-foreground">{label}</div>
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
                          </div>
                        )
                      }

                      if (inputType === 'color') {
                        return (
                          <div key={input.id} className="contents">
                            <div className="flex min-h-[40px] items-center text-sm leading-5 text-foreground">{label}</div>
                            <ColorInput
                              value={colorValueToHex(value)}
                              onChange={(nextColor) =>
                                updateInputValue(input.id, hexToColorValue(nextColor))
                              }
                              className="h-9"
                              ariaLabel={label}
                            />
                          </div>
                        )
                      }

                      if (inputType === 'time') {
                        return (
                          <div key={input.id} className="contents">
                            <div className="flex min-h-[40px] items-center text-sm leading-5 text-foreground">{label}</div>
                            <Input
                              type="datetime-local"
                              value={timestampToLocalInputValue(value)}
                              onChange={(event) =>
                                updateInputValue(
                                  input.id,
                                  localInputValueToTimestamp(event.target.value, value)
                                )
                              }
                              size="sm"
                            />
                          </div>
                        )
                      }

                      if (inputType === 'session') {
                        return (
                          <div key={input.id} className="contents">
                            <div className="flex min-h-[40px] items-center text-sm leading-5 text-foreground">{label}</div>
                            <Input
                              type="text"
                              value={String(value ?? '')}
                              onChange={(event) => updateInputValue(input.id, event.target.value)}
                              placeholder="0930-1600"
                              size="sm"
                              className="font-mono"
                            />
                          </div>
                        )
                      }

                      if (inputType === 'text_area') {
                        return (
                          <div key={input.id} className="contents">
                            <div className="flex min-h-[40px] items-center text-sm leading-5 text-foreground">{label}</div>
                            <Textarea
                              value={String(value ?? '')}
                              onChange={(event) => updateInputValue(input.id, event.target.value)}
                              className="min-h-[96px]"
                            />
                          </div>
                        )
                      }

                      const numericValue = typeof value === 'number' ? value : Number(value)
                      const isNumeric = Number.isFinite(numericValue)

                      return (
                        <div key={input.id} className="contents">
                          <div className="flex min-h-[40px] items-center text-sm leading-5 text-foreground">{label}</div>
                          {isNumeric || inputType === 'price' ? (
                            <NumericInput
                              value={isNumeric ? numericValue : Number(input.default_value ?? 0)}
                              min={input.min}
                              max={input.max}
                              step={input.step ?? (inputType === 'price' ? 0.1 : 1)}
                              fallbackValue={
                                typeof input.default_value === 'number' ? input.default_value : 0
                              }
                              stepperVisibility="always"
                              align="right"
                              onChange={(nextValue) => updateInputValue(input.id, nextValue)}
                              className="w-full"
                            />
                          ) : (
                            <Input
                              type="text"
                              value={String(value ?? '')}
                              onChange={(event) => updateInputValue(input.id, event.target.value)}
                              size="sm"
                            />
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}
              </PanelContent>
            </Panel>
          </div>
        </div>

        <div className="border-t border-border/70 bg-[hsl(var(--panel-bg)/0.98)] px-5 py-4">
          {error ? (
            <div
              className="mb-3 rounded border border-[hsl(var(--tv-red)/0.3)] bg-[hsl(var(--tv-red)/0.1)] px-3 py-2 text-xs text-[hsl(var(--tv-red))]"
              role="alert"
            >
              {error}
            </div>
          ) : null}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-muted-foreground">
              {selectedStrategy ? `${selectedStrategy.name} · ${symbol} · ${timeframe}` : 'Select a strategy to continue'}
            </div>
            <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="md"
              onClick={onClose}
              disabled={isCreating}
              className="min-w-[104px] whitespace-nowrap"
            >
              Cancel
            </Button>
            <Button
              onClick={onCreate}
              disabled={isCreating || !strategyId}
              variant="primary"
              size="md"
              className="min-w-[144px] whitespace-nowrap"
            >
              {isCreating ? 'Creating...' : 'Create Bot'}
            </Button>
            </div>
          </div>
        </div>
        </div>
      </Modal>
      <SymbolSearchModal
        open={open && showSymbolModal}
        symbols={symbols}
        activeSymbol={symbol}
        title="Select Symbol"
        onSelect={(nextSymbol) => {
          setSymbol(nextSymbol)
          setShowSymbolModal(false)
        }}
        onClose={() => setShowSymbolModal(false)}
      />
    </>
  )
}

import { Loader2, X } from 'lucide-react'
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
import IconButton from './ui/IconButton'
import Input from './ui/Input'
import Modal from './ui/Modal'
import Select from './ui/Select'
import { Panel, PanelContent, PanelHeader, PanelTitle } from './ui/Panel'
import { NumericInput } from './settings/SettingsControls'
import TimeframeSelector from './TimeframeSelector'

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
  return (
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
                    <Select
                      value={symbol}
                      onChange={(event) => setSymbol(event.target.value)}
                      className="mt-1 w-full px-2 py-1 text-sm"
                    >
                      {symbols.length === 0 ? (
                        <option value="" disabled>
                          No symbols available
                        </option>
                      ) : (
                        symbols.map((item) => (
                          <option key={item} value={item}>
                            {item}
                          </option>
                        ))
                      )}
                    </Select>
                  </div>
                  <div>
                    <label className="text-xs text-muted-foreground">Timeframe</label>
                    <div className="mt-1">
                      <TimeframeSelector value={timeframe} onChange={setTimeframe} />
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
                  <div className="grid grid-cols-[minmax(0,1fr)_minmax(150px,190px)] items-start gap-x-4 gap-y-3">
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
                            <div className="text-sm leading-5 text-foreground">{label}</div>
                            <div className="flex justify-end">
                              <input
                                type="checkbox"
                                checked={Boolean(value)}
                                onChange={(event) => updateInputValue(input.id, event.target.checked)}
                              />
                            </div>
                          </div>
                        )
                      }

                      if (inputType === 'timeframe' && timeframeOptions.length > 0) {
                        return (
                          <div key={input.id} className="contents">
                            <div className="text-sm leading-5 text-foreground">{label}</div>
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
                            <div className="text-sm leading-5 text-foreground">{label}</div>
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
                              <div className="text-sm leading-5 text-foreground">{label}</div>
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
                            <div className="text-sm leading-5 text-foreground">{label}</div>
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
                            <div className="text-sm leading-5 text-foreground">{label}</div>
                            <input
                              type="color"
                              value={colorValueToHex(value)}
                              onChange={(event) =>
                                updateInputValue(input.id, hexToColorValue(event.target.value))
                              }
                              className="h-9 w-full rounded-xl border border-border/85 bg-[hsl(var(--surface-soft)/0.68)] px-2"
                            />
                          </div>
                        )
                      }

                      if (inputType === 'time') {
                        return (
                          <div key={input.id} className="contents">
                            <div className="text-sm leading-5 text-foreground">{label}</div>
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
                            <div className="text-sm leading-5 text-foreground">{label}</div>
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
                            <div className="text-sm leading-5 text-foreground">{label}</div>
                            <textarea
                              value={String(value ?? '')}
                              onChange={(event) => updateInputValue(input.id, event.target.value)}
                              className="min-h-[96px] w-full rounded-xl border border-border/85 bg-[hsl(var(--surface-soft)/0.68)] px-3 py-2 text-sm text-foreground outline-none transition-colors focus-visible:border-primary/40 focus-visible:ring-2 focus-visible:ring-primary/60 focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                            />
                          </div>
                        )
                      }

                      const numericValue = typeof value === 'number' ? value : Number(value)
                      const isNumeric = Number.isFinite(numericValue)

                      return (
                        <div key={input.id} className="contents">
                          <div className="text-sm leading-5 text-foreground">{label}</div>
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

        <div className="border-t border-border/70 px-5 py-4">
          {error ? (
            <div
              className="mb-3 rounded border border-[hsl(var(--tv-red)/0.3)] bg-[hsl(var(--tv-red)/0.1)] px-3 py-2 text-xs text-[hsl(var(--tv-red))]"
              role="alert"
            >
              {error}
            </div>
          ) : null}
          <div className="flex items-center justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={onClose} disabled={isCreating}>
              Cancel
            </Button>
            <Button
              onClick={onCreate}
              disabled={isCreating || !strategyId}
              variant="primary"
              size="md"
            >
              {isCreating ? 'Creating...' : 'Create Bot'}
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  )
}

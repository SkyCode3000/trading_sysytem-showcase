import { useEffect, useMemo, useRef, useState } from 'react'
import { runBacktest } from '../../lib/backtestRunner'
import {
  loadSymbols,
  loadTimeframes,
  peekCachedSymbols,
  peekCachedTimeframes,
} from '../../lib/marketMetadata'
import { useAppStore } from '../../store/appStore'
import { shallow } from 'zustand/shallow'
import type { InputSchema } from '../../lib/api'
import { NumericInput } from './SettingsControls'
import ColorInput from '../ui/ColorInput'
import Input from '../ui/Input'
import Select from '../ui/Select'
import Textarea from '../ui/Textarea'
import {
  colorValueToHex,
  getInputSelectOptions,
  hexToColorValue,
  localInputValueToTimestamp,
  resolveInputParamType,
  resolveTypedInputOptionValue,
  timestampToLocalInputValue,
} from '../../lib/pineInputs'

type InputRow = {
  inlineId: string | null
  items: InputSchema[]
}

type InputSection = {
  key: string
  label: string | null
  rows: InputRow[]
}

const buildInputSections = (inputs: InputSchema[]): InputSection[] => {
  const sections: InputSection[] = []

  inputs.forEach((input) => {
    const groupLabel = input.group?.trim() || null
    const key = groupLabel || '__default__'
    let section = sections[sections.length - 1]
    if (!section || section.key !== key) {
      section = { key, label: groupLabel, rows: [] }
      sections.push(section)
    }

    const inlineId = input.inline?.trim() || null
    const lastRow = section.rows[section.rows.length - 1]
    if (inlineId && lastRow?.inlineId === inlineId) {
      lastRow.items.push(input)
      return
    }

    section.rows.push({ inlineId, items: [input] })
  })

  return sections
}

export default function InputsTab() {
  const {
    inputsSchema,
    inputValues,
    setInputValue,
    lastCompileKey,
    autoRecalculateInputs,
  } = useAppStore(
    (state) => ({
      inputsSchema: state.inputsSchema,
      inputValues: state.inputValues,
      setInputValue: state.setInputValue,
      lastCompileKey: state.lastCompileKey,
      autoRecalculateInputs: state.autoRecalculateInputs,
    }),
    shallow
  )

  const inputs: InputSchema[] = useMemo(() => inputsSchema || [], [inputsSchema])
  const fallbackSchemaRef = useRef<InputSchema[]>(inputs)
  const lastCompileKeyRef = useRef<string | null>(lastCompileKey)
  const [autoRunRevision, setAutoRunRevision] = useState(0)
  const [availableSymbols, setAvailableSymbols] = useState<string[]>(
    () => peekCachedSymbols() ?? []
  )
  const [availableTimeframes, setAvailableTimeframes] = useState<string[]>(
    () => peekCachedTimeframes() ?? []
  )

  useEffect(() => {
    if (inputs.length > 0) {
      fallbackSchemaRef.current = inputs
    } else if (lastCompileKeyRef.current !== lastCompileKey) {
      fallbackSchemaRef.current = []
    }
    lastCompileKeyRef.current = lastCompileKey
  }, [inputs, lastCompileKey])

  const formatBooleanValue = (raw: unknown) =>
    raw === true || raw === 'true' || raw === 1 || raw === '1'

  const updateInputValue = (inputId: string, value: unknown) => {
    setInputValue(inputId, value)
    setAutoRunRevision((current) => current + 1)
  }

  useEffect(() => {
    if (!autoRecalculateInputs || autoRunRevision === 0) return
    const timer = window.setTimeout(() => {
      void runBacktest({ historyScope: 'loaded' })
    }, 350)
    return () => window.clearTimeout(timer)
  }, [autoRecalculateInputs, autoRunRevision])

  const renderBooleanControl = (input: InputSchema, value: unknown, disabled: boolean) => {
    const isTrue = formatBooleanValue(value)
    const isFalse = !isTrue
    const toggleButtonBase =
      'h-8 min-w-[84px] rounded-[8px] border px-3 text-[12px] font-medium transition-colors'
    return (
        <div className={`inline-flex items-center gap-1 ${disabled ? 'pointer-events-none opacity-60' : ''}`}>
          <button
            type="button"
            onClick={() => updateInputValue(input.id, true)}
            className={`${toggleButtonBase} ${
              isTrue
                ? 'border-[hsl(var(--primary))] bg-[hsl(var(--primary)/0.16)] text-[hsl(var(--primary))]'
                : 'border-[hsl(var(--border))] bg-[hsl(var(--accent))] text-[hsl(var(--muted-foreground))] hover:bg-[hsl(var(--surface-soft))]'
            }`}
            title={`Set ${input.title || input.id} to true`}
          >
            True
          </button>
          <button
            type="button"
            onClick={() => updateInputValue(input.id, false)}
            className={`${toggleButtonBase} ${
              isFalse
                ? 'border-[hsl(var(--primary))] bg-[hsl(var(--primary)/0.16)] text-[hsl(var(--primary))]'
                : 'border-[hsl(var(--border))] bg-[hsl(var(--accent))] text-[hsl(var(--muted-foreground))] hover:bg-[hsl(var(--surface-soft))]'
            }`}
            title={`Set ${input.title || input.id} to false`}
          >
            False
          </button>
        </div>
    )
  }

  const visibleInputs = inputs.length > 0 ? inputs : fallbackSchemaRef.current
  const visibleInputKindsKey = useMemo(
    () =>
      visibleInputs
        .map((input) => `${input.id}:${resolveInputParamType(input)}`)
        .join('|'),
    [visibleInputs]
  )

  useEffect(() => {
    const needsSymbols = visibleInputs.some((input) => resolveInputParamType(input) === 'symbol')
    const needsTimeframes = visibleInputs.some(
      (input) => resolveInputParamType(input) === 'timeframe'
    )

    if (!needsSymbols && !needsTimeframes) return

    let canceled = false

    void Promise.all([
      needsSymbols ? loadSymbols().catch(() => []) : Promise.resolve<string[]>([]),
      needsTimeframes ? loadTimeframes().catch(() => []) : Promise.resolve<string[]>([]),
    ]).then(([symbols, timeframes]) => {
      if (canceled) return
      if (symbols.length > 0) setAvailableSymbols(symbols)
      if (timeframes.length > 0) setAvailableTimeframes(timeframes)
    })

    return () => {
      canceled = true
    }
  }, [visibleInputKindsKey, visibleInputs])

  if (visibleInputs.length === 0) {
    return (
      <div className="p-4 text-[hsl(var(--muted-foreground))] text-[13px]">
        No inputs defined in this script.
      </div>
    )
  }

  const getValue = (input: InputSchema) => {
    if (inputValues[input.id] !== undefined) {
      return inputValues[input.id]
    }
    return input.default
  }

  const labelClass = "text-[13px] text-[hsl(var(--foreground))]"
  const mutedClass = "text-[13px] text-[hsl(var(--muted-foreground))]"

  const renderInputControl = (input: InputSchema) => {
    const value = getValue(input)
    const inputType = resolveInputParamType(input)
    const disabled = input.active === false
    const selectOptions = getInputSelectOptions(inputType, input.options)
    const timeframeOptions =
      inputType === 'timeframe'
        ? selectOptions.length > 0
          ? selectOptions
          : availableTimeframes
        : selectOptions
    const symbolOptions = input.options ?? []
    const symbolListId = `symbol-input-${input.id}`

    switch (inputType) {
      case 'bool':
        return renderBooleanControl(input, value, disabled)

      case 'int':
      case 'float':
      case 'price':
        return (
          <NumericInput
            value={value as number}
            min={input.min}
            max={input.max}
            step={input.step || (inputType === 'float' || inputType === 'price' ? 0.1 : 1)}
            fallbackValue={input.default as number}
            showStepper
            stepperVisibility="always"
            size="sm"
            disabled={disabled}
            onChange={(num) =>
              updateInputValue(input.id, inputType === 'int' ? Math.trunc(num) : num)
            }
            className="w-full"
          />
        )

      case 'source':
      case 'enum':
        if (selectOptions.length > 0) {
          return (
            <Select
              aria-label={input.title || input.id}
              value={String(value)}
              onChange={(e) =>
                updateInputValue(
                  input.id,
                  resolveTypedInputOptionValue(selectOptions, e.target.value)
                )
              }
              className="min-w-[120px] h-8 rounded-[6px] px-2.5 py-0 text-[13px] focus-visible:ring-0"
              disabled={disabled}
            >
              {selectOptions.map((opt) => (
                <option key={String(opt)} value={String(opt)}>{String(opt)}</option>
              ))}
            </Select>
          )
        }
        return (
          <Input
            type="text"
            value={String(value ?? '')}
            onChange={(e) => updateInputValue(input.id, e.target.value)}
            size="sm"
            className="w-full"
            disabled={disabled}
          />
        )

      case 'timeframe':
        if (timeframeOptions.length > 0) {
          return (
            <Select
              aria-label={input.title || input.id}
              value={String(value)}
              onChange={(e) =>
                updateInputValue(
                  input.id,
                  resolveTypedInputOptionValue(timeframeOptions, e.target.value)
                )
              }
              className="min-w-[120px] h-8 rounded-[6px] px-2.5 py-0 text-[13px] focus-visible:ring-0"
              disabled={disabled}
            >
              {timeframeOptions.map((opt) => (
                <option key={String(opt)} value={String(opt)}>
                  {String(opt)}
                </option>
              ))}
            </Select>
          )
        }
        return (
          <Input
            type="text"
            value={String(value ?? '')}
            onChange={(e) => updateInputValue(input.id, e.target.value)}
            size="sm"
            className="w-full font-mono"
            disabled={disabled}
          />
        )

      case 'symbol':
        if (symbolOptions.length > 0) {
          return (
            <Select
              aria-label={input.title || input.id}
              value={String(value)}
              onChange={(e) =>
                updateInputValue(
                  input.id,
                  resolveTypedInputOptionValue(symbolOptions, e.target.value)
                )
              }
              className="min-w-[120px] h-8 rounded-[6px] px-2.5 py-0 text-[13px] focus-visible:ring-0"
              disabled={disabled}
            >
              {symbolOptions.map((opt) => (
                <option key={String(opt)} value={String(opt)}>
                  {String(opt)}
                </option>
              ))}
            </Select>
          )
        }
        return (
          <>
            <Input
              type="text"
              list={availableSymbols.length > 0 ? symbolListId : undefined}
              value={String(value ?? '')}
              onChange={(e) => updateInputValue(input.id, e.target.value)}
              size="sm"
              className="w-full font-mono"
              disabled={disabled}
            />
            {availableSymbols.length > 0 ? (
              <datalist id={symbolListId}>
                {availableSymbols.map((symbol) => (
                  <option key={symbol} value={symbol} />
                ))}
              </datalist>
            ) : null}
          </>
        )

      case 'text_area':
        return (
          <Textarea
            value={String(value ?? '')}
            onChange={(e) => updateInputValue(input.id, e.target.value)}
            className="min-h-[88px] resize-y"
            disabled={disabled}
          />
        )

      case 'string':
        if (selectOptions.length > 0) {
          return (
            <Select
              aria-label={input.title || input.id}
              value={String(value)}
              onChange={(e) =>
                updateInputValue(
                  input.id,
                  resolveTypedInputOptionValue(selectOptions, e.target.value)
                )
              }
              className="min-w-[120px] h-8 rounded-[6px] px-2.5 py-0 text-[13px] focus-visible:ring-0"
              disabled={disabled}
            >
              {selectOptions.map((opt) => (
                <option key={String(opt)} value={String(opt)}>
                  {String(opt)}
                </option>
              ))}
            </Select>
          )
        }
        if (inputType === 'string' && typeof value === 'string' && value.includes('\n')) {
          return (
            <Textarea
              value={String(value ?? '')}
              onChange={(e) => updateInputValue(input.id, e.target.value)}
              className="min-h-[88px] resize-y"
              disabled={disabled}
            />
          )
        }
        return (
          <Input
            type="text"
            value={String(value ?? '')}
            onChange={(e) => updateInputValue(input.id, e.target.value)}
            size="sm"
            className="w-full"
            disabled={disabled}
          />
        )

      case 'session':
        return (
          <Input
            type="text"
            value={String(value ?? '')}
            onChange={(e) => updateInputValue(input.id, e.target.value)}
            size="sm"
            className="w-full font-mono"
            placeholder="0930-1600"
            disabled={disabled}
          />
        )

      case 'time':
        return (
          <Input
            type="datetime-local"
            value={timestampToLocalInputValue(value)}
            onChange={(e) =>
              updateInputValue(input.id, localInputValueToTimestamp(e.target.value, value))
            }
            size="sm"
            className="w-full"
            disabled={disabled}
          />
        )

      case 'color':
        return (
          <ColorInput
            value={colorValueToHex(value)}
            onChange={(nextColor) => updateInputValue(input.id, hexToColorValue(nextColor))}
            className="h-8 w-full rounded-[6px] px-2.5"
            swatchClassName="h-4 w-4 rounded-[4px]"
            ariaLabel={input.title || input.id}
            disabled={disabled}
          />
        )

      default:
        return <span className={mutedClass}>{String(value)}</span>
    }
  }

  const renderInputField = (input: InputSchema, inline = false) => {
    const helperText =
      input.active === false ? 'Controlled by another setting.' : input.tooltip || null

    return (
      <div
        key={input.id}
        className={inline ? 'min-w-[180px] flex-1' : 'py-2'}
      >
        <div className={inline ? 'space-y-1.5' : 'flex items-start gap-4'}>
          <div className={inline ? undefined : 'w-[136px] pt-1'}>
            <div className={labelClass}>{input.title || input.id}</div>
            {helperText && (
              <div className="mt-1 text-[11px] leading-4 text-[hsl(var(--muted-foreground))]">
                {helperText}
              </div>
            )}
          </div>
          <div className={inline ? 'w-full' : 'min-w-[140px] flex-1'} title={input.tooltip || undefined}>
            {renderInputControl(input)}
          </div>
        </div>
      </div>
    )
  }

  const sections = buildInputSections(visibleInputs)

  return (
    <div className="px-4 pt-3">
      {sections.map((section) => (
        <div key={section.key} className="pb-4 last:pb-0">
          {section.label && (
            <div className="mb-2 border-b border-[hsl(var(--border))] pb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-[hsl(var(--muted-foreground))]">
              {section.label}
            </div>
          )}
          {section.rows.map((row, index) => (
            <div
              key={`${section.key}:${row.inlineId || index}`}
              className={row.inlineId ? 'flex flex-wrap gap-4 py-2' : undefined}
            >
              {row.items.map((input) => renderInputField(input, Boolean(row.inlineId)))}
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}

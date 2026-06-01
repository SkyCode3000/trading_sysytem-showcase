import { useEffect, useMemo, useRef, useState } from 'react'
import { runBacktest } from '../../lib/backtestRunner'
import { cn } from '../../lib/cn'
import { useI18n } from '../../i18n'
import {
  loadSymbols,
  loadTimeframes,
  peekCachedSymbols,
  peekCachedTimeframes,
} from '../../lib/marketMetadata'
import { useAppStore } from '../../store/appStore'
import { shallow } from 'zustand/shallow'
import type { InputSchema } from '../../lib/api'
import {
  inferInputTitlesFromCode,
  resolveInputLabel,
  resolveInputParamType,
} from '../../lib/pineInputs'
import InputControl from './InputControl'
import { buildInputSections } from './inputsTabModel'

export default function InputsTab() {
  const { t } = useI18n()
  const {
    inputsSchema,
    code,
    inputValues,
    setInputValue,
    lastCompileKey,
    autoRecalculateInputs,
  } = useAppStore(
    (state) => ({
      inputsSchema: state.inputsSchema,
      code: state.code,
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

  const visibleInputs = inputs.length > 0 ? inputs : fallbackSchemaRef.current
  const visibleInputKindsKey = useMemo(
    () =>
      visibleInputs
        .map((input) => `${input.id}:${resolveInputParamType(input)}`)
        .join('|'),
    [visibleInputs]
  )
  const inferredInputTitles = useMemo(() => inferInputTitlesFromCode(code), [code])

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
        {t('settings.inputs.noInputs')}
      </div>
    )
  }

  const getValue = (input: InputSchema) => {
    if (inputValues[input.id] !== undefined) {
      return inputValues[input.id]
    }
    return input.default
  }

  const labelClass = 'truncate text-[13px] text-[hsl(var(--foreground))]'

  const renderInputField = (input: InputSchema) => {
    const helperText =
      input.active === false ? t('settings.inputs.controlledByAnother') : input.tooltip || null
    const inputType = resolveInputParamType(input)
    const label = resolveInputLabel(input, inferredInputTitles.get(input.id))
    const spanFull = inputType === 'text_area'

    return (
      <div
        key={input.id}
        className={cn('min-w-0 space-y-1.5 py-1', spanFull && 'min-[360px]:col-span-2')}
      >
        <div>
          <div className={labelClass} title={label}>
            {label}
          </div>
          {helperText && (
            <div className="mt-1 line-clamp-2 text-[11px] leading-4 text-[hsl(var(--muted-foreground))]">
              {helperText}
            </div>
          )}
        </div>
        <div className="w-full" title={input.tooltip || undefined}>
          <InputControl
            input={input}
            value={getValue(input)}
            availableSymbols={availableSymbols}
            availableTimeframes={availableTimeframes}
            onChange={updateInputValue}
          />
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
          <div className="grid grid-cols-1 gap-x-3 gap-y-2 min-[360px]:grid-cols-2">
            {section.rows.flatMap((row) => row.items).map(renderInputField)}
          </div>
        </div>
      ))}
    </div>
  )
}

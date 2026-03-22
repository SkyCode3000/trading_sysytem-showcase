import { useState, useEffect, useMemo, useRef, useCallback, useLayoutEffect } from 'react'
import { createPortal } from 'react-dom'
import { useAppStore } from '../store/appStore'
import { shallow } from 'zustand/shallow'
import {
  api,
  GridResult,
  InputSchemaItem,
  OptimizerRunDetailResponse,
  OptimizerRunRequestSummary,
  OptimizerRunSummary,
  ParamRangeOverride,
} from '../lib/api'
import {
  Activity,
  Calendar,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock3,
  Gauge,
  History,
  Loader2,
  Plus,
  Search,
  Trash2,
  X,
  Zap,
} from 'lucide-react'
import { useAppEventsStore } from '../store/appEventsStore'
import { useBotDraftStore } from '../store/botDraftStore'
import Button from './ui/Button'
import IconButton from './ui/IconButton'
import Input from './ui/Input'
import Select from './ui/Select'
import Modal from './ui/Modal'
import { Panel, PanelContent, PanelHeader, PanelTitle } from './ui/Panel'

const DEFAULT_SYMBOLS = ['BTCUSDT', 'ETHUSDT', 'BNBUSDT', 'SOLUSDT']
const DEFAULT_TIMEFRAMES = ['1m', '5m', '15m', '1h', '4h', '1d']
const SORT_OPTIONS = [
  { value: 'total_return', label: 'Return %' },
  { value: 'sharpe', label: 'Sharpe Ratio' },
  { value: 'profit_factor', label: 'Profit Factor' },
  { value: 'win_rate', label: 'Win Rate' },
  { value: 'min_drawdown', label: 'Min Drawdown' },
]

const BASE_EXEC_MODES = [
  { value: 'cpu' as const, label: 'CPU (Parallel)', description: 'Uses all CPU cores with rayon', disabled: false },
  { value: 'hybrid' as const, label: 'Hybrid (GPU+CPU)', description: 'Not implemented in the optimizer backend yet', disabled: true },
  { value: 'gpu' as const, label: 'Full GPU', description: 'Runs optimizer calculations on CUDA when the strategy is compatible', disabled: false },
]

type GpuModeStatus = {
  disabled: boolean
  summary: string
  details: string[]
}

const buildGpuModeStatus = (reason?: string | null): GpuModeStatus => {
  const rawReason = reason?.trim()
  if (!rawReason) {
    return {
      disabled: true,
      summary: 'CUDA compatibility has not been checked yet',
      details: [
        'The optimizer has not received a compatibility result from the backend yet.',
      ],
    }
  }

  const normalized = rawReason.toLowerCase()
  if (normalized.includes('gpu adapter not available')) {
    return {
      disabled: true,
      summary: 'CUDA is unavailable on the backend host',
      details: [
        'The backend did not detect a usable NVIDIA CUDA device for optimizer execution.',
        'This is an environment issue, not a problem in the strategy code.',
        `Backend reason: ${rawReason}`,
      ],
    }
  }

  if (
    normalized.includes('supports strategy backtests only') ||
    normalized.includes('strategy kernels only') ||
    normalized.includes('requires strategy() metadata')
  ) {
    return {
      disabled: true,
      summary: 'Only Pine strategies can run on CUDA',
      details: [
        'The current script is not recognized as a valid strategy for the CUDA optimizer path.',
        'GPU optimization requires a script with `strategy(...)` metadata and actual strategy execution logic.',
        `Backend reason: ${rawReason}`,
      ],
    }
  }

  if (normalized.includes('strategy is not supported by the universal cuda vm runtime')) {
    return {
      disabled: true,
      summary: 'This strategy uses constructs not supported by the current CUDA runtime',
      details: [
        'The strategy compiles, but the universal CUDA VM cannot build a valid GPU kernel for it.',
        'In practice this usually means the code contains language features or runtime behavior that are still unsupported on the GPU path.',
        'The optimizer will continue to work on CPU, but this strategy cannot currently be calculated on CUDA.',
        `Backend reason: ${rawReason}`,
      ],
    }
  }

  if (normalized.includes('failed to build universal cuda vm kernel')) {
    return {
      disabled: true,
      summary: 'The backend failed to build a CUDA kernel for this strategy',
      details: [
        'The strategy reached the GPU compilation stage, but kernel generation failed.',
        'This usually means an unsupported operation or an internal limitation in the current CUDA backend.',
        `Backend reason: ${rawReason}`,
      ],
    }
  }

  if (normalized.includes('checking cuda compatibility')) {
    return {
      disabled: true,
      summary: 'Checking CUDA compatibility...',
      details: [
        'The frontend is compiling the strategy and asking the backend whether this code can run on the CUDA optimizer path.',
      ],
    }
  }

  return {
    disabled: true,
    summary: 'CUDA optimization is unavailable for this strategy',
    details: [
      'The backend rejected this strategy for the current GPU execution path.',
      `Backend reason: ${rawReason}`,
    ],
  }
}

const toLocalDateInput = (timestamp: number) => {
  const date = new Date(timestamp)
  if (Number.isNaN(date.getTime())) return ''
  const offset = date.getTimezoneOffset() * 60_000
  return new Date(timestamp - offset).toISOString().slice(0, 16)
}

const parseDateInput = (value: string) => {
  if (!value) return null
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return null
  return date.getTime()
}

const normalizeTimeframeUnit = (unit?: string) => {
  if (!unit) return 'm'
  if (unit === 'M') return 'M'
  const lower = unit.toLowerCase()
  if (lower === 'mo' || lower === 'mon' || lower === 'month' || lower === 'months') {
    return 'M'
  }
  if (lower === 'm') return 'm'
  if (lower === 'h') return 'h'
  if (lower === 'd') return 'd'
  if (lower === 'w') return 'w'
  if (lower === 's') return 's'
  if (lower === 't') return 'T'
  if (lower === 'r') return 'R'
  return unit
}

const formatTimeframeLabel = (value: string) => {
  const match = value.trim().match(/^(\d+)([a-zA-Z]+)?$/)
  if (!match) return value
  const amount = Number(match[1])
  if (!Number.isFinite(amount)) return value
  const unit = normalizeTimeframeUnit(match[2])
  const unitLabels: Record<string, string> = {
    s: 'second',
    m: 'minute',
    h: 'hour',
    d: 'day',
    w: 'week',
    M: 'month',
    T: 'tick',
    R: 'range',
  }
  const label = unitLabels[unit]
  if (!label) return value
  const suffix = amount === 1 ? label : `${label}s`
  return `${amount} ${suffix}`
}

const WEEKDAY_LABELS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']
const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'))
const MINUTES = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'))

const parseLocalDateTimeValue = (value: string) => {
  if (!value) return null
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return null
  return date
}

const formatDateTimeDisplay = (value: string) => {
  const date = parseLocalDateTimeValue(value)
  if (!date) return ''
  const formatted = new Intl.DateTimeFormat(undefined, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
  return formatted.replace(',', '')
}

const formatDateInputValue = (date: Date) => toLocalDateInput(date.getTime())

type OptimizerSelectOption = string | number | boolean

const BOOLEAN_INPUT_TYPES = new Set(['bool', 'boolean'])
const NUMERIC_INPUT_TYPES = new Set(['int', 'integer', 'float', 'float64', 'number'])
const BACKEND_USIZE_MAX = 18_446_744_073_709_551_615n

const isBooleanInputType = (value: string) => BOOLEAN_INPUT_TYPES.has((value || '').toLowerCase())
const isNumericInputType = (value: string) => NUMERIC_INPUT_TYPES.has((value || '').toLowerCase())

const optionLabel = (value: OptimizerSelectOption) =>
  typeof value === 'boolean' ? (value ? 'True' : 'False') : String(value)

const optionValueKey = (value: OptimizerSelectOption) => {
  if (typeof value === 'boolean') return `bool:${value ? 1 : 0}`
  if (typeof value === 'number') return `number:${value}`
  return `string:${value}`
}

const normalizeSelectOption = (value: unknown): OptimizerSelectOption => {
  if (typeof value === 'boolean' || typeof value === 'number') return value
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase()
    if (normalized === 'true') return true
    if (normalized === 'false') return false
  }
  return String(value)
}

const toNumberValue = (value: unknown, fallback = 0) => {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string') {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : fallback
  }
  return fallback
}

const buildSelectOptions = (input: InputSchemaItem): OptimizerSelectOption[] => {
  if (input.options && input.options.length > 0) {
    const deduped: OptimizerSelectOption[] = []
    const seen = new Set<string>()
    for (const raw of input.options) {
      const option = normalizeSelectOption(raw)
      const key = optionValueKey(option)
      if (seen.has(key)) continue
      seen.add(key)
      deduped.push(option)
    }
    return deduped
  }

  if (isBooleanInputType(input.param_type)) {
    return [true, false]
  }

  return []
}

interface NumericParamOverride {
  enabled: boolean
  kind: 'numeric'
  min: number
  max: number
  step: number
}

interface SelectParamOverride {
  enabled: boolean
  kind: 'select'
  options: OptimizerSelectOption[]
}

interface ReadonlyParamOverride {
  enabled: boolean
  kind: 'readonly'
}

type ParamOverride = NumericParamOverride | SelectParamOverride | ReadonlyParamOverride

type OptimizerPreparedOverrides = {
  overrides: Record<string, ParamRangeOverride>
  enabled: Array<{ id: string; label: string; count: number }>
  invalidReasons: string[]
}

type OptimizerSpaceEstimate = {
  inputCombinations: bigint
  marketSlots: bigint
  totalConfigs: bigint
  exceedsBackendLimit: boolean
  isLarge: boolean
  topDimensions: Array<{ id: string; label: string; count: number }>
}

type QueueTiming = {
  position: number
  etaMs: number | null
}

type DateTimePickerProps = {
  value: string
  onChange: (value: string) => void
  placeholder?: string
}

const DateTimePicker = ({ value, onChange, placeholder }: DateTimePickerProps) => {
  const [open, setOpen] = useState(false)
  const [draftDate, setDraftDate] = useState<Date>(parseLocalDateTimeValue(value) ?? new Date())
  const [viewMonth, setViewMonth] = useState<Date>(
    new Date(draftDate.getFullYear(), draftDate.getMonth(), 1)
  )
  const containerRef = useRef<HTMLDivElement | null>(null)
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const popoverRef = useRef<HTMLDivElement | null>(null)
  const [popoverStyle, setPopoverStyle] = useState<{
    top: number
    left: number
    width: number
  } | null>(null)

  useEffect(() => {
    if (!open) return
    const base = parseLocalDateTimeValue(value) ?? new Date()
    setDraftDate(base)
    setViewMonth(new Date(base.getFullYear(), base.getMonth(), 1))
  }, [open, value])

  useEffect(() => {
    if (!open) return
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node
      if (containerRef.current?.contains(target)) return
      if (popoverRef.current?.contains(target)) return
      setOpen(false)
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  const updatePopoverPosition = useCallback(() => {
    const trigger = triggerRef.current
    if (!trigger) return
    const rect = trigger.getBoundingClientRect()
    const margin = 8
    const viewportWidth = window.innerWidth
    const viewportHeight = window.innerHeight
    const width = Math.min(320, viewportWidth - margin * 2)
    let left = rect.left
    if (left + width > viewportWidth - margin) {
      left = Math.max(margin, viewportWidth - margin - width)
    }
    if (left < margin) {
      left = margin
    }

    const estimatedHeight = 430
    const spaceBelow = viewportHeight - rect.bottom - margin
    const spaceAbove = rect.top - margin
    let top = rect.bottom + 8
    if (spaceBelow < estimatedHeight && spaceAbove > spaceBelow) {
      top = Math.max(margin, rect.top - estimatedHeight - 8)
    }

    setPopoverStyle({
      top,
      left,
      width,
    })
  }, [])

  useLayoutEffect(() => {
    if (!open) return
    updatePopoverPosition()
  }, [open, updatePopoverPosition])

  useEffect(() => {
    if (!open) return
    const handleReposition = () => updatePopoverPosition()
    window.addEventListener('resize', handleReposition)
    window.addEventListener('scroll', handleReposition, true)
    return () => {
      window.removeEventListener('resize', handleReposition)
      window.removeEventListener('scroll', handleReposition, true)
    }
  }, [open, updatePopoverPosition])

  const calendarDays = useMemo(() => {
    const year = viewMonth.getFullYear()
    const month = viewMonth.getMonth()
    const firstDay = new Date(year, month, 1)
    const startOffset = (firstDay.getDay() + 6) % 7
    const startDate = new Date(year, month, 1 - startOffset)
    return Array.from({ length: 42 }, (_, idx) => {
      const nextDate = new Date(startDate)
      nextDate.setDate(startDate.getDate() + idx)
      return {
        date: nextDate,
        isCurrentMonth: nextDate.getMonth() === month,
      }
    })
  }, [viewMonth])

  const displayValue = value ? formatDateTimeDisplay(value) : ''

  const handleDaySelect = (date: Date) => {
    const next = new Date(date)
    next.setHours(draftDate.getHours(), draftDate.getMinutes(), 0, 0)
    setDraftDate(next)
    if (date.getMonth() !== viewMonth.getMonth() || date.getFullYear() !== viewMonth.getFullYear()) {
      setViewMonth(new Date(date.getFullYear(), date.getMonth(), 1))
    }
  }

  const handleHourChange = (hour: string) => {
    const next = new Date(draftDate)
    next.setHours(Number(hour), next.getMinutes(), 0, 0)
    setDraftDate(next)
  }

  const handleMinuteChange = (minute: string) => {
    const next = new Date(draftDate)
    next.setHours(next.getHours(), Number(minute), 0, 0)
    setDraftDate(next)
  }

  const handleApply = () => {
    onChange(formatDateInputValue(draftDate))
    setOpen(false)
  }

  const handleClear = () => {
    onChange('')
    setOpen(false)
  }

  const handleNow = () => {
    const now = new Date()
    setDraftDate(now)
    setViewMonth(new Date(now.getFullYear(), now.getMonth(), 1))
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="flex h-9 w-full items-center justify-between gap-2 rounded border border-border bg-secondary px-3 text-sm text-left"
        aria-haspopup="dialog"
        aria-expanded={open}
      >
        <span className={displayValue ? 'text-foreground' : 'text-muted-foreground'}>
          {displayValue || placeholder || 'Select date & time'}
        </span>
        <Calendar size={16} className="text-muted-foreground" />
      </button>
      {open && (
        createPortal(
          <div
            ref={popoverRef}
            style={popoverStyle ? {
              position: 'fixed',
              top: popoverStyle.top,
              left: popoverStyle.left,
              width: popoverStyle.width,
              zIndex: 60,
            } : undefined}
            className="rounded-lg border border-[hsl(var(--panel-border))] bg-[hsl(var(--panel-bg))] shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-border px-3 py-2">
              <div className="text-sm font-medium">
                {new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' }).format(viewMonth)}
              </div>
              <div className="flex items-center gap-2">
                <IconButton
                  icon={<ChevronLeft size={16} />}
                  onClick={() =>
                    setViewMonth((prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1))
                  }
                  title="Previous month"
                />
                <IconButton
                  icon={<ChevronRight size={16} />}
                  onClick={() =>
                    setViewMonth((prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1))
                  }
                  title="Next month"
                />
              </div>
            </div>
            <div className="px-3 py-2">
              <div className="grid grid-cols-7 text-xs text-muted-foreground">
                {WEEKDAY_LABELS.map((label) => (
                  <div key={label} className="text-center py-1">
                    {label}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-1">
                {calendarDays.map(({ date, isCurrentMonth }) => {
                  const isSelected =
                    date.getFullYear() === draftDate.getFullYear() &&
                    date.getMonth() === draftDate.getMonth() &&
                    date.getDate() === draftDate.getDate()
                  return (
                    <button
                      key={date.toISOString()}
                      type="button"
                      onClick={() => handleDaySelect(date)}
                      className={`h-8 rounded text-sm ${
                        isSelected
                          ? 'bg-primary text-primary-foreground'
                          : isCurrentMonth
                            ? 'text-foreground hover:bg-secondary/70'
                            : 'text-muted-foreground/60 hover:bg-secondary/40'
                      }`}
                    >
                      {date.getDate()}
                    </button>
                  )
                })}
              </div>
            </div>
            <div className="border-t border-border px-3 py-2">
              <div className="flex items-center gap-2">
                <Select
                  value={String(draftDate.getHours()).padStart(2, '0')}
                  onChange={(event) => handleHourChange(event.target.value)}
                  className="h-9 w-24 text-sm"
                >
                  {HOURS.map((hour) => (
                    <option key={hour} value={hour}>
                      {hour}
                    </option>
                  ))}
                </Select>
                <span className="text-sm text-muted-foreground">:</span>
                <Select
                  value={String(draftDate.getMinutes()).padStart(2, '0')}
                  onChange={(event) => handleMinuteChange(event.target.value)}
                  className="h-9 w-24 text-sm"
                >
                  {MINUTES.map((minute) => (
                    <option key={minute} value={minute}>
                      {minute}
                    </option>
                  ))}
                </Select>
                <Button variant="ghost" size="sm" className="ml-auto" onClick={handleNow}>
                  Now
                </Button>
              </div>
            </div>
            <div className="flex items-center justify-between border-t border-border px-3 py-2">
              <Button variant="ghost" size="sm" onClick={handleClear}>
                Clear
              </Button>
              <div className="flex items-center gap-2">
                <Button variant="secondary" size="sm" onClick={() => setOpen(false)}>
                  Cancel
                </Button>
                <Button variant="primary" size="sm" onClick={handleApply}>
                  Apply
                </Button>
              </div>
            </div>
          </div>,
          document.body
        )
      )}
    </div>
  )
}

interface GridOptimizerProps {
  onClose?: () => void
  embedded?: boolean
  onSelectResult?: (result: GridResult) => void
  onOpenStudio?: () => void
  onCreateBot?: () => void
  resultsPortal?: HTMLElement | null
  historyPortal?: HTMLElement | null
  detailPortal?: HTMLElement | null
}

const createDefaultOverride = (input: InputSchemaItem): ParamOverride => {
  const type = input.param_type

  if (isNumericInputType(type)) {
    const base = toNumberValue(input.default_value, 1)
    const fallbackMin = Number.isFinite(base) ? base * 0.5 : 1
    const min = toNumberValue(input.min, fallbackMin)
    const max = toNumberValue(input.max, Number.isFinite(base) ? base * 2 : fallbackMin)
    const step = toNumberValue(input.step, 1)
    return {
      kind: 'numeric',
      enabled: true,
      min,
      max,
      step: Math.max(step, Number.EPSILON),
    }
  }

  const selectOptions = buildSelectOptions(input)
  if (selectOptions.length > 0) {
    const defaultValue = normalizeSelectOption(input.default_value)
    const defaultKey = optionValueKey(defaultValue)
    const hasDefault = selectOptions.some((option) => optionValueKey(option) === defaultKey)
    return {
      kind: 'select',
      enabled: true,
      options: hasDefault ? [defaultValue] : [selectOptions[0]],
    }
  }

  return {
    kind: 'readonly',
    enabled: false,
  }
}

const estimateNumericCount = (input: NumericParamOverride) => {
  if (!Number.isFinite(input.min) || !Number.isFinite(input.max) || !Number.isFinite(input.step)) return 0
  if (input.step <= 0) return 0
  if (input.max < input.min) return 0
  return Math.floor((input.max - input.min) / input.step) + 1
}

const formatLargeInteger = (value: bigint) => {
  if (value === 0n) return '0'
  const raw = value.toString()
  if (raw.length <= 15) return new Intl.NumberFormat('en-US').format(Number(raw))
  const exponent = raw.length - 1
  const mantissaDigits = raw.slice(0, 4)
  const decimal = mantissaDigits.slice(1).replace(/0+$/, '')
  const mantissa = decimal ? `${mantissaDigits[0]}.${decimal}` : mantissaDigits[0]
  return `${mantissa}e${exponent}`
}

const formatPresetCount = (value: number | bigint) => {
  if (typeof value === 'bigint') return formatLargeInteger(value)
  if (!Number.isFinite(value)) return '--'
  if (value === 0) return '0'
  return new Intl.NumberFormat('en-US').format(Math.floor(value))
}

const formatSignedMetric = (value: number | null | undefined, digits = 2, suffix = '') => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '--'
  return `${value.toFixed(digits)}${suffix}`
}

const formatWinRate = (value: number | null | undefined) => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '--'
  const normalized = value <= 1 ? value * 100 : value
  return `${normalized.toFixed(1)}%`
}

const formatDurationMs = (value: number | null | undefined) => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return '--'
  const totalSeconds = Math.round(value / 1000)
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  if (hours > 0) return `${hours}h ${minutes}m`
  if (minutes > 0) return `${minutes}m ${seconds}s`
  return `${seconds}s`
}

const formatDateRangeLabel = (range?: OptimizerRunRequestSummary['range'] | null) => {
  if (!range?.from || !range?.to) return 'Open range'
  return `${formatDateTimeDisplay(toLocalDateInput(range.from))} - ${formatDateTimeDisplay(
    toLocalDateInput(range.to)
  )}`
}

const formatListLabel = (items: string[] | undefined, emptyLabel: string) => {
  if (!items || items.length === 0) return emptyLabel
  if (items.length <= 2) return items.join(', ')
  return `${items.slice(0, 2).join(', ')} +${items.length - 2}`
}

const computeRunProgressValue = (run: Pick<OptimizerRunSummary, 'progress' | 'processed_configs' | 'total_configs'>) => {
  if (typeof run.progress === 'number' && Number.isFinite(run.progress)) return run.progress
  if (
    typeof run.processed_configs === 'number' &&
    typeof run.total_configs === 'number' &&
    run.total_configs > 0
  ) {
    return run.processed_configs / run.total_configs
  }
  return null
}

const estimateRunSpeed = (
  run: Pick<OptimizerRunSummary, 'started_at' | 'processed_configs'>,
  now: number
) => {
  if (!run.started_at || typeof run.processed_configs !== 'number' || run.processed_configs <= 0) {
    return null
  }
  const elapsedSeconds = Math.max(0.001, (now - run.started_at) / 1000)
  return run.processed_configs / elapsedSeconds
}

const estimateRunningEtaMs = (run: OptimizerRunSummary, now: number) => {
  const speed = estimateRunSpeed(run, now)
  if (
    speed == null ||
    typeof run.total_configs !== 'number' ||
    typeof run.processed_configs !== 'number' ||
    run.total_configs <= run.processed_configs
  ) {
    return null
  }
  return ((run.total_configs - run.processed_configs) / speed) * 1000
}

const buildOptimizerOverrides = (
  inputSchema: InputSchemaItem[],
  paramOverrides: Record<string, ParamOverride>
): OptimizerPreparedOverrides => {
  const overrides: Record<string, ParamRangeOverride> = {}
  const enabled: Array<{ id: string; label: string; count: number }> = []
  const invalidReasons: string[] = []
  const inputById = new Map(inputSchema.map((input) => [input.id, input]))

  for (const [id, override] of Object.entries(paramOverrides)) {
    if (!override.enabled || override.kind === 'readonly') continue

    const input = inputById.get(id)
    const label = input?.title || id

    if (override.kind === 'numeric') {
      if (
        !Number.isFinite(override.min) ||
        !Number.isFinite(override.max) ||
        !Number.isFinite(override.step)
      ) {
        invalidReasons.push(`${label}: enter finite min, max, and step values.`)
        continue
      }
      if (override.step <= 0) {
        invalidReasons.push(`${label}: step must be greater than 0.`)
        continue
      }
      if (override.max < override.min) {
        invalidReasons.push(`${label}: max must be greater than or equal to min.`)
        continue
      }
      const count = estimateNumericCount(override)
      if (count <= 0) {
        invalidReasons.push(`${label}: the selected numeric range produces 0 presets.`)
        continue
      }
      overrides[id] = { min: override.min, max: override.max, step: override.step }
      enabled.push({ id, label, count })
      continue
    }

    const selectedOptions =
      override.options.length > 0
        ? override.options
        : input && isBooleanInputType(input.param_type)
          ? [false]
          : []

    if (selectedOptions.length === 0) continue
    overrides[id] = { options: selectedOptions }
    enabled.push({ id, label, count: selectedOptions.length })
  }

  return { overrides, enabled, invalidReasons }
}

const buildOptimizerSpaceEstimate = (
  enabled: Array<{ id: string; label: string; count: number }>,
  symbolCount: number,
  timeframeCount: number
): OptimizerSpaceEstimate => {
  const inputCombinations =
    enabled.length === 0 ? 0n : enabled.reduce((total, item) => total * BigInt(item.count), 1n)
  const marketSlots = BigInt(Math.max(0, symbolCount)) * BigInt(Math.max(0, timeframeCount))
  const totalConfigs = inputCombinations * marketSlots
  const topDimensions = [...enabled]
    .sort((lhs, rhs) => rhs.count - lhs.count || lhs.label.localeCompare(rhs.label))
    .slice(0, 8)

  return {
    inputCombinations,
    marketSlots,
    totalConfigs,
    exceedsBackendLimit: totalConfigs > BACKEND_USIZE_MAX,
    isLarge: totalConfigs >= 1_000_000n,
    topDimensions,
  }
}

export default function GridOptimizer({
  onClose: _onClose,
  embedded,
  onSelectResult,
  onOpenStudio,
  onCreateBot,
  resultsPortal,
  historyPortal,
  detailPortal,
}: GridOptimizerProps) {
  const {
    strategies,
    currentStrategy,
    setCurrentStrategy,
    setCode,
    setSymbol,
    setTimeframe,
    setInputValues,
  } = useAppStore(
    (state) => ({
      strategies: state.strategies,
      currentStrategy: state.currentStrategy,
      setCurrentStrategy: state.setCurrentStrategy,
      setCode: state.setCode,
      setSymbol: state.setSymbol,
      setTimeframe: state.setTimeframe,
      setInputValues: state.setInputValues,
    }),
    shallow
  )
  const setBotDraft = useBotDraftStore((state) => state.setDraft)
  
  const [availableSymbols, setAvailableSymbols] = useState<string[]>(DEFAULT_SYMBOLS)
  const [availableTimeframes, setAvailableTimeframes] = useState<string[]>(DEFAULT_TIMEFRAMES)
  const [selectedSymbols, setSelectedSymbols] = useState<string[]>([
    DEFAULT_SYMBOLS[0] ?? 'BTCUSDT',
  ])
  const [selectedTimeframes, setSelectedTimeframes] = useState<string[]>([
    DEFAULT_TIMEFRAMES[3] ?? DEFAULT_TIMEFRAMES[0] ?? '1h',
  ])
  const [showSymbolModal, setShowSymbolModal] = useState(false)
  const [symbolQuery, setSymbolQuery] = useState('')
  const [symbolDraft, setSymbolDraft] = useState<string[]>([])
  const [timeframeMenuOpen, setTimeframeMenuOpen] = useState(false)
  const [strategyMenuOpen, setStrategyMenuOpen] = useState(false)
  const [modeMenuOpen, setModeMenuOpen] = useState(false)
  const [sortMenuOpen, setSortMenuOpen] = useState(false)
  const [topK, setTopK] = useState(20)
  const [sortBy, setSortBy] = useState('total_return')
  const [execMode, setExecMode] = useState<'cpu' | 'hybrid' | 'gpu'>('cpu')
  const [paramOverrides, setParamOverrides] = useState<Record<string, ParamOverride>>({})
  const [inputSchema, setInputSchema] = useState<InputSchemaItem[]>([])
  const [results, setResults] = useState<GridResult[]>([])
  const [totalConfigs, setTotalConfigs] = useState(0)
  const [executionTime, setExecutionTime] = useState(0)
  const [isRunning, setIsRunning] = useState(false)
  const [isLoadingInputs, setIsLoadingInputs] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [showParams, setShowParams] = useState(true)
  const [activeRunId, setActiveRunId] = useState<string | null>(null)
  const [runStatus, setRunStatus] = useState<string | null>(null)
  const [runProgress, setRunProgress] = useState<number | null>(null)
  const [runError, setRunError] = useState<string | null>(null)
  const [runHistory, setRunHistory] = useState<OptimizerRunSummary[]>([])
  const [isLoadingRuns, setIsLoadingRuns] = useState(false)
  const [isRunModalOpen, setIsRunModalOpen] = useState(false)
  const [deleteCandidate, setDeleteCandidate] = useState<OptimizerRunSummary | null>(null)
  const [isDeletingRun, setIsDeletingRun] = useState(false)
  const [statusClock, setStatusClock] = useState(() => Date.now())
  const [rangeFrom, setRangeFrom] = useState<string>('')
  const [rangeTo, setRangeTo] = useState<string>('')
  const [selectedStrategyId, setSelectedStrategyId] = useState<string | null>(null)
  const [gpuModeStatus, setGpuModeStatus] = useState<GpuModeStatus>({
    disabled: true,
    summary: 'Select a strategy to check CUDA compatibility',
    details: [
      'GPU compatibility is checked only after a strategy is selected and compiled.',
    ],
  })

  const [selectedIndex, setSelectedIndex] = useState<number | null>(null)
  const lastDetailRunIdRef = useRef<string | null>(null)
  const timeframeMenuRef = useRef<HTMLDivElement | null>(null)
  const timeframeMenuTriggerRef = useRef<HTMLButtonElement | null>(null)
  const timeframeMenuPopoverRef = useRef<HTMLDivElement | null>(null)
  const strategyMenuRef = useRef<HTMLDivElement | null>(null)
  const strategyMenuTriggerRef = useRef<HTMLButtonElement | null>(null)
  const strategyMenuPopoverRef = useRef<HTMLDivElement | null>(null)
  const modeMenuRef = useRef<HTMLDivElement | null>(null)
  const modeMenuTriggerRef = useRef<HTMLButtonElement | null>(null)
  const modeMenuPopoverRef = useRef<HTMLDivElement | null>(null)
  const sortMenuRef = useRef<HTMLDivElement | null>(null)
  const sortMenuTriggerRef = useRef<HTMLButtonElement | null>(null)
  const sortMenuPopoverRef = useRef<HTMLDivElement | null>(null)
  const [strategyMenuStyle, setStrategyMenuStyle] = useState<{
    top: number
    left: number
    width: number
  } | null>(null)
  const [modeMenuStyle, setModeMenuStyle] = useState<{
    top: number
    left: number
    width: number
  } | null>(null)
  const [sortMenuStyle, setSortMenuStyle] = useState<{
    top: number
    left: number
    width: number
  } | null>(null)
  const [timeframeMenuStyle, setTimeframeMenuStyle] = useState<{
    top: number
    left: number
    width: number
  } | null>(null)
  const { optimizerRuns, lastOptimizerUpdate } = useAppEventsStore(
    (state) => ({
      optimizerRuns: state.optimizerRuns,
      lastOptimizerUpdate: state.lastOptimizerUpdate,
    }),
    shallow
  )

  const selectedStrategy = useMemo(
    () => strategies.find((item) => item.id === selectedStrategyId) ?? null,
    [strategies, selectedStrategyId]
  )
  const execModes = useMemo(
    () =>
      BASE_EXEC_MODES.map((mode) =>
        mode.value === 'gpu'
          ? {
              ...mode,
              disabled: gpuModeStatus.disabled,
              description: gpuModeStatus.summary,
            }
          : mode
      ),
    [gpuModeStatus]
  )
  const selectedResult = useMemo(() => {
    if (results.length === 0) return null
    if (selectedIndex !== null && results[selectedIndex]) return results[selectedIndex]
    return results[0]
  }, [results, selectedIndex])
  const selectedResultView = selectedResult as (Record<string, unknown> & {
    symbol?: string
    timeframe?: string
    inputs?: Record<string, unknown>
  }) | null

  const activeRunUpdate = useMemo(
    () => (activeRunId ? optimizerRuns[activeRunId] ?? null : null),
    [activeRunId, optimizerRuns]
  )

  const normalizedSymbolQuery = symbolQuery.trim().toLowerCase()
  const filteredSymbols = useMemo(() => {
    if (!normalizedSymbolQuery) return availableSymbols
    return availableSymbols.filter((item) =>
      item.toLowerCase().includes(normalizedSymbolQuery)
    )
  }, [availableSymbols, normalizedSymbolQuery])

  const timeframeSummary = useMemo(() => {
    if (selectedTimeframes.length === 0) return 'Select timeframes'
    const labels = selectedTimeframes.map(formatTimeframeLabel)
    if (labels.length <= 2) return labels.join(', ')
    return `${labels.slice(0, 2).join(', ')} +${
      selectedTimeframes.length - 2
    }`
  }, [selectedTimeframes])

  const updateTimeframeMenuPosition = useCallback(() => {
    const trigger = timeframeMenuTriggerRef.current
    if (!trigger) return
    const rect = trigger.getBoundingClientRect()
    const margin = 8
    const viewportWidth = window.innerWidth
    const width = Math.min(Math.max(rect.width, 220), viewportWidth - margin * 2)
    let left = rect.left
    if (left + width > viewportWidth - margin) {
      left = Math.max(margin, viewportWidth - margin - width)
    }
    if (left < margin) {
      left = margin
    }

    const estimatedHeight = 360
    const spaceBelow = window.innerHeight - rect.bottom - margin
    const spaceAbove = rect.top - margin
    let top = rect.bottom + 8
    if (spaceBelow < estimatedHeight && spaceAbove > spaceBelow) {
      top = Math.max(margin, rect.top - estimatedHeight - 8)
    }

    setTimeframeMenuStyle({
      top,
      left,
      width,
    })
  }, [])

  const updateMenuPosition = useCallback(
    (
      triggerRef: { current: HTMLButtonElement | null },
      setStyle: (style: { top: number; left: number; width: number } | null) => void
    ) => {
      const trigger = triggerRef.current
      if (!trigger) return
      const rect = trigger.getBoundingClientRect()
      const margin = 8
      const viewportWidth = window.innerWidth
      const width = Math.min(Math.max(rect.width, 220), viewportWidth - margin * 2)
      let left = rect.left
      if (left + width > viewportWidth - margin) {
        left = Math.max(margin, viewportWidth - margin - width)
      }
      if (left < margin) {
        left = margin
      }

      const estimatedHeight = 320
      const spaceBelow = window.innerHeight - rect.bottom - margin
      const spaceAbove = rect.top - margin
      let top = rect.bottom + 8
      if (spaceBelow < estimatedHeight && spaceAbove > spaceBelow) {
        top = Math.max(margin, rect.top - estimatedHeight - 8)
      }

      setStyle({ top, left, width })
    },
    []
  )

  const updateStrategyMenuPosition = useCallback(() => {
    updateMenuPosition(strategyMenuTriggerRef, setStrategyMenuStyle)
  }, [updateMenuPosition])

  const updateModeMenuPosition = useCallback(() => {
    updateMenuPosition(modeMenuTriggerRef, setModeMenuStyle)
  }, [updateMenuPosition])

  const updateSortMenuPosition = useCallback(() => {
    updateMenuPosition(sortMenuTriggerRef, setSortMenuStyle)
  }, [updateMenuPosition])

  const preparedOptimizerOverrides = useMemo(
    () => buildOptimizerOverrides(inputSchema, paramOverrides),
    [inputSchema, paramOverrides]
  )

  const optimizerSpaceEstimate = useMemo(() => {
    if (!selectedStrategy) {
      return buildOptimizerSpaceEstimate([], 0, 0)
    }
    return buildOptimizerSpaceEstimate(
      preparedOptimizerOverrides.enabled,
      selectedSymbols.length,
      selectedTimeframes.length
    )
  }, [
    preparedOptimizerOverrides.enabled,
    selectedStrategy,
    selectedSymbols.length,
    selectedTimeframes.length,
  ])

  const estimatedPresetCount = selectedStrategy ? optimizerSpaceEstimate.inputCombinations : 0n
  const estimatedTotalJobs = selectedStrategy ? optimizerSpaceEstimate.totalConfigs : 0n
  const averageCompletedRunMs = useMemo(() => {
    const durations = runHistory
      .map((run) => run.execution_time_ms)
      .filter((value): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0)
    if (durations.length === 0) return null
    return durations.reduce((total, value) => total + value, 0) / durations.length
  }, [runHistory])
  const queueTimingByRunId = useMemo(() => {
    const ordered = [...runHistory].sort((lhs, rhs) => lhs.created_at - rhs.created_at)
    const running = ordered.find((run) => run.status === 'running' || run.status === 'canceling')
    const runningRemainingMs =
      (running && estimateRunningEtaMs(running, statusClock)) ??
      (running ? averageCompletedRunMs : null)

    const timing = new Map<string, QueueTiming>()
    let queuedBefore = 0
    for (const run of ordered) {
      if (run.status !== 'queued') continue
      const baseMs =
        (runningRemainingMs ?? 0) +
        (averageCompletedRunMs ?? 0) * queuedBefore
      timing.set(run.id, {
        position: queuedBefore + (running ? 2 : 1),
        etaMs:
          runningRemainingMs != null || averageCompletedRunMs != null
            ? Math.max(0, baseMs)
            : null,
      })
      queuedBefore += 1
    }
    return timing
  }, [averageCompletedRunMs, runHistory, statusClock])
  const activeRunSummary = useMemo(
    () => runHistory.find((run) => run.id === activeRunId) ?? null,
    [activeRunId, runHistory]
  )

  useEffect(() => {
    if (results.length === 0) {
      setSelectedIndex(null)
      return
    }
    if (selectedIndex === null || !results[selectedIndex]) {
      setSelectedIndex(0)
    }
  }, [results, selectedIndex])

  useEffect(() => {
    const timer = window.setInterval(() => {
      setStatusClock(Date.now())
    }, 1000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    if (!lastOptimizerUpdate) return
    setRunHistory((prev) => {
      const index = prev.findIndex((run) => run.id === lastOptimizerUpdate.run_id)
      if (index === -1) {
        return [
          {
            id: lastOptimizerUpdate.run_id,
            status: lastOptimizerUpdate.status,
            error: lastOptimizerUpdate.error ?? null,
            queue_position: lastOptimizerUpdate.queue_position ?? null,
            eta_ms: lastOptimizerUpdate.eta_ms ?? null,
            total_configs: lastOptimizerUpdate.total_configs ?? null,
            processed_configs: lastOptimizerUpdate.processed_configs ?? null,
            progress: lastOptimizerUpdate.progress ?? null,
            execution_time_ms: lastOptimizerUpdate.execution_time_ms ?? null,
            created_at: Date.now(),
            queued_at: lastOptimizerUpdate.queued_at ?? Date.now(),
            started_at: lastOptimizerUpdate.started_at ?? null,
            finished_at: lastOptimizerUpdate.finished_at ?? null,
          },
          ...prev,
        ]
      }
      const next = prev.slice()
      const existing = next[index]
      next[index] = {
        ...existing,
        status: lastOptimizerUpdate.status,
        error: lastOptimizerUpdate.error ?? existing.error ?? null,
        queue_position: lastOptimizerUpdate.queue_position ?? existing.queue_position ?? null,
        eta_ms: lastOptimizerUpdate.eta_ms ?? existing.eta_ms ?? null,
        processed_configs: lastOptimizerUpdate.processed_configs ?? existing.processed_configs,
        total_configs: lastOptimizerUpdate.total_configs ?? existing.total_configs,
        progress: lastOptimizerUpdate.progress ?? existing.progress,
        execution_time_ms: lastOptimizerUpdate.execution_time_ms ?? existing.execution_time_ms,
        finished_at: lastOptimizerUpdate.finished_at ?? existing.finished_at ?? null,
        started_at: lastOptimizerUpdate.started_at ?? existing.started_at ?? null,
      }
      return next
    })
  }, [lastOptimizerUpdate])

  const loadInputs = useCallback(async () => {
    if (!selectedStrategy) {
      setInputSchema([])
      setParamOverrides({})
      setError('Select a saved strategy to extract inputs')
      return
    }
    setIsLoadingInputs(true)
    setError(null)
    try {
      const response = await api.extractInputs(selectedStrategy.code)
      setInputSchema(response.inputs)

      const newOverrides: Record<string, ParamOverride> = {}
      for (const input of response.inputs) {
        newOverrides[input.id] = createDefaultOverride(input)
      }
      setParamOverrides(newOverrides)

      if (!response.is_strategy) {
        setError('Warning: This script is not a strategy. Grid optimization requires strategy.entry/exit calls.')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to extract inputs')
    } finally {
      setIsLoadingInputs(false)
    }
  }, [selectedStrategy, setError, setInputSchema, setIsLoadingInputs, setParamOverrides])

  const loadRuns = useCallback(async () => {
    setIsLoadingRuns(true)
    try {
      const response = await api.optimizerList()
      setRunHistory(response.runs || [])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load optimizer runs')
    } finally {
      setIsLoadingRuns(false)
    }
  }, [setError, setIsLoadingRuns, setRunHistory])

  const applyRunDetail = useCallback((detail: OptimizerRunDetailResponse) => {
    console.log('[optimizer] applyRunDetail status=', detail.status, 'result=', detail.result, 'total_configs=', detail.total_configs)
    const result = detail.result
    if (result?.results != null) {
      setResults(result.results)
    }
    setTotalConfigs(result?.total_configs ?? detail.total_configs ?? 0)
    setExecutionTime(result?.execution_time_ms ?? detail.execution_time_ms ?? 0)
    setRunStatus(detail.status)
    setRunError(detail.error ?? null)
    setSelectedIndex(null)
    if (detail.request?.range?.from && detail.request?.range?.to) {
      setRangeFrom(toLocalDateInput(detail.request.range.from))
      setRangeTo(toLocalDateInput(detail.request.range.to))
    }
    setRunHistory((prev) =>
      prev.map((run) =>
        run.id === detail.id
          ? {
              ...run,
              name: detail.name ?? run.name,
              status: detail.status,
              request_summary: detail.request_summary ?? run.request_summary,
              result_summary: detail.result_summary ?? run.result_summary,
              error: detail.error ?? run.error ?? null,
              queue_position: detail.queue_position ?? run.queue_position ?? null,
              eta_ms: detail.eta_ms ?? run.eta_ms ?? null,
              total_configs: detail.total_configs ?? run.total_configs ?? null,
              processed_configs: detail.processed_configs ?? run.processed_configs ?? null,
              progress: detail.progress ?? run.progress ?? null,
              execution_time_ms: detail.execution_time_ms ?? run.execution_time_ms ?? null,
              started_at: detail.started_at ?? run.started_at ?? null,
              finished_at: detail.finished_at ?? run.finished_at ?? null,
            }
          : run
      )
    )
  }, [setExecutionTime, setRangeFrom, setRangeTo, setResults, setRunError, setRunStatus, setSelectedIndex, setTotalConfigs])

  const loadRunDetail = useCallback(async (runId: string) => {
    try {
      const detail = await api.optimizerGet(runId)
      console.log('[optimizer] loadRunDetail', runId, detail)
      applyRunDetail(detail)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load optimizer run')
    }
  }, [applyRunDetail, setError])

  useEffect(() => {
    if (!activeRunUpdate) return
    setRunStatus(activeRunUpdate.status)
    setRunError(activeRunUpdate.error ?? null)
    const status = activeRunUpdate.status
    setIsRunning(status === 'running' || status === 'queued' || status === 'canceling')
    const progress =
      activeRunUpdate.progress ??
      (activeRunUpdate.processed_configs && activeRunUpdate.total_configs
        ? activeRunUpdate.processed_configs / activeRunUpdate.total_configs
        : null)
    setRunProgress(progress)
    if (activeRunUpdate.total_configs) {
      setTotalConfigs(activeRunUpdate.total_configs)
    }
    if (activeRunUpdate.execution_time_ms) {
      setExecutionTime(activeRunUpdate.execution_time_ms)
    }

    if (activeRunUpdate.partial_results && activeRunUpdate.partial_results.length > 0) {
      setResults(activeRunUpdate.partial_results as GridResult[])
    }

    if (status === 'completed' && activeRunId && lastDetailRunIdRef.current !== activeRunId) {
      lastDetailRunIdRef.current = activeRunId
      loadRunDetail(activeRunId)
    } else if (status === 'failed' || status === 'canceled') {
      setIsRunning(false)
    }
  }, [activeRunUpdate, activeRunId, loadRunDetail])

  // Extract inputs from code on mount or change
  useEffect(() => {
    loadInputs()
  }, [loadInputs])

  useEffect(() => {
    let cancelled = false

    if (!selectedStrategy) {
      setGpuModeStatus({
        disabled: true,
        summary: 'Select a strategy to check CUDA compatibility',
        details: [
          'GPU compatibility is checked only after a strategy is selected and compiled.',
        ],
      })
      return () => {
        cancelled = true
      }
    }

    setGpuModeStatus({
      disabled: true,
      summary: 'Checking CUDA compatibility...',
      details: [
        'The frontend is compiling the selected strategy and requesting CUDA compatibility from the backend.',
      ],
    })

    ;(async () => {
      try {
        const compileResponse = await api.compile(selectedStrategy.code)
        if (cancelled) return

        const compat = await api.engineCompat(compileResponse.ir_id, 'gpu')
        if (cancelled) return

        if (compat.supported) {
          setGpuModeStatus({
            disabled: false,
            summary: 'Runs optimizer calculations on CUDA',
            details: [
              'The backend confirmed that this strategy is compatible with the current CUDA optimizer path.',
            ],
          })
          return
        }

        setGpuModeStatus(buildGpuModeStatus(compat.reason))
      } catch (err) {
        if (cancelled) return
        setGpuModeStatus({
          disabled: true,
          summary: 'CUDA compatibility check failed',
          details: [
            err instanceof Error
              ? `The frontend could not complete the compatibility request: ${err.message}`
              : 'The frontend could not complete the compatibility request.',
          ],
        })
      }
    })()

    return () => {
      cancelled = true
    }
  }, [selectedStrategy])

  useEffect(() => {
    if (execMode === 'gpu' && gpuModeStatus.disabled) {
      setExecMode('cpu')
    }
  }, [execMode, gpuModeStatus.disabled])

  useEffect(() => {
    loadRuns()
  }, [loadRuns])

  useEffect(() => {
    if (activeRunId || runHistory.length === 0) return
    const latestRun = runHistory[0]
    setActiveRunId(latestRun.id)
    void loadRunDetail(latestRun.id)
  }, [activeRunId, loadRunDetail, runHistory])

  useEffect(() => {
    if (selectedStrategyId) return
    if (currentStrategy?.id) {
      setSelectedStrategyId(currentStrategy.id)
    } else if (strategies.length > 0) {
      setSelectedStrategyId(strategies[0].id)
    }
  }, [currentStrategy, selectedStrategyId, strategies])

  useEffect(() => {
    api
      .getSymbols()
      .then((response) => {
        if (response.symbols?.length) {
          setAvailableSymbols(response.symbols)
        }
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    api
      .getTimeframes()
      .then((response) => {
        if (response.timeframes?.length) {
          setAvailableTimeframes([...new Set(response.timeframes)])
        }
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    if (availableSymbols.length === 0) return
    setSelectedSymbols((prev) => {
      const filtered = prev.filter((symbol) => availableSymbols.includes(symbol))
      if (filtered.length > 0) return filtered
      return [availableSymbols[0]]
    })
  }, [availableSymbols])

  useEffect(() => {
    if (availableTimeframes.length === 0) return
    setSelectedTimeframes((prev) => {
      const filtered = prev.filter((tf) => availableTimeframes.includes(tf))
      if (filtered.length > 0) return filtered
      return [availableTimeframes[0]]
    })
  }, [availableTimeframes])

  useEffect(() => {
    if (!showSymbolModal) return
    setSymbolDraft(selectedSymbols)
    setSymbolQuery('')
  }, [showSymbolModal, selectedSymbols])

  useEffect(() => {
    if (!timeframeMenuOpen) return
    updateTimeframeMenuPosition()
    const handleMouseDown = (event: MouseEvent) => {
      const target = event.target as Node
      if (timeframeMenuRef.current?.contains(target)) return
      if (timeframeMenuPopoverRef.current?.contains(target)) return
      setTimeframeMenuOpen(false)
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setTimeframeMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', handleMouseDown)
    document.addEventListener('keydown', handleKeyDown)
    const handleReposition = () => updateTimeframeMenuPosition()
    window.addEventListener('resize', handleReposition)
    window.addEventListener('scroll', handleReposition, true)
    return () => {
      document.removeEventListener('mousedown', handleMouseDown)
      document.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('resize', handleReposition)
      window.removeEventListener('scroll', handleReposition, true)
    }
  }, [timeframeMenuOpen, updateTimeframeMenuPosition])

  useEffect(() => {
    if (!strategyMenuOpen) return
    updateStrategyMenuPosition()
    const handleMouseDown = (event: MouseEvent) => {
      const target = event.target as Node
      if (strategyMenuRef.current?.contains(target)) return
      if (strategyMenuPopoverRef.current?.contains(target)) return
      setStrategyMenuOpen(false)
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setStrategyMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', handleMouseDown)
    document.addEventListener('keydown', handleKeyDown)
    const handleReposition = () => updateStrategyMenuPosition()
    window.addEventListener('resize', handleReposition)
    window.addEventListener('scroll', handleReposition, true)
    return () => {
      document.removeEventListener('mousedown', handleMouseDown)
      document.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('resize', handleReposition)
      window.removeEventListener('scroll', handleReposition, true)
    }
  }, [strategyMenuOpen, updateStrategyMenuPosition])

  useEffect(() => {
    if (!modeMenuOpen) return
    updateModeMenuPosition()
    const handleMouseDown = (event: MouseEvent) => {
      const target = event.target as Node
      if (modeMenuRef.current?.contains(target)) return
      if (modeMenuPopoverRef.current?.contains(target)) return
      setModeMenuOpen(false)
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setModeMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', handleMouseDown)
    document.addEventListener('keydown', handleKeyDown)
    const handleReposition = () => updateModeMenuPosition()
    window.addEventListener('resize', handleReposition)
    window.addEventListener('scroll', handleReposition, true)
    return () => {
      document.removeEventListener('mousedown', handleMouseDown)
      document.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('resize', handleReposition)
      window.removeEventListener('scroll', handleReposition, true)
    }
  }, [modeMenuOpen, updateModeMenuPosition])

  useEffect(() => {
    if (!sortMenuOpen) return
    updateSortMenuPosition()
    const handleMouseDown = (event: MouseEvent) => {
      const target = event.target as Node
      if (sortMenuRef.current?.contains(target)) return
      if (sortMenuPopoverRef.current?.contains(target)) return
      setSortMenuOpen(false)
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setSortMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', handleMouseDown)
    document.addEventListener('keydown', handleKeyDown)
    const handleReposition = () => updateSortMenuPosition()
    window.addEventListener('resize', handleReposition)
    window.addEventListener('scroll', handleReposition, true)
    return () => {
      document.removeEventListener('mousedown', handleMouseDown)
      document.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('resize', handleReposition)
      window.removeEventListener('scroll', handleReposition, true)
    }
  }, [sortMenuOpen, updateSortMenuPosition])

  const toggleDraftSymbol = (symbol: string) => {
    setSymbolDraft((prev) =>
      prev.includes(symbol) ? prev.filter((s) => s !== symbol) : [...prev, symbol]
    )
  }

  const handleConfirmSymbols = () => {
    setSelectedSymbols(symbolDraft)
    setShowSymbolModal(false)
  }

  const handleSelectAllSymbols = () => {
    setSymbolDraft(filteredSymbols)
  }

  const handleClearSymbols = () => {
    setSymbolDraft([])
  }

  const toggleTimeframe = (tf: string) => {
    setSelectedTimeframes((prev) =>
      prev.includes(tf) ? prev.filter((t) => t !== tf) : [...prev, tf]
    )
  }

  const updateNumericOverride = (
    id: string,
    field: keyof NumericParamOverride,
    value: number
  ) => {
    setParamOverrides((prev) => {
      const override = prev[id]
      if (!override || override.kind !== 'numeric') return prev
      return {
        ...prev,
        [id]: { ...override, [field]: value },
      }
    })
  }

  const setParamEnabled = (id: string, enabled: boolean) => {
    setParamOverrides((prev) => {
      const override = prev[id]
      if (!override) return prev
      return {
        ...prev,
        [id]: { ...override, enabled },
      }
    })
  }

  const toggleSelectOption = (
    id: string,
    option: OptimizerSelectOption,
    allowEmpty = false
  ) => {
    setParamOverrides((prev) => {
      const override = prev[id]
      if (!override || override.kind !== 'select') return prev

      const selected = new Set<OptimizerSelectOption>(override.options)
      if (selected.has(option)) {
        selected.delete(option)
      } else {
        selected.add(option)
      }

      let nextOptions = Array.from(selected)
      if (!allowEmpty && nextOptions.length === 0) {
        const [fallback] = override.options
        nextOptions = fallback !== undefined ? [fallback] : []
      }

      return {
        ...prev,
        [id]: {
          ...override,
          options: nextOptions,
        },
      }
    })
  }

  const handleRun = async () => {
    if (!selectedStrategy) {
      setError('Select a saved strategy to run optimization')
      return
    }
    if (selectedSymbols.length === 0 || selectedTimeframes.length === 0) {
      setError('Select at least one symbol and timeframe')
      return
    }

    if (preparedOptimizerOverrides.invalidReasons.length > 0) {
      setError(preparedOptimizerOverrides.invalidReasons.join(' '))
      return
    }

    if (preparedOptimizerOverrides.enabled.length === 0) {
      setError('Enable at least one parameter to optimize')
      return
    }

    if (optimizerSpaceEstimate.exceedsBackendLimit) {
      const topContributors = optimizerSpaceEstimate.topDimensions
        .map((item) => `${item.id}=${formatPresetCount(item.count)}`)
        .join(', ')
      setError(
        `Optimizer request is too large before launch: estimated ${formatPresetCount(
          optimizerSpaceEstimate.inputCombinations
        )} input combinations x ${formatPresetCount(
          optimizerSpaceEstimate.marketSlots
        )} symbol/timeframe slots = ${formatPresetCount(
          optimizerSpaceEstimate.totalConfigs
        )} total configs. Main contributors: ${topContributors}.`
      )
      return
    }

    setIsRunning(true)
    setError(null)
    setResults([])
    setRunError(null)

    try {
      const from = parseDateInput(rangeFrom)
      const to = parseDateInput(rangeTo)
      const range = from && to ? { from, to } : undefined

      const effectiveExecMode =
        execModes.find((mode) => mode.value === execMode)?.disabled ? 'cpu' : execMode

      const response = await api.optimizerRun({
        name: selectedStrategy.name,
        code: selectedStrategy.code,
        symbols: selectedSymbols,
        timeframes: selectedTimeframes,
        range,
        param_overrides: preparedOptimizerOverrides.overrides,
        top_k: topK,
        sort_by: sortBy,
        execution_mode: effectiveExecMode,
      })

      setActiveRunId(response.run_id)
      setRunStatus(response.status)
      setRunProgress(0)
      lastDetailRunIdRef.current = null
      setRunHistory((prev) => [
        {
          id: response.run_id,
          name: selectedStrategy.name,
          status: response.status,
          request_summary: {
            symbols: selectedSymbols,
            timeframes: selectedTimeframes,
            range: range ?? null,
            execution_mode: effectiveExecMode,
            sort_by: sortBy,
            top_k: topK,
            param_count: preparedOptimizerOverrides.enabled.length,
          },
          result_summary: null,
          error: null,
          queue_position: null,
          eta_ms: null,
          created_at: Date.now(),
          queued_at: response.queued_at,
          total_configs: null,
          processed_configs: 0,
          progress: 0,
          execution_time_ms: null,
          started_at: null,
          finished_at: null,
        },
        ...prev,
      ])
      setIsRunModalOpen(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Optimization failed')
      setIsRunning(false)
    }
  }

  const handleCancel = async (runId = activeRunId) => {
    if (!runId) return
    setRunStatus('canceling')
    try {
      const response = await api.optimizerCancel(runId)
      setRunStatus(response.status)
      setRunHistory((prev) =>
        prev.map((run) =>
          run.id === runId
            ? { ...run, status: response.status }
            : run
        )
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to cancel optimizer run')
    }
  }

  const handleDeleteRun = async () => {
    if (!deleteCandidate) return
    setIsDeletingRun(true)
    try {
      await api.optimizerDelete(deleteCandidate.id)
      setRunHistory((prev) => prev.filter((run) => run.id !== deleteCandidate.id))
      if (activeRunId === deleteCandidate.id) {
        setActiveRunId(null)
        setResults([])
        setRunStatus(null)
        setRunProgress(null)
        setRunError(null)
        setTotalConfigs(0)
        setExecutionTime(0)
      }
      setDeleteCandidate(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete optimizer run')
    } finally {
      setIsDeletingRun(false)
    }
  }

  const handleSelectRun = async (runId: string) => {
    setActiveRunId(runId)
    setSelectedIndex(null)
    lastDetailRunIdRef.current = null
    await loadRunDetail(runId)
  }

  const activeRunSpeed = activeRunSummary
    ? estimateRunSpeed(activeRunSummary, statusClock)
    : null
  const activeRunEtaMs = activeRunSummary
    ? activeRunSummary.eta_ms ??
      (activeRunSummary.status === 'running' || activeRunSummary.status === 'canceling'
      ? estimateRunningEtaMs(activeRunSummary, statusClock)
      : queueTimingByRunId.get(activeRunSummary.id)?.etaMs ?? null)
    : null
  const activeRunQueuePosition = activeRunSummary
    ? activeRunSummary.queue_position ?? queueTimingByRunId.get(activeRunSummary.id)?.position ?? null
    : null

  const shouldShowResultsPanel = results.length > 0 || Boolean(resultsPortal)
  const resultsPanel = shouldShowResultsPanel ? (
    <Panel className={`flex flex-col ${resultsPortal ? 'h-full min-h-0' : ''}`}>
      <PanelHeader className="px-4 py-3">
        <PanelTitle>
          {totalConfigs > 0
            ? `Results (${results.length} of ${totalConfigs} configs)`
            : `Results (${results.length})`}
        </PanelTitle>
        {executionTime > 0 && (
          <span className="text-sm text-muted-foreground">{executionTime}ms</span>
        )}
      </PanelHeader>
      {results.length > 0 ? (
        <div className="flex-1 min-h-0 overflow-auto">
          <table className="w-full text-sm">
            <thead className="bg-secondary">
              <tr>
                <th className="px-3 py-2 text-left">#</th>
                <th className="px-3 py-2 text-left">Symbol</th>
                <th className="px-3 py-2 text-left">TF</th>
                <th className="px-3 py-2 text-left">Params</th>
                <th className="px-3 py-2 text-right">Return %</th>
                <th className="px-3 py-2 text-right">Trades</th>
                <th className="px-3 py-2 text-right">Win %</th>
                <th className="px-3 py-2 text-right">DD %</th>
                <th className="px-3 py-2 text-right">Sharpe</th>
                <th className="px-3 py-2 text-right">PF</th>
              </tr>
            </thead>
            <tbody>
                {results.map((r, i) => (
                  <tr
                    key={`${activeRunId ?? 'static'}-${i}`}
                    className={`border-t border-border transition-colors hover:bg-secondary/40 ${
                      selectedIndex === i
                        ? 'bg-primary/10 ring-1 ring-inset ring-primary/30'
                        : ''
                    }`}
                    onClick={() => {
                      setSelectedIndex(i)
                      onSelectResult?.(r)
                    }}
                  >
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-2">
                        <span>{i + 1}</span>
                        {selectedIndex === i && (
                          <span className="surface-chip">
                            <strong>Selected</strong>
                          </span>
                        )}
                      </div>
                    </td>
                  <td className="px-3 py-2">{r.symbol}</td>
                  <td className="px-3 py-2">{r.timeframe}</td>
                  <td className="px-3 py-2 font-mono text-xs">
                    {Object.entries(r.inputs)
                      .map(([k, v]) => `${k}=${v}`)
                      .join(', ')}
                  </td>
                  <td
                    className={`px-3 py-2 text-right ${
                      r.total_return_pct >= 0
                        ? 'text-[hsl(var(--tv-green))]'
                        : 'text-[hsl(var(--tv-red))]'
                    }`}
                  >
                    {r.total_return_pct.toFixed(2)}%
                  </td>
                  <td className="px-3 py-2 text-right">{r.num_trades}</td>
                  <td className="px-3 py-2 text-right">
                    {(r.win_rate > 1 ? r.win_rate : r.win_rate * 100).toFixed(1)}%
                  </td>
                  <td className="px-3 py-2 text-right text-[hsl(var(--tv-red))]">
                    {r.max_drawdown_pct.toFixed(2)}%
                  </td>
                  <td className="px-3 py-2 text-right">{r.sharpe_ratio.toFixed(2)}</td>
                  <td className="px-3 py-2 text-right">{(r.profit_factor ?? 0).toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <PanelContent className="text-sm text-muted-foreground">
          No results yet.
        </PanelContent>
      )}
    </Panel>
  ) : null

  const historyPanel = (
    <Panel className={`flex flex-col ${historyPortal ? 'h-full min-h-0' : ''}`}>
      <PanelHeader className="px-4 py-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <History size={16} className="text-muted-foreground" />
            <PanelTitle>Run History</PanelTitle>
          </div>
          {isLoadingRuns && <span className="text-xs text-muted-foreground">Loading...</span>}
        </div>
      </PanelHeader>
      {runHistory.length === 0 ? (
        <PanelContent className="text-sm text-muted-foreground">No runs yet.</PanelContent>
      ) : (
        <div className="flex-1 min-h-0 space-y-3 overflow-auto px-4 pb-4">
          {runHistory.map((run) => {
            const progressValue = computeRunProgressValue(run)
            const queueTiming = queueTimingByRunId.get(run.id)
            const runSpeed =
              run.status === 'running' || run.status === 'canceling'
                ? estimateRunSpeed(run, statusClock)
                : null
            const runEtaMs =
              run.eta_ms ??
              (run.status === 'running' || run.status === 'canceling'
                ? estimateRunningEtaMs(run, statusClock)
                : queueTiming?.etaMs ?? null)
            const canCancel = run.status === 'queued' || run.status === 'running' || run.status === 'canceling'
            const canDelete = !canCancel

            return (
              <button
                key={run.id}
                type="button"
                onClick={() => handleSelectRun(run.id)}
                className={`w-full rounded-[22px] border px-4 py-4 text-left transition ${
                  run.id === activeRunId
                    ? 'border-primary/40 bg-[hsl(var(--surface-soft)/0.72)] shadow-[0_12px_30px_hsl(var(--shadow)/0.16)]'
                    : 'border-border/70 bg-[hsl(var(--surface-soft)/0.38)] hover:border-primary/20 hover:bg-[hsl(var(--surface-soft)/0.55)]'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-foreground">
                      {run.name ?? `Run ${run.id.slice(0, 8)}`}
                    </div>
                    <div className="mt-1 text-[11px] uppercase tracking-[0.16em] text-muted-foreground">
                      {run.status}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {canCancel && (
                      <Button
                        variant="outline"
                        size="xs"
                        onClick={(event) => {
                          event.stopPropagation()
                          setActiveRunId(run.id)
                          void handleCancel(run.id)
                        }}
                      >
                        Cancel
                      </Button>
                    )}
                    {canDelete && (
                      <Button
                        variant="danger"
                        size="xs"
                        onClick={(event) => {
                          event.stopPropagation()
                          setDeleteCandidate(run)
                        }}
                      >
                        <Trash2 size={12} />
                        Delete
                      </Button>
                    )}
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-1 gap-2 text-xs text-muted-foreground">
                  <div className="flex items-start justify-between gap-3">
                    <span>Pairs</span>
                    <span className="text-right text-foreground">
                      {formatListLabel(run.request_summary?.symbols, 'Not available')}
                    </span>
                  </div>
                  <div className="flex items-start justify-between gap-3">
                    <span>Timeframes</span>
                    <span className="text-right text-foreground">
                      {formatListLabel(run.request_summary?.timeframes, 'Not available')}
                    </span>
                  </div>
                  <div className="flex items-start justify-between gap-3">
                    <span>Date range</span>
                    <span className="text-right text-foreground">
                      {formatDateRangeLabel(run.request_summary?.range)}
                    </span>
                  </div>
                  <div className="flex items-start justify-between gap-3">
                    <span>Combinations</span>
                    <span className="text-right text-foreground">
                      {run.total_configs != null
                        ? formatPresetCount(run.total_configs)
                        : 'Estimating...'}
                    </span>
                  </div>
                  <div className="flex items-start justify-between gap-3">
                    <span>Runtime</span>
                    <span className="text-right text-foreground">
                      {formatDurationMs(run.execution_time_ms)}
                    </span>
                  </div>
                </div>

                {(run.status === 'queued' || run.status === 'running' || run.status === 'canceling') && (
                  <div className="mt-3 space-y-2">
                    {progressValue != null && (run.status === 'running' || run.status === 'canceling') && (
                      <>
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-muted-foreground">Progress</span>
                          <span className="font-medium text-foreground">
                            {(progressValue * 100).toFixed(1)}%
                          </span>
                        </div>
                        <div className="h-2 overflow-hidden rounded-full bg-[hsl(var(--surface-soft)/0.9)]">
                          <div
                            className="h-full rounded-full bg-[linear-gradient(90deg,hsl(var(--primary)),hsl(var(--tv-blue)))]"
                            style={{ width: `${Math.max(0, Math.min(100, progressValue * 100))}%` }}
                          />
                        </div>
                      </>
                    )}

                    <div className="grid grid-cols-1 gap-2 text-xs text-muted-foreground">
                      {run.status === 'queued' && (
                        <>
                          <div className="flex items-center justify-between gap-3">
                            <span>Queue position</span>
                            <span className="font-medium text-foreground">
                              {run.queue_position ?? queueTiming?.position ?? '--'}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-3">
                            <span>Approx. start</span>
                            <span className="font-medium text-foreground">
                              {formatDurationMs(runEtaMs)}
                            </span>
                          </div>
                        </>
                      )}
                      {(run.status === 'running' || run.status === 'canceling') && (
                        <>
                          <div className="flex items-center justify-between gap-3">
                            <span>Speed</span>
                            <span className="font-medium text-foreground">
                              {runSpeed ? `${formatSignedMetric(runSpeed, 1)} presets/s` : '--'}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-3">
                            <span>Approx. finish</span>
                            <span className="font-medium text-foreground">
                              {formatDurationMs(runEtaMs)}
                            </span>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                )}

                {run.status === 'completed' && run.result_summary && (
                  <div className="mt-3 grid grid-cols-3 gap-2">
                    <div className="rounded-xl border border-border/60 bg-background/20 px-3 py-2">
                      <div className="text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
                        Max Profit
                      </div>
                      <div className="mt-1 text-sm font-semibold text-foreground">
                        {formatSignedMetric(run.result_summary.net_profit, 2)}
                      </div>
                    </div>
                    <div className="rounded-xl border border-border/60 bg-background/20 px-3 py-2">
                      <div className="text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
                        Win Rate
                      </div>
                      <div className="mt-1 text-sm font-semibold text-foreground">
                        {formatWinRate(run.result_summary.win_rate)}
                      </div>
                    </div>
                    <div className="rounded-xl border border-border/60 bg-background/20 px-3 py-2">
                      <div className="text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
                        Drawdown
                      </div>
                      <div className="mt-1 text-sm font-semibold text-foreground">
                        {formatSignedMetric(run.result_summary.max_drawdown_pct, 2, '%')}
                      </div>
                    </div>
                  </div>
                )}

                {run.error && (
                  <div className="mt-3 rounded-xl border border-[hsl(var(--tv-red)/0.35)] bg-[hsl(var(--tv-red)/0.12)] px-3 py-2 text-xs text-[hsl(var(--tv-red))]">
                    {run.error}
                  </div>
                )}
              </button>
            )
          })}
        </div>
      )}
    </Panel>
  )

  const detailPanel = selectedResultView ? (
    <Panel className="h-full">
      <PanelHeader>
        <PanelTitle>Selected result</PanelTitle>
      </PanelHeader>
      <PanelContent className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div className="shell-panel-soft rounded-[18px] p-3">
            <div className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
              Symbol
            </div>
            <div className="mt-2 text-sm font-semibold text-foreground">
              {selectedResultView.symbol ?? '--'}
            </div>
          </div>
          <div className="shell-panel-soft rounded-[18px] p-3">
            <div className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
              Timeframe
            </div>
            <div className="mt-2 text-sm font-semibold text-foreground">
              {selectedResultView.timeframe ?? '--'}
            </div>
          </div>
          <div className="shell-panel-soft rounded-[18px] p-3">
            <div className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
              Return %
            </div>
            <div className="mt-2 text-sm font-semibold text-foreground">
              {typeof selectedResultView.total_return_pct === 'number'
                ? selectedResultView.total_return_pct.toFixed(2)
                : '--'}
            </div>
          </div>
          <div className="shell-panel-soft rounded-[18px] p-3">
            <div className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
              Sharpe
            </div>
            <div className="mt-2 text-sm font-semibold text-foreground">
              {typeof selectedResultView.sharpe_ratio === 'number'
                ? selectedResultView.sharpe_ratio.toFixed(2)
                : '--'}
            </div>
          </div>
          <div className="shell-panel-soft rounded-[18px] p-3">
            <div className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
              Profit factor
            </div>
            <div className="mt-2 text-sm font-semibold text-foreground">
              {typeof selectedResultView.profit_factor === 'number'
                ? selectedResultView.profit_factor.toFixed(2)
                : '--'}
            </div>
          </div>
          <div className="shell-panel-soft rounded-[18px] p-3">
            <div className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
              Win rate
            </div>
            <div className="mt-2 text-sm font-semibold text-foreground">
              {typeof selectedResultView.win_rate === 'number'
                ? formatWinRate(selectedResultView.win_rate)
                : '--'}
            </div>
          </div>
        </div>

        <div>
          <div className="mb-2 text-sm font-semibold text-foreground">Parameter preset</div>
          <div className="space-y-2">
            {Object.entries(selectedResultView.inputs ?? {}).length === 0 ? (
              <div className="text-xs text-muted-foreground">No parameter overrides in this result.</div>
            ) : (
              Object.entries(selectedResultView.inputs ?? {}).map(([key, value]) => (
                <div
                  key={key}
                  className="flex items-center justify-between rounded-2xl border border-border/70 bg-[hsl(var(--surface-soft)/0.35)] px-3 py-2 text-xs"
                >
                  <span className="text-muted-foreground">{key}</span>
                  <span className="font-medium text-foreground">{String(value)}</span>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2">
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              if (!selectedResult) return
              onSelectResult?.(selectedResult)
            }}
          >
            Backtest selected result
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              if (!selectedStrategy || !selectedResultView) return
              setCurrentStrategy(selectedStrategy)
              setCode(selectedStrategy.code)
              if (selectedResultView.symbol) setSymbol(selectedResultView.symbol)
              if (selectedResultView.timeframe) setTimeframe(selectedResultView.timeframe)
              setInputValues((selectedResultView.inputs as Record<string, unknown>) ?? {})
              onOpenStudio?.()
            }}
          >
            Open in Studio
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              if (!selectedStrategy || !selectedResultView.symbol || !selectedResultView.timeframe) {
                return
              }
              setBotDraft({
                strategyId: selectedStrategy.id,
                symbol: selectedResultView.symbol,
                timeframe: selectedResultView.timeframe,
                inputs: (selectedResultView.inputs as Record<string, unknown>) ?? {},
              })
              onCreateBot?.()
            }}
          >
            Create bot from result
          </Button>
        </div>
      </PanelContent>
    </Panel>
  ) : (
    <Panel className="h-full">
      <PanelHeader>
        <PanelTitle>Selected result</PanelTitle>
      </PanelHeader>
      <PanelContent className="text-sm text-muted-foreground">
        Run optimization to inspect a configuration here.
      </PanelContent>
    </Panel>
  )

  const resultsNode =
    resultsPanel && resultsPortal ? createPortal(resultsPanel, resultsPortal) : resultsPanel
  const detailNode = detailPortal ? createPortal(detailPanel, detailPortal) : detailPanel
  const historyNode = historyPortal ? createPortal(historyPanel, historyPortal) : historyPanel
  const optimizerSpaceTopContributors = optimizerSpaceEstimate.topDimensions
    .map((item) => `${item.label}: ${formatPresetCount(item.count)}`)
    .join(' | ')
  const isRunBlockedByPreflight =
    preparedOptimizerOverrides.invalidReasons.length > 0 || optimizerSpaceEstimate.exceedsBackendLimit

  const scopeSummaryRows = [
    {
      label: 'Strategy',
      value: selectedStrategy?.name ?? 'Not selected',
    },
    {
      label: 'Scope',
      value: `${selectedSymbols.length} symbols / ${selectedTimeframes.length} timeframes`,
    },
    {
      label: 'Parameters',
      value: `${preparedOptimizerOverrides.enabled.length} active`,
      description: `${formatPresetCount(estimatedPresetCount)} preset combinations`,
    },
    {
      label: 'Total jobs',
      value: formatPresetCount(estimatedTotalJobs),
      description: 'across symbols/timeframes',
    },
    {
      label: 'Date range',
      value:
        rangeFrom && rangeTo
          ? `${formatDateTimeDisplay(rangeFrom)} - ${formatDateTimeDisplay(rangeTo)}`
          : 'Open range',
    },
  ]

  const content = (
    <div
      className={
        embedded
          ? `fixed inset-0 z-40 flex items-center justify-center bg-[hsl(var(--shadow)/0.72)] px-4 py-6 transition-opacity ${
              isRunModalOpen ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0'
            }`
          : 'fixed inset-0 z-50 flex items-center justify-center bg-[hsl(var(--shadow)/0.7)]'
      }
      onClick={() => {
        if (embedded) setIsRunModalOpen(false)
      }}
    >
      <div
        className="w-[min(1100px,96vw)] max-h-[92vh]"
        onClick={(event) => event.stopPropagation()}
      >
        <Panel className="flex max-h-[92vh] flex-col overflow-hidden">
          <PanelHeader className="border-b border-border/70 px-5 py-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <PanelTitle>New Optimizer Run</PanelTitle>
                <div className="mt-1 text-xs text-muted-foreground">
                  Configure strategy, scope, parameter grid, and execution mode.
                </div>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  if (embedded) {
                    setIsRunModalOpen(false)
                  } else {
                    _onClose?.()
                  }
                }}
              >
                <X size={16} />
                Close
              </Button>
            </div>
          </PanelHeader>
      <PanelContent className="flex-1 overflow-auto space-y-4">
        <Panel>
          <PanelContent className="space-y-2">
            <div className="text-sm font-semibold">Strategy source</div>
            {strategies.length === 0 ? (
              <div className="text-sm text-muted-foreground">
                No saved strategies. Save one in the editor first.
              </div>
            ) : (
              <div ref={strategyMenuRef} className="relative">
                <button
                  type="button"
                  ref={strategyMenuTriggerRef}
                  onClick={() => setStrategyMenuOpen((prev) => !prev)}
                  className="flex h-11 w-full items-center justify-between rounded-xl border border-border/85 bg-[hsl(var(--surface-soft)/0.72)] px-3.5 text-sm"
                  aria-label="Saved strategy"
                  aria-expanded={strategyMenuOpen}
                >
                  <span className="truncate">{selectedStrategy?.name ?? 'Select a strategy'}</span>
                  <ChevronDown size={16} className="text-muted-foreground" />
                </button>
                {strategyMenuOpen &&
                  strategyMenuStyle &&
                  createPortal(
                    <div
                      ref={strategyMenuPopoverRef}
                      style={{
                        position: 'fixed',
                        top: strategyMenuStyle.top,
                        left: strategyMenuStyle.left,
                        width: strategyMenuStyle.width,
                        zIndex: 60,
                      }}
                      className="shell-panel rounded-[20px] border border-[hsl(var(--panel-border))] bg-[hsl(var(--panel-bg))] shadow-xl"
                    >
                      <div className="flex items-center justify-between px-3 py-2 text-[11px] text-muted-foreground border-b border-border/70">
                        <span>{strategies.length} strategies</span>
                      </div>
                      <div className="max-h-60 overflow-auto py-1">
                        {strategies.map((strategy) => {
                          const isSelected = strategy.id === selectedStrategyId
                          return (
                            <button
                              type="button"
                              key={strategy.id}
                              onClick={() => {
                                setSelectedStrategyId(strategy.id)
                                setStrategyMenuOpen(false)
                              }}
                              className={`w-full px-3 py-2 text-left text-sm transition ${
                                isSelected
                                  ? 'bg-[hsl(var(--surface-soft)/0.45)]'
                                  : 'hover:bg-[hsl(var(--surface-soft)/0.35)]'
                              }`}
                            >
                              {strategy.name}
                            </button>
                          )
                        })}
                      </div>
                    </div>,
                    document.body
                  )}
              </div>
            )}
          </PanelContent>
        </Panel>

        <Panel>
          <PanelContent className="p-0">
            <div className="divide-y divide-border">
              {scopeSummaryRows.map((row) => (
                <div
                  key={row.label}
                  className="grid grid-cols-[125px_1fr] items-start gap-2 px-3 py-2 text-xs md:text-sm"
                >
                  <span className="text-xs uppercase tracking-[0.16em] text-muted-foreground">
                    {row.label}
                  </span>
                  <div>
                    <div className="text-right text-sm font-semibold text-foreground break-words">
                      {row.value}
                    </div>
                    {row.description ? (
                      <div className="text-right text-xs leading-tight text-muted-foreground">
                        {row.description}
                      </div>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          </PanelContent>
        </Panel>

        <Panel>
          <PanelContent className="space-y-3">
            <div>
              <div className="text-sm font-semibold text-foreground">Optimization preflight</div>
              <div className="text-xs text-muted-foreground">
                Estimate the grid size before the backend queues the run.
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              <div className="shell-panel-soft rounded-[18px] p-3">
                <div className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
                  Input combinations
                </div>
                <div className="mt-2 text-base font-semibold text-foreground">
                  {formatPresetCount(optimizerSpaceEstimate.inputCombinations)}
                </div>
              </div>
              <div className="shell-panel-soft rounded-[18px] p-3">
                <div className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
                  Symbol/timeframe slots
                </div>
                <div className="mt-2 text-base font-semibold text-foreground">
                  {formatPresetCount(optimizerSpaceEstimate.marketSlots)}
                </div>
                <div className="mt-1 text-xs text-muted-foreground">
                  {selectedSymbols.length} symbols x {selectedTimeframes.length} timeframes
                </div>
              </div>
              <div className="shell-panel-soft rounded-[18px] p-3">
                <div className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
                  Estimated total configs
                </div>
                <div className="mt-2 text-base font-semibold text-foreground">
                  {formatPresetCount(optimizerSpaceEstimate.totalConfigs)}
                </div>
              </div>
            </div>

            {!selectedStrategy ? (
              <div className="rounded-xl border border-border/70 bg-[hsl(var(--surface-soft)/0.35)] px-3 py-2 text-xs text-muted-foreground">
                Select a saved strategy to compute the optimizer preflight.
              </div>
            ) : preparedOptimizerOverrides.invalidReasons.length > 0 ? (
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
                <div className="font-semibold">
                  This run will be rejected before start because the grid is too large
                </div>
                <div className="mt-1">
                  Estimated {formatPresetCount(optimizerSpaceEstimate.inputCombinations)} input
                  combinations x {formatPresetCount(optimizerSpaceEstimate.marketSlots)} market
                  slots = {formatPresetCount(optimizerSpaceEstimate.totalConfigs)} total configs.
                </div>
                {optimizerSpaceTopContributors && (
                  <div className="mt-2 text-[hsl(var(--tv-red))]">
                    Main contributors: {optimizerSpaceTopContributors}
                  </div>
                )}
              </div>
            ) : optimizerSpaceEstimate.isLarge ? (
              <div className="rounded-xl border border-border/70 bg-[hsl(var(--surface-soft)/0.42)] px-3 py-2 text-xs text-muted-foreground">
                <div className="font-semibold text-foreground">Large but valid grid</div>
                <div className="mt-1">
                  The backend should accept this run, but the search space is already large and can
                  take noticeable time.
                </div>
                {optimizerSpaceTopContributors && (
                  <div className="mt-2">Main contributors: {optimizerSpaceTopContributors}</div>
                )}
              </div>
            ) : (
              <div className="rounded-xl border border-border/70 bg-[hsl(var(--surface-soft)/0.35)] px-3 py-2 text-xs text-muted-foreground">
                {optimizerSpaceTopContributors
                  ? `Main contributors: ${optimizerSpaceTopContributors}`
                  : 'The current grid size is small enough to queue normally.'}
              </div>
            )}
          </PanelContent>
        </Panel>

        <Panel>
          <PanelContent className="grid grid-cols-1 gap-4 lg:grid-cols-2">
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
              <label className="block text-sm font-semibold">Timeframes</label>
              <div ref={timeframeMenuRef} className="relative">
                <button
                  type="button"
                  ref={timeframeMenuTriggerRef}
                  onClick={() => setTimeframeMenuOpen((prev) => !prev)}
                  className="flex h-11 w-full items-center justify-between rounded-xl border border-border/85 bg-[hsl(var(--surface-soft)/0.72)] px-3.5 text-sm"
                >
                  <span className="truncate">{timeframeSummary}</span>
                  <ChevronDown size={16} className="text-muted-foreground" />
                </button>
                {timeframeMenuOpen &&
                  timeframeMenuStyle &&
                  createPortal(
                    <div
                      ref={timeframeMenuPopoverRef}
                      style={{
                        position: 'fixed',
                        top: timeframeMenuStyle.top,
                        left: timeframeMenuStyle.left,
                        width: timeframeMenuStyle.width,
                        zIndex: 60,
                      }}
                      className="shell-panel rounded-[20px] border border-[hsl(var(--panel-border))] bg-[hsl(var(--panel-bg))] shadow-xl"
                    >
                      <div className="flex items-center justify-between px-3 py-2 text-[11px] text-muted-foreground border-b border-border/70">
                        <span>{selectedTimeframes.length} selected</span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setSelectedTimeframes(availableTimeframes)}
                            className="text-[11px] text-foreground hover:text-primary"
                          >
                            All
                          </button>
                          <button
                            type="button"
                            onClick={() => setSelectedTimeframes([])}
                            className="text-[11px] text-muted-foreground hover:text-foreground"
                          >
                            Clear
                          </button>
                        </div>
                      </div>
                      <div className="max-h-52 overflow-auto py-1">
                        {availableTimeframes.map((tf) => {
                          const isSelected = selectedTimeframes.includes(tf)
                          return (
                            <label
                              key={tf}
                              className={`flex items-center gap-2 px-3 py-2 text-sm cursor-pointer transition ${
                                isSelected
                                  ? 'bg-[hsl(var(--surface-soft)/0.45)] text-foreground'
                                  : 'hover:bg-[hsl(var(--surface-soft)/0.35)]'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => toggleTimeframe(tf)}
                                className="rounded border-border/70"
                              />
                              <div className="flex w-full items-center justify-between gap-3">
                                <span>{formatTimeframeLabel(tf)}</span>
                                <span className="text-xs text-muted-foreground">{tf}</span>
                              </div>
                            </label>
                          )
                        })}
                      </div>
                    </div>,
                    document.body
                  )}
              </div>
            </div>
          </PanelContent>
        </Panel>

        <Panel>
          <PanelContent className="grid grid-cols-2 gap-4">
            <div>
              <label className="mb-2 block text-sm font-semibold">From</label>
              <DateTimePicker
                value={rangeFrom}
                onChange={setRangeFrom}
                placeholder="Select date & time"
              />
            </div>
            <div>
              <label className="mb-2 block text-sm font-semibold">To</label>
              <DateTimePicker
                value={rangeTo}
                onChange={setRangeTo}
                placeholder="Select date & time"
              />
            </div>
          </PanelContent>
        </Panel>

          <Panel>
            <button
              onClick={() => setShowParams(!showParams)}
              className="w-full flex items-center justify-between px-4 py-4 hover:bg-secondary/30"
            >
              <span className="font-semibold">
                Parameter Ranges {inputSchema.length > 0 && `(${inputSchema.length})`}
              </span>
              {isLoadingInputs ? (
                <Loader2 size={16} className="animate-spin" />
              ) : showParams ? (
                <ChevronUp size={16} />
              ) : (
                <ChevronDown size={16} />
              )}
            </button>
            {showParams && (
              <PanelContent className="border-t border-border space-y-3">
                {inputSchema.map((input) => (
                  <div
                    key={input.id}
                    className="grid gap-3 md:grid-cols-[minmax(0,1fr)_auto] md:items-start"
                  >
                    {(() => {
                      const override = paramOverrides[input.id]
                      const isEnabled = override?.enabled ?? false
                      const isNumeric = override?.kind === 'numeric'
                      const isSelect = override?.kind === 'select'
                      const allOptions = buildSelectOptions(input)
                      const isBoolean = isBooleanInputType(input.param_type)

                      return (
                        <>
                          <label className="flex items-start gap-2">
                            <input
                              type="checkbox"
                              checked={isEnabled}
                              disabled={!override || override.kind === 'readonly'}
                              onChange={(event) =>
                                setParamEnabled(input.id, event.target.checked)
                              }
                              className="mt-1 rounded"
                            />
                            <span className="text-sm leading-snug">{input.title || input.id}</span>
                          </label>
                          {isEnabled && isNumeric && (
                            <div className="grid grid-cols-[88px_20px_88px_36px_64px] items-center gap-2 text-sm">
                              <Input
                                type="number"
                                value={override.min ?? 0}
                                onChange={(event) =>
                                  updateNumericOverride(
                                    input.id,
                                    'min',
                                    Number.isFinite(parseFloat(event.target.value))
                                      ? parseFloat(event.target.value)
                                      : override.min
                                  )
                                }
                                size="sm"
                                className="w-full"
                                placeholder="Min"
                              />
                              <span className="text-xs text-muted-foreground">to</span>
                              <Input
                                type="number"
                                value={override.max ?? 100}
                                onChange={(event) =>
                                  updateNumericOverride(
                                    input.id,
                                    'max',
                                    Number.isFinite(parseFloat(event.target.value))
                                      ? parseFloat(event.target.value)
                                      : override.max
                                  )
                                }
                                size="sm"
                                className="w-full"
                                placeholder="Max"
                              />
                              <span className="text-xs text-muted-foreground">step</span>
                              <Input
                                type="number"
                                value={override.step ?? 1}
                                onChange={(event) =>
                                  updateNumericOverride(
                                    input.id,
                                    'step',
                                    Number.isFinite(parseFloat(event.target.value))
                                      ? parseFloat(event.target.value)
                                      : override.step
                                  )
                                }
                                size="sm"
                                className="w-full"
                                placeholder="Step"
                              />
                            </div>
                          )}
                          {isEnabled && isSelect && (
                            <div className="flex flex-wrap items-center gap-1.5">
                              {allOptions.map((option) => {
                                const isSelected = override.options.some(
                                  (selected) => optionValueKey(selected) === optionValueKey(option)
                                )
                                return (
                                  <button
                                    type="button"
                                    key={optionValueKey(option)}
                                    onClick={() => toggleSelectOption(input.id, option, isBoolean)}
                                    className={`rounded-full border px-3 py-1.5 text-xs transition ${
                                      isSelected
                                        ? 'border-[hsl(var(--primary))] bg-[hsl(var(--primary))] text-[hsl(var(--primary-foreground))]'
                                        : 'border-[hsl(var(--border))] bg-[hsl(var(--accent))] text-[hsl(var(--foreground))]'
                                    }`}
                                  >
                                    {optionLabel(option)}
                                  </button>
                                )
                              })}
                              {allOptions.length === 0 && (
                                <span className="text-xs text-muted-foreground">No selectable values</span>
                              )}
                            </div>
                          )}
                          {(!override || override.kind === 'readonly') && (
                            <div className="text-xs text-muted-foreground">
                              Fixed in strategy inputs
                            </div>
                          )}
                        </>
                      )
                    })()}
                  </div>
                ))}
              </PanelContent>
            )}
          </Panel>

          <Panel>
            <PanelContent className="space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2">
                <label className="text-sm font-semibold">Mode:</label>
                <div ref={modeMenuRef} className="relative">
                  <button
                    type="button"
                    ref={modeMenuTriggerRef}
                    onClick={() => setModeMenuOpen((prev) => !prev)}
                    className="flex h-9 min-w-[170px] items-center justify-between rounded-xl border border-border/85 bg-[hsl(var(--surface-soft)/0.72)] px-3.5 text-sm"
                    title={execModes.find((m) => m.value === execMode)?.description}
                    aria-expanded={modeMenuOpen}
                  >
                    <span>{execModes.find((m) => m.value === execMode)?.label ?? 'Mode'}</span>
                    <ChevronDown size={16} className="text-muted-foreground" />
                  </button>
                  {modeMenuOpen &&
                    modeMenuStyle &&
                    createPortal(
                      <div
                        ref={modeMenuPopoverRef}
                        style={{
                          position: 'fixed',
                          top: modeMenuStyle.top,
                          left: modeMenuStyle.left,
                          width: modeMenuStyle.width,
                          zIndex: 60,
                        }}
                        className="shell-panel rounded-[20px] border border-[hsl(var(--panel-border))] bg-[hsl(var(--panel-bg))] shadow-xl"
                      >
                        <div className="max-h-60 overflow-auto py-1">
                          {execModes.map((mode) => (
                            <button
                              key={mode.value}
                              type="button"
                              onClick={() => {
                                if (mode.disabled) return
                                setExecMode(mode.value)
                                setModeMenuOpen(false)
                              }}
                              disabled={mode.disabled}
                              className={`w-full px-3 py-2 text-left text-sm transition ${
                                execMode === mode.value
                                  ? 'bg-[hsl(var(--surface-soft)/0.45)]'
                                  : 'hover:bg-[hsl(var(--surface-soft)/0.35)]'
                              } ${mode.disabled ? 'text-muted-foreground/55 cursor-not-allowed' : ''}`}
                            >
                              <div className="font-medium">{mode.label}</div>
                              <div className="mt-0.5 text-xs text-muted-foreground">
                                {mode.description}
                              </div>
                            </button>
                          ))}
                        </div>
                      </div>,
                      document.body
                    )}
                </div>
              </div>
              {gpuModeStatus.disabled && (
                <div className="w-full rounded-xl border border-border/70 bg-[hsl(var(--surface-soft)/0.42)] px-3 py-2">
                  <div className="text-xs font-semibold text-foreground">
                    Why GPU optimization is disabled
                  </div>
                  <div className="mt-1 text-xs text-muted-foreground">
                    {gpuModeStatus.summary}
                  </div>
                  <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
                    {gpuModeStatus.details.map((detail, index) => (
                      <li key={`${index}-${detail}`}>{detail}</li>
                    ))}
                  </ul>
                </div>
              )}
              <div className="flex items-center gap-2">
                <label className="text-sm font-semibold">Top K:</label>
                <Input
                  type="number"
                    value={topK}
                    onChange={(e) => setTopK(parseInt(e.target.value) || 20)}
                    size="sm"
                    className="h-9 w-20"
                  />
                </div>
              <div className="flex items-center gap-2">
                <label className="text-sm font-semibold">Sort by:</label>
                <div ref={sortMenuRef} className="relative">
                  <button
                    type="button"
                    ref={sortMenuTriggerRef}
                    onClick={() => setSortMenuOpen((prev) => !prev)}
                    className="flex h-9 min-w-[185px] items-center justify-between rounded-xl border border-border/85 bg-[hsl(var(--surface-soft)/0.72)] px-3.5 text-sm"
                    aria-expanded={sortMenuOpen}
                  >
                    <span>{SORT_OPTIONS.find((opt) => opt.value === sortBy)?.label ?? 'Sort by'}</span>
                    <ChevronDown size={16} className="text-muted-foreground" />
                  </button>
                  {sortMenuOpen &&
                    sortMenuStyle &&
                    createPortal(
                      <div
                        ref={sortMenuPopoverRef}
                        style={{
                          position: 'fixed',
                          top: sortMenuStyle.top,
                          left: sortMenuStyle.left,
                          width: sortMenuStyle.width,
                          zIndex: 60,
                        }}
                        className="shell-panel rounded-[20px] border border-[hsl(var(--panel-border))] bg-[hsl(var(--panel-bg))] shadow-xl"
                      >
                        <div className="max-h-60 overflow-auto py-1">
                          {SORT_OPTIONS.map((opt) => (
                            <button
                              type="button"
                              key={opt.value}
                              onClick={() => {
                                setSortBy(opt.value)
                                setSortMenuOpen(false)
                              }}
                              className={`w-full px-3 py-2 text-left text-sm transition ${
                                sortBy === opt.value
                                  ? 'bg-[hsl(var(--surface-soft)/0.45)]'
                                  : 'hover:bg-[hsl(var(--surface-soft)/0.35)]'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>,
                      document.body
                    )}
                </div>
              </div>
            </div>
              <div className="flex items-center gap-2">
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
                  className="flex-1 min-h-[44px]"
                >
                  <Zap size={16} />
                  {isRunning ? 'Queued...' : 'Run Optimization'}
                </Button>
                {isRunning && (
                  <Button onClick={() => void handleCancel()} variant="outline" size="md">
                    Cancel
                  </Button>
                )}
              </div>
            </PanelContent>
          </Panel>

          {isRunning && (
            <Panel>
              <PanelContent className="space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-semibold text-foreground">Optimization run in progress</div>
                    <div className="text-xs text-muted-foreground">
                      {runStatus ? `Status: ${runStatus}` : 'Queued and waiting for updates'}
                    </div>
                  </div>
                  <span className="surface-chip">
                    <strong>{Math.round((runProgress ?? 0) * 100)}%</strong>
                  </span>
                </div>
                <div className="h-2 flex-1 overflow-hidden rounded bg-secondary">
                  <div
                    className="h-2 bg-primary transition-all"
                    style={{ width: `${Math.round((runProgress ?? 0) * 100)}%` }}
                  />
                </div>
              </PanelContent>
            </Panel>
          )}

          {(error || runError) && (
            <div className="p-3 bg-[hsl(var(--tv-red)/0.15)] border border-[hsl(var(--tv-red)/0.4)] rounded text-[hsl(var(--tv-red))] text-sm">
              {error ?? runError}
            </div>
          )}

          {(results.length > 0 || totalConfigs > 0 || executionTime > 0) && (
            <Panel>
              <PanelContent className="grid grid-cols-1 gap-3 md:grid-cols-3">
                <div className="shell-panel-soft rounded-[20px] p-4">
                  <div className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
                    Returned results
                  </div>
                  <div className="mt-2 text-lg font-semibold text-foreground">{results.length}</div>
                </div>
                <div className="shell-panel-soft rounded-[20px] p-4">
                  <div className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
                    Total configs
                  </div>
                  <div className="mt-2 text-lg font-semibold text-foreground">{totalConfigs || '--'}</div>
                </div>
                <div className="shell-panel-soft rounded-[20px] p-4">
                  <div className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
                    Execution time
                  </div>
                  <div className="mt-2 text-lg font-semibold text-foreground">
                    {executionTime > 0 ? `${executionTime} ms` : '--'}
                  </div>
                </div>
              </PanelContent>
            </Panel>
          )}

          {resultsNode}
          {detailNode}
          {historyNode}

          <Modal
            open={showSymbolModal}
            onClose={() => setShowSymbolModal(false)}
            ariaLabel="Select pairs"
            panelClassName="w-[760px] max-w-[95vw] h-[620px] p-0 overflow-hidden"
          >
            <div className="flex h-full flex-col">
              <div className="flex items-center justify-between px-5 py-4 border-b border-[hsl(var(--panel-border))]">
                <div>
                  <div className="text-sm font-semibold text-foreground">
                    Select Pairs ({symbolDraft.length} selected)
                  </div>
                  <div className="text-xs text-muted-foreground">
                    Choose spot pairs for the optimizer.
                  </div>
                </div>
                <IconButton
                  icon={<X size={18} />}
                  onClick={() => setShowSymbolModal(false)}
                  title="Close"
                />
              </div>
              <div className="px-5 py-3">
                <div className="flex items-center gap-2 rounded-md border border-border bg-background/70 px-3 py-2">
                  <Search size={16} className="text-muted-foreground" />
                  <input
                    type="text"
                    value={symbolQuery}
                    onChange={(event) => setSymbolQuery(event.target.value)}
                    placeholder="Search symbol"
                    className="w-full bg-transparent text-sm text-foreground outline-none"
                  />
                </div>
              </div>
              <div className="px-5 pb-2 flex items-center justify-between text-xs text-muted-foreground">
                <span>
                  {filteredSymbols.length} shown of {availableSymbols.length}
                </span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={handleSelectAllSymbols}
                    className="text-foreground hover:text-primary"
                  >
                    Select all
                  </button>
                  <button
                    type="button"
                    onClick={handleClearSymbols}
                    className="text-muted-foreground hover:text-foreground"
                  >
                    Clear
                  </button>
                </div>
              </div>
              <div className="flex-1 min-h-0 px-5 pb-4">
                <div className="h-full overflow-hidden rounded-md border border-border bg-background/40">
                  <div className="sticky top-0 z-10 grid grid-cols-[36px_1fr] items-center gap-2 border-b border-border bg-[hsl(var(--panel-bg))] px-3 py-2 text-[11px] uppercase tracking-wide text-muted-foreground">
                    <span />
                    <span>Symbol</span>
                  </div>
                  <div className="max-h-full overflow-auto">
                    {filteredSymbols.length === 0 ? (
                      <div className="px-3 py-4 text-sm text-muted-foreground">
                        No matches.
                      </div>
                    ) : (
                      filteredSymbols.map((symbol) => {
                        const isSelected = symbolDraft.includes(symbol)
                        return (
                          <label
                            key={symbol}
                            className={`grid grid-cols-[36px_1fr] items-center gap-2 px-3 py-2 text-sm cursor-pointer border-b border-border/50 last:border-b-0 ${
                              isSelected ? 'bg-secondary/60' : 'hover:bg-secondary/40'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => toggleDraftSymbol(symbol)}
                              className="rounded"
                            />
                            <span>{symbol}</span>
                          </label>
                        )
                      })
                    )}
                  </div>
                </div>
              </div>
              <div className="flex items-center justify-between border-t border-border px-5 py-4">
                <div className="text-xs text-muted-foreground">
                  {symbolDraft.length} selected
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setShowSymbolModal(false)}
                  >
                    Cancel
                  </Button>
                  <Button variant="primary" size="sm" onClick={handleConfirmSymbols}>
                    Confirm
                  </Button>
                </div>
              </div>
            </div>
          </Modal>
        </PanelContent>
        </Panel>
      </div>
    </div>
  )

  if (!embedded) {
    return content
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-4">
      <Panel className="overflow-hidden">
        <PanelContent className="flex flex-col gap-4 p-4 md:flex-row md:items-start md:justify-between">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <Gauge size={16} />
              Optimizer Control
            </div>
            <div className="text-xs text-muted-foreground">
              Create a new run in a modal, track queue/runtime status, and inspect completed results.
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary" size="md" onClick={() => setIsRunModalOpen(true)}>
              <Plus size={16} />
              New Run
            </Button>
            {activeRunSummary && (activeRunSummary.status === 'queued' || activeRunSummary.status === 'running' || activeRunSummary.status === 'canceling') && (
              <Button
                variant="outline"
                size="md"
                onClick={() => void handleCancel(activeRunSummary.id)}
              >
                Cancel Active Run
              </Button>
            )}
          </div>
        </PanelContent>
      </Panel>

      <Panel className="overflow-hidden">
        <PanelContent className="grid grid-cols-1 gap-3 p-4 md:grid-cols-4">
          <div className="shell-panel-soft rounded-[18px] p-3">
            <div className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
              Selected run
            </div>
            <div className="mt-2 text-sm font-semibold text-foreground">
              {activeRunSummary?.name ?? 'No run selected'}
            </div>
            <div className="mt-1 text-xs text-muted-foreground">
              {activeRunSummary?.status ?? 'Choose a run from history'}
            </div>
          </div>
          <div className="shell-panel-soft rounded-[18px] p-3">
            <div className="flex items-center gap-2 text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
              <Activity size={12} />
              Progress
            </div>
            <div className="mt-2 text-sm font-semibold text-foreground">
              {activeRunSummary ? `${((computeRunProgressValue(activeRunSummary) ?? 0) * 100).toFixed(1)}%` : '--'}
            </div>
            <div className="mt-1 text-xs text-muted-foreground">
              {activeRunSummary?.processed_configs != null && activeRunSummary?.total_configs != null
                ? `${formatPresetCount(activeRunSummary.processed_configs)} / ${formatPresetCount(activeRunSummary.total_configs)} configs`
                : 'No live metrics yet'}
            </div>
          </div>
          <div className="shell-panel-soft rounded-[18px] p-3">
            <div className="flex items-center gap-2 text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
              <Zap size={12} />
              Speed
            </div>
            <div className="mt-2 text-sm font-semibold text-foreground">
              {activeRunSpeed ? `${formatSignedMetric(activeRunSpeed, 1)} presets/s` : '--'}
            </div>
            <div className="mt-1 text-xs text-muted-foreground">
              {activeRunSummary?.status === 'queued'
                ? `Queue position ${activeRunQueuePosition ?? '--'}`
                : 'Updated from processed configs'}
            </div>
          </div>
          <div className="shell-panel-soft rounded-[18px] p-3">
            <div className="flex items-center gap-2 text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
              <Clock3 size={12} />
              ETA
            </div>
            <div className="mt-2 text-sm font-semibold text-foreground">
              {formatDurationMs(activeRunEtaMs)}
            </div>
            <div className="mt-1 text-xs text-muted-foreground">
              {activeRunSummary?.status === 'queued'
                ? 'Approximate time until start'
                : activeRunSummary?.status === 'running' || activeRunSummary?.status === 'canceling'
                  ? 'Approximate time until finish'
                  : 'Select a queued or running run'}
            </div>
          </div>
        </PanelContent>
      </Panel>

      {(error || runError) && (
        <div className="rounded-xl border border-[hsl(var(--tv-red)/0.4)] bg-[hsl(var(--tv-red)/0.12)] px-4 py-3 text-sm text-[hsl(var(--tv-red))]">
          {error ?? runError}
        </div>
      )}

      {content}

      <Modal
        open={deleteCandidate != null}
        onClose={() => {
          if (isDeletingRun) return
          setDeleteCandidate(null)
        }}
        ariaLabel="Delete optimizer run"
        panelClassName="w-[480px] max-w-[92vw] p-0 overflow-hidden"
      >
        <div className="flex flex-col">
          <div className="border-b border-border/70 px-5 py-4">
            <div className="text-base font-semibold text-foreground">Delete optimizer run</div>
            <div className="mt-1 text-sm text-muted-foreground">
              This removes the run from history. Active runs must be canceled first.
            </div>
          </div>
          <div className="px-5 py-4 text-sm text-foreground">
            Delete <strong>{deleteCandidate?.name ?? deleteCandidate?.id.slice(0, 8)}</strong>?
          </div>
          <div className="flex items-center justify-end gap-2 border-t border-border/70 px-5 py-4">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setDeleteCandidate(null)}
              disabled={isDeletingRun}
            >
              Keep
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={() => void handleDeleteRun()}
              disabled={isDeletingRun}
            >
              <Trash2 size={14} />
              {isDeletingRun ? 'Deleting...' : 'Delete'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  )
}

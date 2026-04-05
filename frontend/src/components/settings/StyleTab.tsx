import { useEffect, useRef, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { DEFAULT_STYLE_SETTINGS, useAppStore } from '../../store/appStore'
import { shallow } from 'zustand/shallow'
import { NumericInput, SettingsCheckbox } from './SettingsControls'
import { lineStyleFromPlotStyle, seriesTypeFromPlotType } from '../chartCanvas/plotSeries'
import { DEFAULT_PLOT_COLOR, STYLE_TAB_PALETTE } from '../../lib/colorPalette'

const SERIES_TYPES = [
  { id: 'line', label: 'Line' },
  { id: 'line_breaks', label: 'Line with breaks' },
  { id: 'step_line', label: 'Step line' },
  { id: 'step_line_breaks', label: 'Step line with breaks' },
  { id: 'step_line_diamonds', label: 'Step line with diamonds' },
  { id: 'histogram', label: 'Histogram' },
  { id: 'cross', label: 'Cross' },
  { id: 'area', label: 'Area' },
  { id: 'area_breaks', label: 'Area with breaks' },
  { id: 'columns', label: 'Columns' },
  { id: 'circles', label: 'Circles' },
] as const

const LINE_STYLES = [
  { id: 'solid', label: 'Solid' },
  { id: 'dashed', label: 'Dashed' },
  { id: 'dotted', label: 'Dotted' },
] as const

const resolvePlotColor = (plotColor?: number | null) => {
  if (plotColor === undefined || plotColor === null) return DEFAULT_PLOT_COLOR
  return `#${(plotColor >>> 0).toString(16).padStart(6, '0')}`
}

const hexToRgba = (hex: string, opacity: number) => {
  const normalized = hex.replace('#', '')
  if (normalized.length !== 6) return hex
  const r = parseInt(normalized.slice(0, 2), 16)
  const g = parseInt(normalized.slice(2, 4), 16)
  const b = parseInt(normalized.slice(4, 6), 16)
  const alpha = Math.max(0, Math.min(100, opacity)) / 100
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

const linePreviewStyle = (color: string, lineStyle: string) => {
  if (lineStyle === 'dashed') {
    return {
      backgroundImage: `repeating-linear-gradient(90deg, ${color} 0 6px, transparent 6px 10px)`,
    }
  }
  if (lineStyle === 'dotted') {
    return {
      backgroundImage: `repeating-linear-gradient(90deg, ${color} 0 2px, transparent 2px 6px)`,
    }
  }
  return { backgroundColor: color }
}

const SeriesIcon = ({ type }: { type: typeof SERIES_TYPES[number]['id'] }) => {
  const stroke = 'currentColor'
  switch (type) {
    case 'line':
      return (
        <svg viewBox="0 0 16 12" className="h-3.5 w-4" fill="none">
          <path d="M1 9L6 4l4 3 5-5" stroke={stroke} strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )
    case 'line_breaks':
      return (
        <svg viewBox="0 0 16 12" className="h-3.5 w-4" fill="none">
          <path d="M1 9L5 5m2 0l2 2 4-4" stroke={stroke} strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )
    case 'step_line':
      return (
        <svg viewBox="0 0 16 12" className="h-3.5 w-4" fill="none">
          <path d="M1 9h4V5h4V3h6" stroke={stroke} strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )
    case 'step_line_breaks':
      return (
        <svg viewBox="0 0 16 12" className="h-3.5 w-4" fill="none">
          <path d="M1 9h4V5m2 0h2V3h6" stroke={stroke} strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )
    case 'step_line_diamonds':
      return (
        <svg viewBox="0 0 16 12" className="h-3.5 w-4" fill="none">
          <path d="M1 9h4V5h4V3h6" stroke={stroke} strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M5 5l1.5 1.5L8 5l-1.5-1.5L5 5z" fill={stroke} />
        </svg>
      )
    case 'histogram':
      return (
        <svg viewBox="0 0 16 12" className="h-3.5 w-4" fill="none">
          <rect x="1" y="6" width="2" height="5" fill={stroke} />
          <rect x="5" y="4" width="2" height="7" fill={stroke} />
          <rect x="9" y="2" width="2" height="9" fill={stroke} />
          <rect x="13" y="5" width="2" height="6" fill={stroke} />
        </svg>
      )
    case 'cross':
      return (
        <svg viewBox="0 0 16 12" className="h-3.5 w-4" fill="none">
          <path d="M4 6h4M6 4v4M10 3h4M12 1v4" stroke={stroke} strokeWidth="1.2" strokeLinecap="round" />
        </svg>
      )
    case 'area':
      return (
        <svg viewBox="0 0 16 12" className="h-3.5 w-4" fill="none">
          <path d="M1 9L5 5l3 2 3-4 4 6v2H1V9z" fill={stroke} />
        </svg>
      )
    case 'area_breaks':
      return (
        <svg viewBox="0 0 16 12" className="h-3.5 w-4" fill="none">
          <path d="M1 9L4 6l2 2 3-4 6 7v2H1V9z" fill={stroke} />
        </svg>
      )
    case 'columns':
      return (
        <svg viewBox="0 0 16 12" className="h-3.5 w-4" fill="none">
          <rect x="1" y="5" width="3" height="6" fill={stroke} />
          <rect x="6.5" y="3" width="3" height="8" fill={stroke} />
          <rect x="12" y="4" width="3" height="7" fill={stroke} />
        </svg>
      )
    case 'circles':
      return (
        <svg viewBox="0 0 16 12" className="h-3.5 w-4" fill="none">
          <circle cx="3" cy="8" r="2" fill={stroke} />
          <circle cx="8" cy="5" r="2" fill={stroke} />
          <circle cx="13" cy="3" r="2" fill={stroke} />
        </svg>
      )
    default:
      return null
  }
}

export default function StyleTab() {
  const { result, styleSettings, setStyleSetting, plotStyles, setPlotStyle } = useAppStore(
    (state) => ({
      result: state.result,
      styleSettings: state.styleSettings,
      setStyleSetting: state.setStyleSetting,
      plotStyles: state.plotStyles,
      setPlotStyle: state.setPlotStyle,
    }),
    shallow
  )

  const plots = result?.plotDefinitions || []
  const settings = styleSettings || DEFAULT_STYLE_SETTINGS
  const hasLineObjects =
    (result?.lines?.length ?? 0) > 0 ||
    (result?.polylines?.length ?? 0) > 0 ||
    (result?.linefills?.length ?? 0) > 0 ||
    (result?.hlines?.length ?? 0) > 0
  const hasTradeObjects = (result?.trades?.length ?? 0) > 0
  const hasLabelObjects = (result?.labels?.length ?? 0) > 0
  const hasBoxObjects = (result?.boxes?.length ?? 0) > 0
  const hasTableObjects = (result?.tables?.length ?? 0) > 0

  const [activeColorId, setActiveColorId] = useState<string | null>(null)
  const [activeSeriesId, setActiveSeriesId] = useState<string | null>(null)
  const colorPopoverRef = useRef<HTMLDivElement | null>(null)
  const seriesPopoverRef = useRef<HTMLDivElement | null>(null)
  const customColorInputRefs = useRef<Record<string, HTMLInputElement | null>>({})

  useEffect(() => {
    const handleMouseDown = (event: MouseEvent) => {
      const target = event.target as HTMLElement
      if (target.closest('[data-popover-trigger]')) return
      if (colorPopoverRef.current?.contains(target)) return
      if (seriesPopoverRef.current?.contains(target)) return
      setActiveColorId(null)
      setActiveSeriesId(null)
    }
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setActiveColorId(null)
        setActiveSeriesId(null)
      }
    }
    document.addEventListener('mousedown', handleMouseDown)
    document.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('mousedown', handleMouseDown)
      document.removeEventListener('keydown', handleKey)
    }
  }, [])

  const baseInputClass =
    'h-8 rounded-[6px] border border-[hsl(var(--border))] bg-[hsl(var(--accent))] px-2.5 text-[13px] text-[hsl(var(--foreground))] shadow-[inset_0_1px_0_0_hsl(var(--foreground)/0.06)] focus:border-[hsl(var(--primary))] focus:outline-none focus-visible:ring-0 focus-visible:ring-offset-0'
  const sectionLabelClass = 'text-[11px] text-[hsl(var(--muted-foreground))] uppercase tracking-wide'

  return (
    <div className="divide-y divide-[hsl(var(--border))]">
      {/* Plot outputs */}
      {plots.length > 0 && (
        <div className="px-4 py-3 space-y-3">
          {plots.map((plot) => {
            const baseColor = resolvePlotColor(plot.color)
            const baseStyle = {
              visible: true,
              color: baseColor,
              style: lineStyleFromPlotStyle(plot.style),
              opacity: 100,
              thickness: plot.linewidth || 2,
              lineStyle: lineStyleFromPlotStyle(plot.style),
              seriesType: seriesTypeFromPlotType(plot.plot_type),
              priceLine: Boolean(plot.trackprice),
            }
            const plotStyle = { ...baseStyle, ...(plotStyles?.[plot.id] || {}) }
            const lineColor = plotStyle.color || baseColor
            const lineOpacity = plotStyle.opacity ?? 100
            const lineStyle = plotStyle.lineStyle || 'solid'
            const lineThickness = plotStyle.thickness ?? 2
            const linePreviewColor = hexToRgba(lineColor, lineOpacity)
            const seriesType = plotStyle.seriesType || 'line'
            const updatePlotStyle = (next: Partial<typeof plotStyle>) =>
              setPlotStyle(plot.id, { ...plotStyle, ...next })

            return (
              <div key={plot.id} className="flex items-center justify-between">
                <SettingsCheckbox
                  checked={plotStyle.visible}
                  onChange={(checked) => updatePlotStyle({ visible: checked })}
                  className="min-w-[120px]"
                >
                  {plot.title}
                </SettingsCheckbox>
                <div className="relative flex items-center gap-2">
                  <button
                    type="button"
                    data-popover-trigger
                    onClick={() => {
                      setActiveColorId((prev) => (prev === plot.id ? null : plot.id))
                      setActiveSeriesId(null)
                    }}
                    className={`flex h-8 w-[94px] items-center gap-2 rounded-[6px] border bg-[hsl(var(--accent))] px-2 text-left ${
                      activeColorId === plot.id
                        ? 'border-[hsl(var(--primary))]'
                        : 'border-[hsl(var(--border))]'
                    }`}
                  >
                    <span
                      className="h-5 w-5 rounded-[4px] border border-[hsl(var(--border))] bg-[linear-gradient(45deg,hsl(var(--foreground)/0.16)_25%,transparent_25%,transparent_50%,hsl(var(--foreground)/0.16)_50%,hsl(var(--foreground)/0.16)_75%,transparent_75%,transparent_100%)] bg-[length:6px_6px]"
                      style={{ backgroundColor: linePreviewColor }}
                    />
                    <span
                      className="flex-1 rounded-full"
                      style={{
                        height: Math.max(1, Math.min(4, lineThickness)),
                        ...linePreviewStyle(linePreviewColor, lineStyle),
                      }}
                    />
                  </button>

                  {activeColorId === plot.id && (
                    <div
                      ref={colorPopoverRef}
                      className="absolute right-10 top-10 z-30 w-[260px] rounded-[8px] border border-[hsl(var(--border))] bg-[hsl(var(--panel-bg))] p-3 shadow-[0_10px_24px_hsl(var(--shadow)/0.35)]"
                    >
                      <button
                        type="button"
                        onClick={() => customColorInputRefs.current[plot.id]?.click()}
                        className="flex h-6 w-6 items-center justify-center rounded-[6px] border border-[hsl(var(--border))] text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))]"
                        aria-label="Add custom color"
                      >
                        +
                      </button>
                      <input
                        ref={(node) => {
                          customColorInputRefs.current[plot.id] = node
                        }}
                        type="color"
                        value={lineColor}
                        onChange={(event) => updatePlotStyle({ color: event.target.value })}
                        className="sr-only"
                        tabIndex={-1}
                        aria-hidden="true"
                      />
                      <div className="mt-3 grid grid-cols-12 gap-1">
                        {STYLE_TAB_PALETTE.map((color) => {
                          const isActive = color.toLowerCase() === lineColor.toLowerCase()
                          return (
                            <button
                              key={color}
                              type="button"
                              onClick={() => updatePlotStyle({ color })}
                              className={`h-4 w-4 rounded-[3px] border ${
                                isActive
                                  ? 'border-[hsl(var(--primary))]'
                                  : 'border-[hsl(var(--border))]'
                              }`}
                              style={{ backgroundColor: color }}
                              aria-label={`Select ${color}`}
                            />
                          )
                        })}
                      </div>
                      <div className="mt-3 border-t border-[hsl(var(--border))] pt-3 space-y-3">
                        <div className="space-y-2">
                          <div className="text-[12px] text-[hsl(var(--muted-foreground))]">
                            Opacity
                          </div>
                          <div className="flex items-center gap-2">
                            <div className="relative flex-1 h-2 rounded-full bg-[hsl(var(--muted))]">
                              <div
                                className="absolute inset-y-0 rounded-full"
                                style={{
                                  width: `${lineOpacity}%`,
                                  backgroundColor: lineColor,
                                }}
                              />
                              <div
                                className="absolute top-1/2 h-3 w-3 rounded-full border border-[hsl(var(--primary))] bg-[hsl(var(--panel-bg))]"
                                style={{
                                  left: `${lineOpacity}%`,
                                  transform: 'translate(-50%, -50%)',
                                }}
                              />
                              <input
                                type="range"
                                min={0}
                                max={100}
                                value={lineOpacity}
                                onChange={(event) =>
                                  updatePlotStyle({ opacity: Number(event.target.value) })
                                }
                                className="absolute inset-0 cursor-pointer opacity-0"
                              />
                            </div>
                            <div className="flex items-center gap-1.5">
                              <NumericInput
                                value={lineOpacity}
                                min={0}
                                max={100}
                                fallbackValue={100}
                                stepperVisibility="always"
                                align="right"
                                onChange={(value) =>
                                  updatePlotStyle({
                                    opacity: Math.max(0, Math.min(100, Math.trunc(value))),
                                  })
                                }
                                className="w-[72px]"
                              />
                              <span className="text-[12px] text-[hsl(var(--muted-foreground))]">
                                %
                              </span>
                            </div>
                          </div>
                        </div>
                        <div className="space-y-2">
                          <div className="text-[12px] text-[hsl(var(--muted-foreground))]">
                            Thickness
                          </div>
                          <div className="grid grid-cols-4 gap-2">
                            {[1, 2, 3, 4].map((value) => (
                              <button
                                key={value}
                                type="button"
                                onClick={() => updatePlotStyle({ thickness: value })}
                                className={`flex h-8 items-center justify-center rounded-[6px] border ${
                                  lineThickness === value
                                    ? 'border-[hsl(var(--primary))] bg-[hsl(var(--muted))]'
                                    : 'border-[hsl(var(--border))] bg-[hsl(var(--accent))]'
                                }`}
                              >
                                <span
                                  className="w-6 rounded-full"
                                  style={{
                                    height: value,
                                    backgroundColor: linePreviewColor,
                                  }}
                                />
                              </button>
                            ))}
                          </div>
                        </div>
                        <div className="space-y-2">
                          <div className="text-[12px] text-[hsl(var(--muted-foreground))]">
                            Line style
                          </div>
                          <div className="grid grid-cols-3 gap-2">
                            {LINE_STYLES.map((styleOption) => (
                              <button
                                key={styleOption.id}
                                type="button"
                                onClick={() =>
                                  updatePlotStyle({
                                    lineStyle: styleOption.id,
                                    style: styleOption.id,
                                  })
                                }
                                className={`flex h-8 items-center justify-center rounded-[6px] border ${
                                  lineStyle === styleOption.id
                                    ? 'border-[hsl(var(--primary))] bg-[hsl(var(--muted))]'
                                    : 'border-[hsl(var(--border))] bg-[hsl(var(--accent))]'
                                }`}
                              >
                                <span
                                  className="h-[2px] w-6 rounded-full"
                                  style={linePreviewStyle(linePreviewColor, styleOption.id)}
                                />
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  <button
                    type="button"
                    data-popover-trigger
                    onClick={() => {
                      setActiveSeriesId((prev) => (prev === plot.id ? null : plot.id))
                      setActiveColorId(null)
                    }}
                    className={`flex h-8 w-8 items-center justify-center rounded-[6px] border bg-[hsl(var(--accent))] text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))] ${
                      activeSeriesId === plot.id
                        ? 'border-[hsl(var(--primary))]'
                        : 'border-[hsl(var(--border))]'
                    }`}
                    aria-label="Series type"
                  >
                    <SeriesIcon type={seriesType} />
                  </button>

                  {activeSeriesId === plot.id && (
                    <div
                      ref={seriesPopoverRef}
                      className="absolute right-0 top-10 z-30 w-[220px] rounded-[8px] border border-[hsl(var(--border))] bg-[hsl(var(--panel-bg))] p-2 shadow-[0_10px_24px_hsl(var(--shadow)/0.35)]"
                    >
                      <div className="flex items-center justify-between px-2 py-2 text-[12px] text-[hsl(var(--muted-foreground))]">
                        <span>Price line</span>
                        <label className="relative inline-flex items-center">
                          <input
                            type="checkbox"
                            checked={Boolean(plotStyle.priceLine)}
                            onChange={(event) =>
                              updatePlotStyle({ priceLine: event.target.checked })
                            }
                            className="peer sr-only"
                          />
                          <span className="h-5 w-9 rounded-full border border-[hsl(var(--border))] bg-[hsl(var(--muted))] peer-checked:bg-[hsl(var(--primary))]" />
                          <span className="absolute left-0.5 top-1/2 h-4 w-4 -translate-y-1/2 rounded-full bg-[hsl(var(--muted-foreground))] transition peer-checked:translate-x-4 peer-checked:bg-[hsl(var(--primary-foreground))]" />
                        </label>
                      </div>
                      <div className="h-px bg-[hsl(var(--border))] my-1" />
                      <div className="max-h-[260px] overflow-y-auto">
                        {SERIES_TYPES.map((type) => (
                          <button
                            key={type.id}
                            type="button"
                            onClick={() => updatePlotStyle({ seriesType: type.id })}
                            className={`flex w-full items-center gap-2 rounded-[6px] px-2 py-1.5 text-left text-[13px] ${
                              seriesType === type.id
                                ? 'bg-[hsl(var(--muted))] text-[hsl(var(--foreground))]'
                                : 'text-[hsl(var(--muted-foreground))] hover:bg-[hsl(var(--muted))]'
                            }`}
                          >
                            <SeriesIcon type={type.id} />
                            <span>{type.label}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {plots.length === 0 && (
        <div className="px-4 py-3 text-[13px] text-[hsl(var(--muted-foreground))]">
          No plot outputs in this script.
        </div>
      )}

      {/* Graphic Objects */}
      <div>
        <div className={`px-4 py-2 ${sectionLabelClass}`}>
          Graphic Objects
        </div>
        <div className="px-4 py-3 space-y-3">
          <SettingsCheckbox
            checked={settings.showLines}
            onChange={(checked) => setStyleSetting('showLines', checked)}
            disabled={!hasLineObjects}
          >
            Lines
          </SettingsCheckbox>
          <SettingsCheckbox
            checked={settings.showTrades}
            onChange={(checked) => setStyleSetting('showTrades', checked)}
            disabled={!hasTradeObjects}
          >
            Trades on chart
          </SettingsCheckbox>
          <SettingsCheckbox
            checked={settings.showSignalLabels}
            onChange={(checked) => setStyleSetting('showSignalLabels', checked)}
            disabled={!hasLabelObjects}
          >
            Signal labels
          </SettingsCheckbox>
          <SettingsCheckbox
            checked={settings.showBoxes}
            onChange={(checked) => setStyleSetting('showBoxes', checked)}
            disabled={!hasBoxObjects}
          >
            Boxes
          </SettingsCheckbox>
          <SettingsCheckbox
            checked={settings.showTables}
            onChange={(checked) => setStyleSetting('showTables', checked)}
            disabled={!hasTableObjects}
          >
            Tables
          </SettingsCheckbox>
          <SettingsCheckbox
            checked={settings.showQuantity}
            onChange={(checked) => setStyleSetting('showQuantity', checked)}
            disabled={!hasTradeObjects || !settings.showTrades}
          >
            Quantity
          </SettingsCheckbox>
        </div>
      </div>

      {/* Output Values */}
      <div>
        <div className={`px-4 py-2 ${sectionLabelClass}`}>
          Output Values
        </div>
        <div className="px-4 py-3 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-[13px] text-[hsl(var(--foreground))]">Precision</span>
            <div className="relative">
              <select
                value={settings.precision}
                onChange={(e) => setStyleSetting('precision', e.target.value)}
                className={`${baseInputClass} w-28 appearance-none pr-7`}
              >
                <option value="Default">Default</option>
                <option value="0">0</option>
                <option value="1">1</option>
                <option value="2">2</option>
                <option value="3">3</option>
                <option value="4">4</option>
                <option value="5">5</option>
                <option value="6">6</option>
                <option value="7">7</option>
                <option value="8">8</option>
              </select>
              <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[hsl(var(--muted-foreground))]" />
            </div>
          </div>
          <SettingsCheckbox
            checked={settings.labelsOnPriceScale}
            onChange={(checked) => setStyleSetting('labelsOnPriceScale', checked)}
          >
            Labels on price scale
          </SettingsCheckbox>
          <SettingsCheckbox
            checked={settings.valuesInStatusLine}
            onChange={(checked) => setStyleSetting('valuesInStatusLine', checked)}
          >
            Values in status line
          </SettingsCheckbox>
        </div>
      </div>

      {/* Input Values */}
      <div>
        <div className={`px-4 py-2 ${sectionLabelClass}`}>
          Input Values
        </div>
        <div className="px-4 py-3">
          <SettingsCheckbox
            checked={settings.inputsInStatusLine}
            onChange={(checked) => setStyleSetting('inputsInStatusLine', checked)}
          >
            Inputs in status line
          </SettingsCheckbox>
        </div>
      </div>
    </div>
  )
}

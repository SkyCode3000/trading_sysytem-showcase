import { useEffect, useRef, useState } from 'react'
import type { PlotDef } from '../../lib/api'
import { useI18n } from '../../i18n'
import type { PlotStyle } from '../../store/appStore'
import StylePlotOutputRow from './StylePlotOutputRow'

interface StylePlotOutputsSectionProps {
  plots: PlotDef[]
  plotStyles: Record<string, PlotStyle> | null
  setPlotStyle: (plotId: string, style: Partial<PlotStyle>) => void
}

export default function StylePlotOutputsSection({
  plots,
  plotStyles,
  setPlotStyle,
}: StylePlotOutputsSectionProps) {
  const { t } = useI18n()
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

  if (plots.length === 0) {
    return (
      <div className="px-4 py-3 text-[13px] text-[hsl(var(--muted-foreground))]">
        {t('settings.style.noPlotOutputs')}
      </div>
    )
  }

  return (
    <div className="space-y-3 px-4 py-3">
      {plots.map((plot) => (
        <StylePlotOutputRow
          key={plot.id}
          activeColor={activeColorId === plot.id}
          activeSeries={activeSeriesId === plot.id}
          colorPopoverRef={colorPopoverRef}
          customColorInputRef={(node) => {
            customColorInputRefs.current[plot.id] = node
          }}
          onCustomColorClick={() => customColorInputRefs.current[plot.id]?.click()}
          onToggleColor={() => {
            setActiveColorId((prev) => (prev === plot.id ? null : plot.id))
            setActiveSeriesId(null)
          }}
          onToggleSeries={() => {
            setActiveSeriesId((prev) => (prev === plot.id ? null : plot.id))
            setActiveColorId(null)
          }}
          plot={plot}
          plotStyleOverride={plotStyles?.[plot.id]}
          seriesPopoverRef={seriesPopoverRef}
          setPlotStyle={setPlotStyle}
        />
      ))}
    </div>
  )
}

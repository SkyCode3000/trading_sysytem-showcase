import type { Ref } from 'react'
import type { PlotStyle } from '../../store/appStore'
import { useI18n } from '../../i18n'
import Switch from '../ui/Switch'
import { SeriesIcon } from './StyleSeriesIcon'
import { SERIES_TYPES } from './styleTabModel'

type StyleSeriesPopoverProps = {
  onUpdate: (next: Partial<PlotStyle>) => void
  plotStyle: PlotStyle
  seriesPopoverRef: Ref<HTMLDivElement>
  seriesType: PlotStyle['seriesType']
}

export default function StyleSeriesPopover({
  onUpdate,
  plotStyle,
  seriesPopoverRef,
  seriesType,
}: StyleSeriesPopoverProps) {
  const { t } = useI18n()
  return (
    <div
      ref={seriesPopoverRef}
      className="absolute right-0 top-10 z-30 w-[220px] rounded-[8px] border border-[hsl(var(--border))] bg-[hsl(var(--panel-bg))] p-2 shadow-[0_10px_24px_hsl(var(--shadow)/0.35)]"
    >
      <div className="flex items-center justify-between px-2 py-2 text-[12px] text-[hsl(var(--muted-foreground))]">
        <span>{t('settings.style.priceLine')}</span>
        <Switch
          checked={Boolean(plotStyle.priceLine)}
          onChange={(checked) => onUpdate({ priceLine: checked })}
        />
      </div>
      <div className="my-1 h-px bg-[hsl(var(--border))]" />
      <div className="max-h-[260px] overflow-y-auto">
        {SERIES_TYPES.map((type) => (
          <button
            key={type.id}
            type="button"
            onClick={() => onUpdate({ seriesType: type.id })}
            className={`flex w-full items-center gap-2 rounded-[6px] px-2 py-1.5 text-left text-[13px] ${
              seriesType === type.id
                ? 'bg-[hsl(var(--muted))] text-[hsl(var(--foreground))]'
                : 'text-[hsl(var(--muted-foreground))] hover:bg-[hsl(var(--muted))]'
            }`}
          >
            <SeriesIcon type={type.id} />
            <span>{t(type.labelKey)}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

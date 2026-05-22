import { EyeOff } from 'lucide-react'
import { useI18n } from '../i18n'
import type { StrategyXRaySnapshot } from '../lib/strategyXRay'

type StrategyXRayChartOverlayProps = {
  snapshot: StrategyXRaySnapshot | null
  symbol: string
  timeframe: string
  onClose: () => void
}

export function StrategyXRayChartOverlay({
  snapshot,
  symbol,
  timeframe,
  onClose,
}: StrategyXRayChartOverlayProps) {
  const { t } = useI18n()

  if (!snapshot) return null
  if (snapshot.symbol !== symbol || snapshot.timeframe !== timeframe) return null

  return (
    <div className="pointer-events-auto absolute bottom-4 left-4 z-30">
      <div className="flex items-center gap-2 rounded-2xl border border-primary/25 bg-[hsl(var(--surface)/0.86)] px-3 py-2 shadow-[0_16px_42px_hsl(var(--shadow)/0.34),inset_0_1px_0_hsl(0_0%_100%/0.04)] backdrop-blur-xl">
        <span className="relative flex h-2.5 w-2.5">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary/35" />
          <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-primary" />
        </span>
        <div className="min-w-0">
          <div className="text-[11px] font-semibold text-foreground">{t('studio.xray.active')}</div>
          <div className="text-[10px] text-muted-foreground">{t('studio.xray.layer')}</div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="ml-1 inline-flex h-7 items-center gap-1.5 rounded-xl border border-border/55 bg-[hsl(var(--surface-soft)/0.28)] px-2 text-[10px] font-medium text-muted-foreground transition hover:border-primary/25 hover:text-foreground"
          aria-label={t('studio.xray.hideAria')}
        >
          <EyeOff size={12} />
          <span>{t('studio.xray.hide')}</span>
        </button>
      </div>
    </div>
  )
}

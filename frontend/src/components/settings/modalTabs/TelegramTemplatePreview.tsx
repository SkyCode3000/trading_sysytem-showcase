import { Eye } from 'lucide-react'
import { memo } from 'react'
import { useI18n } from '../../../i18n'
import type { TelegramRenderedMessagePreview } from '../../../lib/api'
import { renderTelegramPreviewText } from './TelegramTemplatePreviewText'

const FALLBACK_CANDLES = [
  { x: 42, open: 130, close: 112, high: 142, low: 104 },
  { x: 64, open: 116, close: 126, high: 134, low: 108 },
  { x: 86, open: 128, close: 108, high: 138, low: 102 },
  { x: 108, open: 105, close: 82, high: 112, low: 76 },
  { x: 130, open: 80, close: 94, high: 101, low: 74 },
  { x: 152, open: 96, close: 68, high: 103, low: 61 },
  { x: 174, open: 70, close: 54, high: 77, low: 49 },
  { x: 196, open: 57, close: 76, high: 83, low: 50 },
  { x: 218, open: 78, close: 48, high: 86, low: 43 },
  { x: 240, open: 45, close: 36, high: 53, low: 31 },
  { x: 262, open: 38, close: 62, high: 70, low: 34 },
  { x: 284, open: 64, close: 44, high: 72, low: 39 },
  { x: 306, open: 42, close: 28, high: 48, low: 22 },
]

const FALLBACK_VOLUMES = [30, 22, 36, 52, 42, 64, 72, 38, 86, 75, 44, 58, 68]

type TelegramPreviewProps = {
  preview: TelegramRenderedMessagePreview | null
  showChart: boolean
  chartImageUrl: string | null
  chartLoading: boolean
  sourceLabel: string
}

const TelegramTemplatePreview = memo(function TelegramTemplatePreview({
  preview,
  showChart,
  chartImageUrl,
  chartLoading,
  sourceLabel,
}: TelegramPreviewProps) {
  const { t } = useI18n()
  const shouldShowChart = showChart || Boolean(preview?.has_photo)
  return (
    <div className="rounded-[18px] border border-border/60 bg-[linear-gradient(180deg,hsl(var(--surface-soft)/0.42),hsl(var(--surface)/0.92))] p-3 shadow-[inset_0_1px_0_hsl(var(--foreground)/0.04)]">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div>
          <div className="text-sm font-semibold text-foreground">{t('settings.telegram.templates.telegramPreview')}</div>
          <div className="mt-1 text-xs text-muted-foreground">
            {preview ? `${preview.character_count}/4096` : t('common.loading')}
          </div>
          <div className="mt-0.5 truncate text-[11px] text-muted-foreground">{sourceLabel}</div>
        </div>
        <div className="rounded-full border border-primary/20 bg-[hsl(var(--primary)/0.12)] px-2.5 py-1 text-[10px] font-semibold uppercase text-[hsl(var(--primary))]">
          Telegram
        </div>
      </div>

      <div className="min-h-[280px] rounded-[16px] border border-border/45 bg-[linear-gradient(180deg,hsl(var(--surface-soft)/0.34),hsl(var(--surface-muted)/0.18))] p-3 sm:min-h-[360px]">
        <div className="mr-auto max-w-full overflow-hidden rounded-[16px] rounded-tl-[6px] border border-border/55 bg-[hsl(var(--surface)/0.94)] text-xs leading-5 text-foreground shadow-[0_14px_24px_hsl(var(--shadow)/0.16)] sm:max-w-[92%]">
          <div className="border-b border-border/45 px-4 py-2 text-xs font-semibold text-[hsl(var(--primary))]">
            Bot
          </div>
          {shouldShowChart ? (
            <TelegramChartSnapshotPreview imageUrl={chartImageUrl} loading={chartLoading} />
          ) : null}
          <div className="px-3 py-2.5">
            <div className="whitespace-pre-wrap">
              {preview ? renderTelegramPreviewText(preview.text, preview.parse_mode) : '...'}
            </div>
            <div className="mt-2 flex items-center justify-end gap-1.5 text-[11px] text-muted-foreground">
              <Eye size={12} />
              <span>4206</span>
              <span>10:40</span>
            </div>
          </div>
        </div>

        {preview?.buttons.length ? (
          <div className="mr-auto mt-2 grid max-w-full gap-1.5 sm:max-w-[92%]">
            {preview.buttons.map((button) => (
              <div
                key={`${button.label}:${button.url}`}
                className="rounded-[12px] border border-primary/18 bg-[hsl(var(--surface-soft)/0.72)] px-3 py-2 text-center text-xs font-semibold text-[hsl(var(--primary))]"
              >
                {button.label}
              </div>
            ))}
          </div>
        ) : null}

        {preview?.warnings.length ? (
          <div className="mt-4 rounded-[14px] border border-[hsl(var(--tv-amber)/0.3)] bg-[hsl(var(--tv-amber)/0.10)] px-3 py-2 text-xs leading-5 text-foreground">
            {preview.warnings.join('\n')}
          </div>
        ) : null}
      </div>
    </div>
  )
})

export default TelegramTemplatePreview

const TelegramChartSnapshotPreview = memo(function TelegramChartSnapshotPreview({
  imageUrl,
  loading,
}: {
  imageUrl: string | null
  loading: boolean
}) {
  return (
    <div className="relative aspect-[16/9] overflow-hidden bg-[#0b1220]">
      {imageUrl ? (
        <img
          src={imageUrl}
          alt=""
          className="absolute inset-0 h-full w-full object-cover"
          draggable={false}
        />
      ) : null}
      {loading ? (
        <div className="absolute inset-0 z-10 grid place-items-center bg-black/20 text-[11px] font-semibold uppercase tracking-[0.12em] text-white/70">
          Rendering
        </div>
      ) : null}
      {imageUrl ? null : (
        <svg className="absolute inset-0 h-full w-full" viewBox="0 0 360 202" preserveAspectRatio="none">
          <defs>
            <linearGradient id="telegramChartBg" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="#111827" />
              <stop offset="58%" stopColor="#0b1220" />
              <stop offset="100%" stopColor="#061017" />
            </linearGradient>
            <filter id="telegramChartGlow" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="2.5" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>
          <rect width="360" height="202" fill="url(#telegramChartBg)" />
          {[22, 62, 102, 142, 182].map((y) => (
            <line key={`h-${y}`} x1="0" x2="360" y1={y} y2={y} stroke="rgba(148,163,184,0.14)" />
          ))}
          {[40, 80, 120, 160, 200, 240, 280, 320].map((x) => (
            <line key={`v-${x}`} x1={x} x2={x} y1="0" y2="202" stroke="rgba(148,163,184,0.11)" />
          ))}
          <path
            d="M28 124 C56 115 72 118 98 103 C124 88 140 94 166 80 C194 64 212 72 238 54 C266 34 292 46 326 28"
            fill="none"
            stroke="#60a5fa"
            strokeWidth="2"
            strokeLinecap="round"
            filter="url(#telegramChartGlow)"
          />
          <path
            d="M28 146 C58 134 88 137 116 122 C148 105 172 112 198 94 C226 74 254 82 326 58"
            fill="none"
            stroke="#f59e0b"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <path
            d="M30 96 C74 126 104 116 146 84 C188 48 226 74 260 58 C290 42 310 35 332 26"
            fill="none"
            stroke="rgba(168,85,247,0.75)"
            strokeWidth="1.2"
            strokeDasharray="4 5"
            strokeLinecap="round"
          />
          <line x1="24" x2="336" y1="82" y2="82" stroke="rgba(34,197,94,0.45)" strokeDasharray="5 5" />
          <line x1="24" x2="336" y1="132" y2="132" stroke="rgba(239,68,68,0.42)" strokeDasharray="5 5" />
          {FALLBACK_VOLUMES.map((height, index) => (
            <rect
              key={`vol-${index}`}
              x={34 + index * 22}
              y={184 - height * 0.38}
              width="9"
              height={height * 0.38}
              rx="2"
              fill={index % 3 === 2 ? 'rgba(239,68,68,0.36)' : 'rgba(45,212,191,0.32)'}
            />
          ))}
          {FALLBACK_CANDLES.map((candle, index) => {
            const up = candle.close < candle.open
            const top = Math.min(candle.open, candle.close)
            const height = Math.max(Math.abs(candle.open - candle.close), 4)
            return (
              <g key={`candle-${index}`}>
                <line
                  x1={candle.x}
                  x2={candle.x}
                  y1={candle.high}
                  y2={candle.low}
                  stroke={up ? '#2dd4bf' : '#ef4444'}
                  strokeWidth="2"
                  strokeLinecap="round"
                />
                <rect
                  x={candle.x - 5}
                  y={top}
                  width="10"
                  height={height}
                  rx="2"
                  fill={up ? '#2dd4bf' : '#ef4444'}
                />
              </g>
            )
          })}
          <g filter="url(#telegramChartGlow)">
            <path d="M110 82 L102 96 L118 96 Z" fill="#22c55e" />
            <rect x="82" y="56" width="58" height="20" rx="6" fill="rgba(34,197,94,0.92)" />
            <text x="111" y="70" textAnchor="middle" fontSize="10" fontWeight="700" fill="white">
              BUY
            </text>
            <path d="M284 48 L276 34 L292 34 Z" fill="#ef4444" />
            <rect x="254" y="54" width="62" height="20" rx="6" fill="rgba(239,68,68,0.92)" />
            <text x="285" y="68" textAnchor="middle" fontSize="10" fontWeight="700" fill="white">
              EXIT
            </text>
          </g>
          <rect x="12" y="10" width="92" height="24" rx="7" fill="rgba(0,0,0,0.42)" />
          <text x="22" y="26" fontSize="11" fontWeight="700" fill="white">
            BTCUSDT 15m
          </text>
          <rect
            x="262"
            y="10"
            width="78"
            height="24"
            rx="7"
            fill="rgba(96,165,250,0.16)"
            stroke="rgba(96,165,250,0.32)"
          />
          <text x="301" y="26" textAnchor="middle" fontSize="10" fontWeight="700" fill="#bfdbfe">
            EMA + RSI
          </text>
        </svg>
      )}
    </div>
  )
})

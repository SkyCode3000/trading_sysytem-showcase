import { useEffect, useState } from 'react'
import { Eye } from 'lucide-react'
import { api } from '../../../lib/api'
import { tradingViewPreviewVariant } from './tradingViewPreviewMode'

type TradingViewPreviewImageProps = {
  src?: string | null
  alt: string
  onOpen?: (src: string, alt: string) => void
}

export function TradingViewPreviewImage({
  src,
  alt,
  onOpen,
}: TradingViewPreviewImageProps) {
  const [failed, setFailed] = useState(false)
  const previewUrl = api.tradingviewPreviewUrl(src, {
    variant: tradingViewPreviewVariant(),
  })

  useEffect(() => {
    setFailed(false)
  }, [previewUrl])

  if (!previewUrl || failed) {
    return (
      <div className="flex h-full min-h-[132px] items-center justify-center bg-[hsl(var(--surface-soft)/0.2)] px-4 text-center text-xs text-muted-foreground">
        Preview image unavailable
      </div>
    )
  }

  return (
    <button
      type="button"
      onClick={() => {
        if (previewUrl) onOpen?.(previewUrl, alt)
      }}
      className="group relative block h-full w-full overflow-hidden bg-[hsl(var(--surface-strong)/0.96)] text-left"
      aria-label={`Open enlarged preview for ${alt}`}
    >
      <img
        src={previewUrl}
        alt={alt}
        className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.025]"
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
      />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between bg-[linear-gradient(180deg,transparent,hsl(var(--shadow)/0.72))] px-3 py-2 text-[11px] font-medium text-white/92 opacity-0 transition duration-200 group-hover:opacity-100">
        <span>Click to enlarge</span>
        <Eye size={13} />
      </div>
    </button>
  )
}

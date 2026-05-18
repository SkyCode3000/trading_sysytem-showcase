import { useEffect, useState } from 'react'
import { Eye } from 'lucide-react'
import { api } from '../../../lib/api'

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
  const previewUrl = src?.startsWith('data:') || src?.startsWith('blob:')
    ? src
    : api.tradingviewPreviewUrl(src)

  useEffect(() => {
    setFailed(false)
  }, [previewUrl])

  if (!previewUrl || failed) {
    return (
      <div className="relative h-full min-h-[132px] overflow-hidden bg-[radial-gradient(circle_at_20%_20%,hsl(var(--primary)/0.18),transparent_26%),linear-gradient(135deg,hsl(var(--surface-strong)/0.98),hsl(var(--surface-soft)/0.48))]">
        <div className="absolute inset-0 bg-[linear-gradient(hsl(var(--border)/0.34)_1px,transparent_1px),linear-gradient(90deg,hsl(var(--border)/0.28)_1px,transparent_1px)] bg-[size:42px_32px]" />
        <div className="absolute inset-x-8 bottom-8 h-24 rounded-[60%_40%_42%_58%] border-t-2 border-[hsl(var(--tv-green)/0.72)]" />
        <div className="absolute inset-x-10 bottom-12 h-16 rounded-[44%_56%_48%_52%] border-t-2 border-[hsl(var(--primary)/0.82)]" />
        <div className="absolute left-[12%] top-[28%] h-20 w-8 rounded-sm bg-[hsl(var(--tv-red)/0.72)] shadow-[72px_38px_0_hsl(var(--tv-green)/0.82),144px_12px_0_hsl(var(--tv-green)/0.78),216px_46px_0_hsl(var(--tv-red)/0.72),288px_8px_0_hsl(var(--tv-green)/0.82)]" />
        <div className="absolute inset-x-0 bottom-0 h-16 bg-[linear-gradient(180deg,transparent,hsl(var(--shadow)/0.38))]" />
      </div>
    )
  }

  return (
    <button
      type="button"
      onClick={() => onOpen?.(previewUrl, alt)}
      className="group relative block h-full w-full overflow-hidden bg-[hsl(var(--surface-strong)/0.96)] text-left"
      aria-label={`Open enlarged preview for ${alt}`}
    >
      <img
        src={previewUrl}
        alt={alt}
        className="h-full w-full object-cover brightness-[0.92] contrast-[1.16] saturate-[0.9] transition duration-300 group-hover:scale-[1.025] group-hover:brightness-100 group-hover:saturate-100"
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

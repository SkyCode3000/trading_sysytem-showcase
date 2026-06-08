import { useState } from 'react'
import { createPortal } from 'react-dom'
import { isLikelyBlankRaster } from './chatImageArtifacts'

type SandboxImageState = 'checking' | 'visible' | 'hidden'

const isRenderedImageBlank = (image: HTMLImageElement) => {
  const width = image.naturalWidth
  const height = image.naturalHeight
  if (width <= 0 || height <= 0) return true

  const sampleSize = 48
  const scale = Math.min(sampleSize / width, sampleSize / height, 1)
  const sampleWidth = Math.max(1, Math.round(width * scale))
  const sampleHeight = Math.max(1, Math.round(height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = sampleWidth
  canvas.height = sampleHeight
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) return false

  try {
    context.drawImage(image, 0, 0, sampleWidth, sampleHeight)
    return isLikelyBlankRaster(
      context.getImageData(0, 0, sampleWidth, sampleHeight).data,
      sampleWidth,
      sampleHeight,
    )
  } catch {
    return false
  }
}

function SandboxImage({
  b64,
  index,
  onOpen,
}: {
  b64: string
  index: number
  onOpen: (image: string) => void
}) {
  const [state, setState] = useState<SandboxImageState>('checking')

  return (
    <img
      src={`data:image/png;base64,${b64}`}
      alt={`Chart ${index + 1}`}
      className={`w-full cursor-zoom-in rounded-lg border border-border/40 transition-opacity hover:opacity-90 ${state === 'visible' ? '' : 'hidden'}`}
      onClick={() => onOpen(b64)}
      onError={() => setState('hidden')}
      onLoad={(event) => {
        setState(isRenderedImageBlank(event.currentTarget) ? 'hidden' : 'visible')
      }}
    />
  )
}

export default function SandboxImages({ images }: { images: string[] }) {
  const [lightbox, setLightbox] = useState<string | null>(null)

  return (
    <>
      <div className="mt-2 space-y-2">
        {images.map((b64, index) => (
          <SandboxImage
            key={`${index}-${b64.slice(0, 24)}`}
            b64={b64}
            index={index}
            onOpen={setLightbox}
          />
        ))}
      </div>
      {lightbox && createPortal(
        <div
          className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/85 backdrop-blur-sm"
          onClick={() => setLightbox(null)}
        >
          <div className="relative" onClick={(event) => event.stopPropagation()}>
            <img
              src={`data:image/png;base64,${lightbox}`}
              alt="Chart fullscreen"
              className="max-h-[90vh] max-w-[90vw] rounded-xl border border-border/30 shadow-2xl"
            />
            <button
              onClick={() => setLightbox(null)}
              className="absolute -right-3 -top-3 flex h-7 w-7 items-center justify-center rounded-full bg-background/90 border border-border/50 text-foreground/70 hover:text-foreground shadow-lg"
            >
              x
            </button>
          </div>
        </div>,
        document.body,
      )}
    </>
  )
}

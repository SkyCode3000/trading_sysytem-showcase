import type { RunLoadingUi } from './runLoadingUi'

export default function LoadingOverlay({ loadingUi }: { loadingUi: RunLoadingUi }) {
  return (
    <div className="fixed bottom-4 right-4 z-50 pointer-events-none">
      <div className="shell-panel w-[320px] rounded-2xl px-4 py-3 text-sm">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="h-4 w-4 animate-spin rounded-full border-2 border-primary/40 border-t-primary" />
            <div className="flex flex-col">
              <span className="text-sm font-medium text-foreground">{loadingUi.label}</span>
              <span className="text-xs text-muted-foreground">{loadingUi.detail}</span>
            </div>
          </div>
          <span className="text-[11px] font-medium text-muted-foreground">
            {loadingUi.barsLabel ? `${loadingUi.barsLabel} | ` : ''}
            {loadingUi.elapsedSec.toFixed(1)}s
          </span>
        </div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-[hsl(var(--surface-soft)/0.9)]">
          <div
            className="h-full rounded-full bg-[linear-gradient(90deg,hsl(var(--primary)),hsl(var(--tv-blue)))] transition-[width] duration-200"
            style={{ width: `${loadingUi.progress}%` }}
          />
        </div>
      </div>
    </div>
  )
}

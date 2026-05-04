import { Gauge, Play } from 'lucide-react'
import Button from '../../components/ui/Button'
import { PanelContent } from '../../components/ui/Panel'

type GridOptimizerResultsEmptyStateProps = {
  onOpenNewRun?: () => void
}

export default function GridOptimizerResultsEmptyState({
  onOpenNewRun,
}: GridOptimizerResultsEmptyStateProps) {
  return (
    <PanelContent className="flex min-h-[360px] items-center justify-center text-center">
      <div className="max-w-md">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.22)] text-[hsl(var(--primary)/0.92)]">
          <Gauge size={18} />
        </div>
        <div className="mt-4 text-base font-semibold text-foreground">
          Build a scan run
        </div>
        <div className="mt-2 text-sm leading-6 text-muted-foreground">
          Choose a saved script, market scope and parameter grid. Results will appear here with the best configurations ready to open in Studio or convert into bots.
        </div>
        {onOpenNewRun ? (
          <Button className="mt-5 rounded-lg" onClick={onOpenNewRun}>
            <Play size={14} fill="currentColor" />
            Configure scan
          </Button>
        ) : null}
      </div>
    </PanelContent>
  )
}

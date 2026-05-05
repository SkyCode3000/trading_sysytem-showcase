import { Bot, Code2, Gauge, Plus, RefreshCw } from 'lucide-react'
import Button from '../../ui/Button'
import LabControlPlane from './LabControlPlane'
import StrategyControlCard from '../../StrategyControlCard'
import type { LabScript } from './strategyLabModel'

interface StrategyLabDetailPanelProps {
  selectedScript: LabScript | null
  isOpeningStudio: boolean
  onAddClick: () => void
  onOpenBots?: () => void
  onOpenScan?: () => void
  onOpenStudio: (scriptId: string) => void
}

export default function StrategyLabDetailPanel({
  selectedScript,
  isOpeningStudio,
  onAddClick,
  onOpenBots,
  onOpenScan,
  onOpenStudio,
}: StrategyLabDetailPanelProps) {
  return (
    <div className="flex min-h-0 flex-col gap-4 overflow-hidden">
      <section className="shell-panel min-h-0 flex-1 overflow-y-auto rounded-lg p-4">
        {selectedScript ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="section-kicker">Selected strategy</div>
                <h2 className="mt-1 truncate text-xl font-semibold text-foreground">
                  {selectedScript.name}
                </h2>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => onOpenStudio(selectedScript.id)}
                  disabled={isOpeningStudio}
                >
                  {isOpeningStudio ? <RefreshCw size={14} className="animate-spin" /> : <Code2 size={14} />}
                  Studio
                </Button>
                <Button size="sm" variant="ghost" onClick={onOpenScan}>
                  <Gauge size={14} />
                  Scan
                </Button>
                <Button size="sm" variant="ghost" onClick={onOpenBots}>
                  <Bot size={14} />
                  Bots
                </Button>
              </div>
            </div>

            <StrategyControlCard
              scriptId={selectedScript.id}
              scriptName={selectedScript.name}
              context="lab"
              onOpenStudio={() => onOpenStudio(selectedScript.id)}
              onOpenScan={onOpenScan}
              onOpenBots={onOpenBots}
            />
            <LabControlPlane onOpenScan={onOpenScan} />
          </div>
        ) : (
          <StrategyLabEmptyDetail onAddClick={onAddClick} />
        )}
      </section>
    </div>
  )
}

function StrategyLabEmptyDetail({ onAddClick }: { onAddClick: () => void }) {
  return (
    <div className="flex min-h-[420px] items-center justify-center text-center">
      <div>
        <div className="text-lg font-semibold text-foreground">Lab is empty</div>
        <div className="mt-2 text-sm text-muted-foreground">Add a strategy to inspect state.</div>
        <Button size="md" variant="primary" className="mt-5" onClick={onAddClick}>
          <Plus size={15} />
          Add strategy
        </Button>
      </div>
    </div>
  )
}

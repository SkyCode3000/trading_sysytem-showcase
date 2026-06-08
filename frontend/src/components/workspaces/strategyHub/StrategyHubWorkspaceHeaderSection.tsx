import { Globe2, RefreshCw, Search, ShieldCheck } from 'lucide-react'
import { useI18n } from '../../../i18n'
import Button from '../../ui/Button'
import Input from '../../ui/Input'
import { HubStat } from './StrategyHubCards'
import type { StrategyHubTone } from './strategyHubModel'

type StrategyHubSummary = {
  activeScans: number
  blocked: number
  ready: number
  runningBots: number
}

const statTone = (value: number, activeTone: StrategyHubTone): StrategyHubTone =>
  value > 0 ? activeTone : 'neutral'

export function StrategyHubWorkspaceHeaderSection({
  canOpenLibraryWorkspace,
  isLoading,
  isRefreshingStatus,
  onImportStrategy,
  onQueryChange,
  onRefresh,
  query,
  shownCount,
  summary,
  totalCount,
}: {
  canOpenLibraryWorkspace: boolean
  isLoading: boolean
  isRefreshingStatus: boolean
  onImportStrategy: () => void
  onQueryChange: (query: string) => void
  onRefresh: () => void
  query: string
  shownCount: number
  summary: StrategyHubSummary
  totalCount: number
}) {
  const { t } = useI18n()
  const isRefreshing = isLoading || isRefreshingStatus

  return (
    <section className="shell-panel rounded-lg px-4 py-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <ShieldCheck size={17} className="text-[hsl(var(--primary)/0.92)]" />
            <h2 className="text-base font-semibold text-foreground">
              {t('strategyHub.title')}
            </h2>
          </div>
          <div className="mt-1 text-xs text-muted-foreground">
            {t('strategyHub.count', {
              shown: shownCount,
              total: totalCount,
            })}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" onClick={onRefresh} disabled={isRefreshing}>
            <RefreshCw
              size={14}
              className={isRefreshing ? 'animate-spin' : undefined}
            />
            {t('common.refresh')}
          </Button>
          <Button size="sm" variant="primary" onClick={onImportStrategy}>
            <Globe2 size={14} />
            {canOpenLibraryWorkspace
              ? t('strategyHub.importStrategy')
              : t('strategyHub.openStrategy')}
          </Button>
        </div>
      </div>

      <div className="mt-4 grid gap-2 min-[520px]:grid-cols-2 xl:grid-cols-4">
        <HubStat label={t('strategyHub.ready')} value={summary.ready} tone="good" />
        <HubStat
          label={t('strategyHub.blocked')}
          value={summary.blocked}
          tone={statTone(summary.blocked, 'bad')}
        />
        <HubStat
          label={t('strategyHub.activeScans')}
          value={summary.activeScans}
          tone={statTone(summary.activeScans, 'running')}
        />
        <HubStat
          label={t('strategyHub.liveBots')}
          value={summary.runningBots}
          tone={statTone(summary.runningBots, 'good')}
        />
      </div>

      <div className="mt-4 flex items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <Search
            size={14}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            placeholder={t('strategyHub.searchPlaceholder')}
            className="pl-9"
          />
        </div>
      </div>
    </section>
  )
}

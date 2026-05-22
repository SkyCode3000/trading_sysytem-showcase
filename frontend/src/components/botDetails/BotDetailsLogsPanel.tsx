import type { BotLogRecord } from '../../lib/api'
import { cn } from '../../lib/cn'
import { useI18n } from '../../i18n'
import { Panel, PanelContent, PanelHeader, PanelTitle } from '../ui/Panel'
import { EmptyPanel } from './BotDetailsUi'
import { formatLogContext, formatLogTime, logLevelClass } from './botDetailsFormatters'

type BotDetailsLogsPanelProps = {
  logs: BotLogRecord[]
  isLoading: boolean
}

export default function BotDetailsLogsPanel({
  logs,
  isLoading,
}: BotDetailsLogsPanelProps) {
  const { t } = useI18n()
  return (
    <Panel>
      <PanelHeader className="px-4 py-3">
        <PanelTitle className="text-sm">{t('botDetails.runtimeLogs')}</PanelTitle>
      </PanelHeader>
      <PanelContent className="space-y-2 px-4 py-4">
        {isLoading ? (
          <div className="text-sm text-muted-foreground">{t('botDetails.loadingLogs')}</div>
        ) : logs.length === 0 ? (
          <EmptyPanel title={t('botDetails.noLogsYet')} subtitle={t('botDetails.noLogsCopy')} />
        ) : (
          logs.slice(0, 24).map((log) => {
            const contextText = formatLogContext(log.context)
            return (
              <div
                key={log.id}
                className="rounded-[16px] border border-border/70 bg-[hsl(var(--surface-soft)/0.18)] px-3 py-3"
              >
                <div className="flex items-center gap-2 text-[10px] text-muted-foreground">
                  <span>{formatLogTime(log.created_at)}</span>
                  <span className={cn('font-semibold uppercase tracking-[0.14em]', logLevelClass(log.level))}>
                    {log.level}
                  </span>
                </div>
                <div className="mt-2 text-sm text-foreground">{log.message}</div>
                {contextText ? (
                  <div className="mt-2 rounded-[12px] bg-[hsl(var(--surface-soft)/0.28)] px-2.5 py-2 font-mono text-[11px] text-muted-foreground">
                    {contextText}
                  </div>
                ) : null}
              </div>
            )
          })
        )}
      </PanelContent>
    </Panel>
  )
}

import { useI18n } from '../i18n'
import BotDetailsFillsPanel from './botDetails/BotDetailsFillsPanel'
import BotDetailsHeader from './botDetails/BotDetailsHeader'
import BotDetailsLevelsPanel from './botDetails/BotDetailsLevelsPanel'
import BotDetailsLogsPanel from './botDetails/BotDetailsLogsPanel'
import BotDetailsOrdersPanel from './botDetails/BotDetailsOrdersPanel'
import BotDetailsOverviewPanel from './botDetails/BotDetailsOverviewPanel'
import { useBotDetailsRailState } from './botDetails/useBotDetailsRailState'

export default function BotDetailsRail() {
  const { t } = useI18n()
  const details = useBotDetailsRailState()

  if (!details.selectedBotId || !details.selectedBot) {
    return (
      <div className="shell-panel-soft flex h-full items-center justify-center overflow-hidden rounded-lg p-6 text-center">
        <div>
          <div className="text-lg font-semibold text-foreground">{t('botDetails.noBotSelected')}</div>
          <div className="mt-1 text-sm text-muted-foreground">
            {t('botDetails.noBotCopy')}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="shell-panel-soft flex h-full flex-col overflow-hidden rounded-lg">
      <BotDetailsHeader
        bot={details.selectedBot}
        scriptName={details.selectedScriptName}
        activeTab={details.activeTab}
        canManagePosition={details.canManagePosition}
        canStart={details.canStart}
        canStop={details.canStop}
        isClosingPosition={details.isClosingPosition}
        onTabChange={details.setActiveTab}
        onRefresh={() => void details.refreshDetails()}
        onStart={() => void details.handleStart()}
        onStop={() => void details.handleStop()}
        onClosePosition={() => void details.handleClosePosition()}
      />

      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        {details.error ? (
          <div className="mb-4 rounded-[14px] border border-[hsl(var(--tv-red)/0.28)] bg-[hsl(var(--tv-red)/0.1)] px-3 py-3 text-xs text-[hsl(var(--tv-red))]">
            {details.error}
          </div>
        ) : null}

        {details.activeTab === 'overview' ? (
          <BotDetailsOverviewPanel
            bot={details.selectedBot}
            scriptName={details.selectedScriptName}
            orders={details.botOrders}
            fills={details.botFills}
            logs={details.botLogs}
          />
        ) : null}
        {details.activeTab === 'levels' ? (
          <BotDetailsLevelsPanel
            bot={details.selectedBot}
            orders={details.botOrders}
            modifyingLevelId={details.modifyingLevelId}
            onModifyLevel={(level, price) => void details.handleModifyLevel(level, price)}
          />
        ) : null}
        {details.activeTab === 'orders' ? (
          <BotDetailsOrdersPanel
            orders={details.botOrders}
            isLoading={details.isLoading}
            cancelingOrderId={details.cancelingOrderId}
            onCancelOrder={(orderId) => void details.handleCancelOrder(orderId)}
          />
        ) : null}
        {details.activeTab === 'fills' ? (
          <BotDetailsFillsPanel
            fills={details.botFills}
            isLoading={details.isLoading}
          />
        ) : null}
        {details.activeTab === 'logs' ? (
          <BotDetailsLogsPanel
            logs={details.botLogs}
            isLoading={details.isLoading}
          />
        ) : null}
      </div>
    </div>
  )
}

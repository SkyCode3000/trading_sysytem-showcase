import { Bot, Code2, FileText, Gauge } from 'lucide-react'
import type { StrategyControlSnapshot } from '../../../lib/api'
import { cn } from '../../../lib/cn'
import {
  decisionTone,
  formatCount,
  passportTone,
  toneClassName,
  type StrategyHubTone,
} from './strategyHubModel'
import {
  buildPassportCardProgressView,
  passportCardReasons,
} from './strategyHubPassportCardModel'
import type { StrategyCardActionConfig } from './StrategyHubCardAction'
import { StrategyHubPassportActionsBar } from './StrategyHubPassportActionsBar'
import { StrategyHubPassportBody } from './StrategyHubPassportBody'
import { StrategyHubPassportCardHeader } from './StrategyHubPassportCardHeader'
import { StrategyHubPassportMetricStrip } from './StrategyHubPassportMetricStrip'
import {
  StrategyHubSmartRunProgressPanel,
  type StrategyHubSmartRunState,
} from './StrategyHubSmartRunProgressPanel'
import type { SavedScriptListItem } from '../../../lib/scriptCatalog'

export function HubStat({
  label,
  value,
  tone,
}: {
  label: string
  value: number
  tone: StrategyHubTone
}) {
  return (
    <div className={cn('rounded-lg border px-3 py-2', toneClassName[tone])}>
      <div className="text-[10px] font-semibold uppercase tracking-[0.14em] opacity-75">
        {label}
      </div>
      <div className="mt-1 text-lg font-semibold">{formatCount(value)}</div>
    </div>
  )
}

export function PassportListCard({
  active,
  error,
  onOpen,
  onOpenBots,
  onOpenScan,
  onOpenStudio,
  onOpenPassport,
  onRemoveFromWorkspace,
  onSmartRun,
  canCreateBot,
  canDelete,
  canOpenScan,
  canOpenStudio,
  canRunSmartCheck,
  isRemovingFromWorkspace,
  script,
  smartRun,
  snapshot,
}: {
  active: boolean
  error?: string
  onOpen: () => void
  onOpenBots: () => void
  onOpenScan: () => void
  onOpenStudio: () => void
  onOpenPassport: () => void
  onRemoveFromWorkspace: () => void
  onSmartRun: () => void
  canCreateBot: boolean
  canDelete: boolean
  canOpenScan: boolean
  canOpenStudio: boolean
  canRunSmartCheck: boolean
  isRemovingFromWorkspace?: boolean
  script: SavedScriptListItem
  smartRun?: StrategyHubSmartRunState
  snapshot?: StrategyControlSnapshot
}) {
  const passport = snapshot?.passport
  const decision = snapshot?.decision
  const latestRun = snapshot?.latest_optimizer_run
  const latestHealth = snapshot?.latest_health
  const radar = snapshot?.opportunity_radar
  const evidence = passport?.evidence
  const runningBots = snapshot?.bots.filter((bot) => bot.status === 'running').length ?? 0
  const activeTone = passport ? passportTone(passport.readiness_state) : decisionTone(decision?.state)
  const {
    effectiveSmartRunStatus,
    followupButtonLabel,
    progressLabel,
    progressMessage,
    progressParts,
    smartRunProgress,
    timelineItems,
  } = buildPassportCardProgressView({
    decision,
    latestRun,
    passport,
    smartRun,
  })
  const reasons = passportCardReasons({ evidence, latestHealth, passport })
  const secondaryActions: StrategyCardActionConfig[] = []
  if (canOpenStudio) {
    secondaryActions.push({
      key: 'edit',
      icon: <Code2 size={12} />,
      label: 'Edit',
      onClick: onOpenStudio,
    })
  }
  if (canOpenScan) {
    secondaryActions.push({
      key: 'scan',
      icon: <Gauge size={12} />,
      label: 'Scan',
      onClick: onOpenScan,
    })
  }
  if (canCreateBot) {
    secondaryActions.push({
      key: 'bot',
      icon: <Bot size={12} />,
      label: 'Create bot',
      onClick: onOpenBots,
      primary: true,
    })
  }
  const desktopActions: StrategyCardActionConfig[] = [
    { key: 'passport', icon: <FileText size={12} />, label: 'Passport', onClick: onOpenPassport },
    ...secondaryActions,
  ]

  return (
    <article
      className={cn(
        'flex min-h-[300px] flex-col rounded-lg border transition sm:min-h-[330px]',
        active
          ? 'border-[hsl(var(--primary)/0.34)] bg-[hsl(var(--surface-soft)/0.48)] shadow-[0_12px_26px_hsl(var(--shadow)/0.16)]'
          : 'border-border/65 bg-[hsl(var(--surface-soft)/0.14)] hover:border-[hsl(var(--primary)/0.18)] hover:bg-[hsl(var(--surface-soft)/0.24)]',
      )}
    >
      <StrategyHubPassportCardHeader
        activeTone={activeTone}
        canDelete={canDelete}
        error={error}
        isRemovingFromWorkspace={isRemovingFromWorkspace}
        onOpen={onOpen}
        onRemoveFromWorkspace={onRemoveFromWorkspace}
        readinessLabel={passport?.readiness_label ?? decision?.label}
        riskLevel={passport?.risk_level}
        script={script}
        trustScore={passport?.trust_score}
      />

      <StrategyHubPassportMetricStrip
        botsTotal={snapshot?.bots.length ?? 0}
        evidenceSlots={evidence?.market_slots}
        healthScore={latestHealth?.health_score}
        runningBots={runningBots}
        scanStatus={latestRun?.status}
      />

      <StrategyHubPassportBody
        decisionReason={decision?.reason}
        passport={passport}
        radar={radar}
        reasons={reasons}
      />

      {error ? (
        <div className="border-t border-[hsl(var(--tv-red)/0.24)] px-3 py-2 text-[11px] text-destructive">
          {error}
        </div>
      ) : null}

      <StrategyHubSmartRunProgressPanel
        canRunSmartCheck={canRunSmartCheck}
        effectiveSmartRunStatus={effectiveSmartRunStatus}
        evidence={evidence}
        followupButtonLabel={followupButtonLabel}
        onSmartRun={onSmartRun}
        progressLabel={progressLabel}
        progressMessage={progressMessage}
        progressParts={progressParts}
        smartRun={smartRun}
        smartRunProgress={smartRunProgress}
        timelineItems={timelineItems}
      />

      <StrategyHubPassportActionsBar
        desktopActions={desktopActions}
        onOpenPassport={onOpenPassport}
        secondaryActions={secondaryActions}
      />
    </article>
  )
}

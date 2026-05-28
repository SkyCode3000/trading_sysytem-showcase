import { Activity, AlertTriangle, Clock3, Download, RefreshCw, Users } from 'lucide-react'
import type {
  UserAccessResponse,
  UserActionAnalyticsResponse,
  UserActionEvent,
  UserActionSummaryItem,
} from '../../../lib/apiTypes'
import type { ReactNode } from 'react'
import Button from '../../ui/Button'
import Input from '../../ui/Input'
import Select from '../../ui/Select'
import {
  EmptyBlock,
  EventRow,
  LoadingBlock,
  MetricCard,
  ScopeButton,
  SummaryRow,
} from './AdminPrimitives'
import { formatDuration, formatPercent } from './formatters'
import type { AuditRiskFilter, AuditScope, AuditSuccessFilter } from './types'

export default function AuditAnalyticsPanel({
  auditAction,
  auditCategory,
  analytics,
  auditDays,
  auditLoading,
  auditRisk,
  auditScope,
  auditSuccess,
  events,
  onAuditActionChange,
  onAuditCategoryChange,
  onAuditDaysChange,
  onAuditRiskChange,
  onAuditScopeChange,
  onAuditSuccessChange,
  onExportCsv,
  onReloadAudit,
  selectedUser,
  summary,
}: {
  auditAction: string
  auditCategory: string
  analytics: UserActionAnalyticsResponse
  auditDays: number
  auditLoading: boolean
  auditRisk: AuditRiskFilter
  auditScope: AuditScope
  auditSuccess: AuditSuccessFilter
  events: UserActionEvent[]
  onAuditActionChange: (value: string) => void
  onAuditCategoryChange: (value: string) => void
  onAuditDaysChange: (days: number) => void
  onAuditRiskChange: (risk: AuditRiskFilter) => void
  onAuditScopeChange: (scope: AuditScope) => void
  onAuditSuccessChange: (success: AuditSuccessFilter) => void
  onExportCsv: () => void
  onReloadAudit: () => void
  selectedUser: UserAccessResponse | null
  summary: UserActionSummaryItem[]
}) {
  return (
    <section className="rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.15)]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <ScopeButton
            active={auditScope === 'selected'}
            disabled={!selectedUser}
            label="Selected user"
            onClick={() => onAuditScopeChange('selected')}
          />
          <ScopeButton
            active={auditScope === 'all'}
            label="All users"
            onClick={() => onAuditScopeChange('all')}
          />
          <div className="w-36">
            <Select
              value={String(auditDays)}
              onChange={(event) => onAuditDaysChange(Number(event.target.value))}
              aria-label="Audit window"
            >
              <option value="7">7 days</option>
              <option value="14">14 days</option>
              <option value="30">30 days</option>
              <option value="90">90 days</option>
            </Select>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={onExportCsv} disabled={events.length === 0}>
            <Download size={14} />
            CSV
          </Button>
          <Button variant="secondary" size="sm" onClick={onReloadAudit} disabled={auditLoading}>
            <RefreshCw size={14} className={auditLoading ? 'animate-spin' : undefined} />
            Reload audit
          </Button>
        </div>
      </div>

      <div className="grid gap-2 border-b border-border/60 p-3 md:grid-cols-[1fr_1fr_150px_150px]">
        <Input
          value={auditCategory}
          onChange={(event) => onAuditCategoryChange(event.target.value)}
          placeholder="Filter category"
          aria-label="Filter audit category"
        />
        <Input
          value={auditAction}
          onChange={(event) => onAuditActionChange(event.target.value)}
          placeholder="Filter action"
          aria-label="Filter audit action"
        />
        <Select
          value={auditRisk}
          onChange={(event) => onAuditRiskChange(event.target.value as AuditRiskFilter)}
          aria-label="Filter risk"
        >
          <option value="">All risks</option>
          <option value="read_only">Read only</option>
          <option value="low">Low</option>
          <option value="medium">Medium</option>
          <option value="high">High</option>
        </Select>
        <Select
          value={auditSuccess}
          onChange={(event) => onAuditSuccessChange(event.target.value as AuditSuccessFilter)}
          aria-label="Filter result"
        >
          <option value="">All results</option>
          <option value="success">Succeeded</option>
          <option value="failure">Failed</option>
        </Select>
      </div>

      <div className="grid gap-3 border-b border-border/60 p-4 md:grid-cols-4">
        <MetricCard label="Events" value={analytics.total_events} icon={Activity} />
        <MetricCard
          label="Failures"
          value={`${analytics.failed} / ${formatPercent(analytics.failure_rate)}`}
          icon={AlertTriangle}
          tone={analytics.failed > 0 ? 'danger' : 'success'}
        />
        <MetricCard label="Active users" value={analytics.active_users} icon={Users} />
        <MetricCard label="Avg duration" value={formatDuration(analytics.avg_duration_ms)} icon={Clock3} />
      </div>

      <div className="grid gap-4 p-4 2xl:grid-cols-[420px_1fr]">
        <div className="space-y-4">
          <PanelBlock title={`${auditDays}-day activity`}>
            {auditLoading ? (
              <LoadingBlock label="Loading activity" />
            ) : analytics.daily.length === 0 ? (
              <EmptyBlock label="No daily activity yet" compact />
            ) : (
              <div className="space-y-2">
                {analytics.daily.map((item) => (
                  <BarRow
                    key={item.day}
                    label={item.day}
                    total={item.total}
                    failed={item.failed}
                    max={Math.max(...analytics.daily.map((daily) => daily.total), 1)}
                  />
                ))}
              </div>
            )}
          </PanelBlock>

          <PanelBlock title="Categories">
            {analytics.categories.length === 0 ? (
              <EmptyBlock label="No category data" compact />
            ) : (
              analytics.categories
                .slice(0, 10)
                .map((item) => (
                  <BarRow
                    key={item.key}
                    label={item.key}
                    total={item.total}
                    failed={item.failed}
                    max={Math.max(...analytics.categories.map((category) => category.total), 1)}
                  />
                ))
            )}
          </PanelBlock>

          <PanelBlock title="Top users">
            {analytics.top_users.length === 0 ? (
              <EmptyBlock label="No user activity" compact />
            ) : (
              analytics.top_users.slice(0, 10).map((item) => (
                <BarRow
                  key={item.user_id ?? 'system'}
                  label={item.display_name || item.email || 'System'}
                  total={item.total}
                  failed={item.failed}
                  max={Math.max(...analytics.top_users.map((user) => user.total), 1)}
                />
              ))
            )}
          </PanelBlock>
        </div>

        <div className="grid gap-4 xl:grid-cols-[minmax(320px,0.75fr)_1fr]">
          <div>
            <div className="mb-3 text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
              Action summary
            </div>
            <div className="space-y-3">
              {auditLoading ? (
                <LoadingBlock label="Loading summary" />
              ) : summary.length === 0 ? (
                <EmptyBlock label="No action summary yet" />
              ) : (
                summary.slice(0, 12).map((item) => (
                  <SummaryRow
                    key={`${item.category}:${item.action}`}
                    action={item.action}
                    category={item.category}
                    failed={item.failed}
                    latestAt={item.latest_at}
                    risk={item.risk_level}
                    succeeded={item.succeeded}
                    total={item.total}
                  />
                ))
              )}
            </div>
          </div>

          <div className="min-w-0">
            <div className="mb-3 text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
              Latest events
            </div>
            <div className="max-h-[760px] space-y-2 overflow-y-auto">
              {auditLoading ? (
                <LoadingBlock label="Loading events" />
              ) : events.length === 0 ? (
                <EmptyBlock label="No user events yet" />
              ) : (
                events.map((event) => <EventRow key={event.id} event={event} />)
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

function PanelBlock({ children, title }: { children: ReactNode; title: string }) {
  return (
    <div>
      <div className="mb-2 text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
        {title}
      </div>
      <div className="space-y-2 rounded-lg border border-border/60 bg-[hsl(var(--surface-soft)/0.12)] p-3">
        {children}
      </div>
    </div>
  )
}

function BarRow({
  failed,
  label,
  max,
  total,
}: {
  failed: number
  label: string
  max: number
  total: number
}) {
  const width = `${Math.max(4, Math.round((total / max) * 100))}%`
  return (
    <div>
      <div className="mb-1 flex items-center justify-between gap-3 text-xs">
        <span className="min-w-0 truncate text-muted-foreground">{label}</span>
        <span className="shrink-0 font-semibold text-foreground">
          {total}
          {failed > 0 ? <span className="text-destructive"> / {failed}</span> : null}
        </span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-[hsl(var(--surface-soft)/0.6)]">
        <div
          className={failed > 0 ? 'h-full rounded-full bg-destructive' : 'h-full rounded-full bg-primary'}
          style={{ width }}
        />
      </div>
    </div>
  )
}

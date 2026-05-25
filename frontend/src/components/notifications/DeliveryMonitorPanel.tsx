import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  Clock3,
  ExternalLink,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useI18n } from '../../i18n'
import { api, type DeliveryEventSummary } from '../../lib/api'
import { cn } from '../../lib/cn'
import Button from '../ui/Button'
import Input from '../ui/Input'
import Select from '../ui/Select'
import {
  compactDestination,
  deliveryStatusTone,
  formatDeliveryTime,
  latestTelegramDelivery,
  payloadPreviewText,
  providerResponseText,
  type DeliveryMonitorTone,
} from './deliveryMonitorModel'

const STATUS_OPTIONS = ['', 'queued', 'sent', 'retrying', 'failed', 'canceled']
const CHANNEL_OPTIONS = ['', 'telegram']
const SOURCE_OPTIONS = ['', 'signal', 'bot', 'optimizer_run', 'script_compile', 'notification_settings']

const toneClasses: Record<DeliveryMonitorTone, string> = {
  success: 'border-emerald-400/25 bg-emerald-400/10 text-emerald-100',
  warning: 'border-amber-400/25 bg-amber-400/10 text-amber-100',
  danger: 'border-[hsl(var(--tv-red)/0.32)] bg-[hsl(var(--tv-red)/0.12)] text-destructive',
  neutral: 'border-border/70 bg-[hsl(var(--surface-soft)/0.36)] text-muted-foreground',
}

const iconClasses: Record<DeliveryMonitorTone, string> = {
  success: 'text-emerald-200',
  warning: 'text-amber-200',
  danger: 'text-destructive',
  neutral: 'text-muted-foreground',
}

export default function DeliveryMonitorPanel() {
  const { t } = useI18n()
  const [events, setEvents] = useState<DeliveryEventSummary[]>([])
  const [channel, setChannel] = useState('telegram')
  const [status, setStatus] = useState('')
  const [sourceKind, setSourceKind] = useState('')
  const [sourceId, setSourceId] = useState('')
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const loadEvents = useCallback(async () => {
    setIsLoading(true)
    setError(null)
    try {
      const response = await api.listDeliveryEvents({
        limit: 25,
        channel: channel || undefined,
        status: status || undefined,
        source_kind: sourceKind || undefined,
        source_id: sourceId.trim() || undefined,
      })
      setEvents(response.events)
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : t('notifications.deliveryMonitor.error'))
    } finally {
      setIsLoading(false)
    }
  }, [channel, sourceId, sourceKind, status, t])

  useEffect(() => {
    void loadEvents()
  }, [loadEvents])

  const latest = useMemo(() => latestTelegramDelivery(events), [events])

  return (
    <section className="rounded-[18px] border border-border/60 bg-[hsl(var(--surface-soft)/0.18)] p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="text-sm font-semibold text-foreground">{t('notifications.deliveryMonitor.title')}</div>
          <div className="mt-1 max-w-3xl text-xs leading-5 text-muted-foreground">
            {t('notifications.deliveryMonitor.copy')}
          </div>
        </div>
        <Button variant="secondary" size="sm" onClick={loadEvents} disabled={isLoading}>
          <RefreshCw size={14} className={cn(isLoading && 'animate-spin')} />
          {t('notifications.deliveryMonitor.refresh')}
        </Button>
      </div>

      <div className="mt-4 grid gap-3 xl:grid-cols-[0.9fr_1.4fr]">
        <LatestTelegramDelivery latest={latest} />

        <div className="rounded-[16px] border border-border/60 bg-[hsl(var(--surface-soft)/0.22)] p-3">
          <div className="grid gap-3 md:grid-cols-4">
            <FilterSelect
              label={t('notifications.deliveryMonitor.channel')}
              value={channel}
              options={CHANNEL_OPTIONS}
              onChange={setChannel}
              optionLabel={(value) =>
                value ? t('notifications.deliveryMonitor.telegram') : t('notifications.deliveryMonitor.all')
              }
            />
            <FilterSelect
              label={t('notifications.deliveryMonitor.status')}
              value={status}
              options={STATUS_OPTIONS}
              onChange={setStatus}
              optionLabel={(value) => value || t('notifications.deliveryMonitor.all')}
            />
            <FilterSelect
              label={t('notifications.deliveryMonitor.source')}
              value={sourceKind}
              options={SOURCE_OPTIONS}
              onChange={setSourceKind}
              optionLabel={(value) => sourceLabel(value, t)}
            />
            <div>
              <label className="mb-1.5 block text-xs font-medium text-foreground">
                {t('notifications.deliveryMonitor.sourceId')}
              </label>
              <Input
                value={sourceId}
                onChange={(event) => setSourceId(event.target.value)}
                placeholder="run-123"
                size="sm"
                className="h-10"
              />
            </div>
          </div>

          {error ? (
            <div className="mt-3 flex items-center gap-2 rounded-[14px] border border-[hsl(var(--tv-red)/0.28)] bg-[hsl(var(--tv-red)/0.1)] px-3 py-2 text-xs text-destructive">
              <AlertCircle size={14} />
              {error}
            </div>
          ) : null}
        </div>
      </div>

      <div className="mt-4 overflow-hidden rounded-[16px] border border-border/60">
        {isLoading && events.length === 0 ? (
          <div className="px-4 py-6 text-sm text-muted-foreground">
            {t('notifications.deliveryMonitor.loading')}
          </div>
        ) : events.length === 0 ? (
          <div className="px-4 py-6 text-sm text-muted-foreground">
            {t('notifications.deliveryMonitor.empty')}
          </div>
        ) : (
          <div className="divide-y divide-border/55">
            {events.map((event) => (
              <DeliveryEventRow
                key={event.id}
                event={event}
                expanded={expandedId === event.id}
                onToggle={() => setExpandedId((current) => (current === event.id ? null : event.id))}
              />
            ))}
          </div>
        )}
      </div>
    </section>
  )
}

function LatestTelegramDelivery({ latest }: { latest: DeliveryEventSummary | null }) {
  const { t } = useI18n()
  if (!latest) {
    return (
      <div className="rounded-[16px] border border-border/60 bg-[hsl(var(--surface-soft)/0.22)] p-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <ShieldCheck size={16} />
          {t('notifications.deliveryMonitor.latestTitle')}
        </div>
        <div className="mt-3 text-xs leading-5 text-muted-foreground">
          {t('notifications.deliveryMonitor.noLatest')}
        </div>
      </div>
    )
  }

  const tone = deliveryStatusTone(latest.status)
  const StatusIcon = tone === 'success' ? CheckCircle2 : tone === 'danger' ? XCircle : Clock3

  return (
    <div className="rounded-[16px] border border-border/60 bg-[hsl(var(--surface-soft)/0.22)] p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <ShieldCheck size={16} />
            {t('notifications.deliveryMonitor.latestTitle')}
          </div>
          <div className="mt-2 text-xs leading-5 text-muted-foreground">{payloadPreviewText(latest)}</div>
        </div>
        <StatusBadge status={latest.status} />
      </div>
      <div className="mt-4 grid gap-2 text-xs text-muted-foreground sm:grid-cols-2">
        <MetaItem label={t('notifications.deliveryMonitor.created')} value={formatDeliveryTime(latest.created_at)} />
        <MetaItem
          label={t('notifications.deliveryMonitor.latency')}
          value={
            latest.latency_ms != null
              ? t('notifications.deliveryMonitor.latencyValue', { ms: latest.latency_ms })
              : '-'
          }
        />
        <MetaItem
          label={t('notifications.deliveryMonitor.destination')}
          value={`${latest.destination_kind}:${compactDestination(latest)}`}
        />
        <MetaItem
          label={t('notifications.deliveryMonitor.provider')}
          value={latest.provider_message_id ?? String(latest.provider_status ?? '-')}
        />
      </div>
      <div className="mt-3 flex items-center justify-between gap-2">
        <div className={cn('flex items-center gap-1.5 text-xs', iconClasses[tone])}>
          <StatusIcon size={14} />
          <span>{latest.retryable ? t('notifications.deliveryMonitor.retryable') : latest.event_kind}</span>
        </div>
        <a
          className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:text-primary/80"
          href={latest.evidence_url}
        >
          <ExternalLink size={13} />
          {t('notifications.deliveryMonitor.evidence')}
        </a>
      </div>
    </div>
  )
}

function DeliveryEventRow({
  event,
  expanded,
  onToggle,
}: {
  event: DeliveryEventSummary
  expanded: boolean
  onToggle: () => void
}) {
  const { t } = useI18n()
  const preview = payloadPreviewText(event)
  const providerText = providerResponseText(event)

  return (
    <div className="bg-[hsl(var(--surface-soft)/0.14)] px-3 py-3">
      <div className="grid gap-3 md:grid-cols-[1.05fr_0.8fr_0.8fr_0.55fr_auto] md:items-center">
        <div className="min-w-0">
          <div className="flex min-w-0 items-center gap-2">
            <StatusBadge status={event.status} />
            <div className="min-w-0 truncate text-sm font-medium text-foreground">{preview}</div>
          </div>
          <div className="mt-1 truncate text-xs text-muted-foreground">
            {event.event_kind}
            {event.source_kind ? ` / ${event.source_kind}` : ''}
            {event.source_id ? ` / ${event.source_id}` : ''}
          </div>
        </div>
        <div className="min-w-0 text-xs text-muted-foreground">
          <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground/80">
            {t('notifications.deliveryMonitor.destination')}
          </div>
          <div className="mt-1 truncate text-foreground">
            {event.channel}:{compactDestination(event)}
          </div>
        </div>
        <div className="text-xs text-muted-foreground">
          <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground/80">
            {t('notifications.deliveryMonitor.provider')}
          </div>
          <div className="mt-1 text-foreground">
            {event.provider_status ?? '-'}
            {event.provider_message_id ? ` / ${event.provider_message_id}` : ''}
          </div>
        </div>
        <div className="text-xs text-muted-foreground">
          <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground/80">
            {t('notifications.deliveryMonitor.attempts')}
          </div>
          <div className="mt-1 text-foreground">
            {event.attempt_count}/{event.max_attempts}
          </div>
        </div>
        <div className="flex items-center gap-2 md:justify-end">
          <div className="text-right text-xs text-muted-foreground">{formatDeliveryTime(event.created_at)}</div>
          <Button
            variant="ghost"
            size="xs"
            onClick={onToggle}
            aria-expanded={expanded}
            title={t('notifications.deliveryMonitor.providerResponse')}
          >
            <ChevronDown size={14} className={cn('transition-transform', expanded && 'rotate-180')} />
          </Button>
        </div>
      </div>

      {expanded ? (
        <div className="mt-3 rounded-[14px] border border-border/55 bg-background/25 p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="text-xs font-semibold text-foreground">
              {t('notifications.deliveryMonitor.providerResponseSafe')}
            </div>
            <a
              className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:text-primary/80"
              href={event.evidence_url}
            >
              <ExternalLink size={13} />
              {t('notifications.deliveryMonitor.evidence')}
            </a>
          </div>
          {providerText ? (
            <pre className="max-h-56 overflow-auto whitespace-pre-wrap rounded-lg bg-black/20 p-3 text-[11px] leading-5 text-muted-foreground">
              {providerText}
            </pre>
          ) : (
            <div className="text-xs text-muted-foreground">
              {t('notifications.deliveryMonitor.noProviderResponse')}
            </div>
          )}
          {event.error_message ? (
            <div className="mt-2 text-xs text-destructive">{event.error_message}</div>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

function StatusBadge({ status }: { status: string }) {
  const tone = deliveryStatusTone(status)
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em]',
        toneClasses[tone],
      )}
    >
      {status}
    </span>
  )
}

function MetaItem({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground/80">{label}</div>
      <div className="mt-1 truncate text-foreground">{value}</div>
    </div>
  )
}

function FilterSelect({
  label,
  value,
  options,
  onChange,
  optionLabel,
}: {
  label: string
  value: string
  options: string[]
  onChange: (value: string) => void
  optionLabel: (value: string) => string
}) {
  return (
    <div>
      <label className="mb-1.5 block text-xs font-medium text-foreground">{label}</label>
      <Select value={value} onChange={(event) => onChange(event.target.value)} aria-label={label}>
        {options.map((option) => (
          <option key={option || 'all'} value={option}>
            {optionLabel(option)}
          </option>
        ))}
      </Select>
    </div>
  )
}

function sourceLabel(value: string, t: ReturnType<typeof useI18n>['t']) {
  switch (value) {
    case 'signal':
      return t('notifications.deliveryMonitor.signal')
    case 'bot':
      return t('notifications.deliveryMonitor.bot')
    case 'optimizer_run':
      return t('notifications.deliveryMonitor.optimizer')
    case 'script_compile':
      return t('notifications.deliveryMonitor.scriptCompile')
    case 'notification_settings':
      return t('notifications.deliveryMonitor.settings')
    default:
      return t('notifications.deliveryMonitor.all')
  }
}

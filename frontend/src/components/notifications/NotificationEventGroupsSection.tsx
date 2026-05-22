import type { Dispatch, SetStateAction } from 'react'
import { useI18n, type TranslationKey } from '../../i18n'
import Switch from '../ui/Switch'
import { GROUP_DEFINITIONS } from './notificationSettings'
import type { SettingsDraft } from './notificationTypes'

type NotificationEventGroupsSectionProps = {
  draft: SettingsDraft
  setDraft: Dispatch<SetStateAction<SettingsDraft>>
}

export default function NotificationEventGroupsSection({
  draft,
  setDraft,
}: NotificationEventGroupsSectionProps) {
  const { t } = useI18n()
  return (
    <section className="rounded-[18px] border border-border/60 bg-[hsl(var(--surface-soft)/0.18)] p-4">
      <div className="text-sm font-semibold text-foreground">{t('notifications.eventGroups')}</div>
      <div className="mt-4 space-y-4">
        {GROUP_DEFINITIONS.map((group) => {
          const Icon = group.icon
          const groupEnabled = draft.groups[group.groupKey]
          return (
            <div key={group.id} className="rounded-[18px] border border-border/60 bg-[hsl(var(--surface-soft)/0.2)] p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-start gap-3">
                  <div className="mt-0.5 flex h-9 w-9 items-center justify-center rounded-[12px] border border-border/60 bg-[hsl(var(--surface-soft)/0.34)] text-primary/90">
                    <Icon size={16} />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-foreground">{t(groupTitleKey(group.id))}</div>
                    <div className="mt-1 text-xs leading-5 text-muted-foreground">{t(groupDescriptionKey(group.id))}</div>
                  </div>
                </div>
                <Switch
                  checked={groupEnabled}
                  onChange={(checked) =>
                    setDraft((current) => ({
                      ...current,
                      groups: { ...current.groups, [group.groupKey]: checked },
                    }))
                  }
                />
              </div>

              <div className="mt-4 grid gap-3 md:grid-cols-2">
                {group.events.map((event) => (
                  <div
                    key={event.key}
                    className={`rounded-[14px] border px-3 py-3 transition-opacity ${
                      groupEnabled
                        ? 'border-border/55 bg-[hsl(var(--surface-soft)/0.18)]'
                        : 'border-border/40 bg-[hsl(var(--surface-soft)/0.12)] opacity-60'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="text-sm font-medium text-foreground">{t(eventLabelKey(event.key))}</div>
                        <div className="mt-1 text-xs leading-5 text-muted-foreground">{t(eventDescriptionKey(event.key))}</div>
                      </div>
                      <Switch
                        checked={draft.events[event.key]}
                        disabled={!groupEnabled}
                        onChange={(checked) =>
                          setDraft((current) => ({
                            ...current,
                            events: { ...current.events, [event.key]: checked },
                          }))
                        }
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}

function groupTitleKey(id: string): TranslationKey {
  if (id === 'script_compile') return 'notifications.group.scriptCompile.title'
  if (id === 'optimizer') return 'notifications.group.optimizer.title'
  return 'notifications.group.bots.title'
}

function groupDescriptionKey(id: string): TranslationKey {
  if (id === 'script_compile') return 'notifications.group.scriptCompile.description'
  if (id === 'optimizer') return 'notifications.group.optimizer.description'
  return 'notifications.group.bots.description'
}

function eventLabelKey(key: string): TranslationKey {
  if (key.includes('queued')) return 'notifications.event.queued'
  if (key.includes('started') || key === 'bot_running_enabled') return 'notifications.event.started'
  if (key.includes('completed')) return 'notifications.event.completed'
  if (key.includes('failed')) return 'notifications.event.failed'
  if (key.includes('canceling')) return 'notifications.event.canceling'
  if (key.includes('canceled')) return 'notifications.event.canceled'
  if (key.includes('stopped')) return 'notifications.event.stopped'
  if (key.includes('error')) return 'notifications.event.error'
  return 'notifications.event.started'
}

function eventDescriptionKey(key: string): TranslationKey {
  switch (key) {
    case 'script_compile_queued_enabled':
      return 'notifications.event.scriptQueued'
    case 'script_compile_started_enabled':
      return 'notifications.event.scriptStarted'
    case 'script_compile_completed_enabled':
      return 'notifications.event.scriptCompleted'
    case 'script_compile_failed_enabled':
      return 'notifications.event.scriptFailed'
    case 'optimizer_queued_enabled':
      return 'notifications.event.optimizerQueued'
    case 'optimizer_started_enabled':
      return 'notifications.event.optimizerStarted'
    case 'optimizer_canceling_enabled':
      return 'notifications.event.optimizerCanceling'
    case 'optimizer_completed_enabled':
      return 'notifications.event.optimizerCompleted'
    case 'optimizer_failed_enabled':
      return 'notifications.event.optimizerFailed'
    case 'optimizer_canceled_enabled':
      return 'notifications.event.optimizerCanceled'
    case 'bot_running_enabled':
      return 'notifications.event.botStarted'
    case 'bot_stopped_enabled':
      return 'notifications.event.botStopped'
    case 'bot_error_enabled':
      return 'notifications.event.botError'
    default:
      return 'notifications.event.botStarted'
  }
}

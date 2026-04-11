import type { Dispatch, SetStateAction } from 'react'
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
  return (
    <section className="rounded-[18px] border border-border/60 bg-[hsl(var(--surface-soft)/0.18)] p-4">
      <div className="text-sm font-semibold text-foreground">Event groups</div>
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
                    <div className="text-sm font-semibold text-foreground">{group.title}</div>
                    <div className="mt-1 text-xs leading-5 text-muted-foreground">{group.description}</div>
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
                        <div className="text-sm font-medium text-foreground">{event.label}</div>
                        <div className="mt-1 text-xs leading-5 text-muted-foreground">{event.description}</div>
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

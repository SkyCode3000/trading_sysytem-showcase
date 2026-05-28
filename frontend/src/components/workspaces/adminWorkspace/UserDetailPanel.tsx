import { Activity, KeyRound, ShieldCheck, UserCog, XCircle } from 'lucide-react'
import type { RoleDefinition, UserAccessResponse, UserActionEvent } from '../../../lib/apiTypes'
import Button from '../../ui/Button'
import {
  EmptyBlock,
  EventRow,
  IdentityMark,
  InfoBlock,
  RolePill,
  SectionTitle,
  StatusPill,
} from './AdminPrimitives'
import { formatFullDate, roleLabel } from './formatters'
import { canManageUsers, type AdminViewer } from './types'

export default function UserDetailPanel({
  events,
  onDisable,
  onEdit,
  roleMap,
  saving,
  user,
  viewer,
}: {
  events: UserActionEvent[]
  onDisable: () => void
  onEdit: () => void
  roleMap: Map<string, RoleDefinition>
  saving: boolean
  user: UserAccessResponse
  viewer: AdminViewer
}) {
  const userEvents = events.filter((event) => event.user_id === user.id).slice(0, 8)
  const canDisable = canManageUsers(viewer) && user.id !== viewer.id && user.status === 'active'

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="border-b border-border/60 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <IdentityMark user={user} large />
            <div className="min-w-0">
              <div className="truncate text-lg font-semibold text-foreground">
                {user.display_name || user.email}
              </div>
              <div className="mt-1 truncate text-sm text-muted-foreground">{user.email}</div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <StatusPill status={user.status} />
                {user.is_admin ? <RolePill label="admin access" /> : null}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" onClick={onEdit} disabled={!canManageUsers(viewer)}>
              <UserCog size={14} />
              Edit
            </Button>
            <Button variant="danger" size="sm" disabled={saving || !canDisable} onClick={onDisable}>
              <XCircle size={14} />
              Disable
            </Button>
          </div>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <div className="grid gap-3 md:grid-cols-2">
          <InfoBlock label="Created" value={formatFullDate(user.created_at)} />
          <InfoBlock label="Updated" value={formatFullDate(user.updated_at)} />
        </div>

        <div className="mt-5">
          <SectionTitle icon={ShieldCheck} label="Roles" />
          <div className="mt-2 grid gap-2 md:grid-cols-2">
            {user.roles.map((role) => {
              const meta = roleMap.get(role)
              return (
                <div
                  key={role}
                  className="rounded-lg border border-border/60 bg-[hsl(var(--surface-soft)/0.24)] p-3"
                >
                  <div className="text-sm font-semibold text-foreground">
                    {meta?.display_name ?? roleLabel(role)}
                  </div>
                  <div className="mt-1 text-xs leading-5 text-muted-foreground">
                    {meta?.description ?? role}
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        <div className="mt-5">
          <SectionTitle icon={KeyRound} label="Effective permissions" />
          <div className="mt-2 flex max-h-44 flex-wrap gap-1.5 overflow-y-auto rounded-lg border border-border/60 bg-[hsl(var(--surface-soft)/0.16)] p-2">
            {user.permissions.map((permission) => (
              <span
                key={permission}
                className="rounded-md border border-border/60 bg-[hsl(var(--surface-soft)/0.42)] px-2 py-1 text-[11px] text-muted-foreground"
              >
                {permission}
              </span>
            ))}
          </div>
        </div>

        <div className="mt-5">
          <SectionTitle icon={Activity} label="Recent user actions" />
          <div className="mt-2 space-y-2">
            {userEvents.length === 0 ? (
              <EmptyBlock label="No recent events for this user" compact />
            ) : (
              userEvents.map((event) => <EventRow key={event.id} event={event} compact />)
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

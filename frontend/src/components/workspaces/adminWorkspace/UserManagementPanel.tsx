import { Search } from 'lucide-react'
import type { RoleDefinition, UserAccessResponse, UserActionEvent } from '../../../lib/apiTypes'
import { cn } from '../../../lib/cn'
import Input from '../../ui/Input'
import {
  EmptyBlock,
  IdentityMark,
  LoadingBlock,
  RolePill,
  StatusPill,
} from './AdminPrimitives'
import UserDetailPanel from './UserDetailPanel'
import type { AdminViewer } from './types'

export default function UserManagementPanel({
  events,
  filteredUsers,
  loading,
  onDisableUser,
  onEditUser,
  onQueryChange,
  onSelectUser,
  query,
  roleMap,
  saving,
  selectedUser,
  viewer,
}: {
  events: UserActionEvent[]
  filteredUsers: UserAccessResponse[]
  loading: boolean
  onDisableUser: () => void
  onEditUser: (user: UserAccessResponse) => void
  onQueryChange: (value: string) => void
  onSelectUser: (userId: string) => void
  query: string
  roleMap: Map<string, RoleDefinition>
  saving: boolean
  selectedUser: UserAccessResponse | null
  viewer: AdminViewer
}) {
  return (
    <div className="grid min-h-[620px] gap-4 xl:grid-cols-[minmax(420px,0.95fr)_minmax(460px,1.05fr)]">
      <section className="min-h-0 rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.15)]">
        <div className="border-b border-border/60 p-3">
          <div className="relative">
            <Search
              size={15}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              value={query}
              onChange={(event) => onQueryChange(event.target.value)}
              placeholder="Search users, roles, status"
              className="pl-9"
            />
          </div>
        </div>
        <div className="max-h-[640px] overflow-y-auto p-2">
          {loading ? (
            <LoadingBlock label="Loading users" />
          ) : filteredUsers.length === 0 ? (
            <EmptyBlock label="No users found" />
          ) : (
            filteredUsers.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectUser(item.id)}
                className={cn(
                  'mb-1.5 flex w-full items-start gap-3 rounded-lg border p-3 text-left transition',
                  selectedUser?.id === item.id
                    ? 'border-primary/28 bg-[hsl(var(--primary)/0.09)]'
                    : 'border-transparent hover:border-border/70 hover:bg-[hsl(var(--surface-soft)/0.35)]',
                )}
              >
                <IdentityMark user={item} />
                <span className="min-w-0 flex-1">
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="truncate text-sm font-semibold text-foreground">
                      {item.display_name || item.email}
                    </span>
                    {item.is_admin ? <RolePill label="admin" /> : null}
                  </span>
                  <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                    {item.email}
                  </span>
                  <span className="mt-2 flex flex-wrap gap-1">
                    <StatusPill status={item.status} />
                    {item.roles.slice(0, 2).map((role) => (
                      <RolePill key={role} label={role} />
                    ))}
                    {item.roles.length > 2 ? <RolePill label={`+${item.roles.length - 2}`} /> : null}
                  </span>
                </span>
              </button>
            ))
          )}
        </div>
      </section>

      <section className="min-h-0 rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.15)]">
        {selectedUser ? (
          <UserDetailPanel
            events={events}
            onDisable={onDisableUser}
            onEdit={() => onEditUser(selectedUser)}
            roleMap={roleMap}
            saving={saving}
            user={selectedUser}
            viewer={viewer}
          />
        ) : (
          <EmptyBlock label="Select a user" />
        )}
      </section>
    </div>
  )
}

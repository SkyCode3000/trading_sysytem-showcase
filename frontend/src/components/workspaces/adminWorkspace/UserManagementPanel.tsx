import { ArrowLeft, List, PanelRight, Search } from 'lucide-react'
import { useState } from 'react'
import type {
  LoginAttemptResponse,
  RoleDefinition,
  SessionResponse,
  UserAccessResponse,
  UserActionEvent,
} from '../../../lib/apiTypes'
import { cn } from '../../../lib/cn'
import { useResponsiveLayout } from '../../../lib/responsiveLayout'
import Button from '../../ui/Button'
import AdaptivePaneTabs, { type AdaptivePaneTabItem } from '../../ui/AdaptivePaneTabs'
import Input from '../../ui/Input'
import {
  EmptyBlock,
  IdentityMark,
  LoadingBlock,
  RolePill,
  StatusPill,
} from './AdminPrimitives'
import UserDetailPanel from './UserDetailPanel'
import type { AdminViewer, IssuedSecurityToken } from './types'
import { userPrimaryLabel, userSecondaryLabel } from './userLabels'

type AdminUserCompactView = 'list' | 'detail'

export default function UserManagementPanel({
  events,
  issuedToken,
  loginAttempts,
  filteredUsers,
  loading,
  onDisableUser,
  onEditUser,
  onIssueEmailVerification,
  onIssuePasswordReset,
  onQueryChange,
  onRevokeSession,
  onRevokeSessions,
  onSelectUser,
  query,
  roleMap,
  saving,
  selectedUser,
  sessions,
  userSecurityLoading,
  viewer,
}: {
  events: UserActionEvent[]
  issuedToken: IssuedSecurityToken | null
  loginAttempts: LoginAttemptResponse[]
  filteredUsers: UserAccessResponse[]
  loading: boolean
  onDisableUser: () => void
  onEditUser: (user: UserAccessResponse) => void
  onIssueEmailVerification: () => void
  onIssuePasswordReset: () => void
  onQueryChange: (value: string) => void
  onRevokeSession: (sessionId: string) => void
  onRevokeSessions: () => void
  onSelectUser: (userId: string) => void
  query: string
  roleMap: Map<string, RoleDefinition>
  saving: boolean
  selectedUser: UserAccessResponse | null
  sessions: SessionResponse[]
  userSecurityLoading: boolean
  viewer: AdminViewer
}) {
  const layout = useResponsiveLayout()
  const [compactView, setCompactView] = useState<AdminUserCompactView>('list')
  const compactTabs: AdaptivePaneTabItem<AdminUserCompactView>[] = [
    { id: 'list', label: 'User list', icon: <List size={14} /> },
    { id: 'detail', label: 'Detail', icon: <PanelRight size={14} /> },
  ]
  const handleSelectUser = (userId: string) => {
    onSelectUser(userId)
    if (layout.isCompact) {
      setCompactView('detail')
    }
  }

  return (
    <div className="space-y-3">
      {layout.isCompact ? (
        <AdaptivePaneTabs
          items={compactTabs}
          value={compactView}
          onChange={setCompactView}
          ariaLabel="Admin user management sections"
        />
      ) : null}

      <div className="grid min-h-[520px] gap-4 xl:min-h-[620px] xl:grid-cols-[minmax(420px,0.95fr)_minmax(460px,1.05fr)]">
      <section
        className={cn(
          'min-h-0 rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.15)]',
          layout.isCompact && compactView !== 'list' && 'hidden xl:block',
        )}
      >
        <div className="border-b border-border/60 p-3">
          <div className="relative">
            <Search
              size={15}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              value={query}
              onChange={(event) => onQueryChange(event.target.value)}
              placeholder="Search users, login, email, roles"
              className="pl-9"
            />
          </div>
        </div>
        <div className="max-h-[520px] overflow-y-auto p-2 xl:max-h-[640px]">
          {loading ? (
            <LoadingBlock label="Loading users" />
          ) : filteredUsers.length === 0 ? (
            <EmptyBlock label="No users found" />
          ) : (
            filteredUsers.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectUser(item.id)}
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
                      {userPrimaryLabel(item)}
                    </span>
                    {item.is_admin ? <RolePill label="admin" /> : null}
                  </span>
                  <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                    {userSecondaryLabel(item)}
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

      <section
        className={cn(
          'min-h-0 rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.15)]',
          layout.isCompact && compactView !== 'detail' && 'hidden xl:block',
        )}
      >
        {layout.isCompact ? (
          <div className="border-b border-border/60 p-3 xl:hidden">
            <Button variant="ghost" size="sm" onClick={() => setCompactView('list')}>
              <ArrowLeft size={14} />
              User list
            </Button>
          </div>
        ) : null}
        {selectedUser ? (
          <UserDetailPanel
            events={events}
            issuedToken={issuedToken}
            loginAttempts={loginAttempts}
            onDisable={onDisableUser}
            onEdit={() => onEditUser(selectedUser)}
            onIssueEmailVerification={onIssueEmailVerification}
            onIssuePasswordReset={onIssuePasswordReset}
            onRevokeSession={onRevokeSession}
            onRevokeSessions={onRevokeSessions}
            roleMap={roleMap}
            saving={saving}
            sessions={sessions}
            user={selectedUser}
            userSecurityLoading={userSecurityLoading}
            viewer={viewer}
          />
        ) : (
          <EmptyBlock label="Select a user" />
        )}
      </section>
      </div>
    </div>
  )
}

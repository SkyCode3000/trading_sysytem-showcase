import { ArrowLeft, Copy, KeyRound, List, PanelRight, Pencil, Plus, Search, ShieldCheck, Trash2 } from 'lucide-react'
import { useState } from 'react'
import type { PermissionDefinition, RoleDefinition, UserAccessResponse } from '../../../lib/apiTypes'
import { cn } from '../../../lib/cn'
import { useResponsiveLayout } from '../../../lib/responsiveLayout'
import Button from '../../ui/Button'
import AdaptivePaneTabs, { type AdaptivePaneTabItem } from '../../ui/AdaptivePaneTabs'
import Input from '../../ui/Input'
import {
  EmptyBlock,
  InfoBlock,
  LoadingBlock,
  RiskPill,
  RolePill,
  SectionTitle,
} from './AdminPrimitives'
import { formatFullDate } from './formatters'
import { userPrimaryLabel } from './userLabels'

type AdminRoleCompactView = 'list' | 'detail'

export default function RolesManagementPanel({
  canManageRoles,
  filteredRoles,
  loading,
  onCloneRole,
  onCreateRole,
  onDeleteRole,
  onEditRole,
  onQueryChange,
  onSelectRole,
  permissions,
  query,
  saving,
  selectedRole,
  users,
}: {
  canManageRoles: boolean
  filteredRoles: RoleDefinition[]
  loading: boolean
  onCloneRole: (role: RoleDefinition) => void
  onCreateRole: () => void
  onDeleteRole: () => void
  onEditRole: (role: RoleDefinition) => void
  onQueryChange: (value: string) => void
  onSelectRole: (roleName: string) => void
  permissions: PermissionDefinition[]
  query: string
  saving: boolean
  selectedRole: RoleDefinition | null
  users: UserAccessResponse[]
}) {
  const assignedUsers = selectedRole
    ? users.filter((user) => user.roles.includes(selectedRole.name)).slice(0, 12)
    : []
  const permissionMap = new Map(permissions.map((permission) => [permission.id, permission]))
  const layout = useResponsiveLayout()
  const [compactView, setCompactView] = useState<AdminRoleCompactView>('list')
  const compactTabs: AdaptivePaneTabItem<AdminRoleCompactView>[] = [
    { id: 'list', label: 'Role list', icon: <List size={14} /> },
    { id: 'detail', label: 'Detail', icon: <PanelRight size={14} /> },
  ]
  const handleSelectRole = (roleName: string) => {
    onSelectRole(roleName)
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
          ariaLabel="Admin role management sections"
        />
      ) : null}

      <div className="grid min-h-[520px] gap-4 xl:min-h-[620px] xl:grid-cols-[minmax(420px,0.9fr)_minmax(520px,1.1fr)]">
      <section
        className={cn(
          'min-h-0 rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.15)]',
          layout.isCompact && compactView !== 'list' && 'hidden xl:block',
        )}
      >
        <div className="flex flex-wrap items-center gap-2 border-b border-border/60 p-3">
          <div className="relative min-w-[220px] flex-1">
            <Search
              size={15}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              value={query}
              onChange={(event) => onQueryChange(event.target.value)}
              placeholder="Search roles, permissions"
              className="pl-9"
            />
          </div>
          <Button variant="primary" size="sm" onClick={onCreateRole} disabled={!canManageRoles}>
            <Plus size={14} />
            Role
          </Button>
        </div>
        <div className="max-h-[520px] overflow-y-auto p-2 xl:max-h-[680px]">
          {loading ? (
            <LoadingBlock label="Loading roles" />
          ) : filteredRoles.length === 0 ? (
            <EmptyBlock label="No roles found" />
          ) : (
            filteredRoles.map((role) => (
              <button
                key={role.name}
                type="button"
                onClick={() => handleSelectRole(role.name)}
                className={cn(
                  'mb-1.5 flex w-full items-start justify-between gap-3 rounded-lg border p-3 text-left transition',
                  selectedRole?.name === role.name
                    ? 'border-primary/28 bg-[hsl(var(--primary)/0.09)]'
                    : 'border-transparent hover:border-border/70 hover:bg-[hsl(var(--surface-soft)/0.35)]',
                )}
              >
                <span className="min-w-0">
                  <span className="flex flex-wrap items-center gap-2 text-sm font-semibold text-foreground">
                    {role.display_name}
                    {role.system_role ? <RolePill label="system" /> : <RolePill label="custom" />}
                  </span>
                  <span className="mt-1 block max-h-10 overflow-hidden text-xs leading-5 text-muted-foreground">
                    {role.description}
                  </span>
                  <span className="mt-2 flex flex-wrap gap-1">
                    <RolePill label={`${role.permissions.length} permissions`} />
                    <RolePill label={`${role.active_users} users`} />
                    <RolePill label={`rank ${role.rank}`} />
                  </span>
                </span>
                <ShieldCheck size={17} className="mt-0.5 shrink-0 text-muted-foreground" />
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
              Role list
            </Button>
          </div>
        ) : null}
        {selectedRole ? (
          <div className="flex h-full min-h-0 flex-col">
            <div className="border-b border-border/60 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-lg font-semibold text-foreground">
                    {selectedRole.display_name}
                    {selectedRole.system_role ? <RolePill label="read only" /> : null}
                  </div>
                  <div className="mt-1 break-all text-xs text-muted-foreground">{selectedRole.name}</div>
                  <div className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">
                    {selectedRole.description}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button variant="secondary" size="sm" onClick={() => onCloneRole(selectedRole)}>
                    <Copy size={14} />
                    Clone
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={!canManageRoles || selectedRole.system_role}
                    onClick={() => onEditRole(selectedRole)}
                  >
                    <Pencil size={14} />
                    Edit
                  </Button>
                  <Button
                    variant="danger"
                    size="sm"
                    disabled={!canManageRoles || selectedRole.system_role || selectedRole.active_users > 0 || saving}
                    onClick={onDeleteRole}
                  >
                    <Trash2 size={14} />
                    Delete
                  </Button>
                </div>
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-4">
              <div className="grid gap-3 md:grid-cols-3">
                <InfoBlock label="Permissions" value={String(selectedRole.permissions.length)} />
                <InfoBlock label="Assigned users" value={String(selectedRole.active_users)} />
                <InfoBlock label="Updated" value={formatFullDate(selectedRole.updated_at)} />
              </div>

              <div className="mt-5">
                <SectionTitle icon={KeyRound} label="Permission matrix" />
                <div className="mt-2 grid gap-2 md:grid-cols-2">
                  {selectedRole.permissions.map((permissionId) => {
                    const permission = permissionMap.get(permissionId)
                    return (
                      <div
                        key={permissionId}
                        className="rounded-lg border border-border/60 bg-[hsl(var(--surface-soft)/0.2)] p-3"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="break-all text-sm font-semibold text-foreground">
                            {permissionId}
                          </span>
                          {permission ? <RiskPill risk={permission.risk_level} /> : null}
                        </div>
                        <div className="mt-1 text-xs leading-5 text-muted-foreground">
                          {permission?.description ?? 'Custom permission'}
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>

              <div className="mt-5">
                <SectionTitle icon={ShieldCheck} label="Assigned users" />
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {assignedUsers.length === 0 ? (
                    <EmptyBlock label="No active assignments" compact />
                  ) : (
                    assignedUsers.map((user) => (
                      <span
                        key={user.id}
                        className="rounded-md border border-border/60 bg-[hsl(var(--surface-soft)/0.32)] px-2 py-1 text-xs text-muted-foreground"
                      >
                        {userPrimaryLabel(user)}
                      </span>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        ) : (
          <EmptyBlock label="Select a role" />
        )}
      </section>
      </div>
    </div>
  )
}

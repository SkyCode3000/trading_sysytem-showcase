import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  KeyRound,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  UserCog,
  Users,
  XCircle,
} from 'lucide-react'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { shallow } from 'zustand/shallow'
import { api } from '../../lib/api'
import type {
  RoleDefinition,
  UserAccessResponse,
  UserActionEvent,
  UserActionSummaryItem,
} from '../../lib/apiTypes'
import { cn } from '../../lib/cn'
import { useAuthStore } from '../../store/authStore'
import Button from '../ui/Button'
import Input from '../ui/Input'
import Modal from '../ui/Modal'
import Select from '../ui/Select'

type AdminTab = 'users' | 'audit'
type AuditScope = 'selected' | 'all'
type UserDraft = {
  email: string
  password: string
  displayName: string
  status: string
  roles: string[]
}

const emptyDraft = (): UserDraft => ({
  email: '',
  password: '',
  displayName: '',
  status: 'active',
  roles: ['viewer'],
})

const dateFormatter = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
})

const fullDateFormatter = new Intl.DateTimeFormat(undefined, {
  year: 'numeric',
  month: 'short',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
})

export default function AdminWorkspace() {
  const { user } = useAuthStore((state) => ({ user: state.user }), shallow)
  const [activeTab, setActiveTab] = useState<AdminTab>('users')
  const [users, setUsers] = useState<UserAccessResponse[]>([])
  const [roles, setRoles] = useState<RoleDefinition[]>([])
  const [events, setEvents] = useState<UserActionEvent[]>([])
  const [summary, setSummary] = useState<UserActionSummaryItem[]>([])
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null)
  const [auditScope, setAuditScope] = useState<AuditScope>('selected')
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(true)
  const [auditLoading, setAuditLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<string | null>(null)
  const [modalMode, setModalMode] = useState<'create' | 'edit' | null>(null)
  const [draft, setDraft] = useState<UserDraft>(() => emptyDraft())

  const selectedUser = useMemo(
    () => users.find((item) => item.id === selectedUserId) ?? users[0] ?? null,
    [selectedUserId, users],
  )
  const selectedAuditUserId = auditScope === 'selected' ? selectedUser?.id : undefined
  const roleMap = useMemo(() => new Map(roles.map((role) => [role.name, role])), [roles])

  const filteredUsers = useMemo(() => {
    const normalized = query.trim().toLowerCase()
    if (!normalized) return users
    return users.filter((item) =>
      [item.email, item.display_name ?? '', item.status, item.roles.join(' ')]
        .join(' ')
        .toLowerCase()
        .includes(normalized),
    )
  }, [query, users])

  const stats = useMemo(() => {
    const admins = users.filter((item) => item.is_admin).length
    const active = users.filter((item) => item.status === 'active').length
    const disabled = users.filter((item) => item.status !== 'active').length
    const failedEvents = events.filter((item) => !item.success).length
    return { active, admins, disabled, failedEvents, total: users.length }
  }, [events, users])

  const loadUsers = async () => {
    setError(null)
    const [usersResponse, rolesResponse] = await Promise.all([
      api.listUsers({ limit: 200 }),
      api.listRoles(),
    ])
    setUsers(usersResponse.users)
    setRoles(rolesResponse.roles)
    setSelectedUserId((current) => current ?? usersResponse.users[0]?.id ?? null)
  }

  const loadAudit = async () => {
    setAuditLoading(true)
    setError(null)
    try {
      const params = selectedAuditUserId ? { user_id: selectedAuditUserId } : undefined
      const [eventsResponse, summaryResponse] = await Promise.all([
        api.listUserActionEvents({ limit: 100, ...(params ?? {}) }),
        api.userActionSummary({ days: 14, ...(params ?? {}) }),
      ])
      setEvents(eventsResponse.events)
      setSummary(summaryResponse.actions)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load audit events')
    } finally {
      setAuditLoading(false)
    }
  }

  const reloadAll = async () => {
    setLoading(true)
    try {
      await loadUsers()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load users')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (!user?.isAdmin) return
    void reloadAll()
  }, [user?.isAdmin])

  useEffect(() => {
    if (!user?.isAdmin) return
    void loadAudit()
  }, [auditScope, selectedAuditUserId, user?.isAdmin])

  const openCreate = () => {
    setFeedback(null)
    setDraft(emptyDraft())
    setModalMode('create')
  }

  const openEdit = (item: UserAccessResponse) => {
    setFeedback(null)
    setDraft({
      email: item.email,
      password: '',
      displayName: item.display_name ?? '',
      status: item.status,
      roles: item.roles.length > 0 ? item.roles : ['viewer'],
    })
    setModalMode('edit')
  }

  const closeModal = () => {
    if (saving) return
    setModalMode(null)
  }

  const saveDraft = async () => {
    setSaving(true)
    setError(null)
    setFeedback(null)
    try {
      const saved =
        modalMode === 'create'
          ? await api.createUser({
              email: draft.email,
              password: draft.password,
              display_name: draft.displayName || null,
              status: draft.status,
              roles: draft.roles,
            })
          : selectedUser
            ? await api.updateUser(selectedUser.id, {
                email: draft.email,
                ...(draft.password.trim() ? { password: draft.password } : {}),
                display_name: draft.displayName || null,
                status: draft.status,
                roles: draft.roles,
              })
            : null

      if (saved) {
        setUsers((current) => upsertUser(current, saved))
        setSelectedUserId(saved.id)
        setFeedback(modalMode === 'create' ? 'User created' : 'User updated')
      }
      setModalMode(null)
      await loadAudit()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save user')
    } finally {
      setSaving(false)
    }
  }

  const disableSelectedUser = async () => {
    if (!selectedUser) return
    if (selectedUser.id === user?.id) {
      setError('You cannot disable your own account.')
      return
    }
    const ok = window.confirm(`Disable ${selectedUser.email}? The user will lose access immediately.`)
    if (!ok) return
    setSaving(true)
    setError(null)
    setFeedback(null)
    try {
      const updated = await api.deleteUser(selectedUser.id)
      setUsers((current) => upsertUser(current, updated))
      setFeedback('User disabled')
      await loadAudit()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to disable user')
    } finally {
      setSaving(false)
    }
  }

  const toggleRole = (roleName: string) => {
    setDraft((current) => {
      const exists = current.roles.includes(roleName)
      const roles = exists
        ? current.roles.filter((item) => item !== roleName)
        : [...current.roles, roleName]
      return { ...current, roles: roles.length > 0 ? roles : current.roles }
    })
  }

  if (!user?.isAdmin) {
    return (
      <main className="flex-1 overflow-y-auto px-4 pb-6">
        <div className="mx-auto mt-8 max-w-2xl rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.18)] p-6">
          <div className="flex items-center gap-3 text-lg font-semibold text-foreground">
            <ShieldCheck size={20} className="text-primary" />
            Admin access required
          </div>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            Your account does not have user administration permissions.
          </p>
        </div>
      </main>
    )
  }

  return (
    <main className="flex-1 overflow-y-auto px-4 pb-6 [scrollbar-gutter:stable] [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-border/70 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar]:w-2">
      <div className="space-y-4">
        <div className="sticky top-0 z-10 border-b border-border/50 bg-background/94 py-3 backdrop-blur">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex flex-wrap gap-1 rounded-xl border border-border/70 bg-[hsl(var(--surface-soft)/0.32)] p-1">
              <TabButton active={activeTab === 'users'} icon={Users} label="Users" onClick={() => setActiveTab('users')} />
              <TabButton active={activeTab === 'audit'} icon={Activity} label="Audit" onClick={() => setActiveTab('audit')} />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="secondary" size="sm" onClick={() => void reloadAll()} disabled={loading}>
                <RefreshCw size={14} className={loading ? 'animate-spin' : undefined} />
                Refresh
              </Button>
              <Button variant="primary" size="sm" onClick={openCreate}>
                <Plus size={14} />
                User
              </Button>
            </div>
          </div>
        </div>

        {error ? (
          <StatusBanner tone="danger" message={error} onClose={() => setError(null)} />
        ) : null}
        {feedback ? (
          <StatusBanner tone="success" message={feedback} onClose={() => setFeedback(null)} />
        ) : null}

        <div className="grid gap-3 md:grid-cols-4">
          <MetricCard label="Users" value={stats.total} icon={Users} />
          <MetricCard label="Active" value={stats.active} icon={CheckCircle2} tone="success" />
          <MetricCard label="Admins" value={stats.admins} icon={ShieldCheck} />
          <MetricCard label="Failed actions" value={stats.failedEvents} icon={AlertTriangle} tone="danger" />
        </div>

        {activeTab === 'users' ? (
          <div className="grid min-h-[620px] gap-4 xl:grid-cols-[minmax(420px,0.95fr)_minmax(460px,1.05fr)]">
            <section className="min-h-0 rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.15)]">
              <div className="border-b border-border/60 p-3">
                <div className="relative">
                  <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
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
                      onClick={() => setSelectedUserId(item.id)}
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
                <UserDetail
                  events={events}
                  onDisable={() => void disableSelectedUser()}
                  onEdit={() => openEdit(selectedUser)}
                  roleMap={roleMap}
                  saving={saving}
                  user={selectedUser}
                  viewerUserId={user.id}
                />
              ) : (
                <EmptyBlock label="Select a user" />
              )}
            </section>
          </div>
        ) : null}

        {activeTab === 'audit' ? (
          <section className="rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.15)]">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <ScopeButton active={auditScope === 'selected'} disabled={!selectedUser} label="Selected user" onClick={() => setAuditScope('selected')} />
                <ScopeButton active={auditScope === 'all'} label="All users" onClick={() => setAuditScope('all')} />
              </div>
              <Button variant="secondary" size="sm" onClick={() => void loadAudit()} disabled={auditLoading}>
                <RefreshCw size={14} className={auditLoading ? 'animate-spin' : undefined} />
                Reload audit
              </Button>
            </div>
            <div className="grid gap-4 p-4 xl:grid-cols-[420px_1fr]">
              <div className="space-y-3">
                <div className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                  14-day summary
                </div>
                {auditLoading ? (
                  <LoadingBlock label="Loading audit" />
                ) : summary.length === 0 ? (
                  <EmptyBlock label="No action summary yet" />
                ) : (
                  summary.slice(0, 10).map((item) => <SummaryRow key={`${item.category}:${item.action}`} item={item} />)
                )}
              </div>
              <div className="min-w-0">
                <div className="mb-3 text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                  Latest events
                </div>
                <div className="max-h-[680px] overflow-y-auto">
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
          </section>
        ) : null}
      </div>

      <UserModal
        draft={draft}
        mode={modalMode}
        roles={roles}
        saving={saving}
        selectedUser={selectedUser}
        onChange={setDraft}
        onClose={closeModal}
        onSave={() => void saveDraft()}
        onToggleRole={toggleRole}
      />
    </main>
  )
}

function UserDetail({
  events,
  onDisable,
  onEdit,
  roleMap,
  saving,
  user,
  viewerUserId,
}: {
  events: UserActionEvent[]
  onDisable: () => void
  onEdit: () => void
  roleMap: Map<string, RoleDefinition>
  saving: boolean
  user: UserAccessResponse
  viewerUserId: string
}) {
  const userEvents = events.filter((event) => event.user_id === user.id).slice(0, 8)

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
            <Button variant="secondary" size="sm" onClick={onEdit}>
              <UserCog size={14} />
              Edit
            </Button>
            <Button
              variant="danger"
              size="sm"
              disabled={saving || user.id === viewerUserId || user.status !== 'active'}
              onClick={onDisable}
            >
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
                <div key={role} className="rounded-lg border border-border/60 bg-[hsl(var(--surface-soft)/0.24)] p-3">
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

function UserModal({
  draft,
  mode,
  roles,
  saving,
  selectedUser,
  onChange,
  onClose,
  onSave,
  onToggleRole,
}: {
  draft: UserDraft
  mode: 'create' | 'edit' | null
  roles: RoleDefinition[]
  saving: boolean
  selectedUser: UserAccessResponse | null
  onChange: (draft: UserDraft) => void
  onClose: () => void
  onSave: () => void
  onToggleRole: (role: string) => void
}) {
  const isCreate = mode === 'create'
  return (
    <Modal
      open={mode !== null}
      onClose={onClose}
      panelClassName="w-[min(760px,calc(100vw-2rem))] max-h-[calc(100vh-3rem)] overflow-hidden rounded-lg"
      ariaLabel={isCreate ? 'Create user' : 'Edit user'}
    >
      <div className="border-b border-border/70 p-4">
        <div className="flex items-center gap-2 text-base font-semibold text-foreground">
          <UserCog size={18} className="text-primary" />
          {isCreate ? 'Create user' : `Edit ${selectedUser?.email ?? 'user'}`}
        </div>
      </div>
      <div className="max-h-[calc(100vh-12rem)] overflow-y-auto p-4">
        <div className="grid gap-3 md:grid-cols-2">
          <Field label="Email">
            <Input
              value={draft.email}
              onChange={(event) => onChange({ ...draft, email: event.target.value })}
              placeholder="user@example.com"
            />
          </Field>
          <Field label="Display name">
            <Input
              value={draft.displayName}
              onChange={(event) => onChange({ ...draft, displayName: event.target.value })}
              placeholder="Workspace user"
            />
          </Field>
          <Field label={isCreate ? 'Password' : 'New password'}>
            <Input
              value={draft.password}
              onChange={(event) => onChange({ ...draft, password: event.target.value })}
              placeholder={isCreate ? 'At least 8 characters' : 'Leave empty to keep current'}
              type="password"
            />
          </Field>
          <Field label="Status">
            <Select
              value={draft.status}
              onChange={(event) => onChange({ ...draft, status: event.target.value })}
            >
              <option value="active">Active</option>
              <option value="suspended">Suspended</option>
              <option value="disabled">Disabled</option>
            </Select>
          </Field>
        </div>

        <div className="mt-5">
          <div className="mb-2 text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
            Roles
          </div>
          <div className="grid gap-2 md:grid-cols-2">
            {roles.map((role) => {
              const active = draft.roles.includes(role.name)
              return (
                <button
                  key={role.name}
                  type="button"
                  onClick={() => onToggleRole(role.name)}
                  className={cn(
                    'min-h-[92px] rounded-lg border p-3 text-left transition',
                    active
                      ? 'border-primary/32 bg-[hsl(var(--primary)/0.1)]'
                      : 'border-border/60 bg-[hsl(var(--surface-soft)/0.18)] hover:bg-[hsl(var(--surface-soft)/0.34)]',
                  )}
                >
                  <span className="flex items-start justify-between gap-2">
                    <span className="text-sm font-semibold text-foreground">{role.display_name}</span>
                    <span
                      className={cn(
                        'mt-0.5 h-4 w-4 rounded border',
                        active
                          ? 'border-primary bg-primary shadow-[inset_0_0_0_3px_hsl(var(--background))]'
                          : 'border-border',
                      )}
                    />
                  </span>
                  <span className="mt-1 block text-xs leading-5 text-muted-foreground">
                    {role.description}
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      </div>
      <div className="flex justify-end gap-2 border-t border-border/70 p-4">
        <Button variant="ghost" onClick={onClose} disabled={saving}>
          Cancel
        </Button>
        <Button variant="primary" onClick={onSave} disabled={saving || !draft.email.trim() || (isCreate && draft.password.length < 8)}>
          {saving ? <Loader2 size={14} className="animate-spin" /> : null}
          Save
        </Button>
      </div>
    </Modal>
  )
}

function TabButton({
  active,
  icon: Icon,
  label,
  onClick,
}: {
  active: boolean
  icon: typeof Users
  label: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'inline-flex min-h-9 items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold text-muted-foreground transition',
        active
          ? 'border border-primary/24 bg-[hsl(var(--primary)/0.13)] text-[hsl(var(--primary))]'
          : 'hover:bg-[hsl(var(--surface-soft)/0.48)] hover:text-foreground',
      )}
    >
      <Icon size={14} />
      {label}
    </button>
  )
}

function MetricCard({
  icon: Icon,
  label,
  tone = 'default',
  value,
}: {
  icon: typeof Users
  label: string
  tone?: 'default' | 'success' | 'danger'
  value: number
}) {
  return (
    <div className="rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.18)] p-3">
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="text-xs uppercase tracking-[0.14em] text-muted-foreground">{label}</div>
          <div className="mt-1 text-2xl font-semibold text-foreground">{value}</div>
        </div>
        <div
          className={cn(
            'flex h-10 w-10 items-center justify-center rounded-lg border',
            tone === 'success'
              ? 'border-primary/20 bg-primary/10 text-primary'
              : tone === 'danger'
                ? 'border-[hsl(var(--tv-red)/0.28)] bg-[hsl(var(--tv-red)/0.1)] text-destructive'
                : 'border-border/70 bg-[hsl(var(--surface-soft)/0.32)] text-muted-foreground',
          )}
        >
          <Icon size={18} />
        </div>
      </div>
    </div>
  )
}

function SummaryRow({ item }: { item: UserActionSummaryItem }) {
  const failureRate = item.total > 0 ? item.failed / item.total : 0
  return (
    <div className="rounded-lg border border-border/60 bg-[hsl(var(--surface-soft)/0.2)] p-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold text-foreground">{item.action}</div>
          <div className="mt-1 text-xs text-muted-foreground">
            {item.category} / {item.risk_level} / latest {formatShortDate(item.latest_at)}
          </div>
        </div>
        <div className="text-right text-sm font-semibold text-foreground">{item.total}</div>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[hsl(var(--surface-soft)/0.6)]">
        <div
          className={cn('h-full rounded-full', failureRate > 0 ? 'bg-destructive' : 'bg-primary')}
          style={{ width: `${Math.max(4, Math.round((1 - failureRate) * 100))}%` }}
        />
      </div>
      <div className="mt-1 flex justify-between text-[11px] text-muted-foreground">
        <span>{item.succeeded} ok</span>
        <span>{item.failed} failed</span>
      </div>
    </div>
  )
}

function EventRow({ compact = false, event }: { compact?: boolean; event: UserActionEvent }) {
  const Icon = event.success ? CheckCircle2 : AlertTriangle
  return (
    <div className={cn('rounded-lg border border-border/60 bg-[hsl(var(--surface-soft)/0.2)] p-3', compact && 'p-2.5')}>
      <div className="flex items-start gap-3">
        <div
          className={cn(
            'mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border',
            event.success
              ? 'border-primary/22 bg-primary/10 text-primary'
              : 'border-[hsl(var(--tv-red)/0.28)] bg-[hsl(var(--tv-red)/0.1)] text-destructive',
          )}
        >
          <Icon size={15} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="break-all text-sm font-semibold text-foreground">{event.action}</span>
            <RiskPill risk={event.risk_level} />
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <span>{event.category}</span>
            {event.method ? <span>{event.method}</span> : null}
            {event.path ? <span className="max-w-[420px] truncate">{event.path}</span> : null}
            {event.status_code ? <span>{event.status_code}</span> : null}
            {event.duration_ms !== null && event.duration_ms !== undefined ? (
              <span>{event.duration_ms} ms</span>
            ) : null}
            <span>{formatFullDate(event.created_at)}</span>
          </div>
          {!compact && event.target_kind ? (
            <div className="mt-2 text-xs text-muted-foreground">
              Target: {event.target_kind}
              {event.target_id ? ` / ${event.target_id}` : ''}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
}

function Field({ children, label }: { children: ReactNode; label: string }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-medium text-foreground">{label}</span>
      {children}
    </label>
  )
}

function SectionTitle({ icon: Icon, label }: { icon: typeof Users; label: string }) {
  return (
    <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
      <Icon size={15} className="text-primary" />
      {label}
    </div>
  )
}

function InfoBlock({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-border/60 bg-[hsl(var(--surface-soft)/0.2)] p-3">
      <div className="text-[11px] uppercase tracking-[0.14em] text-muted-foreground">{label}</div>
      <div className="mt-1 text-sm text-foreground">{value}</div>
    </div>
  )
}

function IdentityMark({ large = false, user }: { large?: boolean; user: UserAccessResponse }) {
  const seed = user.display_name || user.email || 'U'
  return (
    <span
      className={cn(
        'flex shrink-0 items-center justify-center rounded-lg border border-primary/18 bg-primary/10 font-semibold text-primary',
        large ? 'h-14 w-14 text-lg' : 'h-10 w-10 text-sm',
      )}
    >
      {seed.charAt(0).toUpperCase()}
    </span>
  )
}

function StatusPill({ status }: { status: string }) {
  const active = status === 'active'
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium',
        active
          ? 'border-primary/22 bg-primary/10 text-primary'
          : 'border-[hsl(var(--tv-red)/0.26)] bg-[hsl(var(--tv-red)/0.08)] text-destructive',
      )}
    >
      {status}
    </span>
  )
}

function RolePill({ label }: { label: string }) {
  return (
    <span className="inline-flex items-center rounded-full border border-border/60 bg-[hsl(var(--surface-soft)/0.36)] px-2 py-0.5 text-[11px] text-muted-foreground">
      {roleLabel(label)}
    </span>
  )
}

function RiskPill({ risk }: { risk: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em]',
        risk === 'high'
          ? 'border-[hsl(var(--tv-red)/0.26)] bg-[hsl(var(--tv-red)/0.08)] text-destructive'
          : risk === 'medium'
            ? 'border-amber-400/24 bg-amber-400/10 text-amber-200'
            : 'border-border/60 bg-[hsl(var(--surface-soft)/0.36)] text-muted-foreground',
      )}
    >
      {risk}
    </span>
  )
}

function ScopeButton({
  active,
  disabled,
  label,
  onClick,
}: {
  active: boolean
  disabled?: boolean
  label: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'inline-flex min-h-8 items-center rounded-lg border px-3 text-xs font-semibold transition disabled:opacity-50',
        active
          ? 'border-primary/24 bg-primary/10 text-primary'
          : 'border-border/60 text-muted-foreground hover:bg-[hsl(var(--surface-soft)/0.4)] hover:text-foreground',
      )}
    >
      {label}
    </button>
  )
}

function StatusBanner({
  message,
  onClose,
  tone,
}: {
  message: string
  onClose: () => void
  tone: 'danger' | 'success'
}) {
  return (
    <div
      className={cn(
        'rounded-lg border px-4 py-3 text-sm',
        tone === 'danger'
          ? 'border-[hsl(var(--tv-red)/0.35)] bg-[hsl(var(--tv-red)/0.12)] text-destructive'
          : 'border-primary/20 bg-primary/10 text-primary',
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <span>{message}</span>
        <button type="button" onClick={onClose} className="text-xs underline-offset-4 hover:underline">
          Close
        </button>
      </div>
    </div>
  )
}

function LoadingBlock({ label }: { label: string }) {
  return (
    <div className="flex min-h-32 items-center justify-center gap-2 text-sm text-muted-foreground">
      <Loader2 size={16} className="animate-spin" />
      {label}
    </div>
  )
}

function EmptyBlock({ compact = false, label }: { compact?: boolean; label: string }) {
  return (
    <div className={cn('flex items-center justify-center rounded-lg border border-dashed border-border/60 text-sm text-muted-foreground', compact ? 'min-h-16 p-3' : 'min-h-32 p-4')}>
      {label}
    </div>
  )
}

function upsertUser(users: UserAccessResponse[], next: UserAccessResponse) {
  const exists = users.some((item) => item.id === next.id)
  if (!exists) return [next, ...users]
  return users.map((item) => (item.id === next.id ? next : item))
}

function roleLabel(role: string) {
  return role.replace(/_/g, ' ')
}

function formatShortDate(value: string) {
  return dateFormatter.format(new Date(value))
}

function formatFullDate(value: string) {
  return fullDateFormatter.format(new Date(value))
}

import {
  Activity,
  AlertTriangle,
  Bot,
  CheckCircle2,
  Database,
  KeyRound,
  MailPlus,
  Plus,
  RefreshCw,
  ScrollText,
  Server,
  Settings,
  ShieldCheck,
  Terminal as TerminalIcon,
  Users,
} from 'lucide-react'
import { Suspense, lazy, useMemo } from 'react'
import { shallow } from 'zustand/shallow'
import Button from '../ui/Button'
import AdminAccessDenied from './adminWorkspace/AdminAccessDenied'
import {
  MetricCard,
  LoadingBlock,
  StatusBanner,
  TabButton,
} from './adminWorkspace/AdminPrimitives'
import AuditAnalyticsPanel from './adminWorkspace/AuditAnalyticsPanel'
import AdminIntegrationsPanel from './adminWorkspace/AdminIntegrationsPanel'
import DatabaseManagerPanel from './adminWorkspace/DatabaseManagerPanel'
import GlobalSettingsPanel from './adminWorkspace/GlobalSettingsPanel'
import InviteEditorModal from './adminWorkspace/InviteEditorModal'
import InvitesManagementPanel from './adminWorkspace/InvitesManagementPanel'
import ResourcesPanel from './adminWorkspace/ResourcesPanel'
import RoleEditorModal from './adminWorkspace/RoleEditorModal'
import RolesManagementPanel from './adminWorkspace/RolesManagementPanel'
import ServerLogsPanel from './adminWorkspace/ServerLogsPanel'
import UserEditorModal from './adminWorkspace/UserEditorModal'
import UserManagementPanel from './adminWorkspace/UserManagementPanel'
import {
  canManageGlobalSettings,
  canManageAiSettings,
  canManageTelegramSettings,
  canManageRoles,
  canManageUsers,
  canOpenAdminWorkspace,
  canReadAudit,
  canReadGlobalSettings,
  canReadIntegrations,
  type AdminViewer,
} from './adminWorkspace/types'
import { useAdminWorkspaceController } from './adminWorkspace/useAdminWorkspaceController'
import { useAuthStore } from '../../store/authStore'

const TerminalPanel = lazy(() => import('./adminWorkspace/TerminalPanel'))

export default function AdminWorkspace() {
  const { user } = useAuthStore((state) => ({ user: state.user }), shallow)
  const viewer = useMemo<AdminViewer | null>(
    () =>
      user
        ? {
            id: user.id,
            isAdmin: user.isAdmin,
            permissions: user.permissions,
          }
        : null,
    [user],
  )
  const controller = useAdminWorkspaceController(canOpenAdminWorkspace(viewer) ? viewer : null)

  if (!canOpenAdminWorkspace(viewer) || !viewer) {
    return <AdminAccessDenied />
  }

  const userManagementEnabled = canManageUsers(viewer)
  const roleManagementEnabled = canManageRoles(viewer)
  const auditEnabled = canReadAudit(viewer)
  const integrationsEnabled = canReadIntegrations(viewer)
  const aiManageEnabled = canManageAiSettings(viewer)
  const telegramManageEnabled = canManageTelegramSettings(viewer)
  const settingsEnabled = canReadGlobalSettings(viewer)
  const settingsManageEnabled = canManageGlobalSettings(viewer)

  return (
    <main className="flex-1 overflow-y-auto px-3 pb-6 sm:px-4 [scrollbar-gutter:stable] [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-border/70 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar]:w-2">
      <div className="space-y-4">
        <div className="sticky top-0 z-10 border-b border-border/50 bg-background/94 py-3 backdrop-blur">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="max-w-full overflow-x-auto">
              <div className="inline-flex min-w-max flex-nowrap gap-1 rounded-xl border border-border/70 bg-[hsl(var(--surface-soft)/0.32)] p-1">
                <TabButton
                  active={controller.activeTab === 'users'}
                  icon={Users}
                  label="Users"
                  onClick={() => controller.setActiveTab('users')}
                />
                <TabButton
                  active={controller.activeTab === 'roles'}
                  icon={KeyRound}
                  label="Roles"
                  onClick={() => controller.setActiveTab('roles')}
                />
                <TabButton
                  active={controller.activeTab === 'invites'}
                  icon={MailPlus}
                  label="Invites"
                  onClick={() => controller.setActiveTab('invites')}
                />
                <TabButton
                  active={controller.activeTab === 'audit'}
                  icon={Activity}
                  label="Audit"
                  onClick={() => controller.setActiveTab('audit')}
                />
                <TabButton
                  active={controller.activeTab === 'integrations'}
                  icon={Bot}
                  label="Integrations"
                  onClick={() => controller.setActiveTab('integrations')}
                />
                <TabButton
                  active={controller.activeTab === 'settings'}
                  icon={Settings}
                  label="Settings"
                  onClick={() => controller.setActiveTab('settings')}
                />
                <TabButton
                  active={controller.activeTab === 'resources'}
                  icon={Server}
                  label="Resources"
                  onClick={() => controller.setActiveTab('resources')}
                />
                <TabButton
                  active={controller.activeTab === 'logs'}
                  icon={ScrollText}
                  label="Logs"
                  onClick={() => controller.setActiveTab('logs')}
                />
                <TabButton
                  active={controller.activeTab === 'database'}
                  icon={Database}
                  label="Database"
                  onClick={() => controller.setActiveTab('database')}
                />
                <TabButton
                  active={controller.activeTab === 'terminal'}
                  icon={TerminalIcon}
                  label="Terminal"
                  onClick={() => controller.setActiveTab('terminal')}
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void controller.reloadAll()}
                disabled={controller.loading}
              >
                <RefreshCw size={14} className={controller.loading ? 'animate-spin' : undefined} />
                Refresh
              </Button>
              {controller.activeTab === 'roles' ? (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={controller.openCreateRole}
                  disabled={!roleManagementEnabled}
                >
                  <Plus size={14} />
                  Role
                </Button>
              ) : controller.activeTab === 'invites' ? (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={controller.openCreateInvite}
                  disabled={!userManagementEnabled}
                >
                  <MailPlus size={14} />
                  Invite
                </Button>
              ) : controller.activeTab === 'users' ? (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={controller.openCreateUser}
                  disabled={!userManagementEnabled}
                >
                  <Plus size={14} />
                  User
                </Button>
              ) : null}
            </div>
          </div>
        </div>

        {controller.error ? (
          <StatusBanner tone="danger" message={controller.error} onClose={() => controller.setError(null)} />
        ) : null}
        {controller.feedback ? (
          <StatusBanner
            tone="success"
            message={controller.feedback}
            onClose={() => controller.setFeedback(null)}
          />
        ) : null}

        <div className="grid gap-3 md:grid-cols-4">
          <MetricCard label="Users" value={controller.stats.total} icon={Users} />
          <MetricCard label="Active" value={controller.stats.active} icon={CheckCircle2} tone="success" />
          <MetricCard label="Roles" value={controller.stats.roles} icon={ShieldCheck} />
          <MetricCard
            label="Failed actions"
            value={controller.stats.failedEvents}
            icon={AlertTriangle}
            tone={controller.stats.failedEvents > 0 ? 'danger' : 'default'}
          />
        </div>

        {controller.activeTab === 'users' ? (
          <UserManagementPanel
            events={controller.events}
            filteredUsers={controller.filteredUsers}
            issuedToken={controller.issuedToken}
            loginAttempts={controller.loginAttempts}
            loading={controller.loading}
            onDisableUser={() => void controller.disableSelectedUser()}
            onEditUser={controller.openEditUser}
            onIssueEmailVerification={() => void controller.issueEmailVerification()}
            onIssuePasswordReset={() => void controller.issuePasswordReset()}
            onQueryChange={controller.setUserQuery}
            onRevokeSession={(sessionId) => void controller.revokeUserSession(sessionId)}
            onRevokeSessions={() => void controller.revokeUserSessions()}
            onSelectUser={controller.setSelectedUserId}
            query={controller.userQuery}
            roleMap={controller.roleMap}
            saving={controller.saving}
            selectedUser={controller.selectedUser}
            sessions={controller.sessions}
            userSecurityLoading={controller.userSecurityLoading}
            viewer={viewer}
          />
        ) : null}

        {controller.activeTab === 'roles' ? (
          <RolesManagementPanel
            canManageRoles={roleManagementEnabled}
            filteredRoles={controller.filteredRoles}
            loading={controller.loading}
            onCloneRole={controller.openCloneRole}
            onCreateRole={controller.openCreateRole}
            onDeleteRole={() => void controller.deleteSelectedRole()}
            onEditRole={controller.openEditRole}
            onQueryChange={controller.setRoleQuery}
            onSelectRole={controller.setSelectedRoleName}
            permissions={controller.permissions}
            query={controller.roleQuery}
            saving={controller.saving}
            selectedRole={controller.selectedRole}
            users={controller.users}
          />
        ) : null}

        {controller.activeTab === 'invites' ? (
          <InvitesManagementPanel
            canManageUsers={userManagementEnabled}
            issuedToken={controller.issuedToken}
            invites={controller.invites}
            loading={controller.invitesLoading}
            saving={controller.saving}
            onCreateInvite={controller.openCreateInvite}
            onReload={() => void controller.loadInvites()}
            onRevokeInvite={(invite) => void controller.revokeInvite(invite)}
          />
        ) : null}

        {controller.activeTab === 'audit' ? (
          auditEnabled ? (
            <AuditAnalyticsPanel
              auditAction={controller.auditAction}
              auditCategory={controller.auditCategory}
              analytics={controller.analytics}
              auditDays={controller.auditDays}
              auditLoading={controller.auditLoading}
              auditRisk={controller.auditRisk}
              auditScope={controller.auditScope}
              auditSuccess={controller.auditSuccess}
              events={controller.events}
              onAuditActionChange={controller.setAuditAction}
              onAuditCategoryChange={controller.setAuditCategory}
              onAuditDaysChange={controller.setAuditDays}
              onAuditRiskChange={controller.setAuditRisk}
              onAuditScopeChange={controller.setAuditScope}
              onAuditSuccessChange={controller.setAuditSuccess}
              onExportCsv={controller.downloadAuditCsv}
              onReloadAudit={() => void controller.loadAudit()}
              selectedUser={controller.selectedUser}
              summary={controller.summary}
            />
          ) : (
            <section className="rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.15)] p-6">
              <div className="flex items-center gap-3 text-lg font-semibold text-foreground">
                <ShieldCheck size={20} className="text-primary" />
                Audit permission required
              </div>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                Your account can open the admin workspace, but cannot read security audit events.
              </p>
            </section>
          )
        ) : null}

        {controller.activeTab === 'settings' ? (
          settingsEnabled ? (
            <GlobalSettingsPanel canManage={settingsManageEnabled} />
          ) : (
            <section className="rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.15)] p-6">
              <div className="flex items-center gap-3 text-lg font-semibold text-foreground">
                <ShieldCheck size={20} className="text-primary" />
                System permission required
              </div>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                Your account can open the admin workspace, but cannot read global settings.
              </p>
            </section>
          )
        ) : null}

        {controller.activeTab === 'integrations' ? (
          integrationsEnabled ? (
            <AdminIntegrationsPanel
              canManageAi={aiManageEnabled}
              canManageTelegram={telegramManageEnabled}
            />
          ) : (
            <section className="rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.15)] p-6">
              <div className="flex items-center gap-3 text-lg font-semibold text-foreground">
                <ShieldCheck size={20} className="text-primary" />
                Integration permission required
              </div>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                Your account can open the admin workspace, but cannot manage AI or Telegram integrations.
              </p>
            </section>
          )
        ) : null}

        {controller.activeTab === 'resources' ? (
          settingsEnabled ? (
            <ResourcesPanel />
          ) : (
            <section className="rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.15)] p-6">
              <div className="flex items-center gap-3 text-lg font-semibold text-foreground">
                <ShieldCheck size={20} className="text-primary" />
                System permission required
              </div>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                Your account can open the admin workspace, but cannot read project resources.
              </p>
            </section>
          )
        ) : null}

        {controller.activeTab === 'logs' ? (
          settingsEnabled ? (
            <ServerLogsPanel />
          ) : (
            <section className="rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.15)] p-6">
              <div className="flex items-center gap-3 text-lg font-semibold text-foreground">
                <ShieldCheck size={20} className="text-primary" />
                System permission required
              </div>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                Your account can open the admin workspace, but cannot read server logs.
              </p>
            </section>
          )
        ) : null}

        {controller.activeTab === 'database' ? (
          settingsEnabled ? (
            <DatabaseManagerPanel canManage={settingsManageEnabled} />
          ) : (
            <section className="rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.15)] p-6">
              <div className="flex items-center gap-3 text-lg font-semibold text-foreground">
                <ShieldCheck size={20} className="text-primary" />
                System permission required
              </div>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                Your account can open the admin workspace, but cannot read database tables.
              </p>
            </section>
          )
        ) : null}

        {controller.activeTab === 'terminal' ? (
          settingsManageEnabled ? (
            <Suspense fallback={<LoadingBlock label="Loading terminal" />}>
              <TerminalPanel />
            </Suspense>
          ) : (
            <section className="rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.15)] p-6">
              <div className="flex items-center gap-3 text-lg font-semibold text-foreground">
                <ShieldCheck size={20} className="text-primary" />
                System maintain permission required
              </div>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                Your account can open the admin workspace, but cannot open server terminal sessions.
              </p>
            </section>
          )
        ) : null}
      </div>

      <UserEditorModal
        canManageRoles={roleManagementEnabled}
        draft={controller.userDraft}
        mode={controller.userModalMode}
        roles={controller.roles}
        saving={controller.saving}
        selectedUser={controller.selectedUser}
        onChange={controller.setUserDraft}
        onClose={controller.closeUserModal}
        onSave={() => void controller.saveUserDraft()}
        onToggleRole={controller.toggleUserRole}
      />
      <InviteEditorModal
        canManageRoles={roleManagementEnabled}
        draft={controller.inviteDraft}
        open={controller.inviteModalOpen}
        roles={controller.roles}
        saving={controller.saving}
        onChange={controller.setInviteDraft}
        onClose={controller.closeInviteModal}
        onSave={() => void controller.saveInviteDraft()}
        onToggleRole={controller.toggleInviteRole}
      />
      <RoleEditorModal
        draft={controller.roleDraft}
        mode={controller.roleModalMode}
        permissions={controller.permissions}
        saving={controller.saving}
        selectedRole={controller.selectedRole}
        onChange={controller.setRoleDraft}
        onClose={controller.closeRoleModal}
        onSave={() => void controller.saveRoleDraft()}
        onTogglePermission={controller.toggleRolePermission}
      />
    </main>
  )
}

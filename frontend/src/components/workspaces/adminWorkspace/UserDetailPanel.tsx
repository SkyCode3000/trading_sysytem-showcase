import {
  Activity,
  CheckCircle2,
  Copy,
  History,
  KeyRound,
  Link2,
  LogOut,
  MailCheck,
  Monitor,
  RotateCcw,
  ShieldCheck,
  UserCog,
  XCircle,
} from 'lucide-react'
import type {
  LoginAttemptResponse,
  RoleDefinition,
  SessionResponse,
  UserAccessResponse,
  UserActionEvent,
} from '../../../lib/apiTypes'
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
import { canManageUsers, canReadAudit, type AdminViewer, type IssuedSecurityToken } from './types'
import { userPrimaryLabel, userSecondaryLabel } from './userLabels'

export default function UserDetailPanel({
  events,
  issuedToken,
  loginAttempts,
  onDisable,
  onEdit,
  onIssueEmailVerification,
  onIssuePasswordReset,
  onRevokeSession,
  onRevokeSessions,
  roleMap,
  saving,
  sessions,
  user,
  userSecurityLoading,
  viewer,
}: {
  events: UserActionEvent[]
  issuedToken: IssuedSecurityToken | null
  loginAttempts: LoginAttemptResponse[]
  onDisable: () => void
  onEdit: () => void
  onIssueEmailVerification: () => void
  onIssuePasswordReset: () => void
  onRevokeSession: (sessionId: string) => void
  onRevokeSessions: () => void
  roleMap: Map<string, RoleDefinition>
  saving: boolean
  sessions: SessionResponse[]
  user: UserAccessResponse
  userSecurityLoading: boolean
  viewer: AdminViewer
}) {
  const userEvents = events.filter((event) => event.user_id === user.id).slice(0, 8)
  const canManage = canManageUsers(viewer)
  const canAudit = canReadAudit(viewer)
  const canDisable = canManage && user.id !== viewer.id && user.status === 'active'
  const activeSessions = sessions.filter((session) => !session.revoked_at)
  const userIssuedToken = issuedToken?.kind === 'invite' ? null : issuedToken
  const hasEmail = Boolean(user.email)

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="border-b border-border/60 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <IdentityMark user={user} large />
            <div className="min-w-0">
              <div className="truncate text-lg font-semibold text-foreground">
                {userPrimaryLabel(user)}
              </div>
              <div className="mt-1 truncate text-sm text-muted-foreground">{userSecondaryLabel(user)}</div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <StatusPill status={user.status} />
                {user.is_admin ? <RolePill label="admin access" /> : null}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" onClick={onEdit} disabled={!canManage}>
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
          <InfoBlock label="Last login" value={formatFullDate(user.last_login_at)} />
          <InfoBlock label="Login" value={user.login_name || '-'} />
          <InfoBlock label="Email" value={user.email || '-'} />
          <InfoBlock label="Email verified" value={hasEmail ? formatFullDate(user.email_verified_at) : '-'} />
        </div>

        <div className="mt-5">
          <SectionTitle icon={ShieldCheck} label="Security actions" />
          <div className="mt-2 grid gap-2 sm:grid-cols-3">
            <Button variant="secondary" onClick={onIssuePasswordReset} disabled={!canManage || saving}>
              <RotateCcw size={14} />
              Reset link
            </Button>
            <Button variant="secondary" onClick={onIssueEmailVerification} disabled={!canManage || saving || !hasEmail}>
              <MailCheck size={14} />
              Verify link
            </Button>
            <Button
              variant="danger"
              onClick={onRevokeSessions}
              disabled={!canManage || saving || activeSessions.length === 0}
            >
              <LogOut size={14} />
              Log out all
            </Button>
          </div>
        </div>

        {userIssuedToken ? (
          <div className="mt-5 rounded-lg border border-primary/24 bg-primary/10 p-3">
            <div className="flex items-center justify-between gap-3">
              <SectionTitle icon={Link2} label="Issued security URL" />
              <Button
                variant="secondary"
                size="xs"
                onClick={() => void navigator.clipboard.writeText(userIssuedToken.url)}
              >
                <Copy size={12} />
                Copy URL
              </Button>
            </div>
            <div className="mt-2 break-all rounded-lg border border-border/60 bg-background/50 p-2 text-xs text-foreground">
              {userIssuedToken.url}
            </div>
            <div className="mt-2 break-all text-xs text-muted-foreground">
              Token: {userIssuedToken.token} / expires {formatFullDate(userIssuedToken.expiresAt)}
            </div>
          </div>
        ) : null}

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
          <SectionTitle icon={Monitor} label="Sessions" />
          <div className="mt-2 space-y-2">
            {!canManage ? (
              <EmptyBlock label="User management permission required for sessions" compact />
            ) : userSecurityLoading ? (
              <EmptyBlock label="Loading sessions" compact />
            ) : sessions.length === 0 ? (
              <EmptyBlock label="No sessions recorded" compact />
            ) : (
              sessions.slice(0, 10).map((session) => (
                <div
                  key={session.id}
                  className="rounded-lg border border-border/60 bg-[hsl(var(--surface-soft)/0.16)] p-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        {session.revoked_at ? (
                          <XCircle size={14} className="text-destructive" />
                        ) : (
                          <CheckCircle2 size={14} className="text-primary" />
                        )}
                        <span className="text-sm font-semibold text-foreground">
                          {session.revoked_at ? 'Revoked session' : 'Active session'}
                        </span>
                      </div>
                      <div className="mt-1 max-w-[520px] truncate text-xs text-muted-foreground">
                        {session.user_agent || 'Unknown client'}
                      </div>
                      <div className="mt-1 text-xs text-muted-foreground">
                        Last used {formatFullDate(session.last_used_at)} / expires{' '}
                        {formatFullDate(session.expires_at)}
                      </div>
                    </div>
                    <Button
                      variant="danger"
                      size="xs"
                      disabled={saving || Boolean(session.revoked_at)}
                      onClick={() => onRevokeSession(session.id)}
                    >
                      Revoke
                    </Button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="mt-5">
          <SectionTitle icon={History} label="Login history" />
          <div className="mt-2 space-y-2">
            {!canAudit ? (
              <EmptyBlock label="Audit permission required for login history" compact />
            ) : userSecurityLoading ? (
              <EmptyBlock label="Loading login history" compact />
            ) : loginAttempts.length === 0 ? (
              <EmptyBlock label="No login attempts recorded" compact />
            ) : (
              loginAttempts.slice(0, 10).map((attempt) => (
                <div
                  key={attempt.id}
                  className="rounded-lg border border-border/60 bg-[hsl(var(--surface-soft)/0.16)] p-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        {attempt.success ? (
                          <CheckCircle2 size={14} className="text-primary" />
                        ) : (
                          <XCircle size={14} className="text-destructive" />
                        )}
                        <span className="text-sm font-semibold text-foreground">
                          {attempt.success ? 'Successful login' : 'Failed login'}
                        </span>
                      </div>
                      <div className="mt-1 max-w-[520px] truncate text-xs text-muted-foreground">
                        {attempt.user_agent || 'Unknown client'}
                      </div>
                    </div>
                    <div className="shrink-0 text-xs text-muted-foreground">
                      {formatFullDate(attempt.created_at)}
                    </div>
                  </div>
                  {attempt.reason ? (
                    <div className="mt-2 text-xs text-muted-foreground">Reason: {attempt.reason}</div>
                  ) : null}
                </div>
              ))
            )}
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

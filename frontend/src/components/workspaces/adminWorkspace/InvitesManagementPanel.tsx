import { Copy, Link2, MailPlus, RefreshCw, XCircle } from 'lucide-react'
import type { InviteResponse } from '../../../lib/apiTypes'
import Button from '../../ui/Button'
import {
  EmptyBlock,
  LoadingBlock,
  RolePill,
  SectionTitle,
  StatusPill,
} from './AdminPrimitives'
import { formatFullDate } from './formatters'
import type { IssuedSecurityToken } from './types'

export default function InvitesManagementPanel({
  canManageUsers,
  issuedToken,
  invites,
  loading,
  saving,
  onCreateInvite,
  onReload,
  onRevokeInvite,
}: {
  canManageUsers: boolean
  issuedToken: IssuedSecurityToken | null
  invites: InviteResponse[]
  loading: boolean
  saving: boolean
  onCreateInvite: () => void
  onReload: () => void
  onRevokeInvite: (invite: InviteResponse) => void
}) {
  return (
    <section className="rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.15)]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 p-4">
        <SectionTitle icon={MailPlus} label="Invites" />
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={onReload} disabled={loading}>
            <RefreshCw size={14} className={loading ? 'animate-spin' : undefined} />
            Reload
          </Button>
          <Button variant="primary" size="sm" onClick={onCreateInvite} disabled={!canManageUsers}>
            <MailPlus size={14} />
            Invite user
          </Button>
        </div>
      </div>

      <div className="p-4">
        {issuedToken?.kind === 'invite' ? (
          <div className="mb-4 rounded-lg border border-primary/24 bg-primary/10 p-3">
            <div className="flex items-center justify-between gap-3">
              <SectionTitle icon={Link2} label="New invite URL" />
              <Button
                variant="secondary"
                size="xs"
                onClick={() => void navigator.clipboard.writeText(issuedToken.url)}
              >
                <Copy size={12} />
                Copy URL
              </Button>
            </div>
            <div className="mt-2 break-all rounded-lg border border-border/60 bg-background/50 p-2 text-xs text-foreground">
              {issuedToken.url}
            </div>
            <div className="mt-2 break-all text-xs text-muted-foreground">
              Token: {issuedToken.token} / expires {formatFullDate(issuedToken.expiresAt)}
            </div>
          </div>
        ) : null}

        {loading ? (
          <LoadingBlock label="Loading invites" />
        ) : invites.length === 0 ? (
          <EmptyBlock label="No invites yet" />
        ) : (
          <div className="grid gap-3 xl:grid-cols-2">
            {invites.map((invite) => {
              const closed = Boolean(invite.accepted_at || invite.revoked_at)
              return (
                <article
                  key={invite.id}
                  className="rounded-lg border border-border/60 bg-[hsl(var(--surface-soft)/0.18)] p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-foreground">{invite.email}</div>
                      {invite.display_name ? (
                        <div className="mt-1 truncate text-xs text-muted-foreground">
                          {invite.display_name}
                        </div>
                      ) : null}
                    </div>
                    <StatusPill status={invite.status} />
                  </div>

                  <div className="mt-3 grid gap-2 text-xs text-muted-foreground md:grid-cols-2">
                    <div>Created: {formatFullDate(invite.created_at)}</div>
                    <div>Expires: {formatFullDate(invite.expires_at)}</div>
                    {invite.accepted_at ? <div>Accepted: {formatFullDate(invite.accepted_at)}</div> : null}
                    {invite.revoked_at ? <div>Revoked: {formatFullDate(invite.revoked_at)}</div> : null}
                  </div>

                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {invite.roles.map((role) => (
                      <RolePill key={role} label={role} />
                    ))}
                  </div>

                  <div className="mt-4 flex justify-end">
                    <Button
                      variant="danger"
                      size="sm"
                      disabled={!canManageUsers || saving || closed}
                      onClick={() => onRevokeInvite(invite)}
                    >
                      <XCircle size={14} />
                      Revoke
                    </Button>
                  </div>
                </article>
              )
            })}
          </div>
        )}
      </div>
    </section>
  )
}

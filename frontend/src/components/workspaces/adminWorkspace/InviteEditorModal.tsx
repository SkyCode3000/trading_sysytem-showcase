import { Loader2, MailPlus } from 'lucide-react'
import type { RoleDefinition } from '../../../lib/apiTypes'
import { cn } from '../../../lib/cn'
import Button from '../../ui/Button'
import Input from '../../ui/Input'
import Modal from '../../ui/Modal'
import { Field } from './AdminPrimitives'
import type { InviteDraft } from './types'

export default function InviteEditorModal({
  canManageRoles,
  draft,
  open,
  roles,
  saving,
  onChange,
  onClose,
  onSave,
  onToggleRole,
}: {
  canManageRoles: boolean
  draft: InviteDraft
  open: boolean
  roles: RoleDefinition[]
  saving: boolean
  onChange: (draft: InviteDraft) => void
  onClose: () => void
  onSave: () => void
  onToggleRole: (role: string) => void
}) {
  const canSave = draft.email.trim().length > 3 && Number.parseInt(draft.expiresInDays, 10) > 0

  return (
    <Modal
      open={open}
      onClose={onClose}
      panelClassName="w-[min(820px,calc(100vw-2rem))] max-h-[calc(100dvh-3rem)] overflow-hidden rounded-lg"
      ariaLabel="Create invite"
    >
      <div className="border-b border-border/70 p-4">
        <div className="flex items-center gap-2 text-base font-semibold text-foreground">
          <MailPlus size={18} className="text-primary" />
          Create invite
        </div>
      </div>

      <div className="max-h-[calc(100dvh-12rem)] overflow-y-auto p-4">
        <div className="grid gap-3 md:grid-cols-[1fr_1fr_160px]">
          <Field label="Email">
            <Input
              value={draft.email}
              onChange={(event) => onChange({ ...draft, email: event.target.value })}
              placeholder="new.user@example.com"
              type="email"
            />
          </Field>
          <Field label="Display name">
            <Input
              value={draft.displayName}
              onChange={(event) => onChange({ ...draft, displayName: event.target.value })}
              placeholder="Workspace user"
            />
          </Field>
          <Field label="Expires in days">
            <Input
              value={draft.expiresInDays}
              onChange={(event) => onChange({ ...draft, expiresInDays: event.target.value })}
              min={1}
              max={90}
              type="number"
            />
          </Field>
        </div>

        <div className="mt-5">
          <div className="mb-2 text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
            Initial roles
          </div>
          <div className="grid gap-2 md:grid-cols-2">
            {roles.map((role) => {
              const active = draft.roles.includes(role.name)
              return (
                <button
                  key={role.name}
                  type="button"
                  disabled={!canManageRoles}
                  onClick={() => onToggleRole(role.name)}
                  className={cn(
                    'min-h-[88px] rounded-lg border p-3 text-left transition disabled:cursor-not-allowed disabled:opacity-60',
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
        <Button variant="primary" onClick={onSave} disabled={saving || !canSave}>
          {saving ? <Loader2 size={14} className="animate-spin" /> : null}
          Create invite
        </Button>
      </div>
    </Modal>
  )
}

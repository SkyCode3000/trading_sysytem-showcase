import { Loader2, UserCog } from 'lucide-react'
import type { RoleDefinition, UserAccessResponse } from '../../../lib/apiTypes'
import { cn } from '../../../lib/cn'
import Button from '../../ui/Button'
import Input from '../../ui/Input'
import Modal from '../../ui/Modal'
import Select from '../../ui/Select'
import { Field } from './AdminPrimitives'
import type { UserDraft } from './types'
import { userPrimaryLabel } from './userLabels'

export default function UserEditorModal({
  draft,
  mode,
  roles,
  saving,
  selectedUser,
  canManageRoles,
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
  canManageRoles: boolean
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
      panelClassName="w-[min(820px,calc(100vw-2rem))] max-h-[calc(100dvh-3rem)] overflow-hidden rounded-lg"
      ariaLabel={isCreate ? 'Create user' : 'Edit user'}
    >
      <div className="border-b border-border/70 p-4">
        <div className="flex items-center gap-2 text-base font-semibold text-foreground">
          <UserCog size={18} className="text-primary" />
          {isCreate ? 'Create user' : `Edit ${selectedUser ? userPrimaryLabel(selectedUser) : 'user'}`}
        </div>
      </div>
      <div className="max-h-[calc(100dvh-12rem)] overflow-y-auto p-4">
        <div className="grid gap-3 md:grid-cols-2">
          <Field label="Login">
            <Input
              value={draft.loginName}
              onChange={(event) => onChange({ ...draft, loginName: event.target.value })}
              placeholder="trader_ops"
            />
          </Field>
          <Field label="Email (optional)">
            <Input
              value={draft.email}
              onChange={(event) => onChange({ ...draft, email: event.target.value })}
              placeholder="user@example.com"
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
                  disabled={!canManageRoles}
                  onClick={() => onToggleRole(role.name)}
                  className={cn(
                    'min-h-[96px] rounded-lg border p-3 text-left transition disabled:cursor-not-allowed disabled:opacity-60',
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
        <Button
          variant="primary"
          onClick={onSave}
          disabled={saving || !draft.loginName.trim() || (isCreate && draft.password.length < 8)}
        >
          {saving ? <Loader2 size={14} className="animate-spin" /> : null}
          Save
        </Button>
      </div>
    </Modal>
  )
}

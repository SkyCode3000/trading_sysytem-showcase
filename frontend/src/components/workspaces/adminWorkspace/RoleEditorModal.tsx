import { CheckSquare, Eraser, KeyRound, Loader2, Sparkles } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { PermissionDefinition, RoleDefinition } from '../../../lib/apiTypes'
import { cn } from '../../../lib/cn'
import Button from '../../ui/Button'
import Input from '../../ui/Input'
import Modal from '../../ui/Modal'
import { Field, RiskPill } from './AdminPrimitives'
import type { RoleDraft } from './types'

const rolePermissionPresets = [
  {
    id: 'read',
    label: 'Read only',
    match: (permission: PermissionDefinition) =>
      permission.risk_level === 'read_only' || permission.id.endsWith('.read'),
  },
  {
    id: 'research',
    label: 'Research',
    match: (permission: PermissionDefinition) =>
      permission.risk_level !== 'high' &&
      ['strategy', 'optimizer', 'market', 'ai', 'profile'].some((part) =>
        permission.category.toLowerCase().includes(part),
      ),
  },
  {
    id: 'operator',
    label: 'Operator',
    match: (permission: PermissionDefinition) => permission.risk_level !== 'high',
  },
]

export default function RoleEditorModal({
  draft,
  mode,
  permissions,
  saving,
  selectedRole,
  onChange,
  onClose,
  onSave,
  onTogglePermission,
}: {
  draft: RoleDraft
  mode: 'create' | 'edit' | null
  permissions: PermissionDefinition[]
  saving: boolean
  selectedRole: RoleDefinition | null
  onChange: (draft: RoleDraft) => void
  onClose: () => void
  onSave: () => void
  onTogglePermission: (permission: string) => void
}) {
  const [query, setQuery] = useState('')
  const isCreate = mode === 'create'
  const selectedPermissionSet = useMemo(() => new Set(draft.permissions), [draft.permissions])
  const setPermissions = (permissionIds: string[]) => {
    onChange({ ...draft, permissions: Array.from(new Set(permissionIds)).sort() })
  }
  const applyPreset = (match: (permission: PermissionDefinition) => boolean) => {
    setPermissions(permissions.filter(match).map((permission) => permission.id))
  }
  const selectCategory = (items: PermissionDefinition[]) => {
    setPermissions([...draft.permissions, ...items.map((permission) => permission.id)])
  }
  const clearCategory = (items: PermissionDefinition[]) => {
    const categoryIds = new Set(items.map((permission) => permission.id))
    setPermissions(draft.permissions.filter((permissionId) => !categoryIds.has(permissionId)))
  }
  const groupedPermissions = useMemo(() => {
    const normalized = query.trim().toLowerCase()
    const groups = new Map<string, PermissionDefinition[]>()
    permissions
      .filter((permission) => {
        if (!normalized) return true
        return [permission.id, permission.category, permission.description, permission.risk_level]
          .join(' ')
          .toLowerCase()
          .includes(normalized)
      })
      .forEach((permission) => {
        const group = groups.get(permission.category) ?? []
        group.push(permission)
        groups.set(permission.category, group)
      })
    return Array.from(groups.entries()).sort(([left], [right]) => left.localeCompare(right))
  }, [permissions, query])

  return (
    <Modal
      open={mode !== null}
      onClose={onClose}
      panelClassName="w-[min(920px,calc(100vw-2rem))] max-h-[calc(100dvh-3rem)] overflow-hidden rounded-lg"
      ariaLabel={isCreate ? 'Create role' : 'Edit role'}
    >
      <div className="border-b border-border/70 p-4">
        <div className="flex items-center gap-2 text-base font-semibold text-foreground">
          <KeyRound size={18} className="text-primary" />
          {isCreate ? 'Create role' : `Edit ${selectedRole?.display_name ?? 'role'}`}
        </div>
      </div>
      <div className="max-h-[calc(100dvh-12rem)] overflow-y-auto p-4">
        <div className="grid gap-3 md:grid-cols-[1fr_1fr_120px]">
          <Field label="Role name">
            <Input
              value={draft.name}
              disabled={!isCreate}
              onChange={(event) => onChange({ ...draft, name: event.target.value })}
              placeholder="custom_operator"
            />
          </Field>
          <Field label="Display name">
            <Input
              value={draft.displayName}
              onChange={(event) => onChange({ ...draft, displayName: event.target.value })}
              placeholder="Custom operator"
            />
          </Field>
          <Field label="Rank">
            <Input
              value={draft.rank}
              onChange={(event) => onChange({ ...draft, rank: event.target.value })}
              inputMode="numeric"
              placeholder="400"
            />
          </Field>
        </div>
        <div className="mt-3">
          <Field label="Description">
            <Input
              value={draft.description}
              onChange={(event) => onChange({ ...draft, description: event.target.value })}
              placeholder="Short operational purpose for this role"
            />
          </Field>
        </div>

        <div className="mt-5">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
              Permissions
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {rolePermissionPresets.map((preset) => (
                <Button
                  key={preset.id}
                  variant="subtle"
                  size="xs"
                  onClick={() => applyPreset(preset.match)}
                >
                  <Sparkles size={12} />
                  {preset.label}
                </Button>
              ))}
            </div>
            <div className="w-full sm:w-64">
              <Input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Filter permissions"
                size="sm"
              />
            </div>
          </div>
          <div className="space-y-3">
            {groupedPermissions.map(([category, items]) => (
              <div
                key={category}
                className="rounded-lg border border-border/60 bg-[hsl(var(--surface-soft)/0.16)] p-3"
              >
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                    {category}
                  </div>
                  <div className="flex gap-1.5">
                    <Button variant="ghost" size="xs" onClick={() => selectCategory(items)}>
                      <CheckSquare size={12} />
                      All
                    </Button>
                    <Button variant="ghost" size="xs" onClick={() => clearCategory(items)}>
                      <Eraser size={12} />
                      Clear
                    </Button>
                  </div>
                </div>
                <div className="grid gap-2 md:grid-cols-2">
                  {items.map((permission) => {
                    const active = selectedPermissionSet.has(permission.id)
                    return (
                      <button
                        key={permission.id}
                        type="button"
                        onClick={() => onTogglePermission(permission.id)}
                        className={cn(
                          'min-h-[82px] rounded-lg border p-3 text-left transition',
                          active
                            ? 'border-primary/32 bg-[hsl(var(--primary)/0.1)]'
                            : 'border-border/60 bg-[hsl(var(--surface-soft)/0.18)] hover:bg-[hsl(var(--surface-soft)/0.34)]',
                        )}
                      >
                        <span className="flex items-start justify-between gap-2">
                          <span className="break-all text-sm font-semibold text-foreground">
                            {permission.id}
                          </span>
                          <span
                            className={cn(
                              'mt-0.5 h-4 w-4 shrink-0 rounded border',
                              active
                                ? 'border-primary bg-primary shadow-[inset_0_0_0_3px_hsl(var(--background))]'
                                : 'border-border',
                            )}
                          />
                        </span>
                        <span className="mt-2 flex flex-wrap gap-2">
                          <RiskPill risk={permission.risk_level} />
                        </span>
                        <span className="mt-1 block text-xs leading-5 text-muted-foreground">
                          {permission.description}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="flex justify-between gap-2 border-t border-border/70 p-4">
        <div className="text-xs text-muted-foreground">
          {draft.permissions.length} permissions selected
        </div>
        <div className="flex gap-2">
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            variant="primary"
            onClick={onSave}
            disabled={
              saving ||
              !draft.name.trim() ||
              !draft.displayName.trim() ||
              !draft.description.trim() ||
              draft.permissions.length === 0
            }
          >
            {saving ? <Loader2 size={14} className="animate-spin" /> : null}
            Save
          </Button>
        </div>
      </div>
    </Modal>
  )
}

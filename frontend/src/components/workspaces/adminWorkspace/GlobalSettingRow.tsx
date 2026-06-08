import { AlertTriangle, ChevronDown, RotateCcw, Save, ShieldAlert } from 'lucide-react'
import { useState } from 'react'
import type { GlobalSetting } from '../../../lib/apiTypes'
import { cn } from '../../../lib/cn'
import Button from '../../ui/Button'
import Input from '../../ui/Input'
import Select from '../../ui/Select'
import { RiskPill } from './AdminPrimitives'
import {
  draftForSetting,
  formatCompactSettingValue,
  formatSettingValue,
} from './globalSettingsModel'

type GlobalSettingRowProps = {
  canManage: boolean
  draft: { note: string; value: string }
  onDraftChange: (patch: Partial<{ note: string; value: string }>) => void
  onReset: () => void
  onSave: () => void
  saving: boolean
  setting: GlobalSetting
}

export default function GlobalSettingRow({
  canManage,
  draft,
  onDraftChange,
  onReset,
  onSave,
  saving,
  setting,
}: GlobalSettingRowProps) {
  const [expanded, setExpanded] = useState(false)
  const changed = draft.value !== draftForSetting(setting).value || draft.note !== (setting.note ?? '')
  const editable = canManage && setting.editable

  return (
    <div
      className={cn(
        'rounded-lg border bg-[hsl(var(--surface-soft)/0.18)] p-2.5 transition',
        changed ? 'border-primary/28 bg-primary/5' : 'border-border/60',
      )}
    >
      <div className="grid gap-2 xl:grid-cols-[minmax(220px,0.9fr)_minmax(260px,1fr)_minmax(220px,0.72fr)_auto] xl:items-center">
        <button
          type="button"
          onClick={() => setExpanded((current) => !current)}
          className="min-w-0 text-left"
          aria-expanded={expanded}
          aria-label={`${expanded ? 'Hide' : 'Show'} details for ${setting.label}`}
        >
          <div className="flex min-w-0 items-center gap-2">
            <ChevronDown
              size={14}
              className={cn('shrink-0 text-muted-foreground transition-transform', expanded && 'rotate-180')}
            />
            <span className="truncate text-sm font-semibold text-foreground">{setting.label}</span>
          </div>
          <div className="mt-1 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 pl-6 text-[11px] text-muted-foreground">
            <span className="max-w-full truncate">{setting.key}</span>
            {setting.env_vars.length > 0 ? (
              <span className="max-w-full truncate">Env: {setting.env_vars.join(', ')}</span>
            ) : null}
          </div>
        </button>

        <SettingEditor
          disabled={!editable || saving}
          setting={setting}
          value={draft.value}
          compact={!expanded}
          onChange={(value) => onDraftChange({ value })}
        />

        <div className="min-w-0">
          <div className="truncate text-[11px] uppercase tracking-[0.12em] text-muted-foreground">
            Effective
          </div>
          <div className="mt-0.5 truncate text-xs text-foreground" title={formatSettingValue(setting.effective_value, setting)}>
            {formatCompactSettingValue(setting.effective_value, setting)}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            <SourcePill source={setting.source} />
            {setting.restart_required ? <RiskPill risk="medium" /> : null}
            {setting.secret ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-border/60 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                <ShieldAlert size={11} />
                secret
              </span>
            ) : null}
          </div>
        </div>

        <div className="flex shrink-0 justify-end gap-2">
          <Button
            variant="secondary"
            size="xs"
            onClick={onReset}
            disabled={!editable || setting.source !== 'override' || saving}
          >
            <RotateCcw size={13} />
            Reset
          </Button>
          <Button variant="primary" size="xs" onClick={onSave} disabled={!editable || !changed || saving}>
            <Save size={13} />
            Save
          </Button>
        </div>
      </div>

      {expanded ? (
        <div className="mt-2 grid gap-2 border-t border-border/50 pt-2 lg:grid-cols-[minmax(0,1fr)_minmax(240px,0.65fr)]">
          <div className="min-w-0 space-y-2">
            <p className="text-xs leading-5 text-muted-foreground">{setting.description}</p>
            <Input
              value={draft.note}
              onChange={(event) => onDraftChange({ note: event.target.value })}
              placeholder="Change note"
              size="sm"
              disabled={!editable || saving}
              aria-label={`Change note for ${setting.label}`}
            />
          </div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1">
            <InfoLine label="Type" value={setting.value_type} />
            <InfoLine label="Source file" value={setting.source_file} />
            <InfoLine label="Env/default" value={formatSettingValue(setting.env_value, setting)} />
            {setting.override_value !== null && setting.override_value !== undefined ? (
              <InfoLine label="Override" value={formatSettingValue(setting.override_value, setting)} />
            ) : null}
            {setting.restart_required ? (
              <div className="flex items-start gap-2 rounded-lg border border-amber-400/24 bg-amber-400/10 p-2 text-xs text-amber-100">
                <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                Applied after service restart or subsystem reload.
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  )
}

function SettingEditor({
  compact,
  disabled,
  onChange,
  setting,
  value,
}: {
  compact: boolean
  disabled: boolean
  onChange: (value: string) => void
  setting: GlobalSetting
  value: string
}) {
  if (setting.value_type === 'boolean') {
    return (
      <Select
        value={value || 'false'}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled}
        className="h-9"
        aria-label={`Value for ${setting.label}`}
      >
        <option value="true">true</option>
        <option value="false">false</option>
      </Select>
    )
  }

  if (setting.value_type === 'json' || setting.value_type === 'string_list') {
    return (
      <textarea
        value={value}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled}
        aria-label={`Value for ${setting.label}`}
        spellCheck={false}
        className={cn(
          'w-full resize-y rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none transition placeholder:text-muted-foreground focus:border-primary focus:ring-2 focus:ring-primary/20 disabled:cursor-not-allowed disabled:opacity-60',
          compact ? 'min-h-16' : 'min-h-28',
          setting.value_type === 'json' && 'font-mono text-xs leading-5',
        )}
      />
    )
  }

  return (
    <Input
      value={value}
      type={setting.secret ? 'password' : setting.value_type === 'integer' || setting.value_type === 'number' ? 'number' : 'text'}
      onChange={(event) => onChange(event.target.value)}
      disabled={disabled}
      size="sm"
      className="h-9"
      min={setting.min ?? undefined}
      max={setting.max ?? undefined}
      placeholder={setting.secret ? 'Enter new secret value' : undefined}
      aria-label={`Value for ${setting.label}`}
    />
  )
}

function SourcePill({ source }: { source: string }) {
  const active = source === 'override'
  return (
    <span
      className={cn(
        'inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em]',
        active
          ? 'border-primary/22 bg-primary/10 text-primary'
          : 'border-border/60 bg-[hsl(var(--surface-soft)/0.36)] text-muted-foreground',
      )}
    >
      {source}
    </span>
  )
}

function InfoLine({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 text-xs">
      <div className="text-[11px] uppercase tracking-[0.12em] text-muted-foreground">{label}</div>
      <div className="mt-0.5 break-words text-foreground">{value}</div>
    </div>
  )
}

import Switch from '../../ui/Switch'

export function TelegramControlPolicySwitch({
  label,
  checked,
  disabled,
  onChange,
}: {
  label: string
  checked: boolean
  disabled: boolean
  onChange: (checked: boolean) => void
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-[12px] border border-border/60 bg-background/25 px-3 py-2">
      <span className="text-xs font-medium text-foreground">{label}</span>
      <Switch checked={checked} disabled={disabled} onChange={onChange} />
    </div>
  )
}

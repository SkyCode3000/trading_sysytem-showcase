import Button from '../ui/Button'

type NotificationDeliveryFooterProps = {
  enabledEventCount: number
  enabledGroupCount: number
  isSavingSettings: boolean
  onSave: () => void
}

export default function NotificationDeliveryFooter({
  enabledEventCount,
  enabledGroupCount,
  isSavingSettings,
  onSave,
}: NotificationDeliveryFooterProps) {
  return (
    <div className="sticky bottom-0 z-10 -mx-3 mt-2 border-t border-border/40 bg-[linear-gradient(180deg,hsl(var(--surface)/0.78),hsl(var(--surface)/0.98))] px-3 py-3 backdrop-blur-xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-muted-foreground">
          {enabledEventCount} event types currently enabled across {enabledGroupCount} groups.
        </div>
        <Button variant="primary" size="sm" onClick={onSave} disabled={isSavingSettings}>
          {isSavingSettings ? 'Saving...' : 'Save delivery rules'}
        </Button>
      </div>
    </div>
  )
}

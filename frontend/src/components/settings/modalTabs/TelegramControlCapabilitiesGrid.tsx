import { Mic2, ShieldCheck, Sparkles } from 'lucide-react'

const TELEGRAM_CONTROL_CAPABILITIES = [
  {
    icon: ShieldCheck,
    label: 'Ops gated commands',
    detail: 'Confirmation + audit',
  },
  {
    icon: Mic2,
    label: 'Voice commands',
    detail: 'Shared transcription',
  },
  {
    icon: Sparkles,
    label: 'AI routing',
    detail: 'Allowed capabilities',
  },
]

export function TelegramControlCapabilitiesGrid() {
  return (
    <div className="grid gap-3 md:grid-cols-3">
      {TELEGRAM_CONTROL_CAPABILITIES.map((item) => {
        const Icon = item.icon
        return (
          <div
            key={item.label}
            className="min-h-[116px] rounded-[14px] border border-border/60 bg-[hsl(var(--surface-soft)/0.14)] p-3"
          >
            <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <Icon size={15} className="text-primary" />
              {item.label}
            </div>
            <div className="mt-2 text-xs leading-5 text-muted-foreground">{item.detail}</div>
          </div>
        )
      })}
    </div>
  )
}

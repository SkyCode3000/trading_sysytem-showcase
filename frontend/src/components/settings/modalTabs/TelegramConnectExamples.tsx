import { LineChart, type LucideIcon } from 'lucide-react'

export type TelegramConnectExample = {
  actions: string[]
  body: string
  icon: LucideIcon
  title: string
}

type TelegramConnectExamplesProps = {
  copy: string
  examples: TelegramConnectExample[]
  title: string
}

export default function TelegramConnectExamples({
  copy,
  examples,
  title,
}: TelegramConnectExamplesProps) {
  return (
    <div className="border-t border-border/55 px-4 py-4 sm:px-5">
      <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
        <LineChart size={16} className="text-primary" />
        {title}
      </div>
      <div className="mt-1 text-xs leading-5 text-muted-foreground">{copy}</div>
      <div className="mt-4 grid gap-3 lg:grid-cols-3">
        {examples.map((example) => (
          <TelegramExampleCard key={example.title} {...example} />
        ))}
      </div>
    </div>
  )
}

function TelegramExampleCard({
  actions,
  body,
  icon: Icon,
  title,
}: TelegramConnectExample) {
  return (
    <div className="rounded-[16px] border border-border/60 bg-[hsl(var(--surface-soft)/0.14)] p-3">
      <div className="rounded-[14px] border border-border/45 bg-[linear-gradient(180deg,#22364f,#162233)] p-3 shadow-[inset_0_1px_0_hsl(0_0%_100%/0.08)]">
        <div className="mb-3 flex items-center gap-2 border-b border-white/10 pb-2 text-xs font-semibold text-white">
          <span className="grid h-7 w-7 place-items-center rounded-full bg-[#2aabee] text-white">
            <Icon size={14} />
          </span>
          Stratix
        </div>
        <div className="rounded-[14px] rounded-tl-[4px] bg-[#263f5f] px-3 py-2 text-white shadow-[0_10px_22px_hsl(0_0%_0%/0.18)]">
          <div className="text-sm font-semibold">{title}</div>
          <div className="mt-1 whitespace-pre-line text-xs leading-5 text-white/82">{body}</div>
          <div className="mt-3 grid gap-1.5">
            {actions.map((action) => (
              <div
                key={action}
                className="rounded-[9px] border border-[#2aabee]/25 bg-[#2aabee]/18 px-2.5 py-1.5 text-center text-[11px] font-semibold text-[#8fd3ff]"
              >
                {action}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

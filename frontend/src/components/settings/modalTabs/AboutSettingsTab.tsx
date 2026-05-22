import { Code2, Mail, Send, ShieldCheck, Sparkles } from 'lucide-react'
import { useI18n, type TranslationKey } from '../../../i18n'
import {
  SectionTitle,
  SettingsCard,
  SettingsHero,
  StatusPill,
} from '../SettingsModalLayout'

const CONTACTS = [
  {
    label: 'Developer',
    labelKey: 'settings.about.developer',
    value: 'Sky Fx',
    icon: Code2,
  },
  {
    label: 'Telegram',
    labelKey: 'settings.about.telegram',
    value: 'sky_fx',
    href: 'https://t.me/sky_fx',
    icon: Send,
  },
  {
    label: 'Mail',
    labelKey: 'settings.about.mail',
    value: 'code.fmx@gmail.com',
    href: 'mailto:code.fmx@gmail.com',
    icon: Mail,
  },
] satisfies Array<{
  label: string
  labelKey: TranslationKey
  value: string
  href?: string
  icon: typeof Code2
}>

export function AboutSettingsTab() {
  const { t } = useI18n()

  return (
    <div className="space-y-5">
      <SettingsHero
        eyebrow={t('settings.about.eyebrow')}
        title={t('settings.about.title')}
        description={t('settings.about.description')}
        aside={<StatusPill active activeLabel="Sky Fx" inactiveLabel={t('settings.account.offline')} />}
        className="relative overflow-hidden"
      />

      <SettingsCard className="relative overflow-hidden">
        <span className="pointer-events-none absolute left-0 top-0 h-px w-1/3 bg-[linear-gradient(90deg,transparent,hsl(var(--primary)/0.85),transparent)] motion-safe:animate-[settings-about-scan_4.8s_ease-in-out_infinite]" />
        <div className="relative">
          <SectionTitle>{t('settings.about.productContact')}</SectionTitle>
          <div className="grid gap-3 md:grid-cols-3">
            {CONTACTS.map((item) => {
              const Icon = item.icon
              const content = (
                <div className="group flex h-full flex-col rounded-[18px] border border-border/60 bg-[hsl(var(--surface-soft)/0.24)] p-4 transition-all hover:border-primary/24 hover:bg-[hsl(var(--surface-soft)/0.38)] hover:shadow-[0_18px_38px_hsl(var(--shadow)/0.18)]">
                  <div className="flex h-10 w-10 items-center justify-center rounded-[14px] border border-primary/18 bg-primary/10 text-primary transition-transform group-hover:-translate-y-0.5">
                    <Icon size={16} />
                  </div>
                  <div className="mt-4 text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                    {t(item.labelKey)}
                  </div>
                  <div className="mt-1 break-words text-base font-semibold text-foreground">
                    {item.value}
                  </div>
                </div>
              )

              return item.href ? (
                <a key={item.label} href={item.href} className="block h-full">
                  {content}
                </a>
              ) : (
                <div key={item.label} className="h-full">
                  {content}
                </div>
              )
            })}
          </div>
        </div>
      </SettingsCard>

      <SettingsCard className="bg-[linear-gradient(135deg,hsl(var(--primary)/0.09),hsl(var(--surface)/0.94)_42%,hsl(var(--tv-blue)/0.08))]">
        <div className="grid gap-4 md:grid-cols-[auto_1fr] md:items-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-[18px] border border-primary/20 bg-primary/10 text-primary shadow-[inset_0_1px_0_hsl(var(--foreground)/0.06)]">
            <Sparkles size={22} />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="text-sm font-semibold text-foreground">
                {t('settings.about.builtTitle')}
              </div>
              <ShieldCheck size={15} className="text-[hsl(var(--tv-green))]" />
            </div>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              {t('settings.about.builtCopy')}
            </p>
          </div>
        </div>
      </SettingsCard>
    </div>
  )
}

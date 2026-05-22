import { ChevronRight, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useI18n } from '../i18n'
import { cn } from '../lib/cn'
import {
  TABS,
  type SettingsTab,
} from './settings/settingsModalConfig'
import {
  AccountSettingsTab,
  AboutSettingsTab,
  AppearanceSettingsTab,
  LlmSettingsTab,
  TelegramSettingsTab,
} from './settings/modalTabs'

export type { SettingsTab } from './settings/settingsModalConfig'

export default function SettingsModal({
  onClose,
  initialTab = 'llm',
}: {
  onClose: () => void
  initialTab?: SettingsTab
}) {
  const { t } = useI18n()
  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab)

  useEffect(() => {
    setActiveTab(initialTab)
  }, [initialTab])

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [onClose])

  const activeTabMeta = TABS.find((tab) => tab.id === activeTab)

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[hsl(var(--shadow)/0.72)] px-4 py-3 backdrop-blur-md"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        className="shell-panel flex h-[min(860px,calc(100vh-24px))] w-full max-w-[1120px] overflow-hidden rounded-lg shadow-[0_20px_60px_hsl(var(--shadow)/0.28)]"
        data-testid="settings-modal-panel"
      >
        <aside className="flex w-[320px] flex-shrink-0 flex-col border-r border-border/40 bg-[hsl(var(--surface-soft)/0.14)] p-6">
          <div className="mb-7 rounded-lg border border-border/60 bg-[hsl(var(--surface-soft)/0.18)] px-4 py-4 shadow-[inset_0_1px_0_hsl(var(--foreground)/0.035)]">
            <h2 className="text-lg font-semibold text-foreground">{t('settings.title')}</h2>
            <p className="mt-2 text-xs leading-5 text-muted-foreground">
              {t('settings.copy')}
            </p>
          </div>

          <nav className="flex flex-1 flex-col gap-3">
            {TABS.map((tab) => {
              const Icon = tab.icon
              const isActive = activeTab === tab.id
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={cn(
                    'flex w-full items-center gap-3 rounded-lg border px-4 py-3.5 text-left transition-all',
                    isActive
                      ? 'border-primary/24 bg-[linear-gradient(135deg,hsl(var(--primary)/0.15),hsl(var(--tv-blue)/0.09))] text-foreground shadow-[inset_0_1px_0_hsl(var(--foreground)/0.04)]'
                      : 'border-transparent text-muted-foreground hover:border-border/60 hover:bg-[hsl(var(--surface-soft)/0.46)] hover:text-foreground'
                  )}
                >
                  <span
                    className={cn(
                      'flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border',
                      isActive
                        ? 'border-primary/18 bg-[hsl(var(--primary)/0.12)] text-primary'
                        : 'border-border/60 bg-[hsl(var(--surface-soft)/0.26)] text-muted-foreground'
                    )}
                  >
                    <Icon size={16} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-foreground">
                      {t(tab.labelKey)}
                    </span>
                    <span className="mt-1 block text-xs leading-5 text-muted-foreground">
                      {t(tab.descriptionKey)}
                    </span>
                  </span>
                  {isActive ? (
                    <ChevronRight size={15} className="ml-auto shrink-0 text-primary/70" />
                  ) : null}
                </button>
              )
            })}
          </nav>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex items-start justify-between gap-4 border-b border-border/40 bg-[linear-gradient(180deg,hsl(var(--surface-soft)/0.14),transparent)] px-7 py-5">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-[0.22em] text-primary/70">
                {t('settings.preferences')}
              </div>
              <h3 className="mt-2 text-xl font-semibold text-foreground">
                {activeTabMeta ? t(activeTabMeta.labelKey) : null}
              </h3>
              <p className="mt-1 text-sm text-muted-foreground">
                {activeTabMeta ? t(activeTabMeta.descriptionKey) : null}
              </p>
            </div>
            <button
              type="button"
              aria-label={t('settings.close')}
              onClick={onClose}
              className="rounded-[14px] border border-transparent p-2 text-muted-foreground transition hover:border-border/60 hover:bg-[hsl(var(--surface-soft)/0.7)] hover:text-foreground"
            >
              <X size={18} />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-7 py-6" data-testid="settings-modal-content">
            {activeTab === 'account' ? <AccountSettingsTab /> : null}
            {activeTab === 'llm' ? <LlmSettingsTab /> : null}
            {activeTab === 'telegram' ? <TelegramSettingsTab /> : null}
            {activeTab === 'about' ? <AboutSettingsTab /> : null}
            {activeTab === 'appearance' ? <AppearanceSettingsTab /> : null}
          </div>
        </div>
      </div>
    </div>
  )
}

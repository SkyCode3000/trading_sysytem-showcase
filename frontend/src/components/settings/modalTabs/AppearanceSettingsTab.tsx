import { Check } from 'lucide-react'
import { useI18n, type AppLanguage, type TranslationKey } from '../../../i18n'
import { cn } from '../../../lib/cn'
import { THEMES } from '../../../lib/themes'
import { useThemeStore } from '../../../store/themeStore'
import Select from '../../ui/Select'
import {
  SectionTitle,
  SettingsActionBar,
  SettingsCard,
  SettingsHero,
  StatusPill,
} from '../SettingsModalLayout'
import { THEME_META } from './appearanceThemeMeta'

export function AppearanceSettingsTab({ canChangeTheme }: { canChangeTheme: boolean }) {
  const { language, languages, setLanguage, t } = useI18n()
  const { themeId, setTheme } = useThemeStore((state) => ({
    themeId: state.themeId,
    setTheme: state.setTheme,
  }))
  const themeLabelKeys: Record<string, TranslationKey> = {
    'dark-pro': 'theme.dark-pro',
    'light-pro': 'theme.light-pro',
    contrast: 'theme.contrast',
  }
  const themeDescriptionKeys: Record<string, TranslationKey> = {
    'dark-pro': 'theme.dark-pro.description',
    'light-pro': 'theme.light-pro.description',
    contrast: 'theme.contrast.description',
  }

  const activeTheme = THEMES.find((theme) => theme.id === themeId)

  return (
    <div className="space-y-5">
      <SettingsHero
        eyebrow={t('settings.appearance.eyebrow')}
        title={
          activeTheme
            ? t(themeLabelKeys[activeTheme.id] ?? 'settings.appearance.titleFallback')
            : t('settings.appearance.titleFallback')
        }
        description={t('settings.appearance.description')}
        aside={
          <StatusPill
            active
            activeLabel={t('settings.appearance.livePreview')}
            inactiveLabel={t('settings.appearance.static')}
          />
        }
      />

      {canChangeTheme ? (
        <SettingsCard>
          <SectionTitle>{t('settings.appearance.themeSection')}</SectionTitle>
          <div className="grid grid-cols-1 gap-3">
            {THEMES.map((theme) => {
              const isActive = themeId === theme.id
              const meta = THEME_META[theme.id]
              return (
                <button
                  key={theme.id}
                  type="button"
                  onClick={() => setTheme(theme.id)}
                  className={cn(
                    'flex w-full items-center gap-4 rounded-[18px] border px-4 py-4 text-left transition-all',
                    isActive
                      ? 'border-primary/30 bg-[linear-gradient(135deg,hsl(var(--primary)/0.14),hsl(var(--tv-blue)/0.08))] text-foreground shadow-[inset_0_1px_0_hsl(var(--foreground)/0.05)]'
                      : 'border-border/60 bg-[hsl(var(--surface-soft)/0.28)] text-foreground hover:border-primary/20 hover:bg-[hsl(var(--surface-soft)/0.46)]'
                  )}
                >
                  <div className="flex min-w-0 flex-1 items-start gap-4">
                    <div className="mt-0.5 flex gap-2">
                      {meta?.swatches.map((swatchClass) => (
                        <span
                          key={`${theme.id}-${swatchClass}`}
                          className={cn(
                            'h-3 w-3 rounded-full border border-white/10 shadow-[inset_0_1px_0_hsl(0_0%_100%/0.18)]',
                            swatchClass
                          )}
                        />
                      ))}
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-foreground">
                        {t(themeLabelKeys[theme.id] ?? 'settings.appearance.titleFallback')}
                      </div>
                      <div className="mt-1 text-xs leading-5 text-muted-foreground">
                        {themeDescriptionKeys[theme.id]
                          ? t(themeDescriptionKeys[theme.id])
                          : meta?.description}
                      </div>
                    </div>
                  </div>
                  {isActive ? <Check size={16} className="shrink-0 text-primary" /> : null}
                </button>
              )
            })}
          </div>

          <SettingsActionBar note={t('settings.appearance.themeNote')} />
        </SettingsCard>
      ) : null}

      <SettingsCard>
        <SectionTitle>{t('settings.appearance.languageSection')}</SectionTitle>
        <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_260px] md:items-center">
          <div className="text-sm leading-6 text-muted-foreground">
            {t('settings.appearance.languageDescription')}
          </div>
          <Select
            value={language}
            onChange={(event) => setLanguage(event.target.value as AppLanguage)}
            title={t('common.language')}
          >
            {languages.map((item) => (
              <option key={item.code} value={item.code}>
                {item.nativeLabel}
              </option>
            ))}
          </Select>
        </div>
        <SettingsActionBar note={t('settings.appearance.languageNote')} />
      </SettingsCard>
    </div>
  )
}

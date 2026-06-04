import { useI18n } from '../../../i18n'
import { useAuthStore } from '../../../store/authStore'
import Button from '../../ui/Button'
import Input from '../../ui/Input'
import {
  Field,
  SectionTitle,
  SettingsActionBar,
  SettingsCard,
  SettingsHero,
  StatusPill,
} from '../SettingsModalLayout'

export function AccountSettingsTab() {
  const { t } = useI18n()
  const user = useAuthStore((state) => state.user)
  const logout = useAuthStore((state) => state.logout)
  const displayName = user?.displayName ?? t('settings.account.defaultName')
  const loginName = user?.loginName ?? '-'
  const email = user?.email ?? '-'
  const identitySeed = displayName.trim() || loginName.trim() || email.trim() || 'U'
  const identityMark = identitySeed.charAt(0).toUpperCase()

  return (
    <div className="space-y-5">
      <SettingsHero
        eyebrow={t('settings.account.eyebrow')}
        title={displayName}
        description={t('settings.account.description')}
        aside={
          <StatusPill
            active
            activeLabel={t('settings.account.signedIn')}
            inactiveLabel={t('settings.account.offline')}
          />
        }
      />

      <SettingsCard className="bg-[linear-gradient(180deg,hsl(var(--surface-soft)/0.24),hsl(var(--surface)/0.98))]">
        <div className="flex flex-wrap items-start gap-4">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-[18px] border border-primary/18 bg-[linear-gradient(135deg,hsl(var(--primary)/0.22),hsl(var(--tv-blue)/0.12))] text-lg font-semibold text-foreground shadow-[inset_0_1px_0_hsl(var(--foreground)/0.06)]">
            {identityMark}
          </div>
          <div className="min-w-0 flex-1">
            <SectionTitle>{t('settings.account.profile')}</SectionTitle>
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="Login">
                <Input disabled value={loginName} variant="surface" className="text-muted-foreground" />
              </Field>
              <Field label={t('settings.account.email')}>
                <Input disabled value={email} variant="surface" className="text-muted-foreground" />
              </Field>
              <Field label={t('settings.account.displayName')}>
                <Input
                  disabled
                  value={displayName}
                  variant="surface"
                  className="text-muted-foreground"
                />
              </Field>
            </div>
          </div>
        </div>
      </SettingsCard>

      <SettingsCard>
        <SectionTitle>{t('settings.account.session')}</SectionTitle>
        <div className="text-sm leading-6 text-muted-foreground">
          {t('settings.account.sessionCopy')}
        </div>
        <SettingsActionBar note={t('settings.account.signOutNote')}>
          <Button
            type="button"
            variant="danger"
            size="md"
            onClick={logout}
            className="min-w-[144px] justify-center"
          >
            {t('settings.account.signOut')}
          </Button>
        </SettingsActionBar>
      </SettingsCard>
    </div>
  )
}

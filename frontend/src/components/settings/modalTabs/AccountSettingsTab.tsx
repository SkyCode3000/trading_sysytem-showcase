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
  const user = useAuthStore((state) => state.user)
  const logout = useAuthStore((state) => state.logout)
  const displayName = user?.displayName ?? 'Workspace user'
  const email = user?.email ?? '-'
  const identitySeed = displayName.trim() || email.trim() || 'U'
  const identityMark = identitySeed.charAt(0).toUpperCase()

  return (
    <div className="space-y-5">
      <SettingsHero
        eyebrow="Profile"
        title={displayName}
        description="Account details are currently read-only in the terminal. Session controls stay here so credentials and sign-out behavior remain easy to find."
        aside={<StatusPill active activeLabel="Signed in" inactiveLabel="Offline" />}
      />

      <SettingsCard className="bg-[linear-gradient(180deg,hsl(var(--surface-soft)/0.24),hsl(var(--surface)/0.98))]">
        <div className="flex flex-wrap items-start gap-4">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-[18px] border border-primary/18 bg-[linear-gradient(135deg,hsl(var(--primary)/0.22),hsl(var(--tv-blue)/0.12))] text-lg font-semibold text-foreground shadow-[inset_0_1px_0_hsl(var(--foreground)/0.06)]">
            {identityMark}
          </div>
          <div className="min-w-0 flex-1">
            <SectionTitle>Profile</SectionTitle>
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="Email">
                <Input disabled value={email} variant="surface" className="text-muted-foreground" />
              </Field>
              <Field label="Display name">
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
        <SectionTitle>Session</SectionTitle>
        <div className="text-sm leading-6 text-muted-foreground">
          Use sign out when you want to disconnect this workspace session from the current account.
        </div>
        <SettingsActionBar note="Signing out closes the current session and returns you to the authentication screen.">
          <Button
            type="button"
            variant="danger"
            size="md"
            onClick={logout}
            className="min-w-[144px] justify-center"
          >
            Sign out
          </Button>
        </SettingsActionBar>
      </SettingsCard>
    </div>
  )
}

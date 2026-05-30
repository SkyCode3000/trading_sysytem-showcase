import { Key } from 'lucide-react'
import { useI18n } from '../../../i18n'
import Button from '../../ui/Button'
import Input from '../../ui/Input'
import OpenRouterModelSelect from '../OpenRouterModelSelect'
import {
  Field,
  SectionTitle,
  SettingsActionBar,
  SettingsCard,
  SettingsHero,
  StatusPill,
} from '../SettingsModalLayout'
import { useLlmSettingsController } from './llmSettingsController'

export function LlmSettingsTab({ canManage }: { canManage: boolean }) {
  const { t } = useI18n()
  const {
    token,
    setToken,
    model,
    setModel,
    saving,
    saved,
    error,
    showToken,
    setShowToken,
    models,
    modelsLoading,
    modelsError,
    hasToken,
    catalogReady,
    usingProjectGateway,
    handleSave,
  } = useLlmSettingsController()

  return (
    <div className="space-y-5">
      <SettingsHero
        eyebrow={t('settings.llm.eyebrow')}
        title={t('settings.llm.title')}
        description={t('settings.llm.description')}
        aside={
          <>
            <StatusPill
              active={hasToken}
              activeLabel={t('settings.llm.apiKeySet')}
              inactiveLabel={t('settings.llm.noApiKey')}
            />
            <StatusPill
              active={catalogReady}
              activeLabel={t('settings.llm.catalogReady')}
              inactiveLabel={t('settings.llm.catalogLoading')}
            />
          </>
        }
      />

      <SettingsCard>
        <SectionTitle>{t('settings.llm.section')}</SectionTitle>
        {usingProjectGateway ? (
          <div className="mt-4 rounded-lg border border-primary/20 bg-primary/10 px-4 py-3 text-sm leading-6 text-primary">
            AI is managed by the workspace gateway. Your requests use the project OpenRouter token,
            so personal token and model settings are hidden for this account.
          </div>
        ) : !canManage ? (
          <div className="mt-4 rounded-lg border border-border/60 bg-[hsl(var(--surface-soft)/0.24)] px-4 py-3 text-sm leading-6 text-muted-foreground">
            AI is available for this account, but OpenRouter token and default model changes are
            managed by an administrator.
          </div>
        ) : (
        <div className="space-y-4">
          <Field label={t('settings.llm.apiKey')}>
            <div className="relative">
              <Key
                size={14}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground/60"
              />
              <Input
                type={showToken ? 'text' : 'password'}
                value={token}
                onChange={(event) => setToken(event.target.value)}
                placeholder="sk-or-v1-..."
                className="py-2.5 pl-9 pr-24 font-mono placeholder:font-sans"
              />
              <Button
                type="button"
                variant="subtle"
                size="xs"
                onClick={() => setShowToken((current) => !current)}
                className="absolute right-2 top-1/2 min-w-[66px] -translate-y-1/2 justify-center rounded-[10px] px-3"
              >
                {showToken ? t('common.hide') : t('common.show')}
              </Button>
            </div>
          </Field>

          <Field label={t('settings.llm.defaultModel')}>
            <OpenRouterModelSelect
              value={model}
              onChange={setModel}
              models={models}
              loading={modelsLoading}
              error={modelsError}
            />
          </Field>

          {error ? (
            <p className="rounded-[14px] border border-[hsl(var(--tv-red)/0.35)] bg-[hsl(var(--tv-red)/0.08)] px-3 py-2 text-xs text-[hsl(var(--tv-red))]">
              {error}
            </p>
          ) : null}
        </div>
        )}

        {!usingProjectGateway && canManage ? (
          <SettingsActionBar
            note={
              saved
                ? t('settings.llm.savedNote')
                : t('settings.llm.note')
            }
          >
            <Button
              type="button"
              onClick={() => void handleSave()}
              disabled={saving}
              variant="primary"
              size="md"
              className="min-w-[154px] justify-center"
            >
              {saving ? t('common.saving') : saved ? t('common.saved') : t('common.saveChanges')}
            </Button>
          </SettingsActionBar>
        ) : null}
      </SettingsCard>
    </div>
  )
}

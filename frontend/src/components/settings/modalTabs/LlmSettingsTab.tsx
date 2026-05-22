import { Key, Loader2 } from 'lucide-react'
import { useI18n } from '../../../i18n'
import Button from '../../ui/Button'
import Input from '../../ui/Input'
import Select from '../../ui/Select'
import { formatPrice } from '../settingsModalConfig'
import {
  Field,
  SectionTitle,
  SettingsActionBar,
  SettingsCard,
  SettingsHero,
  StatusPill,
} from '../SettingsModalLayout'
import { useLlmSettingsController } from './llmSettingsController'

export function LlmSettingsTab() {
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
    selectedModel,
    hasToken,
    catalogReady,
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
            <div className="space-y-2">
              <Select
                value={model}
                onChange={(event) => setModel(event.target.value)}
                searchable
                searchPlaceholder={t('settings.llm.searchModels')}
                disabled={modelsLoading && models.length === 0}
              >
                {models.length === 0 ? (
                  <option value={model}>{model}</option>
                ) : (
                  models.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name ? `${item.name} - ${item.id}` : item.id}
                    </option>
                  ))
                )}
              </Select>
              {modelsLoading ? (
                <div className="inline-flex items-center gap-2 text-xs text-muted-foreground">
                  <Loader2 size={13} className="animate-spin" />
                  {t('settings.llm.loadingModels')}
                </div>
              ) : null}
              {modelsError ? <p className="text-xs text-[hsl(var(--tv-red))]">{modelsError}</p> : null}
              {selectedModel ? (
                <div className="rounded-[16px] border border-border/60 bg-[hsl(var(--surface-soft)/0.34)] px-4 py-3 text-xs text-muted-foreground">
                  <div className="font-medium text-foreground">
                    {selectedModel.name ?? selectedModel.id}
                  </div>
                  <div className="mt-1 font-mono text-[11px]">{selectedModel.id}</div>
                  {selectedModel.context_length ? (
                    <div className="mt-2">
                      {t('settings.llm.contextWindow', {
                        count: (selectedModel.context_length / 1000).toFixed(0),
                      })}
                    </div>
                  ) : null}
                  {selectedModel.pricing ? (
                    <div className="mt-1">
                      {t('settings.llm.pricing', {
                        input: formatPrice(selectedModel.pricing.prompt, t('common.free')),
                        output: formatPrice(selectedModel.pricing.completion, t('common.free')),
                      })}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          </Field>

          {error ? (
            <p className="rounded-[14px] border border-[hsl(var(--tv-red)/0.35)] bg-[hsl(var(--tv-red)/0.08)] px-3 py-2 text-xs text-[hsl(var(--tv-red))]">
              {error}
            </p>
          ) : null}
        </div>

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
      </SettingsCard>
    </div>
  )
}

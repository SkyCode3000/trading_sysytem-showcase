import { Key, Loader2 } from 'lucide-react'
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
        eyebrow="Model routing"
        title="OpenRouter configuration"
        description="Choose the default model for AI workflows and keep your OpenRouter token local to this workspace."
        aside={
          <>
            <StatusPill active={hasToken} activeLabel="API key set" inactiveLabel="No API key" />
            <StatusPill
              active={catalogReady}
              activeLabel="Catalog ready"
              inactiveLabel="Catalog loading"
            />
          </>
        }
      />

      <SettingsCard>
        <SectionTitle>OpenRouter</SectionTitle>
        <div className="space-y-4">
          <Field label="API Key">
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
                {showToken ? 'Hide' : 'Show'}
              </Button>
            </div>
          </Field>

          <Field label="Default model">
            <div className="space-y-2">
              <Select
                value={model}
                onChange={(event) => setModel(event.target.value)}
                searchable
                searchPlaceholder="Search models..."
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
                  Loading models...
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
                      {(selectedModel.context_length / 1000).toFixed(0)}k context window
                    </div>
                  ) : null}
                  {selectedModel.pricing ? (
                    <div className="mt-1">
                      in {formatPrice(selectedModel.pricing.prompt)} / out{' '}
                      {formatPrice(selectedModel.pricing.completion)}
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
              ? 'LLM settings saved. AI chat and tool calls will use the updated configuration.'
              : 'These settings apply to the AI workspace and model picker in this terminal.'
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
            {saving ? 'Saving...' : saved ? 'Saved' : 'Save changes'}
          </Button>
        </SettingsActionBar>
      </SettingsCard>
    </div>
  )
}

import { Copy, Eye, Plus, Save, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useI18n } from '../../../i18n'
import {
  api,
  type TelegramMessageTemplate,
  type TelegramMessageTemplateButton,
  type TelegramRenderedMessagePreview,
  type TelegramTemplateMacro,
} from '../../../lib/api'
import Button from '../../ui/Button'
import Input from '../../ui/Input'
import Select from '../../ui/Select'
import Textarea from '../../ui/Textarea'
import { Field, SectionTitle, SettingsActionBar, SettingsCard } from '../SettingsModalLayout'

type Draft = {
  id: string | null
  presetKey: string | null
  name: string
  description: string
  templateKind: string
  body: string
  parseMode: string
  buttons: TelegramMessageTemplateButton[]
  isDefault: boolean
  isEnabled: boolean
  isBuiltin: boolean
}

const emptyDraft = (): Draft => ({
  id: null,
  presetKey: null,
  name: 'My signal template',
  description: '',
  templateKind: 'signal_card',
  body: '{{symbol}} / {{timeframe}}\nSignal: {{signal}}\nStrategy: {{strategy_name}}\nPrice: {{price}}\nDelivery: sent\n{{delivery_notice}}',
  parseMode: 'plain',
  buttons: [],
  isDefault: false,
  isEnabled: true,
  isBuiltin: false,
})

export default function TelegramTemplateStudio() {
  const { t } = useI18n()
  const [templates, setTemplates] = useState<TelegramMessageTemplate[]>([])
  const [presets, setPresets] = useState<TelegramMessageTemplate[]>([])
  const [macros, setMacros] = useState<TelegramTemplateMacro[]>([])
  const [draft, setDraft] = useState<Draft>(emptyDraft)
  const [preview, setPreview] = useState<TelegramRenderedMessagePreview | null>(null)
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)

  const loadTemplates = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const response = await api.listTelegramMessageTemplates('signal_card')
      setTemplates(response.templates)
      setPresets(response.presets)
      setMacros(response.macros)
      if (response.presets.length > 0) {
        setDraft(templateToDraft(response.presets[0]))
      }
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : t('settings.telegram.templates.loadError'))
    } finally {
      setLoading(false)
    }
  }, [t])

  useEffect(() => {
    void loadTemplates()
  }, [loadTemplates])

  const options = useMemo(
    () => [
      ...presets.map((template) => ({ key: optionKey(template), template })),
      ...templates.map((template) => ({ key: optionKey(template), template })),
    ],
    [presets, templates],
  )

  const selectedKey = draft.id ? `custom:${draft.id}` : draft.presetKey ? `preset:${draft.presetKey}` : 'draft'

  const refreshPreview = useCallback(async () => {
    setError(null)
    try {
      const response = await api.previewTelegramMessageTemplate({
        template_id: draft.id ?? undefined,
        preset_key: draft.id ? undefined : draft.presetKey ?? undefined,
        name: draft.name,
        template_kind: draft.templateKind,
        body: draft.body,
        parse_mode: draft.parseMode,
        buttons: normalizedButtons(draft.buttons),
      })
      setPreview(response.preview)
      if (response.macros.length > 0) setMacros(response.macros)
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : t('settings.telegram.templates.previewError'))
    }
  }, [draft, t])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void refreshPreview()
    }, 250)
    return () => window.clearTimeout(timer)
  }, [refreshPreview])

  const handleSelect = (key: string) => {
    const next = options.find((option) => option.key === key)?.template
    if (!next) {
      setDraft(emptyDraft())
      return
    }
    setDraft(templateToDraft(next))
  }

  const handleSave = async () => {
    setSaving(true)
    setError(null)
    try {
      const payload = {
        name: draft.name,
        description: draft.description,
        template_kind: draft.templateKind,
        body: draft.body,
        parse_mode: draft.parseMode,
        buttons: normalizedButtons(draft.buttons),
        settings: {},
        is_default: draft.isDefault,
        is_enabled: draft.isEnabled,
      }
      const response =
        draft.id && !draft.isBuiltin
          ? await api.updateTelegramMessageTemplate(draft.id, payload)
          : await api.createTelegramMessageTemplate(payload)
      await loadTemplates()
      setDraft(templateToDraft(response.template))
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : t('settings.telegram.templates.saveError'))
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!draft.id || draft.isBuiltin) return
    setSaving(true)
    setError(null)
    try {
      await api.deleteTelegramMessageTemplate(draft.id)
      await loadTemplates()
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : t('settings.telegram.templates.deleteError'))
    } finally {
      setSaving(false)
    }
  }

  const insertMacro = (key: string) => {
    const token = `{{${key}}}`
    const input = textareaRef.current
    if (!input) {
      setDraft((current) => ({ ...current, body: `${current.body}${token}` }))
      return
    }
    const start = input.selectionStart
    const end = input.selectionEnd
    setDraft((current) => ({
      ...current,
      body: `${current.body.slice(0, start)}${token}${current.body.slice(end)}`,
    }))
    window.requestAnimationFrame(() => {
      input.focus()
      input.setSelectionRange(start + token.length, start + token.length)
    })
  }

  const updateButton = (index: number, patch: Partial<TelegramMessageTemplateButton>) => {
    setDraft((current) => {
      const buttons = [...current.buttons]
      buttons[index] = { ...(buttons[index] ?? { label: '', url: '' }), ...patch }
      return { ...current, buttons }
    })
  }

  return (
    <SettingsCard className="bg-[hsl(var(--surface-soft)/0.18)]">
      <SectionTitle>{t('settings.telegram.templates.title')}</SectionTitle>
      <div className="grid gap-4 xl:grid-cols-[1.05fr_0.95fr]">
        <div className="space-y-4">
          <div className="grid gap-3 md:grid-cols-[1fr_auto]">
            <Field label={t('settings.telegram.templates.choose')}>
              <Select value={selectedKey} onChange={(event) => handleSelect(event.target.value)}>
                {options.map(({ key, template }) => (
                  <option key={key} value={key}>
                    {template.is_builtin ? `${template.name} preset` : template.name}
                  </option>
                ))}
                <option value="draft">{t('settings.telegram.templates.blank')}</option>
              </Select>
            </Field>
            <div className="flex items-end">
              <Button variant="secondary" size="sm" onClick={() => setDraft(emptyDraft())}>
                <Plus size={14} />
                {t('settings.telegram.templates.new')}
              </Button>
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <Field label={t('settings.telegram.templates.name')}>
              <Input
                value={draft.name}
                onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))}
              />
            </Field>
            <Field label={t('settings.telegram.templates.parseMode')}>
              <Select
                value={draft.parseMode}
                onChange={(event) => setDraft((current) => ({ ...current, parseMode: event.target.value }))}
              >
                <option value="plain">Plain text</option>
                <option value="markdown">Markdown</option>
                <option value="html">HTML</option>
              </Select>
            </Field>
          </div>

          <Field label={t('settings.telegram.templates.description')}>
            <Input
              value={draft.description}
              onChange={(event) => setDraft((current) => ({ ...current, description: event.target.value }))}
              placeholder={t('settings.telegram.templates.descriptionPlaceholder')}
            />
          </Field>

          <Field label={t('settings.telegram.templates.body')}>
            <Textarea
              ref={textareaRef}
              value={draft.body}
              rows={10}
              onChange={(event) => setDraft((current) => ({ ...current, body: event.target.value }))}
              className="font-mono text-[13px] leading-5"
            />
          </Field>

          <div className="flex flex-wrap gap-2">
            {macros.map((macro) => (
              <button
                key={macro.key}
                type="button"
                onClick={() => insertMacro(macro.key)}
                title={macro.sample}
                className="inline-flex items-center gap-1 rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.36)] px-2.5 py-1.5 text-xs text-muted-foreground transition hover:border-primary/25 hover:text-foreground"
              >
                <Copy size={12} />
                {`{{${macro.key}}}`}
              </button>
            ))}
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            {[0, 1].map((index) => (
              <div key={index} className="rounded-[14px] border border-border/60 bg-[hsl(var(--surface-soft)/0.16)] p-3">
                <div className="mb-2 text-xs font-semibold text-foreground">
                  {t('settings.telegram.templates.button')} {index + 1}
                </div>
                <div className="space-y-2">
                  <Input
                    value={draft.buttons[index]?.label ?? ''}
                    onChange={(event) => updateButton(index, { label: event.target.value })}
                    placeholder="Open chart"
                    size="sm"
                  />
                  <Input
                    value={draft.buttons[index]?.url ?? ''}
                    onChange={(event) => updateButton(index, { url: event.target.value })}
                    placeholder="https://..."
                    size="sm"
                  />
                </div>
              </div>
            ))}
          </div>

          {error ? (
            <div className="rounded-[14px] border border-[hsl(var(--tv-red)/0.35)] bg-[hsl(var(--tv-red)/0.08)] px-3 py-2 text-xs text-[hsl(var(--tv-red))]">
              {error}
            </div>
          ) : null}

          <SettingsActionBar note={t('settings.telegram.templates.note')}>
            <Button variant="secondary" size="sm" onClick={() => void refreshPreview()} disabled={loading}>
              <Eye size={14} />
              {t('settings.telegram.templates.preview')}
            </Button>
            {draft.id && !draft.isBuiltin ? (
              <Button variant="danger" size="sm" onClick={() => void handleDelete()} disabled={saving}>
                <Trash2 size={14} />
                {t('common.delete')}
              </Button>
            ) : null}
            <Button variant="primary" size="sm" onClick={() => void handleSave()} disabled={saving}>
              <Save size={14} />
              {saving ? t('common.saving') : t('settings.telegram.templates.save')}
            </Button>
          </SettingsActionBar>
        </div>

        <TelegramPreview preview={preview} />
      </div>
    </SettingsCard>
  )
}

function TelegramPreview({ preview }: { preview: TelegramRenderedMessagePreview | null }) {
  const { t } = useI18n()
  return (
    <div className="rounded-[18px] border border-border/60 bg-[#18222d] p-4 shadow-[inset_0_1px_0_hsl(0_0%_100%/0.04)]">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div>
          <div className="text-sm font-semibold text-white">{t('settings.telegram.templates.telegramPreview')}</div>
          <div className="mt-1 text-xs text-white/55">
            {preview ? `${preview.character_count}/4096` : t('common.loading')}
          </div>
        </div>
        <div className="rounded-full bg-[#2aabee] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-white">
          Telegram
        </div>
      </div>

      <div className="min-h-[420px] rounded-[16px] bg-[#0f1b24] p-4">
        <div className="ml-auto max-w-[92%] rounded-[18px] rounded-br-[6px] bg-[#2b5278] px-4 py-3 text-sm leading-5 text-white shadow-[0_12px_24px_rgb(0_0_0/0.18)]">
          <div className="whitespace-pre-wrap">{preview?.text ?? '...'}</div>
          <div className="mt-2 text-right text-[11px] text-white/55">10:40</div>
        </div>

        {preview?.buttons.length ? (
          <div className="ml-auto mt-2 grid max-w-[92%] gap-1.5">
            {preview.buttons.map((button) => (
              <div
                key={`${button.label}:${button.url}`}
                className="rounded-[12px] bg-[#24384a] px-3 py-2 text-center text-xs font-semibold text-[#64b5f6]"
              >
                {button.label}
              </div>
            ))}
          </div>
        ) : null}

        {preview?.warnings.length ? (
          <div className="mt-4 rounded-[14px] border border-amber-300/25 bg-amber-300/10 px-3 py-2 text-xs leading-5 text-amber-100">
            {preview.warnings.join('\n')}
          </div>
        ) : null}
      </div>
    </div>
  )
}

function templateToDraft(template: TelegramMessageTemplate): Draft {
  return {
    id: template.id ?? null,
    presetKey: template.preset_key ?? null,
    name: template.name,
    description: template.description,
    templateKind: template.template_kind,
    body: template.body,
    parseMode: template.parse_mode,
    buttons: template.buttons,
    isDefault: template.is_default,
    isEnabled: template.is_enabled,
    isBuiltin: template.is_builtin,
  }
}

function optionKey(template: TelegramMessageTemplate) {
  return template.id ? `custom:${template.id}` : `preset:${template.preset_key}`
}

function normalizedButtons(buttons: TelegramMessageTemplateButton[]) {
  return buttons.filter((button) => button.label.trim() && button.url.trim())
}

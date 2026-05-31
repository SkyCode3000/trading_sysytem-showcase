import { Eye, FileText, Image, List, MessageSquareText, Plus, Save, Send, Trash2, X } from 'lucide-react'
import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { shallow } from 'zustand/shallow'
import { useI18n } from '../../../i18n'
import {
  api,
  type TelegramMessageTemplate,
  type TelegramMessageTemplateButton,
  type TelegramRenderedMessagePreview,
  type TelegramTemplateMacro,
} from '../../../lib/api'
import { cn } from '../../../lib/cn'
import { useResponsiveLayout } from '../../../lib/responsiveLayout'
import { loadScripts, toScriptListItems } from '../../../lib/scriptCatalog'
import { runStrategyPreview, type StrategyPreviewRunState } from '../../../lib/strategyPreviewRunner'
import {
  buildWorkspacePreviewContext,
  type WorkspacePreviewContext,
} from '../../../lib/workspacePreviewContext'
import { useAppStore, type SavedScript } from '../../../store/appStore'
import { useNotificationsStore } from '../../../store/notificationsStore'
import Button from '../../ui/Button'
import AdaptivePaneTabs, { type AdaptivePaneTabItem } from '../../ui/AdaptivePaneTabs'
import Input from '../../ui/Input'
import Select from '../../ui/Select'
import Switch from '../../ui/Switch'
import { Field, SettingsActionBar, SettingsCard } from '../SettingsModalLayout'
import TelegramTemplateEditor from './TelegramTemplateEditor'

type Draft = {
  id: string | null
  presetKey: string | null
  name: string
  description: string
  templateKind: string
  body: string
  parseMode: string
  buttons: TelegramMessageTemplateButton[]
  includeChart: boolean
  isDefault: boolean
  isEnabled: boolean
  isBuiltin: boolean
}

type TemplateStudioView = 'templates' | 'editor' | 'preview'

const emptyDraft = (): Draft => ({
  id: null,
  presetKey: null,
  name: 'My signal template',
  description: '',
  templateKind: 'signal_card',
  body: [
    '<b>{{symbol}} / {{timeframe}}</b>',
    '<b>Signal:</b> <code>{{signal}}</code>',
    '<b>Strategy:</b> {{strategy_name}}',
    '<b>Price:</b> <code>{{price}}</code>',
    '',
    '{{delivery_notice}}',
  ].join('\n'),
  parseMode: 'html',
  buttons: [],
  includeChart: true,
  isDefault: false,
  isEnabled: true,
  isBuiltin: false,
})

export default function TelegramTemplateStudio({ canSendTest = true }: { canSendTest?: boolean }) {
  const { t } = useI18n()
  const layout = useResponsiveLayout()
  const storeTelegramChatId = useNotificationsStore((state) => state.settings?.channels.telegram_chat_id ?? null)
  const studioPreviewState = useAppStore(
    (state) => ({
      currentScript: state.currentScript,
      scriptMetadata: state.scriptMetadata,
      symbol: state.symbol,
      timeframe: state.timeframe,
      bars: state.bars,
      result: state.result,
      chartViewRange: state.chartViewRange,
      plotStyles: state.plotStyles,
      styleSettings: state.styleSettings,
      scripts: state.scripts,
    }),
    shallow,
  )
  const [templates, setTemplates] = useState<TelegramMessageTemplate[]>([])
  const [presets, setPresets] = useState<TelegramMessageTemplate[]>([])
  const [macros, setMacros] = useState<TelegramTemplateMacro[]>([])
  const [draft, setDraft] = useState<Draft>(emptyDraft)
  const [selectedStrategyId, setSelectedStrategyId] = useState('auto')
  const [strategyCatalog, setStrategyCatalog] = useState<SavedScript[]>([])
  const [previewRunState, setPreviewRunState] = useState<StrategyPreviewRunState | null>(null)
  const [previewRunLoading, setPreviewRunLoading] = useState(false)
  const [previewRunError, setPreviewRunError] = useState<string | null>(null)
  const [chartPreviewUrl, setChartPreviewUrl] = useState<string | null>(null)
  const [chartPreviewLoading, setChartPreviewLoading] = useState(false)
  const [serverPreview, setServerPreview] = useState<{
    key: string
    preview: TelegramRenderedMessagePreview
  } | null>(null)
  const [, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [sendingTest, setSendingTest] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [telegramChatIdFallback, setTelegramChatIdFallback] = useState<string | null>(null)
  const [compactView, setCompactView] = useState<TemplateStudioView>('editor')
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  const telegramChatId = storeTelegramChatId ?? telegramChatIdFallback
  const selectedStrategy = useMemo(
    () =>
      selectedStrategyId === 'auto'
        ? studioPreviewState.currentScript
        : strategyCatalog.find((script) => script.id === selectedStrategyId) ?? null,
    [selectedStrategyId, strategyCatalog, studioPreviewState.currentScript],
  )
  const needsPreviewRun =
    selectedStrategyId !== 'auto' && selectedStrategyId !== studioPreviewState.currentScript?.id
  const previewRunReady = !needsPreviewRun || Boolean(previewRunState)
  const effectivePreviewState = previewRunState ?? studioPreviewState
  const workspacePreview = useMemo<WorkspacePreviewContext>(
    () => buildWorkspacePreviewContext(effectivePreviewState, 'studio', selectedStrategy),
    [effectivePreviewState, selectedStrategy],
  )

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
    api
      .getNotificationSettings()
      .then((settings) => setTelegramChatIdFallback(settings.channels.telegram_chat_id ?? null))
      .catch(() => undefined)
  }, [loadTemplates])

  useEffect(() => {
    let disposed = false
    const localScripts = mergeScripts([
      ...(studioPreviewState.currentScript ? [studioPreviewState.currentScript] : []),
      ...studioPreviewState.scripts.filter((script) => (script.kind ?? 'strategy') === 'strategy'),
    ])
    if (localScripts.length > 0) {
      setStrategyCatalog(localScripts)
    }
    loadScripts({ kind: 'strategy', scope: 'visible', maxAgeMs: 60_000, limit: 200 })
      .then((scripts) => {
        if (disposed) return
        setStrategyCatalog(mergeScripts([...localScripts, ...toScriptListItems(scripts)]))
      })
      .catch(() => undefined)
    return () => {
      disposed = true
    }
  }, [studioPreviewState.currentScript, studioPreviewState.scripts])

  useEffect(() => {
    if (selectedStrategyId === 'auto' || selectedStrategyId === studioPreviewState.currentScript?.id) {
      setPreviewRunState(null)
      setPreviewRunLoading(false)
      setPreviewRunError(null)
      return
    }

    const controller = new AbortController()
    setPreviewRunState(null)
    setPreviewRunLoading(true)
    setPreviewRunError(null)
    runStrategyPreview({
      scriptId: selectedStrategyId,
      symbol: studioPreviewState.symbol,
      timeframe: studioPreviewState.timeframe,
      signal: controller.signal,
    })
      .then((state) => {
        setPreviewRunState(state)
      })
      .catch((nextError) => {
        if (isAbortLike(nextError)) return
        setPreviewRunState(null)
        setPreviewRunError(
          nextError instanceof Error ? nextError.message : 'Failed to render selected strategy preview.',
        )
      })
      .finally(() => {
        if (!controller.signal.aborted) setPreviewRunLoading(false)
      })

    return () => controller.abort()
  }, [
    selectedStrategyId,
    studioPreviewState.currentScript?.id,
    studioPreviewState.symbol,
    studioPreviewState.timeframe,
  ])

  const options = useMemo(
    () => [
      ...presets.map((template) => ({ key: optionKey(template), template })),
      ...templates.map((template) => ({ key: optionKey(template), template })),
    ],
    [presets, templates],
  )

  const selectedKey = draft.id
    ? `custom:${draft.id}`
    : draft.presetKey
      ? `preset:${draft.presetKey}`
      : 'draft'
  const isSavedCustomTemplate = Boolean(draft.id && !draft.isBuiltin)
  const templateStateLabel = isSavedCustomTemplate
    ? t('settings.telegram.templates.stateCustom')
    : draft.presetKey
      ? t('settings.telegram.templates.statePreset')
      : t('settings.telegram.templates.stateDraft')
  const templateStateCopy = isSavedCustomTemplate
    ? t('settings.telegram.templates.stateCustomCopy')
    : draft.presetKey
      ? t('settings.telegram.templates.statePresetCopy')
      : t('settings.telegram.templates.stateDraftCopy')
  const saveLabel = isSavedCustomTemplate
    ? t('settings.telegram.templates.update')
    : t('settings.telegram.templates.saveAsCustom')
  const buttonWarning = useMemo(
    () => (hasDraftButtonIssues(draft.buttons) ? t('settings.telegram.templates.buttonDraftWarning') : null),
    [draft.buttons, t],
  )
  const draftPreviewKey = useMemo(
    () => telegramDraftPreviewKey(draft, workspacePreview.key),
    [draft, workspacePreview.key],
  )
  const localPreview = useMemo(
    () => renderLocalTelegramPreview(draft, workspacePreview.sampleData),
    [draft, workspacePreview.sampleData],
  )
  const preview = serverPreview?.key === draftPreviewKey ? serverPreview.preview : localPreview
  const compactTabs: AdaptivePaneTabItem<TemplateStudioView>[] = [
    { id: 'templates', label: 'Templates', icon: <List size={14} /> },
    { id: 'editor', label: 'Editor', icon: <FileText size={14} /> },
    { id: 'preview', label: 'Preview', icon: <MessageSquareText size={14} /> },
  ]

  const refreshPreview = useCallback(async () => {
    setError(null)
    const requestKey = draftPreviewKey
    try {
      const response = await api.previewTelegramMessageTemplate({
        name: draft.name.trim() || emptyDraft().name,
        template_kind: draft.templateKind,
        body: draft.body,
        parse_mode: draft.parseMode,
        buttons: normalizedButtons(draft.buttons),
        settings: templateSettings(draft),
        sample_data: workspacePreview.sampleData,
      })
      setServerPreview({ key: requestKey, preview: response.preview })
      if (response.macros.length > 0) setMacros(response.macros)
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : t('settings.telegram.templates.previewError'))
    }
  }, [draft, draftPreviewKey, t, workspacePreview.sampleData])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void refreshPreview()
    }, 250)
    return () => window.clearTimeout(timer)
  }, [refreshPreview])

  useEffect(() => {
    if (!draft.includeChart || !workspacePreview.chartRenderPayload) {
      setChartPreviewLoading(false)
      setChartPreviewUrl((current) => {
        if (current) URL.revokeObjectURL(current)
        return null
      })
      return
    }

    let disposed = false
    let nextUrl: string | null = null
    const payload = workspacePreview.chartRenderPayload
    setChartPreviewLoading(true)
    const timer = window.setTimeout(() => {
      api
        .renderChartPreview({
          payload,
          width: 720,
          height: 405,
          device_scale: 1,
          wait_ms: 80,
        })
        .then((blob) => {
          if (disposed) return
          nextUrl = URL.createObjectURL(blob)
          setChartPreviewUrl((current) => {
            if (current) URL.revokeObjectURL(current)
            return nextUrl
          })
        })
        .catch(() => {
          if (!disposed) {
            setChartPreviewUrl((current) => {
              if (current) URL.revokeObjectURL(current)
              return null
            })
          }
        })
        .finally(() => {
          if (!disposed) setChartPreviewLoading(false)
        })
    }, 350)

    return () => {
      disposed = true
      window.clearTimeout(timer)
      if (nextUrl) URL.revokeObjectURL(nextUrl)
    }
  }, [draft.includeChart, workspacePreview.key, workspacePreview.chartRenderPayload])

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
    setNotice(null)
    try {
      const payload = {
        name: draft.name.trim() || emptyDraft().name,
        description: draft.description,
        template_kind: draft.templateKind,
        body: draft.body,
        parse_mode: draft.parseMode,
        buttons: normalizedButtons(draft.buttons),
        settings: templateSettings(draft),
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

  const handleSendTestPreview = async () => {
    if (!telegramChatId) {
      setError('Telegram chat_id is not configured. Link a bot chat first.')
      return
    }
    if (!previewRunReady) {
      setError('Selected strategy preview is still rendering. Try again in a moment.')
      return
    }
    setSendingTest(true)
    setError(null)
    setNotice(null)
    try {
      const chartRenderPayload = draft.includeChart ? workspacePreview.chartRenderPayload : null
      await api.sendTelegramMessageTemplateTest({
        template_id: draft.id ?? undefined,
        preset_key: draft.presetKey ?? undefined,
        name: draft.name,
        template_kind: draft.templateKind,
        body: draft.body,
        parse_mode: draft.parseMode,
        buttons: normalizedButtons(draft.buttons),
        settings: templateSettings(draft),
        sample_data: workspacePreview.sampleData,
        chat_id: telegramChatId,
        chart_render_payload: chartRenderPayload ?? undefined,
        chart_snapshot_filename: chartRenderPayload ? 'pine-telegram-preview.png' : undefined,
      })
      setNotice('Telegram preview test message sent.')
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : 'Failed to send Telegram preview test.')
    } finally {
      setSendingTest(false)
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

  const addButton = () => {
    setDraft((current) => ({ ...current, buttons: [...current.buttons, { label: '', url: '' }] }))
  }

  const removeButton = (index: number) => {
    setDraft((current) => ({
      ...current,
      buttons: current.buttons.filter((_, currentIndex) => currentIndex !== index),
    }))
  }

  return (
    <SettingsCard className="overflow-hidden rounded-[20px] bg-[linear-gradient(180deg,hsl(var(--surface-soft)/0.20),hsl(var(--surface)/0.72))] p-0">
      {layout.isCompact ? (
        <div className="border-b border-border/55 p-3">
          <AdaptivePaneTabs
            items={compactTabs}
            value={compactView}
            onChange={setCompactView}
            ariaLabel="Telegram template studio sections"
          />
        </div>
      ) : null}
      <div className="grid items-start xl:grid-cols-[280px_minmax(0,1fr)_minmax(320px,400px)] 2xl:grid-cols-[300px_minmax(0,1fr)_minmax(340px,420px)]">
        <aside
          className={cn(
            'border-b border-border/55 bg-[hsl(var(--surface-soft)/0.13)] p-4 xl:max-h-[calc(100dvh-104px)] xl:overflow-y-auto xl:border-b-0 xl:border-r',
            layout.isCompact && compactView !== 'templates' && 'hidden xl:block',
          )}
        >
          <div className="mb-4 flex min-h-[66px] items-center justify-between gap-3 rounded-[16px] border border-border/60 bg-[hsl(var(--surface-soft)/0.16)] p-3">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                {t('settings.telegram.templates.title')}
              </div>
              <div className="mt-1 text-xs text-muted-foreground">
                {templates.length + presets.length} {t('settings.telegram.templates.items')}
              </div>
            </div>
            <Button variant="secondary" size="sm" onClick={() => setDraft(emptyDraft())}>
              <Plus size={14} />
              {t('settings.telegram.templates.new')}
            </Button>
          </div>

          <div className="space-y-4">
            <TemplateListSection title={t('settings.telegram.templates.customTemplates')}>
              <TemplateListButton
                label={t('settings.telegram.templates.blank')}
                meta={t('settings.telegram.templates.stateDraft')}
                active={selectedKey === 'draft'}
                onClick={() => setDraft(emptyDraft())}
              />
              {templates.length ? (
                templates.map((template) => (
                  <TemplateListButton
                    key={optionKey(template)}
                    label={template.name}
                    meta={template.description || t('settings.telegram.templates.optionCustom')}
                    active={selectedKey === optionKey(template)}
                    onClick={() => handleSelect(optionKey(template))}
                  />
                ))
              ) : (
                <div className="rounded-[12px] border border-dashed border-border/70 px-3 py-3 text-xs leading-5 text-muted-foreground">
                  {t('settings.telegram.templates.noCustomTemplates')}
                </div>
              )}
            </TemplateListSection>

            <TemplateListSection title={t('settings.telegram.templates.presets')}>
              {presets.map((template) => (
                <TemplateListButton
                  key={optionKey(template)}
                  label={template.name}
                  meta={template.description || t('settings.telegram.templates.optionPreset')}
                  active={selectedKey === optionKey(template)}
                  onClick={() => handleSelect(optionKey(template))}
                />
              ))}
            </TemplateListSection>
          </div>
        </aside>

        <section
          className={cn(
            'min-w-0 space-y-4 border-b border-border/55 p-4 xl:border-b-0 xl:border-r',
            layout.isCompact && compactView !== 'editor' && 'hidden xl:block',
          )}
        >
          <div className="rounded-[16px] border border-border/60 bg-[hsl(var(--surface-soft)/0.16)] p-3">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <div className="text-sm font-semibold text-foreground">{draft.name || emptyDraft().name}</div>
              <span className="rounded-full border border-border/70 bg-[hsl(var(--surface-soft)/0.38)] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                {templateStateLabel}
              </span>
            </div>
            <div className="grid gap-3 lg:grid-cols-[minmax(260px,1fr)_180px_minmax(240px,0.55fr)]">
              <Field label={t('settings.telegram.templates.name')}>
                <Input
                  value={draft.name}
                  onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))}
                  placeholder={t('settings.telegram.templates.namePlaceholder')}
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
              <Field label="Preview strategy">
                <Select
                  value={selectedStrategyId}
                  onChange={(event) => setSelectedStrategyId(event.target.value)}
                >
                  <option value="auto">
                    Auto: {studioPreviewState.currentScript?.name || 'current Studio strategy'}
                  </option>
                  {strategyCatalog.map((script) => (
                    <option key={script.id} value={script.id}>
                      {script.name}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs leading-5 text-muted-foreground">
              <span>{templateStateCopy}</span>
              <span>{previewRunLoading ? 'Rendering selected strategy...' : workspacePreview.detail}</span>
            </div>
          </div>

          <Field label={t('settings.telegram.templates.description')}>
            <Input
              value={draft.description}
              onChange={(event) => setDraft((current) => ({ ...current, description: event.target.value }))}
              placeholder={t('settings.telegram.templates.descriptionPlaceholder')}
            />
          </Field>

          <div className="rounded-[14px] border border-border/60 bg-[hsl(var(--surface-soft)/0.16)] px-3 py-3">
            <Switch
              checked={draft.includeChart}
              onChange={(includeChart) => setDraft((current) => ({ ...current, includeChart }))}
              label={
                <span className="inline-flex items-center gap-2 text-sm font-semibold">
                  <Image size={15} />
                  {t('settings.telegram.templates.chartImage')}
                </span>
              }
            />
            <div className="mt-1 pl-11 text-xs leading-5 text-muted-foreground">
              {t('settings.telegram.templates.chartImageCopy')}
            </div>
          </div>

          <TelegramTemplateEditor
            value={draft.body}
            parseMode={draft.parseMode}
            macros={macros}
            textareaRef={textareaRef}
            onValueChange={(body) => setDraft((current) => ({ ...current, body }))}
            onParseModeChange={(parseMode) => setDraft((current) => ({ ...current, parseMode }))}
            onInsertMacro={insertMacro}
          />

          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="text-xs font-semibold uppercase text-muted-foreground">
                {t('settings.telegram.templates.buttons')}
              </div>
              <Button variant="secondary" size="sm" onClick={addButton}>
                <Plus size={14} />
                {t('settings.telegram.templates.addButton')}
              </Button>
            </div>

            {draft.buttons.length ? (
              <div className="space-y-2">
                {draft.buttons.map((button, index) => (
                  <div
                    key={index}
                    className="grid gap-2 rounded-[14px] border border-border/60 bg-[hsl(var(--surface-soft)/0.16)] p-3 md:grid-cols-[minmax(0,0.75fr)_minmax(0,1.25fr)_auto]"
                  >
                    <Input
                      value={button.label}
                      onChange={(event) => updateButton(index, { label: event.target.value })}
                      placeholder={t('settings.telegram.templates.buttonLabel')}
                      size="sm"
                    />
                    <Input
                      value={button.url}
                      onChange={(event) => updateButton(index, { url: event.target.value })}
                      placeholder="https://..."
                      size="sm"
                    />
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => removeButton(index)}
                      title={t('settings.telegram.templates.removeButton')}
                    >
                      <X size={14} />
                    </Button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-[14px] border border-dashed border-border/70 bg-[hsl(var(--surface-soft)/0.1)] px-3 py-4 text-xs text-muted-foreground">
                {t('settings.telegram.templates.noButtons')}
              </div>
            )}
          </div>

          {buttonWarning ? (
            <div className="rounded-[14px] border border-amber-300/25 bg-amber-300/10 px-3 py-2 text-xs leading-5 text-amber-100">
              {buttonWarning}
            </div>
          ) : null}

          {previewRunError ? (
            <div className="rounded-[14px] border border-[hsl(var(--tv-amber)/0.28)] bg-[hsl(var(--tv-amber)/0.08)] px-3 py-2 text-xs leading-5 text-foreground">
              {previewRunError}
            </div>
          ) : null}

          {error ? (
            <div className="rounded-[14px] border border-[hsl(var(--tv-red)/0.35)] bg-[hsl(var(--tv-red)/0.08)] px-3 py-2 text-xs text-[hsl(var(--tv-red))]">
              {error}
            </div>
          ) : null}

          {notice ? (
            <div className="rounded-[14px] border border-primary/20 bg-primary/10 px-3 py-2 text-xs text-primary">
              {notice}
            </div>
          ) : null}

          <SettingsActionBar note={t('settings.telegram.templates.note')}>
            {draft.id && !draft.isBuiltin ? (
              <Button variant="danger" size="sm" onClick={() => void handleDelete()} disabled={saving}>
                <Trash2 size={14} />
                {t('common.delete')}
              </Button>
            ) : null}
            <Button variant="primary" size="sm" onClick={() => void handleSave()} disabled={saving}>
              <Save size={14} />
              {saving ? t('common.saving') : saveLabel}
            </Button>
          </SettingsActionBar>
        </section>

        <aside
          className={cn(
            'w-full space-y-3 p-4 xl:max-h-[calc(100dvh-104px)] xl:overflow-y-auto',
            layout.isCompact && compactView !== 'preview' && 'hidden xl:block',
          )}
        >
          {canSendTest ? (
            <div className="rounded-[16px] border border-border/60 bg-[hsl(var(--surface-soft)/0.16)] px-4 py-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 text-xs leading-5 text-muted-foreground">
                  {telegramChatId ? `Will send to chat ${telegramChatId}.` : 'Link a Telegram chat before sending tests.'}
                </div>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => void handleSendTestPreview()}
                  disabled={sendingTest || !telegramChatId || !previewRunReady}
                >
                  <Send size={14} />
                  {sendingTest ? 'Sending...' : 'Send to Telegram'}
                </Button>
              </div>
            </div>
          ) : null}
          <TelegramPreview
            preview={preview}
            showChart={draft.includeChart}
            chartImageUrl={chartPreviewUrl}
            chartLoading={chartPreviewLoading || previewRunLoading}
            sourceLabel={workspacePreview.label}
          />
        </aside>
      </div>
    </SettingsCard>
  )
}

function TemplateListSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <div className="mb-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">{title}</div>
      <div className="space-y-2">{children}</div>
    </div>
  )
}

function TemplateListButton({
  label,
  meta,
  active,
  onClick,
}: {
  label: string
  meta: string
  active: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={[
        'block w-full rounded-[12px] border px-3 py-2 text-left transition',
        active
          ? 'border-primary/28 bg-[hsl(var(--primary)/0.12)] shadow-[inset_0_1px_0_hsl(var(--foreground)/0.04)]'
          : 'border-border/60 bg-[hsl(var(--surface-soft)/0.18)] hover:border-border hover:bg-[hsl(var(--surface-soft)/0.34)]',
      ].join(' ')}
    >
      <span className="block truncate text-sm font-semibold text-foreground">{label}</span>
      <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">{meta}</span>
    </button>
  )
}

const TelegramPreview = memo(function TelegramPreview({
  preview,
  showChart,
  chartImageUrl,
  chartLoading,
  sourceLabel,
}: {
  preview: TelegramRenderedMessagePreview | null
  showChart: boolean
  chartImageUrl: string | null
  chartLoading: boolean
  sourceLabel: string
}) {
  const { t } = useI18n()
  const shouldShowChart = showChart || Boolean(preview?.has_photo)
  return (
    <div className="rounded-[18px] border border-border/60 bg-[linear-gradient(180deg,hsl(var(--surface-soft)/0.42),hsl(var(--surface)/0.92))] p-3 shadow-[inset_0_1px_0_hsl(var(--foreground)/0.04)]">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div>
          <div className="text-sm font-semibold text-foreground">{t('settings.telegram.templates.telegramPreview')}</div>
          <div className="mt-1 text-xs text-muted-foreground">
            {preview ? `${preview.character_count}/4096` : t('common.loading')}
          </div>
          <div className="mt-0.5 truncate text-[11px] text-muted-foreground">{sourceLabel}</div>
        </div>
        <div className="rounded-full border border-primary/20 bg-[hsl(var(--primary)/0.12)] px-2.5 py-1 text-[10px] font-semibold uppercase text-[hsl(var(--primary))]">
          Telegram
        </div>
      </div>

      <div className="min-h-[280px] rounded-[16px] border border-border/45 bg-[linear-gradient(180deg,hsl(var(--surface-soft)/0.34),hsl(var(--surface-muted)/0.18))] p-3 sm:min-h-[360px]">
        <div className="mr-auto max-w-full overflow-hidden rounded-[16px] rounded-tl-[6px] border border-border/55 bg-[hsl(var(--surface)/0.94)] text-xs leading-5 text-foreground shadow-[0_14px_24px_hsl(var(--shadow)/0.16)] sm:max-w-[92%]">
          <div className="border-b border-border/45 px-4 py-2 text-xs font-semibold text-[hsl(var(--primary))]">
            Bot
          </div>
          {shouldShowChart ? (
            <TelegramChartSnapshotPreview imageUrl={chartImageUrl} loading={chartLoading} />
          ) : null}
          <div className="px-3 py-2.5">
            <div className="whitespace-pre-wrap">
              {preview ? renderTelegramPreviewText(preview.text, preview.parse_mode) : '...'}
            </div>
            <div className="mt-2 flex items-center justify-end gap-1.5 text-[11px] text-muted-foreground">
              <Eye size={12} />
              <span>4206</span>
              <span>10:40</span>
            </div>
          </div>
        </div>

        {preview?.buttons.length ? (
          <div className="mr-auto mt-2 grid max-w-full gap-1.5 sm:max-w-[92%]">
            {preview.buttons.map((button) => (
              <div
                key={`${button.label}:${button.url}`}
                className="rounded-[12px] border border-primary/18 bg-[hsl(var(--surface-soft)/0.72)] px-3 py-2 text-center text-xs font-semibold text-[hsl(var(--primary))]"
              >
                {button.label}
              </div>
            ))}
          </div>
        ) : null}

        {preview?.warnings.length ? (
          <div className="mt-4 rounded-[14px] border border-[hsl(var(--tv-amber)/0.3)] bg-[hsl(var(--tv-amber)/0.10)] px-3 py-2 text-xs leading-5 text-foreground">
            {preview.warnings.join('\n')}
          </div>
        ) : null}
      </div>
    </div>
  )
})

const TelegramChartSnapshotPreview = memo(function TelegramChartSnapshotPreview({
  imageUrl,
  loading,
}: {
  imageUrl: string | null
  loading: boolean
}) {
  const candles = [
    { x: 42, open: 130, close: 112, high: 142, low: 104 },
    { x: 64, open: 116, close: 126, high: 134, low: 108 },
    { x: 86, open: 128, close: 108, high: 138, low: 102 },
    { x: 108, open: 105, close: 82, high: 112, low: 76 },
    { x: 130, open: 80, close: 94, high: 101, low: 74 },
    { x: 152, open: 96, close: 68, high: 103, low: 61 },
    { x: 174, open: 70, close: 54, high: 77, low: 49 },
    { x: 196, open: 57, close: 76, high: 83, low: 50 },
    { x: 218, open: 78, close: 48, high: 86, low: 43 },
    { x: 240, open: 45, close: 36, high: 53, low: 31 },
    { x: 262, open: 38, close: 62, high: 70, low: 34 },
    { x: 284, open: 64, close: 44, high: 72, low: 39 },
    { x: 306, open: 42, close: 28, high: 48, low: 22 },
  ]
  const volumes = [30, 22, 36, 52, 42, 64, 72, 38, 86, 75, 44, 58, 68]

  return (
    <div className="relative aspect-[16/9] overflow-hidden bg-[#0b1220]">
      {imageUrl ? (
        <img
          src={imageUrl}
          alt=""
          className="absolute inset-0 h-full w-full object-cover"
          draggable={false}
        />
      ) : null}
      {loading ? (
        <div className="absolute inset-0 z-10 grid place-items-center bg-black/20 text-[11px] font-semibold uppercase tracking-[0.12em] text-white/70">
          Rendering
        </div>
      ) : null}
      {imageUrl ? null : (
      <svg className="absolute inset-0 h-full w-full" viewBox="0 0 360 202" preserveAspectRatio="none">
        <defs>
          <linearGradient id="telegramChartBg" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="#111827" />
            <stop offset="58%" stopColor="#0b1220" />
            <stop offset="100%" stopColor="#061017" />
          </linearGradient>
          <filter id="telegramChartGlow" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="2.5" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
        <rect width="360" height="202" fill="url(#telegramChartBg)" />
        {[22, 62, 102, 142, 182].map((y) => (
          <line key={`h-${y}`} x1="0" x2="360" y1={y} y2={y} stroke="rgba(148,163,184,0.14)" />
        ))}
        {[40, 80, 120, 160, 200, 240, 280, 320].map((x) => (
          <line key={`v-${x}`} x1={x} x2={x} y1="0" y2="202" stroke="rgba(148,163,184,0.11)" />
        ))}
        <path
          d="M28 124 C56 115 72 118 98 103 C124 88 140 94 166 80 C194 64 212 72 238 54 C266 34 292 46 326 28"
          fill="none"
          stroke="#60a5fa"
          strokeWidth="2"
          strokeLinecap="round"
          filter="url(#telegramChartGlow)"
        />
        <path
          d="M28 146 C58 134 88 137 116 122 C148 105 172 112 198 94 C226 74 254 82 326 58"
          fill="none"
          stroke="#f59e0b"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <path
          d="M30 96 C74 126 104 116 146 84 C188 48 226 74 260 58 C290 42 310 35 332 26"
          fill="none"
          stroke="rgba(168,85,247,0.75)"
          strokeWidth="1.2"
          strokeDasharray="4 5"
          strokeLinecap="round"
        />
        <line x1="24" x2="336" y1="82" y2="82" stroke="rgba(34,197,94,0.45)" strokeDasharray="5 5" />
        <line x1="24" x2="336" y1="132" y2="132" stroke="rgba(239,68,68,0.42)" strokeDasharray="5 5" />
        {volumes.map((height, index) => (
          <rect
            key={`vol-${index}`}
            x={34 + index * 22}
            y={184 - height * 0.38}
            width="9"
            height={height * 0.38}
            rx="2"
            fill={index % 3 === 2 ? 'rgba(239,68,68,0.36)' : 'rgba(45,212,191,0.32)'}
          />
        ))}
        {candles.map((candle, index) => {
          const up = candle.close < candle.open
          const top = Math.min(candle.open, candle.close)
          const height = Math.max(Math.abs(candle.open - candle.close), 4)
          return (
            <g key={`candle-${index}`}>
              <line
                x1={candle.x}
                x2={candle.x}
                y1={candle.high}
                y2={candle.low}
                stroke={up ? '#2dd4bf' : '#ef4444'}
                strokeWidth="2"
                strokeLinecap="round"
              />
              <rect
                x={candle.x - 5}
                y={top}
                width="10"
                height={height}
                rx="2"
                fill={up ? '#2dd4bf' : '#ef4444'}
              />
            </g>
          )
        })}
        <g filter="url(#telegramChartGlow)">
          <path d="M110 82 L102 96 L118 96 Z" fill="#22c55e" />
          <rect x="82" y="56" width="58" height="20" rx="6" fill="rgba(34,197,94,0.92)" />
          <text x="111" y="70" textAnchor="middle" fontSize="10" fontWeight="700" fill="white">
            BUY
          </text>
          <path d="M284 48 L276 34 L292 34 Z" fill="#ef4444" />
          <rect x="254" y="54" width="62" height="20" rx="6" fill="rgba(239,68,68,0.92)" />
          <text x="285" y="68" textAnchor="middle" fontSize="10" fontWeight="700" fill="white">
            EXIT
          </text>
        </g>
        <rect x="12" y="10" width="92" height="24" rx="7" fill="rgba(0,0,0,0.42)" />
        <text x="22" y="26" fontSize="11" fontWeight="700" fill="white">
          BTCUSDT 15m
        </text>
        <rect x="262" y="10" width="78" height="24" rx="7" fill="rgba(96,165,250,0.16)" stroke="rgba(96,165,250,0.32)" />
        <text x="301" y="26" textAnchor="middle" fontSize="10" fontWeight="700" fill="#bfdbfe">
          EMA + RSI
        </text>
      </svg>
      )}
    </div>
  )
})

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
    includeChart: settingBool(
      template.settings,
      'include_chart_snapshot',
      template.template_kind === 'signal_card',
    ),
    isDefault: template.is_default,
    isEnabled: template.is_enabled,
    isBuiltin: template.is_builtin,
  }
}

function optionKey(template: TelegramMessageTemplate) {
  return template.id ? `custom:${template.id}` : `preset:${template.preset_key}`
}

function mergeScripts(scripts: SavedScript[]) {
  const seen = new Set<string>()
  const merged: SavedScript[] = []
  for (const script of scripts) {
    if (!script.id || seen.has(script.id)) continue
    seen.add(script.id)
    merged.push(script)
  }
  return merged.sort((a, b) => a.name.localeCompare(b.name))
}

function isAbortLike(error: unknown) {
  if (!(error instanceof Error)) return false
  return error.name === 'AbortError' || error.name === 'CanceledError'
}

function normalizedButtons(buttons: TelegramMessageTemplateButton[]) {
  return buttons
    .map((button) => ({ label: button.label.trim(), url: button.url.trim() }))
    .filter((button) => button.label && isAbsoluteUrl(button.url))
}

function hasDraftButtonIssues(buttons: TelegramMessageTemplateButton[]) {
  return buttons.some((button) => {
    const label = button.label.trim()
    const url = button.url.trim()
    if (!label && !url) return false
    return !label || !isAbsoluteUrl(url)
  })
}

function templateSettings(draft: Draft) {
  return {
    include_chart_snapshot: draft.includeChart,
  }
}

function settingBool(settings: Record<string, unknown>, key: string, fallback: boolean) {
  const value = settings[key]
  return typeof value === 'boolean' ? value : fallback
}

function isAbsoluteUrl(value: string) {
  return value.startsWith('https://') || value.startsWith('http://')
}

function telegramDraftPreviewKey(draft: Draft, contextKey: string) {
  return JSON.stringify({
    template_kind: draft.templateKind,
    body: draft.body,
    parse_mode: draft.parseMode,
    buttons: normalizedButtons(draft.buttons),
    settings: templateSettings(draft),
    context: contextKey,
  })
}

function renderLocalTelegramPreview(
  draft: Draft,
  sampleData: Record<string, string>,
): TelegramRenderedMessagePreview {
  const unknown = new Set<string>()
  const text = renderLocalTemplateBody(draft.body, unknown, sampleData)
  const warnings = Array.from(unknown).map((key) => `Unknown macro: ${key}`)
  if (text.includes('Trade executed')) {
    warnings.push('Message says trade executed; keep Telegram signal delivery separate from execution.')
  }

  return {
    text,
    parse_mode: draft.parseMode,
    buttons: normalizedButtons(draft.buttons),
    has_photo: draft.includeChart,
    character_count: Array.from(text).length,
    warnings,
    telegram_limits: {
      message_text: 4096,
      buttons: 100,
      photo_caption: 1024,
      parse_modes: ['plain', 'markdown', 'html'],
      source: 'local',
    },
  }
}

function renderLocalTemplateBody(
  body: string,
  unknown: Set<string>,
  sampleData: Record<string, string>,
) {
  return body.replace(/\{\{\s*([^}]+?)\s*\}\}/g, (match, rawKey) => {
    const key = String(rawKey).trim()
    const value = sampleData[key]
    if (value === undefined) {
      unknown.add(key)
      return match
    }
    return value
  })
}

type PreviewPattern = {
  regex: RegExp
  render: (match: RegExpExecArray, children: ReactNode[], key: string) => ReactNode
}

function renderTelegramPreviewText(text: string, parseMode: string) {
  if (parseMode === 'html') return renderPreviewPatterns(text, htmlPreviewPatterns(), 'html')
  if (parseMode === 'markdown') return renderPreviewPatterns(text, markdownPreviewPatterns(), 'markdown')
  return text
}

function renderPreviewPatterns(text: string, patterns: PreviewPattern[], keyPrefix: string): ReactNode[] {
  if (!patterns.length || !text) return text ? [text] : []

  const [pattern, ...rest] = patterns
  const nodes: ReactNode[] = []
  let lastIndex = 0
  let match: RegExpExecArray | null
  pattern.regex.lastIndex = 0

  while ((match = pattern.regex.exec(text))) {
    if (match.index > lastIndex) {
      nodes.push(...renderPreviewPatterns(text.slice(lastIndex, match.index), rest, `${keyPrefix}-${lastIndex}`))
    }
    const children = renderPreviewPatterns(match[1] ?? '', rest, `${keyPrefix}-${match.index}-child`)
    nodes.push(pattern.render(match, children, `${keyPrefix}-${match.index}`))
    lastIndex = match.index + match[0].length
  }

  if (lastIndex < text.length) {
    nodes.push(...renderPreviewPatterns(text.slice(lastIndex), rest, `${keyPrefix}-${lastIndex}`))
  }

  return nodes
}

function markdownPreviewPatterns(): PreviewPattern[] {
  return [
    {
      regex: /```(?:\w+)?\n?([\s\S]*?)```/g,
      render: (match, _children, key) => (
        <code
          key={key}
          className="my-1 block rounded-md border border-border/45 bg-[hsl(var(--surface-soft)/0.86)] px-2 py-1 font-mono text-[12px] text-foreground"
        >
          {match[1]}
        </code>
      ),
    },
    {
      regex: /`([^`\n]+)`/g,
      render: (match, _children, key) => (
        <code
          key={key}
          className="rounded border border-border/45 bg-[hsl(var(--surface-soft)/0.86)] px-1 py-0.5 font-mono text-[12px] text-foreground"
        >
          {match[1]}
        </code>
      ),
    },
    {
      regex: /\[([^\]\n]+)\]\((https?:\/\/[^)\s]+)\)/g,
      render: (match, children, key) => (
        <span key={key} className="font-semibold text-[#8fd3ff] underline decoration-[#8fd3ff]/50">
          {children.length ? children : match[1]}
        </span>
      ),
    },
    { regex: /\|\|([\s\S]+?)\|\|/g, render: (_match, children, key) => <Spoiler key={key}>{children}</Spoiler> },
    { regex: /__([\s\S]+?)__/g, render: (_match, children, key) => <u key={key}>{children}</u> },
    { regex: /\*([^*\n]+)\*/g, render: (_match, children, key) => <strong key={key}>{children}</strong> },
    { regex: /~([^~\n]+)~/g, render: (_match, children, key) => <s key={key}>{children}</s> },
    { regex: /_([^_\n]+)_/g, render: (_match, children, key) => <em key={key}>{children}</em> },
  ]
}

function htmlPreviewPatterns(): PreviewPattern[] {
  return [
    {
      regex: /<pre(?:\s[^>]*)?>([\s\S]*?)<\/pre>/gi,
      render: (match, _children, key) => (
        <code
          key={key}
          className="my-1 block rounded-md border border-border/45 bg-[hsl(var(--surface-soft)/0.86)] px-2 py-1 font-mono text-[12px] text-foreground"
        >
          {match[1]}
        </code>
      ),
    },
    {
      regex: /<code(?:\s[^>]*)?>([\s\S]*?)<\/code>/gi,
      render: (match, _children, key) => (
        <code
          key={key}
          className="rounded border border-border/45 bg-[hsl(var(--surface-soft)/0.86)] px-1 py-0.5 font-mono text-[12px] text-foreground"
        >
          {match[1]}
        </code>
      ),
    },
    {
      regex: /<a\s+[^>]*href=["'](https?:\/\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi,
      render: (match, _children, key) => (
        <span key={key} className="font-semibold text-[#8fd3ff] underline decoration-[#8fd3ff]/50">
          {match[2]}
        </span>
      ),
    },
    {
      regex: /<span\s+[^>]*class=["'][^"']*\btg-spoiler\b[^"']*["'][^>]*>([\s\S]*?)<\/span>/gi,
      render: (_match, children, key) => <Spoiler key={key}>{children}</Spoiler>,
    },
    { regex: /<(?:b|strong)(?:\s[^>]*)?>([\s\S]*?)<\/(?:b|strong)>/gi, render: (_match, children, key) => <strong key={key}>{children}</strong> },
    { regex: /<(?:i|em)(?:\s[^>]*)?>([\s\S]*?)<\/(?:i|em)>/gi, render: (_match, children, key) => <em key={key}>{children}</em> },
    { regex: /<u(?:\s[^>]*)?>([\s\S]*?)<\/u>/gi, render: (_match, children, key) => <u key={key}>{children}</u> },
    { regex: /<(?:s|strike|del)(?:\s[^>]*)?>([\s\S]*?)<\/(?:s|strike|del)>/gi, render: (_match, children, key) => <s key={key}>{children}</s> },
  ]
}

function Spoiler({ children }: { children: ReactNode }) {
  return <span className="rounded bg-white/18 px-1 text-white/75">{children}</span>
}

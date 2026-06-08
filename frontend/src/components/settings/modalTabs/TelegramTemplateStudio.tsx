import { FileText, Image, List, MessageSquareText, Plus, Save, Send, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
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
import TelegramTemplateButtonsEditor from './TelegramTemplateButtonsEditor'
import TelegramTemplateEditor from './TelegramTemplateEditor'
import { TelegramTemplateListButton, TelegramTemplateListSection } from './TelegramTemplateList'
import TelegramTemplatePreview from './TelegramTemplatePreview'
import {
  buildTelegramDraftPreviewKey as telegramDraftPreviewKey,
  createEmptyTelegramTemplateDraft as emptyDraft,
  getTelegramTemplateDraftSelectionKey,
  hasTelegramTemplateButtonIssues as hasDraftButtonIssues,
  isAbortLikeError as isAbortLike,
  isSavedTelegramCustomTemplate,
  mergeSavedStrategyScripts as mergeScripts,
  normalizeTelegramTemplateButtons as normalizedButtons,
  renderLocalTelegramTemplatePreview as renderLocalTelegramPreview,
  telegramTemplateOptionKey as optionKey,
  telegramTemplateSettings as templateSettings,
  telegramTemplateToDraft as templateToDraft,
  type TelegramTemplateDraft,
} from './telegramTemplateDraft'

type TemplateStudioView = 'templates' | 'editor' | 'preview'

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
  const [draft, setDraft] = useState<TelegramTemplateDraft>(emptyDraft)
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

  const selectedKey = getTelegramTemplateDraftSelectionKey(draft)
  const isSavedCustomTemplate = isSavedTelegramCustomTemplate(draft)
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
            <TelegramTemplateListSection title={t('settings.telegram.templates.customTemplates')}>
              <TelegramTemplateListButton
                label={t('settings.telegram.templates.blank')}
                meta={t('settings.telegram.templates.stateDraft')}
                active={selectedKey === 'draft'}
                onClick={() => setDraft(emptyDraft())}
              />
              {templates.length ? (
                templates.map((template) => (
                  <TelegramTemplateListButton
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
            </TelegramTemplateListSection>

            <TelegramTemplateListSection title={t('settings.telegram.templates.presets')}>
              {presets.map((template) => (
                <TelegramTemplateListButton
                  key={optionKey(template)}
                  label={template.name}
                  meta={template.description || t('settings.telegram.templates.optionPreset')}
                  active={selectedKey === optionKey(template)}
                  onClick={() => handleSelect(optionKey(template))}
                />
              ))}
            </TelegramTemplateListSection>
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

          <TelegramTemplateButtonsEditor
            buttons={draft.buttons}
            warning={buttonWarning}
            labels={{
              title: t('settings.telegram.templates.buttons'),
              add: t('settings.telegram.templates.addButton'),
              labelPlaceholder: t('settings.telegram.templates.buttonLabel'),
              remove: t('settings.telegram.templates.removeButton'),
              empty: t('settings.telegram.templates.noButtons'),
            }}
            onAdd={addButton}
            onRemove={removeButton}
            onUpdate={updateButton}
          />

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
          <TelegramTemplatePreview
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

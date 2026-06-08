import type {
  TelegramMessageTemplate,
  TelegramMessageTemplateButton,
  TelegramRenderedMessagePreview,
} from '../../../lib/api'
import type { SavedScript } from '../../../store/appStore'

export type TelegramTemplateDraft = {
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

export const TELEGRAM_TEMPLATE_DEFAULT_NAME = 'My signal template'

const DEFAULT_SIGNAL_TEMPLATE_BODY = [
  '<b>{{symbol}} / {{timeframe}}</b>',
  '<b>Signal:</b> <code>{{signal}}</code>',
  '<b>Strategy:</b> {{strategy_name}}',
  '<b>Price:</b> <code>{{price}}</code>',
  '',
  '{{delivery_notice}}',
].join('\n')

export function createEmptyTelegramTemplateDraft(): TelegramTemplateDraft {
  return {
    id: null,
    presetKey: null,
    name: TELEGRAM_TEMPLATE_DEFAULT_NAME,
    description: '',
    templateKind: 'signal_card',
    body: DEFAULT_SIGNAL_TEMPLATE_BODY,
    parseMode: 'html',
    buttons: [],
    includeChart: true,
    isDefault: false,
    isEnabled: true,
    isBuiltin: false,
  }
}

export function telegramTemplateToDraft(template: TelegramMessageTemplate): TelegramTemplateDraft {
  return {
    id: template.id ?? null,
    presetKey: template.preset_key ?? null,
    name: template.name,
    description: template.description,
    templateKind: template.template_kind,
    body: template.body,
    parseMode: template.parse_mode,
    buttons: template.buttons.map((button) => ({ ...button })),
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

export function telegramTemplateOptionKey(template: TelegramMessageTemplate) {
  return template.id ? `custom:${template.id}` : `preset:${template.preset_key}`
}

export function getTelegramTemplateDraftSelectionKey(draft: TelegramTemplateDraft) {
  if (draft.id) return `custom:${draft.id}`
  if (draft.presetKey) return `preset:${draft.presetKey}`
  return 'draft'
}

export function isSavedTelegramCustomTemplate(draft: TelegramTemplateDraft) {
  return Boolean(draft.id && !draft.isBuiltin)
}

export function mergeSavedStrategyScripts(scripts: SavedScript[]) {
  const seen = new Set<string>()
  const merged: SavedScript[] = []
  for (const script of scripts) {
    if (!script.id || seen.has(script.id)) continue
    seen.add(script.id)
    merged.push(script)
  }
  return merged.sort((a, b) => a.name.localeCompare(b.name))
}

export function isAbortLikeError(error: unknown) {
  if (!(error instanceof Error)) return false
  return error.name === 'AbortError' || error.name === 'CanceledError'
}

export function normalizeTelegramTemplateButtons(buttons: TelegramMessageTemplateButton[]) {
  return buttons
    .map((button) => ({ label: button.label.trim(), url: button.url.trim() }))
    .filter((button) => button.label && isAbsoluteUrl(button.url))
}

export function hasTelegramTemplateButtonIssues(buttons: TelegramMessageTemplateButton[]) {
  return buttons.some((button) => {
    const label = button.label.trim()
    const url = button.url.trim()
    if (!label && !url) return false
    return !label || !isAbsoluteUrl(url)
  })
}

export function telegramTemplateSettings(draft: TelegramTemplateDraft) {
  return {
    include_chart_snapshot: draft.includeChart,
  }
}

export function buildTelegramDraftPreviewKey(draft: TelegramTemplateDraft, contextKey: string) {
  return JSON.stringify({
    template_kind: draft.templateKind,
    body: draft.body,
    parse_mode: draft.parseMode,
    buttons: normalizeTelegramTemplateButtons(draft.buttons),
    settings: telegramTemplateSettings(draft),
    context: contextKey,
  })
}

export function renderLocalTelegramTemplatePreview(
  draft: TelegramTemplateDraft,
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
    buttons: normalizeTelegramTemplateButtons(draft.buttons),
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

function settingBool(settings: Record<string, unknown>, key: string, fallback: boolean) {
  const value = settings[key]
  return typeof value === 'boolean' ? value : fallback
}

function isAbsoluteUrl(value: string) {
  return value.startsWith('https://') || value.startsWith('http://')
}

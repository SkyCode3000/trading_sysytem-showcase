import { useCallback, type RefObject } from 'react'
import { useI18n } from '../../../i18n'
import type { TelegramTemplateMacro } from '../../../lib/api'
import { Field } from '../SettingsModalLayout'
import TelegramTemplateBodyEditor from './TelegramTemplateBodyEditor'
import {
  formatTelegramTemplateRange,
  insertTextAtRange,
  normalizeTelegramTemplateParseMode,
  type TelegramTemplateFormatCommand,
} from './TelegramTemplateEditorModel'
import TelegramTemplateEditorToolbar from './TelegramTemplateEditorToolbar'
import TelegramTemplateMacroBar from './TelegramTemplateMacroBar'

type TelegramTemplateEditorProps = {
  value: string
  parseMode: string
  macros: TelegramTemplateMacro[]
  textareaRef: RefObject<HTMLTextAreaElement>
  onValueChange: (value: string) => void
  onParseModeChange: (value: string) => void
  onInsertMacro: (key: string) => void
}

export default function TelegramTemplateEditor({
  value,
  parseMode,
  macros,
  textareaRef,
  onValueChange,
  onParseModeChange,
  onInsertMacro,
}: TelegramTemplateEditorProps) {
  const { t } = useI18n()
  const normalizedMode = normalizeTelegramTemplateParseMode(parseMode)

  const applyFormat = useCallback(
    (command: TelegramTemplateFormatCommand) => {
      const input = textareaRef.current
      const nextMode = normalizedMode === 'plain' ? 'markdown' : normalizedMode
      if (nextMode !== normalizedMode) onParseModeChange(nextMode)

      const start = input?.selectionStart ?? value.length
      const end = input?.selectionEnd ?? value.length
      const formatted = formatTelegramTemplateRange(command, nextMode, value, start, end)
      onValueChange(formatted.value)

      window.requestAnimationFrame(() => {
        input?.focus()
        input?.setSelectionRange(formatted.selectionStart, formatted.selectionEnd)
      })
    },
    [normalizedMode, onParseModeChange, onValueChange, textareaRef, value],
  )

  const insertEmoji = useCallback(
    (emoji: string) => {
      const input = textareaRef.current
      const start = input?.selectionStart ?? value.length
      const end = input?.selectionEnd ?? value.length
      const next = insertTextAtRange(value, start, end, emoji)
      onValueChange(next.value)
      window.requestAnimationFrame(() => {
        input?.focus()
        input?.setSelectionRange(next.selectionStart, next.selectionEnd)
      })
    },
    [onValueChange, textareaRef, value],
  )

  return (
    <Field label={t('settings.telegram.templates.body')}>
      <div className="overflow-hidden rounded-[14px] border border-border/70 bg-[hsl(var(--surface-soft)/0.24)] shadow-[inset_0_1px_0_hsl(var(--foreground)/0.04)]">
        <TelegramTemplateEditorToolbar
          parseMode={normalizedMode}
          onFormat={applyFormat}
          onInsertEmoji={insertEmoji}
        />
        <TelegramTemplateBodyEditor
          value={value}
          parseMode={normalizedMode}
          textareaRef={textareaRef}
          onValueChange={onValueChange}
        />
        <TelegramTemplateMacroBar macros={macros} onInsertMacro={onInsertMacro} />
      </div>
    </Field>
  )
}

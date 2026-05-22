import { DiffEditor } from '@monaco-editor/react'
import { useEffect, useMemo, useState } from 'react'
import { useI18n } from '../i18n'
import {
  buildHistoryLabel,
  listHistoryEntries,
  type ScriptHistoryEntry,
} from '../lib/editorHistory'
import Button from './ui/Button'
import Modal from './ui/Modal'
import Select from './ui/Select'

type EditorHistoryModalProps = {
  open: boolean
  onClose: () => void
  monacoTheme: string
  currentCode: string
  currentScriptId?: string | null
  currentScriptName?: string | null
  scriptTitle?: string | null
}

export default function EditorHistoryModal({
  open,
  onClose,
  monacoTheme,
  currentCode,
  currentScriptId,
  currentScriptName,
  scriptTitle,
}: EditorHistoryModalProps) {
  const { t } = useI18n()
  const [historyEntries, setHistoryEntries] = useState<ScriptHistoryEntry[]>([])
  const [historyFromId, setHistoryFromId] = useState('current')
  const [historyToId, setHistoryToId] = useState('current')

  useEffect(() => {
    if (!open) return
    const entries = listHistoryEntries(
      currentScriptId ?? null,
      currentScriptName ?? scriptTitle ?? t('editor.historyModal.unsaved')
    )
    setHistoryEntries(entries)
    const defaultTo = entries[0]?.id ?? 'current'
    setHistoryFromId('current')
    setHistoryToId(defaultTo)
  }, [open, currentScriptId, currentScriptName, scriptTitle])

  const historyOptions = useMemo(() => {
    const currentLabel = currentScriptName
      ? t('editor.historyModal.currentNamed', { name: currentScriptName })
      : t('editor.historyModal.currentUnsaved')
    const currentEntry = { id: 'current', label: currentLabel, code: currentCode }
    const saved = historyEntries.map((entry) => ({
      id: entry.id,
      label: buildHistoryLabel(entry),
      code: entry.code,
    }))
    return [currentEntry, ...saved]
  }, [currentCode, currentScriptName, historyEntries])

  const historyLookup = useMemo(
    () => new Map(historyOptions.map((entry) => [entry.id, entry])),
    [historyOptions]
  )
  const historyFrom = historyLookup.get(historyFromId) ?? historyOptions[0]
  const historyTo = historyLookup.get(historyToId) ?? historyOptions[0]

  return (
    <Modal
      open={open}
      onClose={onClose}
      ariaLabelledBy="history-title"
      panelClassName="p-4 w-[95vw] max-w-5xl"
    >
      <div className="flex flex-wrap items-start justify-between gap-4 mb-3">
        <div>
          <h3 id="history-title" className="font-bold">
            {t('editor.historyModal.title')}
          </h3>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex flex-col gap-1">
            <span className="text-[11px] text-muted-foreground">{t('editor.historyModal.from')}</span>
            <Select
              value={historyFromId}
              onChange={(e) => setHistoryFromId(e.target.value)}
              className="px-2 py-1 text-xs"
            >
              {historyOptions.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.label}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-[11px] text-muted-foreground">{t('editor.historyModal.to')}</span>
            <Select
              value={historyToId}
              onChange={(e) => setHistoryToId(e.target.value)}
              className="px-2 py-1 text-xs"
            >
              {historyOptions.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.label}
                </option>
              ))}
            </Select>
          </div>
        </div>
      </div>

      {historyEntries.length === 0 ? (
        <div className="text-sm text-muted-foreground">
          {t('editor.historyModal.empty')}
        </div>
      ) : (
        <div className="h-[420px] border border-border rounded overflow-hidden">
          <DiffEditor
            height="100%"
            original={historyFrom?.code ?? ''}
            modified={historyTo?.code ?? ''}
            language="pine"
            theme={monacoTheme}
            options={{
              readOnly: true,
              renderSideBySide: true,
              minimap: { enabled: false },
              scrollBeyondLastLine: false,
              wordWrap: 'on',
            }}
          />
        </div>
      )}

      <div className="flex items-center justify-end mt-4">
        <Button onClick={onClose} variant="secondary" size="sm">
          {t('common.close')}
        </Button>
      </div>
    </Modal>
  )
}

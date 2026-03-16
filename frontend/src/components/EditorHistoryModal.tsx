import { DiffEditor } from '@monaco-editor/react'
import { useEffect, useMemo, useState } from 'react'
import {
  buildHistoryLabel,
  listHistoryEntries,
  type StrategyHistoryEntry,
} from '../lib/editorHistory'
import Button from './ui/Button'
import Modal from './ui/Modal'
import Select from './ui/Select'

type EditorHistoryModalProps = {
  open: boolean
  onClose: () => void
  monacoTheme: string
  currentCode: string
  currentStrategyId?: string | null
  currentStrategyName?: string | null
  scriptTitle?: string | null
}

export default function EditorHistoryModal({
  open,
  onClose,
  monacoTheme,
  currentCode,
  currentStrategyId,
  currentStrategyName,
  scriptTitle,
}: EditorHistoryModalProps) {
  const [historyEntries, setHistoryEntries] = useState<StrategyHistoryEntry[]>([])
  const [historyFromId, setHistoryFromId] = useState('current')
  const [historyToId, setHistoryToId] = useState('current')

  useEffect(() => {
    if (!open) return
    const entries = listHistoryEntries(
      currentStrategyId ?? null,
      currentStrategyName ?? scriptTitle ?? 'Unsaved'
    )
    setHistoryEntries(entries)
    const defaultTo = entries[0]?.id ?? 'current'
    setHistoryFromId('current')
    setHistoryToId(defaultTo)
  }, [open, currentStrategyId, currentStrategyName, scriptTitle])

  const historyOptions = useMemo(() => {
    const currentLabel = currentStrategyName
      ? `Current (${currentStrategyName})`
      : 'Current (unsaved)'
    const currentEntry = { id: 'current', label: currentLabel, code: currentCode }
    const saved = historyEntries.map((entry) => ({
      id: entry.id,
      label: buildHistoryLabel(entry),
      code: entry.code,
    }))
    return [currentEntry, ...saved]
  }, [currentCode, currentStrategyName, historyEntries])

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
            Strategy history
          </h3>
          <p className="text-xs text-muted-foreground">
            Compare saved versions with your current draft.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex flex-col gap-1">
            <span className="text-[11px] text-muted-foreground">From</span>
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
            <span className="text-[11px] text-muted-foreground">To</span>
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
          No saved versions yet. Save the strategy to start building history.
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

      <div className="flex items-center justify-between mt-4">
        <span className="text-xs text-muted-foreground">
          History is stored locally in this browser.
        </span>
        <Button onClick={onClose} variant="secondary" size="sm">
          Close
        </Button>
      </div>
    </Modal>
  )
}

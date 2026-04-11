import Editor, { loader } from '@monaco-editor/react'
import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../lib/api'
import { runBacktest } from '../lib/backtestRunner'
import { addHistoryEntry } from '../lib/editorHistory'
import {
  loadScript,
  toScriptListItem,
  toScriptListItems,
  upsertCachedScript,
} from '../lib/strategyCatalog'
import { useAppStore } from '../store/appStore'
import { shallow } from 'zustand/shallow'
import { useThemeStore } from '../store/themeStore'
import {
  buildMonacoTheme,
  scheduleIdleTask,
  type MonacoApi,
  type MonacoEditor,
} from './editor/monacoEditorTheme'
import { registerPineMonarchLanguage } from './editor/pineMonarchLanguage'
import Button from './ui/Button'
import Input from './ui/Input'
import Modal from './ui/Modal'
import ScriptSearchModal from './StrategySearchModal'

const EditorHistoryModal = lazy(() => import('./EditorHistoryModal'))

loader.config({ paths: { vs: '/monaco/vs' } })

export default function EditorPanel() {
  const {
    code,
    setCode,
    compileDiagnostics,
    scriptMetadata,
    setGlobalError,
    currentStrategy,
    setCurrentStrategy,
    strategies,
    setStrategies,
    activeEditorDialog,
    closeEditorDialog,
  } = useAppStore(
    (state) => ({
      code: state.code,
      setCode: state.setCode,
      compileDiagnostics: state.compileDiagnostics,
      scriptMetadata: state.scriptMetadata,
      setGlobalError: state.setGlobalError,
      currentStrategy: state.currentStrategy,
      setCurrentStrategy: state.setCurrentStrategy,
      strategies: state.strategies,
      setStrategies: state.setStrategies,
      activeEditorDialog: state.activeEditorDialog,
      closeEditorDialog: state.closeEditorDialog,
    }),
    shallow
  )
  const { themeId } = useThemeStore((state) => ({ themeId: state.themeId }), shallow)
  const editorRef = useRef<MonacoEditor | null>(null)
  const monacoRef = useRef<MonacoApi | null>(null)
  const runRef = useRef<() => void>(() => {})
  const editorContainerRef = useRef<HTMLDivElement | null>(null)
  const languageFeaturesCleanupRef = useRef<(() => void) | null>(null)
  const [strategyName, setStrategyName] = useState('')
  
  const monacoTheme =
    themeId === 'light-pro' ? 'tv-light' : themeId === 'contrast' ? 'tv-contrast' : 'tv-dark'

  useEffect(() => {
    const monaco = monacoRef.current
    const editor = editorRef.current
    if (!monaco || !editor) return
    const model = editor.getModel()
    if (!model) return

    const markers = compileDiagnostics.map((diag) => ({
      severity:
        diag.severity === 'error'
          ? monaco.MarkerSeverity.Error
          : diag.severity === 'warn' || diag.severity === 'warning'
            ? monaco.MarkerSeverity.Warning
            : monaco.MarkerSeverity.Hint,
      message: diag.message,
      startLineNumber: diag.line || 1,
      startColumn: diag.col || 1,
      endLineNumber: diag.line || 1,
      endColumn: (diag.col || 1) + 1,
    }))

    monaco.editor.setModelMarkers(model, 'pine', markers)
  }, [compileDiagnostics])

  useEffect(() => {
    const element = editorContainerRef.current
    if (!element) return
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0]
      if (!entry) return
      const { width, height } = entry.contentRect
      editorRef.current?.layout({ width, height })
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    return () => {
      languageFeaturesCleanupRef.current?.()
      languageFeaturesCleanupRef.current = null
      editorRef.current = null
      monacoRef.current = null
    }
  }, [])

  useEffect(() => {
    if (activeEditorDialog === 'save') {
      setStrategyName(currentStrategy?.name || '')
    }
  }, [activeEditorDialog, currentStrategy?.name])

  const handleSave = async () => {
    const name = strategyName || currentStrategy?.name || 'Untitled Script'
    try {
      const saved = await api.saveScript(name, code, currentStrategy?.id)
      setCurrentStrategy(toScriptListItem(saved))
      setStrategies(toScriptListItems(upsertCachedScript(saved)))
      addHistoryEntry({
        strategyId: saved.id,
        name: saved.name,
        version: saved.version,
        code: saved.code,
      })
      closeEditorDialog()
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Failed to save')
    }
  }

  const handleLoad = async (script: (typeof strategies)[0]) => {
    try {
      if (script.code) {
        setCode(script.code)
        setCurrentStrategy(script)
        closeEditorDialog()
        return
      }

      const loaded = await loadScript(script.id)
      setStrategies(toScriptListItems(upsertCachedScript(loaded)))
      setCurrentStrategy(toScriptListItem(loaded))
      setCode(loaded.code)
      closeEditorDialog()
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Failed to load saved script')
    }
  }

  const handleSelectSavedStrategy = (strategyId: string) => {
    const strategy = strategies.find((item) => item.id === strategyId)
    if (strategy) {
      void handleLoad(strategy)
      return
    }
    void loadScript(strategyId)
      .then((loaded) => {
        setStrategies(toScriptListItems(upsertCachedScript(loaded)))
        setCurrentStrategy(toScriptListItem(loaded))
        setCode(loaded.code)
        closeEditorDialog()
      })
      .catch((err) => {
        setGlobalError(err instanceof Error ? err.message : 'Failed to load saved script')
      })
  }

  const handleCompileAndRun = useCallback(async () => {
    await runBacktest({ forceCompile: true, historyScope: 'loaded' })
  }, [])

  useEffect(() => {
    runRef.current = handleCompileAndRun
  }, [handleCompileAndRun])

  
  return (
    <div className="h-full flex flex-col overflow-hidden bg-transparent">
      <div ref={editorContainerRef} className="flex-1 min-h-0 overflow-hidden">
        <Editor
          height="100%"
          width="100%"
          defaultLanguage="pine"
          theme={monacoTheme}
          value={code}
          onChange={(value) => setCode(value || '')}
          options={{
            minimap: { enabled: true, scale: 1 },
            fontSize: 13,
            fontFamily: 'Cascadia Code, Consolas, monospace',
            lineNumbers: 'on',
            scrollBeyondLastLine: false,
            automaticLayout: false,
            tabSize: 4,
            wordWrap: 'on',
            padding: { top: 20, bottom: 20 },
          }}
          beforeMount={(monaco) => {
            monaco.editor.defineTheme('tv-dark', buildMonacoTheme('dark-pro', 'vs-dark'))
            monaco.editor.defineTheme('tv-light', buildMonacoTheme('light-pro', 'vs'))
            monaco.editor.defineTheme('tv-contrast', buildMonacoTheme('contrast', 'hc-black'))
            registerPineMonarchLanguage(monaco)
          }}
          onMount={(editor, monaco) => {
            editorRef.current = editor as MonacoEditor
            monacoRef.current = monaco as MonacoApi
            const container = editorContainerRef.current
            if (container) {
              const { width, height } = container.getBoundingClientRect()
              if (width > 0 && height > 0) {
                (editor as MonacoEditor).layout({ width, height })
              }
            }
            languageFeaturesCleanupRef.current?.()
            languageFeaturesCleanupRef.current = scheduleIdleTask(() => {
              void import('../lib/pineLanguage')
                .then(({ registerPineLanguageFeatures }) => {
                  if (monacoRef.current !== (monaco as MonacoApi)) {
                    return
                  }
                  registerPineLanguageFeatures(monaco)
                })
                .catch(() => {})
            })
            if (monaco?.KeyMod && monaco?.KeyCode && 'addCommand' in editor) {
              (editor as { addCommand: (binding: number, handler: () => void) => void }).addCommand(
                monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter,
                () => runRef.current()
              )
            }
          }}
        />
      </div>

      <Modal
        open={activeEditorDialog === 'save'}
        onClose={closeEditorDialog}
        ariaLabelledBy="save-strategy-title"
        panelClassName="p-4 w-80"
      >
        <h3 id="save-strategy-title" className="font-bold mb-4">
          Save Strategy
        </h3>
        <Input
          type="text"
          value={strategyName}
          onChange={(e) => setStrategyName(e.target.value)}
          placeholder="Strategy name"
          className="mb-4"
          autoFocus
        />
        <div className="flex gap-2 justify-end">
          <Button onClick={closeEditorDialog} variant="secondary" size="sm">
            Cancel
          </Button>
          <Button onClick={handleSave} variant="primary" size="sm">
            Save
          </Button>
        </div>
      </Modal>

              <ScriptSearchModal
                open={activeEditorDialog === 'load'}
                strategies={strategies}
                activeStrategyId={currentStrategy?.id ?? null}
        onSelect={handleSelectSavedStrategy}
        onClose={closeEditorDialog}
        title="Open strategy"
      />

      <Suspense fallback={null}>
        <EditorHistoryModal
          open={activeEditorDialog === 'history'}
          onClose={closeEditorDialog}
          monacoTheme={monacoTheme}
          currentCode={code}
          currentStrategyId={currentStrategy?.id}
          currentStrategyName={currentStrategy?.name}
          scriptTitle={scriptMetadata?.title}
        />
      </Suspense>
    </div>
  )
}

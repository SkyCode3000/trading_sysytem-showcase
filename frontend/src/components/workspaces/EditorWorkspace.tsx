import { BarChart3, Code2, FileText, SlidersHorizontal, TerminalSquare } from 'lucide-react'
import { Suspense, lazy, useCallback, useEffect, useState } from 'react'
import { shallow } from 'zustand/shallow'
import { useI18n } from '../../i18n'
import { cn } from '../../lib/cn'
import {
  readUserSettings,
  updateUserSettings,
  type EditorWorkspaceView,
} from '../../lib/userSettings'
import { useAppStore } from '../../store/appStore'
import { AiCodeReviewActions } from '../editor/AiCodeReviewPanel'
import AdaptivePaneTabs, { type AdaptivePaneTabItem } from '../ui/AdaptivePaneTabs'
import EditorConsoleToggle from './editorWorkspace/EditorConsoleToggle'
import EditorWorkspacePanelFallback from './editorWorkspace/EditorWorkspacePanelFallback'
import EditorWorkspaceResizeHandle from './editorWorkspace/EditorWorkspaceResizeHandle'
import useEditorWorkspaceLayout from './editorWorkspace/useEditorWorkspaceLayout'
import EditorWorkspaceToolbar from './EditorWorkspaceToolbar'

const ChartPanel = lazy(() => import('../ChartPanel'))
const ConsolePanel = lazy(() => import('../ConsolePanel'))
const EditorPanel = lazy(() => import('../EditorPanel'))
const StrategyReportPanel = lazy(() => import('../StrategyReportPanel'))
const StrategySettingsPanel = lazy(() => import('../StrategySettingsPanel'))

type EditorWorkspaceProps = {
  onOpenLibrary?: () => void
  onOpenScript?: (scriptId: string) => void
}

export default function EditorWorkspace({
  onOpenLibrary,
  onOpenScript,
}: EditorWorkspaceProps) {
  const { t } = useI18n()
  const layout = useEditorWorkspaceLayout()
  const [compactView, setCompactView] = useState<EditorWorkspaceView>(
    () => readUserSettings().editorWorkspace?.compactView ?? 'code'
  )
  const { logCount, aiCodeReview, setAiCodeReview, setCode } = useAppStore(
    (state) => ({
      logCount: (state.compileLog?.length ?? 0) + (state.result?.runtimeLogs?.length ?? 0),
      aiCodeReview: state.aiCodeReview,
      setAiCodeReview: state.setAiCodeReview,
      setCode: state.setCode,
    }),
    shallow
  )
  const handleAcceptAiChanges = useCallback(() => {
    setAiCodeReview(null)
  }, [setAiCodeReview])
  const handleRollbackAiChanges = useCallback(() => {
    const review = useAppStore.getState().aiCodeReview
    if (!review) return
    setCode(review.beforeCode)
    setAiCodeReview(null)
  }, [setAiCodeReview, setCode])
  const reviewActions = aiCodeReview ? (
    <AiCodeReviewActions
      onAccept={handleAcceptAiChanges}
      onRollback={handleRollbackAiChanges}
    />
  ) : null

  useEffect(() => {
    if (!layout.isCompactWorkspace) return
    const timer = window.setTimeout(() => {
      updateUserSettings({
        editorWorkspace: {
          compactView,
        },
      })
    }, 120)
    return () => window.clearTimeout(timer)
  }, [compactView, layout.isCompactWorkspace])

  const compactTabs: AdaptivePaneTabItem<EditorWorkspaceView>[] = [
    {
      id: 'code',
      label: t('editor.fallback.editor'),
      icon: <Code2 size={14} />,
    },
    {
      id: 'chart',
      label: t('editor.fallback.chart'),
      icon: <BarChart3 size={14} />,
    },
    {
      id: 'settings',
      label: t('editor.fallback.settings'),
      icon: <SlidersHorizontal size={14} />,
    },
    {
      id: 'report',
      label: t('editor.fallback.report'),
      icon: <FileText size={14} />,
    },
    {
      id: 'console',
      label: t('editor.fallback.console'),
      icon: <TerminalSquare size={14} />,
    },
  ]

  if (layout.isCompactWorkspace) {
    return (
      <main className="editor-workspace-main flex-1 overflow-y-auto px-3 pb-3 sm:px-4 sm:pb-4">
        <div className="flex min-h-full flex-col gap-3 overflow-visible">
          <EditorWorkspaceToolbar
            isInspectorCollapsed={layout.isInspectorCollapsed}
            onToggleInspector={layout.toggleInspector}
          />

          <AdaptivePaneTabs
            items={compactTabs}
            value={compactView}
            onChange={setCompactView}
            ariaLabel="Studio panels"
          />

          {compactView === 'code' ? (
            <div className="flex min-h-[calc(100dvh-230px)] flex-col overflow-hidden">
              <div className="shell-panel min-h-0 flex-1 overflow-hidden rounded-lg">
                <Suspense fallback={<EditorWorkspacePanelFallback label={t('editor.fallback.editor')} />}>
                  <EditorPanel onOpenLibrary={onOpenLibrary} onOpenScript={onOpenScript} />
                </Suspense>
              </div>
              {layout.isConsoleVisible ? null : (
                <EditorConsoleToggle
                  logCount={logCount}
                  onShow={() => {
                    layout.setIsConsoleVisible(true)
                    setCompactView('console')
                  }}
                  reviewActions={reviewActions}
                />
              )}
            </div>
          ) : null}

          {compactView === 'chart' ? (
            <div className="shell-panel min-h-[min(62dvh,560px)] overflow-hidden rounded-lg">
              <Suspense fallback={<EditorWorkspacePanelFallback label={t('editor.fallback.chart')} />}>
                <ChartPanel showToolbar />
              </Suspense>
            </div>
          ) : null}

          {compactView === 'settings' ? (
            <div className="shell-panel min-h-[440px] overflow-hidden rounded-lg">
              <Suspense fallback={<EditorWorkspacePanelFallback label={t('editor.fallback.settings')} />}>
                <StrategySettingsPanel />
              </Suspense>
            </div>
          ) : null}

          {compactView === 'report' ? (
            <div className="shell-panel min-h-[460px] overflow-hidden rounded-lg">
              <Suspense fallback={<EditorWorkspacePanelFallback label={t('editor.fallback.report')} />}>
                <StrategyReportPanel />
              </Suspense>
            </div>
          ) : null}

          {compactView === 'console' ? (
            <div className="shell-panel min-h-[360px] overflow-hidden rounded-lg">
              <Suspense fallback={<EditorWorkspacePanelFallback label={t('editor.fallback.console')} />}>
                <ConsolePanel
                  embedded
                  onHide={() => {
                    layout.setIsConsoleVisible(false)
                    setCompactView('code')
                  }}
                  reviewActions={reviewActions}
                />
              </Suspense>
            </div>
          ) : null}
        </div>
      </main>
    )
  }

  return (
    <main className={cn('editor-workspace-main flex-1 px-3 pb-3 sm:px-4 sm:pb-4', layout.isCompactWorkspace ? 'overflow-y-auto' : 'overflow-hidden')}>
      <div className={cn('flex flex-col', layout.isCompactWorkspace ? 'min-h-full gap-3 overflow-visible' : 'h-full overflow-hidden')}>
        <EditorWorkspaceToolbar
          isInspectorCollapsed={layout.isInspectorCollapsed}
          onToggleInspector={layout.toggleInspector}
        />

        <div className={cn('flex min-h-0 flex-1 overflow-hidden', layout.isCompactWorkspace && 'min-h-0 flex-col gap-3 overflow-visible')}>
          <div
            style={layout.isCompactWorkspace ? undefined : { width: layout.editorWidth }}
            className={cn(
              'flex min-w-0 flex-col overflow-hidden',
              layout.isCompactWorkspace ? 'min-h-[420px] w-full flex-none' : 'flex-shrink-0'
            )}
          >
            <div className="shell-panel min-h-0 flex-1 overflow-hidden rounded-lg">
              <Suspense fallback={<EditorWorkspacePanelFallback label={t('editor.fallback.editor')} />}>
                <EditorPanel onOpenLibrary={onOpenLibrary} onOpenScript={onOpenScript} />
              </Suspense>
            </div>

            {layout.isConsoleVisible ? (
              <>
                <EditorWorkspaceResizeHandle direction="row" onMouseDown={layout.startConsoleDrag} />
                <div
                  style={{ height: layout.consoleHeight }}
                  className="shell-panel flex-shrink-0 overflow-hidden rounded-lg"
                >
                  <Suspense fallback={<EditorWorkspacePanelFallback label={t('editor.fallback.console')} />}>
                    <ConsolePanel
                      embedded
                      onHide={() => layout.setIsConsoleVisible(false)}
                      reviewActions={reviewActions}
                    />
                  </Suspense>
                </div>
              </>
            ) : (
              <EditorConsoleToggle
                logCount={logCount}
                onShow={() => layout.setIsConsoleVisible(true)}
                reviewActions={reviewActions}
              />
            )}
          </div>

          <EditorWorkspaceResizeHandle
            direction="col"
            onMouseDown={layout.startEditorDrag}
            hidden={layout.isCompactWorkspace}
          />

          <div className={cn('shell-panel flex min-w-0 overflow-hidden rounded-lg', layout.isCompactWorkspace ? 'min-h-[360px] flex-none' : 'flex-1')}>
            <Suspense fallback={<EditorWorkspacePanelFallback label={t('editor.fallback.chart')} />}>
              <ChartPanel showToolbar />
            </Suspense>
          </div>

          <EditorWorkspaceResizeHandle
            direction="col"
            onMouseDown={layout.startSettingsDrag}
            hidden={layout.isInspectorCollapsed || layout.isCompactWorkspace}
          />

          {!layout.isInspectorCollapsed && (
            <div
              style={{ width: layout.settingsWidth }}
              className="shell-panel flex-shrink-0 overflow-hidden rounded-lg"
            >
              <Suspense fallback={<EditorWorkspacePanelFallback label={t('editor.fallback.settings')} />}>
                <StrategySettingsPanel />
              </Suspense>
            </div>
          )}
        </div>

        <EditorWorkspaceResizeHandle
          direction="row"
          onMouseDown={layout.startBottomDrag}
          hidden={layout.isCompactWorkspace}
        />

        <div
          style={layout.isCompactWorkspace ? undefined : { height: layout.bottomHeight }}
          className={cn(
            'shell-panel flex-shrink-0 overflow-hidden rounded-lg',
            layout.isCompactWorkspace && 'min-h-[360px]'
          )}
        >
          <Suspense fallback={<EditorWorkspacePanelFallback label={t('editor.fallback.report')} />}>
            <StrategyReportPanel />
          </Suspense>
        </div>
      </div>
    </main>
  )
}

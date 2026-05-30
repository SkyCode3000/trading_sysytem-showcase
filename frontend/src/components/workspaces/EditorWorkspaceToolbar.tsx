import {
  Copy,
  FilePlus2,
  FolderOpen,
  History,
  MoreHorizontal,
  Play,
  Save,
  Settings2,
} from 'lucide-react'
import { useI18n } from '../../i18n'
import { cn } from '../../lib/cn'
import ScriptCompileArtifactModal from '../scriptCompile/ScriptCompileArtifactModal'
import Button from '../ui/Button'
import EditorToolbarArtifactsMenu from './editorWorkspace/EditorToolbarArtifactsMenu'
import {
  ToolbarDivider,
  ToolbarGroup,
  ToolbarStateChip,
  ToolbarToggleButton,
} from './editorWorkspace/EditorWorkspaceToolbarUi'
import { toneChipClassName } from './editorWorkspace/editorToolbarClasses'
import useEditorWorkspaceToolbarState from './editorWorkspace/useEditorWorkspaceToolbarState'

export default function EditorWorkspaceToolbar({
  isInspectorCollapsed,
  onToggleInspector,
}: {
  isInspectorCollapsed: boolean
  onToggleInspector: () => void
}) {
  const { t } = useI18n()
  const toolbar = useEditorWorkspaceToolbarState()

  return (
    <>
      <div className="mb-3 px-1">
        <div className="shell-panel-soft overflow-visible rounded-lg px-3 py-3 lg:overflow-x-auto lg:px-4">
          <div className="flex min-w-0 flex-wrap items-center gap-2 lg:min-w-max lg:flex-nowrap lg:gap-3">
            <ToolbarGroup className="flex-wrap">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => toolbar.openEditorDialog('new')}
                disabled={!toolbar.canWriteStrategies}
                className="min-h-[38px] min-w-[94px] justify-start rounded-xl"
                title={t('editor.newTitle')}
              >
                <FilePlus2 size={15} />
                {t('editor.new')}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => toolbar.openEditorDialog('load')}
                className="min-h-[38px] min-w-[94px] justify-start rounded-xl"
                title={t('editor.openTitle')}
              >
                <FolderOpen size={15} />
                {t('editor.open')}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => toolbar.openEditorDialog('save')}
                disabled={!toolbar.canWriteStrategies}
                className="min-h-[38px] min-w-[94px] justify-start rounded-xl"
                title={t('editor.saveTitle')}
              >
                <Save size={15} />
                {t('editor.save')}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => toolbar.openEditorDialog('saveAs')}
                disabled={!toolbar.canWriteStrategies}
                className="min-h-[38px] min-w-[106px] justify-start rounded-xl"
                title={t('editor.saveAsTitle')}
              >
                <Copy size={15} />
                {t('editor.saveAs')}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => toolbar.openEditorDialog('history')}
                className="min-h-[38px] min-w-[94px] justify-start rounded-xl"
                title={t('editor.historyTitle')}
              >
                <History size={15} />
                {t('editor.history')}
              </Button>
            </ToolbarGroup>

            <ToolbarDivider />

            <ToolbarGroup className="flex-wrap">
              <Button
                onClick={toolbar.handleCompileAndRun}
                disabled={toolbar.isLoading || !toolbar.canCompile}
                variant="primary"
                size="sm"
                className="min-h-[38px] min-w-[124px] rounded-xl px-4"
                title={t('editor.compileRunTitle')}
              >
                {toolbar.isLoading ? (
                  <span className="h-3.5 w-3.5 rounded-full border-2 border-foreground/40 border-t-foreground animate-spin" />
                ) : (
                  <Play size={14} fill="currentColor" />
                )}
                {toolbar.isLoading ? t('editor.running') : t('editor.compileRun')}
              </Button>
              <Button
                onClick={toolbar.handleRunLoadedHistory}
                disabled={toolbar.isLoading || !toolbar.canCompile}
                variant="secondary"
                size="sm"
                className="min-h-[38px] rounded-xl px-4"
                title={t('editor.runTitle')}
              >
                {t('editor.run')}
              </Button>
              <ToolbarStateChip
                tone={toolbar.statusInfo.tone}
                label={toolbar.statusInfo.label}
                meta={toolbar.statusInfo.meta}
                progress={toolbar.statusInfo.progress}
                progressIndeterminate={toolbar.statusInfo.progressIndeterminate}
                title={toolbar.statusInfo.title}
                spinning={toolbar.statusInfo.tone === 'running'}
              />
            </ToolbarGroup>

            <ToolbarDivider />

            <ToolbarGroup className="min-w-0 flex-wrap sm:min-w-[330px]">
              <div
                className="inline-flex min-h-[38px] min-w-[260px] items-center gap-3 rounded-xl border border-border/80 bg-[hsl(var(--surface-soft)/0.7)] px-3 py-2"
                title={toolbar.pipelineInfo.title}
              >
                <span
                  className={cn(
                    'inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em]',
                    toneChipClassName(toolbar.pipelineInfo.tone)
                  )}
                >
                  {toolbar.pipelineInfo.badge}
                </span>
                <div className="min-w-0 leading-tight">
                  <div className="text-[11px] font-semibold text-foreground">
                    {t('editor.savedPipeline')}
                  </div>
                  <div className="truncate text-[10px] text-muted-foreground">
                    {toolbar.pipelineInfo.summary}
                  </div>
                </div>
              </div>

              {toolbar.compileArtifacts.length > 0 ? (
                <button
                  ref={toolbar.artifactsButtonRef}
                  type="button"
                  onClick={() => toolbar.setIsArtifactsMenuOpen((prev) => !prev)}
                  className={cn(
                    'inline-flex min-h-[38px] items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium transition',
                    toolbar.isArtifactsMenuOpen
                      ? 'border-[hsl(var(--primary)/0.24)] bg-[hsl(var(--surface-soft)/0.9)] text-[hsl(var(--primary)/0.95)]'
                      : 'border-border/80 bg-[hsl(var(--surface-soft)/0.68)] text-foreground hover:border-border hover:bg-[hsl(var(--surface-soft)/0.82)]'
                  )}
                  title={t('editor.artifactsTitle', { count: toolbar.compileArtifacts.length })}
                >
                  <span>{t('editor.artifacts')}</span>
                  <span className="rounded-full border border-current/10 bg-background/35 px-2 py-0.5 text-[10px] leading-none text-current/78">
                    {toolbar.compileArtifacts.length}
                  </span>
                  <MoreHorizontal size={14} />
                </button>
              ) : null}
            </ToolbarGroup>

            <div className="ml-auto flex items-center gap-2">
              <ToolbarToggleButton
                icon={<Settings2 size={14} />}
                label={t('editor.inspector')}
                active={!isInspectorCollapsed}
                title={t('editor.inspectorTitle')}
                onClick={onToggleInspector}
              />
            </div>
          </div>
        </div>
      </div>

      <ScriptCompileArtifactModal
        artifact={toolbar.selectedArtifact}
        open={toolbar.selectedArtifact !== null}
        onClose={() => toolbar.setSelectedArtifact(null)}
        monacoTheme={toolbar.monacoTheme}
      />

      <EditorToolbarArtifactsMenu
        artifacts={toolbar.compileArtifacts}
        menuPosition={toolbar.artifactsMenuPosition}
        menuRef={toolbar.artifactsMenuRef}
        onSelectArtifact={toolbar.selectArtifact}
        open={toolbar.isArtifactsMenuOpen}
      />
    </>
  )
}

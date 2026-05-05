import { createPortal } from 'react-dom'
import type { RefObject } from 'react'
import type { ScriptCompileArtifactItem } from '../../scriptCompile/ScriptCompileArtifactModal'

type EditorToolbarArtifactsMenuProps = {
  artifacts: ScriptCompileArtifactItem[]
  menuPosition: { top: number; left: number } | null
  menuRef: RefObject<HTMLDivElement>
  onSelectArtifact: (artifact: ScriptCompileArtifactItem) => void
  open: boolean
}

export default function EditorToolbarArtifactsMenu({
  artifacts,
  menuPosition,
  menuRef,
  onSelectArtifact,
  open,
}: EditorToolbarArtifactsMenuProps) {
  if (!open || !menuPosition || typeof document === 'undefined') return null

  return createPortal(
    <div
      ref={menuRef}
      className="fixed z-[120] w-64 rounded-lg border border-border/85 bg-[hsl(var(--panel-bg))] p-1 shadow-[0_14px_30px_hsl(var(--shadow)/0.26)]"
      style={{
        top: menuPosition.top,
        left: menuPosition.left,
      }}
    >
      {artifacts.map((artifact) => (
        <button
          key={artifact.id}
          type="button"
          onClick={() => onSelectArtifact(artifact)}
          className="flex w-full items-center justify-between gap-3 rounded-[12px] px-3 py-2 text-left transition hover:bg-[hsl(var(--surface-soft)/0.5)]"
          title={`Open ${artifact.file_name}`}
        >
          <div className="min-w-0">
            <div className="truncate text-sm font-medium text-foreground">
              {artifact.label}
            </div>
            <div className="truncate text-[11px] text-muted-foreground">
              {artifact.file_name}
            </div>
          </div>
          <span className="shrink-0 text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
            {artifact.kind}
          </span>
        </button>
      ))}
    </div>,
    document.body
  )
}

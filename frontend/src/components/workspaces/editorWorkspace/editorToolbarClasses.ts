import type { ToolbarTone } from './editorToolbarModel'

export const toneChipClassName = (tone: ToolbarTone) => {
  switch (tone) {
    case 'running':
      return 'border-[hsl(var(--primary)/0.24)] bg-[hsl(var(--surface-soft)/0.88)] text-[hsl(var(--primary)/0.95)]'
    case 'error':
      return 'border-[hsl(var(--tv-red)/0.36)] bg-[hsl(var(--tv-red)/0.12)] text-[hsl(var(--tv-red))]'
    case 'warn':
      return 'border-[hsl(var(--tv-amber)/0.35)] bg-[hsl(var(--tv-amber)/0.12)] text-[hsl(var(--tv-amber))]'
    case 'ok':
      return 'border-border/80 bg-[hsl(var(--surface-soft)/0.72)] text-foreground'
    default:
      return 'border-border/75 bg-[hsl(var(--surface-soft)/0.4)] text-muted-foreground'
  }
}

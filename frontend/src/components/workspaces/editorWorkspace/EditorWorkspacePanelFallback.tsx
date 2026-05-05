export default function EditorWorkspacePanelFallback({ label }: { label: string }) {
  return (
    <div className="flex h-full items-center justify-center px-6 text-center">
      <div>
        <div className="text-sm font-medium text-foreground">{label}</div>
      </div>
    </div>
  )
}

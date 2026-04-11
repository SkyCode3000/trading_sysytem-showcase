export default function WorkspaceFallback() {
  return (
    <div className="flex-1 min-h-0 px-4 pb-4">
      <div className="shell-panel flex h-full items-center justify-center rounded-[28px]">
        <div className="text-center">
          <div className="section-kicker mb-3">Loading module</div>
          <div className="text-lg font-semibold text-foreground">Preparing workspace...</div>
          <div className="mt-2 text-sm text-muted-foreground">
            Loading charts, panels and controls.
          </div>
        </div>
      </div>
    </div>
  )
}

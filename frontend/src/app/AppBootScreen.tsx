type AppBootScreenProps = {
  eyebrow?: string
  title?: string
  copy?: string
}

export default function AppBootScreen({
  eyebrow = 'Booting workspace',
  title = 'Loading trading terminal...',
  copy = 'Preparing scripts, theme and market context.',
}: AppBootScreenProps) {
  return (
    <div className="app-shell h-screen w-screen flex items-center justify-center px-6">
      <div className="shell-panel rounded-lg px-8 py-6 text-center">
        <div className="section-kicker mb-3">{eyebrow}</div>
        <div className="text-lg font-semibold text-foreground">{title}</div>
        <div className="mt-2 text-sm text-muted-foreground">{copy}</div>
      </div>
    </div>
  )
}

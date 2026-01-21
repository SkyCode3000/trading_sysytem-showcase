import { Crosshair, PenTool, Ruler, Type, RectangleHorizontal, Settings } from 'lucide-react'

const TOOLS = [
  { id: 'crosshair', icon: Crosshair, label: 'Crosshair' },
  { id: 'trend', icon: PenTool, label: 'Trend Line' },
  { id: 'ruler', icon: Ruler, label: 'Measure' },
  { id: 'text', icon: Type, label: 'Text' },
  { id: 'rect', icon: RectangleHorizontal, label: 'Rectangle' },
]

export default function LeftToolbar() {
  return (
    <div className="w-12 border-r border-border bg-background flex flex-col items-center py-2 gap-2">
      {TOOLS.map((tool) => {
        const Icon = tool.icon
        return (
          <button
            key={tool.id}
            className="h-9 w-9 flex items-center justify-center rounded hover:bg-secondary text-muted-foreground"
            title={tool.label}
            aria-label={tool.label}
          >
            <Icon size={16} />
          </button>
        )
      })}
      <div className="flex-1" />
      <button
        className="h-9 w-9 flex items-center justify-center rounded hover:bg-secondary text-muted-foreground"
        title="Settings"
        aria-label="Settings"
      >
        <Settings size={16} />
      </button>
    </div>
  )
}

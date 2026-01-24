import { Crosshair, PenTool, Ruler, Type, RectangleHorizontal, Settings } from 'lucide-react'
import IconButton from './ui/IconButton'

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
          <IconButton
            key={tool.id}
            className="h-9 w-9 flex items-center justify-center"
            icon={<Icon size={16} />}
            title={tool.label}
            aria-label={tool.label}
          />
        )
      })}
      <div className="flex-1" />
      <IconButton
        className="h-9 w-9 flex items-center justify-center"
        icon={<Settings size={16} />}
        title="Settings"
        aria-label="Settings"
      />
    </div>
  )
}

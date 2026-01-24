import { useState, useRef, useEffect } from 'react'
import { ChevronDown, ChevronUp } from 'lucide-react'

interface TimeframeOption {
  value: string
  label: string
  enabled: boolean
}

interface TimeframeCategory {
  name: string
  options: TimeframeOption[]
  collapsed?: boolean
}

const TIMEFRAME_CATEGORIES: TimeframeCategory[] = [
  {
    name: 'TICKS',
    options: [
      { value: '1T', label: '1 tick', enabled: false },
      { value: '10T', label: '10 ticks', enabled: false },
      { value: '100T', label: '100 ticks', enabled: false },
      { value: '1000T', label: '1000 ticks', enabled: false },
    ],
  },
  {
    name: 'SECONDS',
    options: [
      { value: '1s', label: '1 second', enabled: false },
      { value: '5s', label: '5 seconds', enabled: false },
      { value: '10s', label: '10 seconds', enabled: false },
      { value: '15s', label: '15 seconds', enabled: false },
      { value: '30s', label: '30 seconds', enabled: false },
      { value: '45s', label: '45 seconds', enabled: false },
    ],
  },
  {
    name: 'MINUTES',
    options: [
      { value: '1m', label: '1 minute', enabled: true },
      { value: '2m', label: '2 minutes', enabled: false },
      { value: '3m', label: '3 minutes', enabled: true },
      { value: '5m', label: '5 minutes', enabled: true },
      { value: '10m', label: '10 minutes', enabled: false },
      { value: '15m', label: '15 minutes', enabled: true },
      { value: '30m', label: '30 minutes', enabled: true },
      { value: '45m', label: '45 minutes', enabled: false },
    ],
  },
  {
    name: 'HOURS',
    options: [
      { value: '1h', label: '1 hour', enabled: true },
      { value: '2h', label: '2 hours', enabled: true },
      { value: '3h', label: '3 hours', enabled: false },
      { value: '4h', label: '4 hours', enabled: true },
      { value: '6h', label: '6 hours', enabled: true },
      { value: '8h', label: '8 hours', enabled: true },
      { value: '12h', label: '12 hours', enabled: true },
    ],
  },
  {
    name: 'DAYS',
    options: [
      { value: '1d', label: '1 day', enabled: true },
      { value: '3d', label: '3 days', enabled: true },
      { value: '1w', label: '1 week', enabled: true },
      { value: '1M', label: '1 month', enabled: true },
      { value: '3M', label: '3 months', enabled: false },
      { value: '6M', label: '6 months', enabled: false },
      { value: '12M', label: '12 months', enabled: false },
    ],
  },
  {
    name: 'RANGES',
    options: [
      { value: '1R', label: '1 range', enabled: false },
      { value: '10R', label: '10 ranges', enabled: false },
      { value: '100R', label: '100 ranges', enabled: false },
      { value: '1000R', label: '1000 ranges', enabled: false },
    ],
  },
]

interface TimeframeSelectorProps {
  value: string
  onChange: (value: string) => void
}

export default function TimeframeSelector({ value, onChange }: TimeframeSelectorProps) {
  const [isOpen, setIsOpen] = useState(false)
  const [collapsedCategories, setCollapsedCategories] = useState<Set<string>>(new Set())
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false)
      }
    }
    if (isOpen) {
      document.addEventListener('keydown', handleKeyDown)
      return () => document.removeEventListener('keydown', handleKeyDown)
    }
  }, [isOpen])

  const toggleCategory = (name: string) => {
    setCollapsedCategories((prev) => {
      const next = new Set(prev)
      if (next.has(name)) {
        next.delete(name)
      } else {
        next.add(name)
      }
      return next
    })
  }

  const handleSelect = (opt: TimeframeOption) => {
    if (!opt.enabled) return
    onChange(opt.value)
    setIsOpen(false)
  }

  const getCurrentLabel = () => {
    for (const cat of TIMEFRAME_CATEGORIES) {
      const found = cat.options.find((o) => o.value === value)
      if (found) return found.label
    }
    return value
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="bg-secondary text-foreground px-2 py-1 rounded border border-border text-sm flex items-center gap-1 min-w-[80px] justify-between hover:bg-secondary/80"
        aria-label="Timeframe"
        aria-expanded={isOpen}
        aria-haspopup="listbox"
      >
        <span>{getCurrentLabel()}</span>
        <ChevronDown size={14} className={`transition-transform ${isOpen ? 'rotate-180' : ''}`} />
      </button>

      {isOpen && (
        <div className="absolute top-full left-0 mt-1 bg-[hsl(var(--panel-bg))] border border-[hsl(var(--panel-border))] rounded-md shadow-lg z-50 min-w-[180px] max-h-[400px] overflow-y-auto">
          {TIMEFRAME_CATEGORIES.map((category) => (
            <div key={category.name}>
              <button
                onClick={() => toggleCategory(category.name)}
                className="w-full flex items-center justify-between px-3 py-1.5 text-xs text-muted-foreground hover:bg-muted border-b border-border"
              >
                <span>{category.name}</span>
                {collapsedCategories.has(category.name) ? (
                  <ChevronDown size={12} />
                ) : (
                  <ChevronUp size={12} />
                )}
              </button>
              {!collapsedCategories.has(category.name) && (
                <div>
                  {category.options.map((opt) => (
                    <button
                      key={opt.value}
                      onClick={() => handleSelect(opt)}
                      disabled={!opt.enabled}
                      className={`w-full text-left px-4 py-1.5 text-sm ${
                        opt.enabled
                          ? value === opt.value
                            ? 'bg-primary text-primary-foreground'
                            : 'text-foreground hover:bg-muted'
                          : 'text-muted-foreground/70 opacity-60 cursor-not-allowed'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

import type { StyleSeriesType } from './styleTabModel'

export function SeriesIcon({ type }: { type: StyleSeriesType }) {
  const stroke = 'currentColor'
  switch (type) {
    case 'line':
      return (
        <svg viewBox="0 0 16 12" className="h-3.5 w-4" fill="none">
          <path d="M1 9L6 4l4 3 5-5" stroke={stroke} strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )
    case 'line_breaks':
      return (
        <svg viewBox="0 0 16 12" className="h-3.5 w-4" fill="none">
          <path d="M1 9L5 5m2 0l2 2 4-4" stroke={stroke} strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )
    case 'step_line':
      return (
        <svg viewBox="0 0 16 12" className="h-3.5 w-4" fill="none">
          <path d="M1 9h4V5h4V3h6" stroke={stroke} strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )
    case 'step_line_breaks':
      return (
        <svg viewBox="0 0 16 12" className="h-3.5 w-4" fill="none">
          <path d="M1 9h4V5m2 0h2V3h6" stroke={stroke} strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )
    case 'step_line_diamonds':
      return (
        <svg viewBox="0 0 16 12" className="h-3.5 w-4" fill="none">
          <path d="M1 9h4V5h4V3h6" stroke={stroke} strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M5 5l1.5 1.5L8 5l-1.5-1.5L5 5z" fill={stroke} />
        </svg>
      )
    case 'histogram':
      return (
        <svg viewBox="0 0 16 12" className="h-3.5 w-4" fill="none">
          <rect x="1" y="6" width="2" height="5" fill={stroke} />
          <rect x="5" y="4" width="2" height="7" fill={stroke} />
          <rect x="9" y="2" width="2" height="9" fill={stroke} />
          <rect x="13" y="5" width="2" height="6" fill={stroke} />
        </svg>
      )
    case 'cross':
      return (
        <svg viewBox="0 0 16 12" className="h-3.5 w-4" fill="none">
          <path d="M4 6h4M6 4v4M10 3h4M12 1v4" stroke={stroke} strokeWidth="1.2" strokeLinecap="round" />
        </svg>
      )
    case 'area':
      return (
        <svg viewBox="0 0 16 12" className="h-3.5 w-4" fill="none">
          <path d="M1 9L5 5l3 2 3-4 4 6v2H1V9z" fill={stroke} />
        </svg>
      )
    case 'area_breaks':
      return (
        <svg viewBox="0 0 16 12" className="h-3.5 w-4" fill="none">
          <path d="M1 9L4 6l2 2 3-4 6 7v2H1V9z" fill={stroke} />
        </svg>
      )
    case 'columns':
      return (
        <svg viewBox="0 0 16 12" className="h-3.5 w-4" fill="none">
          <rect x="1" y="5" width="3" height="6" fill={stroke} />
          <rect x="6.5" y="3" width="3" height="8" fill={stroke} />
          <rect x="12" y="4" width="3" height="7" fill={stroke} />
        </svg>
      )
    case 'circles':
      return (
        <svg viewBox="0 0 16 12" className="h-3.5 w-4" fill="none">
          <circle cx="3" cy="8" r="2" fill={stroke} />
          <circle cx="8" cy="5" r="2" fill={stroke} />
          <circle cx="13" cy="3" r="2" fill={stroke} />
        </svg>
      )
    default:
      return null
  }
}

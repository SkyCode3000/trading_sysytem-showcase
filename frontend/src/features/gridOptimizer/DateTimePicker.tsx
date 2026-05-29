import { useState, useEffect, useMemo, useRef, useCallback, useLayoutEffect } from 'react'
import { createPortal } from 'react-dom'
import { Calendar, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'
import { useI18n } from '../../i18n'
import Button from '../../components/ui/Button'
import IconButton from '../../components/ui/IconButton'
import Select from '../../components/ui/Select'
import {
  formatDateInputValue,
  formatDateTimeDisplay,
  parseLocalDateTimeValue,
} from './utils'

const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'))
const MINUTES = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'))

type DateTimePickerProps = {
  value: string
  onChange: (value: string) => void
  placeholder?: string
  prefixLabel?: string
}

export default function DateTimePicker({
  value,
  onChange,
  placeholder,
  prefixLabel,
}: DateTimePickerProps) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const [draftDate, setDraftDate] = useState<Date>(parseLocalDateTimeValue(value) ?? new Date())
  const [viewMonth, setViewMonth] = useState<Date>(new Date(draftDate.getFullYear(), draftDate.getMonth(), 1))
  const containerRef = useRef<HTMLDivElement | null>(null)
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const popoverRef = useRef<HTMLDivElement | null>(null)
  const [popoverStyle, setPopoverStyle] = useState<{
    top: number
    left: number
    width: number
    maxHeight: number
  } | null>(null)

  useEffect(() => {
    if (!open) return
    const base = parseLocalDateTimeValue(value) ?? new Date()
    setDraftDate(base)
    setViewMonth(new Date(base.getFullYear(), base.getMonth(), 1))
  }, [open, value])

  useEffect(() => {
    if (!open) return
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node
      if (containerRef.current?.contains(target)) return
      if (popoverRef.current?.contains(target)) return
      setOpen(false)
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  const updatePopoverPosition = useCallback(() => {
    const trigger = triggerRef.current
    if (!trigger) return
    const rect = trigger.getBoundingClientRect()
    const margin = 8
    const viewportWidth = window.innerWidth
    const viewportHeight = window.innerHeight
    const width = Math.min(320, viewportWidth - margin * 2)
    let left = rect.left
    if (left + width > viewportWidth - margin) left = Math.max(margin, viewportWidth - margin - width)
    if (left < margin) left = margin
    const estimatedHeight = 430
    const spaceBelow = viewportHeight - rect.bottom - margin
    const spaceAbove = rect.top - margin
    let top = rect.bottom + 8
    const opensAbove = spaceBelow < estimatedHeight && spaceAbove > spaceBelow
    const availableHeight = Math.max(280, (opensAbove ? spaceAbove : spaceBelow) - 8)
    const maxHeight = Math.min(estimatedHeight, availableHeight)
    if (opensAbove) top = Math.max(margin, rect.top - maxHeight - 8)
    setPopoverStyle({ top, left, width, maxHeight })
  }, [])

  useLayoutEffect(() => {
    if (!open) return
    updatePopoverPosition()
  }, [open, updatePopoverPosition])

  useEffect(() => {
    if (!open) return
    const handleReposition = () => updatePopoverPosition()
    window.addEventListener('resize', handleReposition)
    window.addEventListener('scroll', handleReposition, true)
    return () => {
      window.removeEventListener('resize', handleReposition)
      window.removeEventListener('scroll', handleReposition, true)
    }
  }, [open, updatePopoverPosition])

  const calendarDays = useMemo(() => {
    const year = viewMonth.getFullYear()
    const month = viewMonth.getMonth()
    const firstDay = new Date(year, month, 1)
    const startOffset = (firstDay.getDay() + 6) % 7
    const startDate = new Date(year, month, 1 - startOffset)
    return Array.from({ length: 42 }, (_, idx) => {
      const nextDate = new Date(startDate)
      nextDate.setDate(startDate.getDate() + idx)
      return { date: nextDate, isCurrentMonth: nextDate.getMonth() === month }
    })
  }, [viewMonth])

  const displayValue = value ? formatDateTimeDisplay(value) : ''
  const weekdayLabels = [
    t('scan.datePicker.weekday.mo'),
    t('scan.datePicker.weekday.tu'),
    t('scan.datePicker.weekday.we'),
    t('scan.datePicker.weekday.th'),
    t('scan.datePicker.weekday.fr'),
    t('scan.datePicker.weekday.sa'),
    t('scan.datePicker.weekday.su'),
  ]

  const handleDaySelect = (date: Date) => {
    const next = new Date(date)
    next.setHours(draftDate.getHours(), draftDate.getMinutes(), 0, 0)
    setDraftDate(next)
    if (date.getMonth() !== viewMonth.getMonth() || date.getFullYear() !== viewMonth.getFullYear()) {
      setViewMonth(new Date(date.getFullYear(), date.getMonth(), 1))
    }
  }

  const handleApply = () => {
    onChange(formatDateInputValue(draftDate))
    setOpen(false)
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="flex h-10 w-full items-center justify-between gap-3 rounded-[14px] border border-border/80 bg-[hsl(var(--surface-soft)/0.72)] px-3.5 text-left transition hover:border-primary/30"
        aria-haspopup="dialog"
        aria-expanded={open}
      >
        <span className="flex min-w-0 items-center gap-3">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[12px] border border-border/70 bg-[hsl(var(--surface-soft)/0.52)] text-muted-foreground">
            <Calendar size={15} />
          </span>
          {prefixLabel ? (
            <span className="shrink-0 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
              {prefixLabel}
            </span>
          ) : null}
          <span
            className={`min-w-0 truncate whitespace-nowrap text-sm ${
              displayValue ? 'text-foreground' : 'text-muted-foreground'
            }`}
          >
            {displayValue || placeholder || t('scan.datePicker.selectDateTime')}
          </span>
        </span>
        <ChevronDown
          size={16}
          className={`shrink-0 text-muted-foreground transition ${open ? 'rotate-180' : ''}`}
        />
      </button>
      {open && createPortal(
        <div ref={popoverRef} style={popoverStyle ? { position: 'fixed', top: popoverStyle.top, left: popoverStyle.left, width: popoverStyle.width, maxHeight: popoverStyle.maxHeight, zIndex: 60 } : undefined} className="overflow-y-auto rounded-[14px] border border-[hsl(var(--panel-border))] bg-[hsl(var(--panel-bg))] shadow-[0_16px_34px_hsl(var(--background)/0.34)]">
          <div className="flex items-center justify-between border-b border-border px-3 py-2"><div className="text-sm font-medium">{new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' }).format(viewMonth)}</div><div className="flex items-center gap-2"><IconButton icon={<ChevronLeft size={16} />} onClick={() => setViewMonth((prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1))} title={t('scan.datePicker.previousMonth')} /><IconButton icon={<ChevronRight size={16} />} onClick={() => setViewMonth((prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1))} title={t('scan.datePicker.nextMonth')} /></div></div>
          <div className="px-3 py-2"><div className="grid grid-cols-7 text-xs text-muted-foreground">{weekdayLabels.map((label) => <div key={label} className="py-1 text-center">{label}</div>)}</div><div className="grid grid-cols-7 gap-1">{calendarDays.map(({ date, isCurrentMonth }) => { const isSelected = date.getFullYear() === draftDate.getFullYear() && date.getMonth() === draftDate.getMonth() && date.getDate() === draftDate.getDate(); return <button key={date.toISOString()} type="button" onClick={() => handleDaySelect(date)} className={`h-8 rounded text-sm ${isSelected ? 'bg-primary text-primary-foreground' : isCurrentMonth ? 'text-foreground hover:bg-secondary/70' : 'text-muted-foreground/60 hover:bg-secondary/40'}`}>{date.getDate()}</button> })}</div></div>
          <div className="border-t border-border px-3 py-2"><div className="flex items-center gap-2"><Select searchable={false} value={String(draftDate.getHours()).padStart(2, '0')} onChange={(event) => { const next = new Date(draftDate); next.setHours(Number(event.target.value), next.getMinutes(), 0, 0); setDraftDate(next) }} className="h-9 w-24 text-sm">{HOURS.map((hour) => <option key={hour} value={hour}>{hour}</option>)}</Select><span className="text-sm text-muted-foreground">:</span><Select searchable={false} value={String(draftDate.getMinutes()).padStart(2, '0')} onChange={(event) => { const next = new Date(draftDate); next.setHours(next.getHours(), Number(event.target.value), 0, 0); setDraftDate(next) }} className="h-9 w-24 text-sm">{MINUTES.map((minute) => <option key={minute} value={minute}>{minute}</option>)}</Select><Button variant="ghost" size="sm" className="ml-auto" onClick={() => { const now = new Date(); setDraftDate(now); setViewMonth(new Date(now.getFullYear(), now.getMonth(), 1)) }}>{t('common.now')}</Button></div></div>
          <div className="flex items-center justify-between border-t border-border px-3 py-2"><Button variant="ghost" size="sm" onClick={() => { onChange(''); setOpen(false) }}>{t('common.clear')}</Button><div className="flex items-center gap-2"><Button variant="secondary" size="sm" onClick={() => setOpen(false)}>{t('common.cancel')}</Button><Button variant="primary" size="sm" onClick={handleApply}>{t('common.apply')}</Button></div></div>
        </div>,
        document.body
      )}
    </div>
  )
}

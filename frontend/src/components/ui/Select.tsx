import { Check, ChevronDown, Search } from 'lucide-react'
import { createPortal } from 'react-dom'
import {
  Children,
  isValidElement,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type ReactNode,
  type SelectHTMLAttributes,
} from 'react'
import { cn } from '../../lib/cn'
import { useI18n } from '../../i18n'
import Input from './Input'

type SelectProps = Omit<SelectHTMLAttributes<HTMLSelectElement>, 'children'> & {
  children: ReactNode
  menuClassName?: string
  placeholder?: string
  searchable?: boolean
  searchPlaceholder?: string
}

type SelectOption = {
  value: string
  label: string
  disabled: boolean
}

const nodeToText = (node: ReactNode): string => {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(nodeToText).join('')
  if (isValidElement(node)) return nodeToText(node.props.children)
  return ''
}

const collectOptions = (children: ReactNode): SelectOption[] => {
  const options: SelectOption[] = []

  Children.forEach(children, (child) => {
    if (!isValidElement<{ value?: unknown; disabled?: boolean; children?: ReactNode }>(child)) return

    if (child.type === 'option') {
      const label = nodeToText(child.props.children)
      options.push({
        value: String(child.props.value ?? label),
        label,
        disabled: Boolean(child.props.disabled),
      })
      return
    }

    if (child.type === 'optgroup') {
      Children.forEach(child.props.children, (nestedChild) => {
        if (
          !isValidElement<{ value?: unknown; disabled?: boolean; children?: ReactNode }>(nestedChild) ||
          nestedChild.type !== 'option'
        ) {
          return
        }
        const label = nodeToText(nestedChild.props.children)
        options.push({
          value: String(nestedChild.props.value ?? label),
          label,
          disabled: Boolean(nestedChild.props.disabled),
        })
      })
    }
  })

  return options
}

export default function Select({
  value,
  defaultValue,
  onChange,
  disabled = false,
  className,
  menuClassName,
  children,
  placeholder,
  id,
  name,
  title,
  searchable,
  searchPlaceholder = 'Search...',
  'aria-label': ariaLabel,
}: SelectProps) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const menuRef = useRef<HTMLDivElement | null>(null)
  const searchInputRef = useRef<HTMLInputElement | null>(null)
  const [menuStyle, setMenuStyle] = useState<{
    top: number
    left: number
    width: number
    maxHeight: number
  } | null>(null)

  const options = useMemo(() => collectOptions(children), [children])
  const selectedValue =
    value !== undefined
      ? String(value)
      : defaultValue !== undefined
        ? String(defaultValue)
        : options[0]?.value ?? ''
  const selectedOption = options.find((option) => option.value === selectedValue) ?? null
  const displayLabel = selectedOption?.label || placeholder || selectedValue || 'Select'
  const resolvedSearchPlaceholder =
    searchPlaceholder === 'Search...' ? t('common.search') : searchPlaceholder
  const showSearch = searchable ?? options.length >= 18
  const normalizedQuery = query.trim().toLowerCase()
  const filteredOptions = useMemo(() => {
    if (!normalizedQuery) return options
    return options.filter((option) => option.label.toLowerCase().includes(normalizedQuery))
  }, [normalizedQuery, options])

  const updateMenuPosition = useCallback(() => {
    const trigger = triggerRef.current
    if (!trigger) return
    const rect = trigger.getBoundingClientRect()
    const margin = 8
    const width = Math.max(rect.width, 168)
    const viewportWidth = window.innerWidth
    const viewportHeight = window.innerHeight
    let left = rect.left
    if (left + width > viewportWidth - margin) {
      left = Math.max(margin, viewportWidth - margin - width)
    }
    const estimatedHeight = Math.min(Math.max(options.length * 36 + 16, 120), 320)
    const spaceBelow = viewportHeight - rect.bottom - margin
    const spaceAbove = rect.top - margin
    let top = rect.bottom + 8
    const opensAbove = spaceBelow < estimatedHeight && spaceAbove > spaceBelow
    const availableHeight = Math.max(120, (opensAbove ? spaceAbove : spaceBelow) - 8)
    const maxHeight = Math.min(320, availableHeight)
    if (opensAbove) {
      top = Math.max(margin, rect.top - maxHeight - 8)
    }
    setMenuStyle({ top, left, width, maxHeight })
  }, [options.length])

  useLayoutEffect(() => {
    if (!open) return
    updateMenuPosition()
  }, [open, updateMenuPosition])

  useEffect(() => {
    if (!open) {
      setQuery('')
      return
    }
    if (!showSearch) return
    const timer = window.setTimeout(() => searchInputRef.current?.focus(), 0)
    return () => window.clearTimeout(timer)
  }, [open, showSearch])

  useEffect(() => {
    if (!open) return

    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node
      if (triggerRef.current?.contains(target)) return
      if (menuRef.current?.contains(target)) return
      setOpen(false)
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }

    const handleReposition = () => updateMenuPosition()

    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    window.addEventListener('resize', handleReposition)
    window.addEventListener('scroll', handleReposition, true)

    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('resize', handleReposition)
      window.removeEventListener('scroll', handleReposition, true)
    }
  }, [open, updateMenuPosition])

  const handleSelect = (nextValue: string) => {
    if (!onChange) {
      setOpen(false)
      return
    }
    const syntheticEvent = {
      target: { value: nextValue, id, name },
      currentTarget: { value: nextValue, id, name },
    } as unknown as ChangeEvent<HTMLSelectElement>
    onChange(syntheticEvent)
    setOpen(false)
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        id={id}
        name={name}
        title={title}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => {
          if (disabled) return
          setOpen((prev) => !prev)
        }}
        className={cn(
          'relative z-0 flex h-10 w-full items-center justify-between gap-3 rounded-lg border border-border/85 bg-[hsl(var(--surface-soft)/0.68)] px-3.5 text-sm text-foreground outline-none transition-[border-color,box-shadow,background-color] shadow-[inset_0_1px_0_0_hsl(var(--foreground)/0.06)] focus:z-[2] focus:border-[hsl(var(--primary)/0.34)] focus:bg-[hsl(var(--surface-soft)/0.74)] focus:ring-0 focus:ring-offset-0 focus:shadow-[0_0_0_1px_hsl(var(--primary)/0.2),0_0_0_3px_hsl(var(--primary)/0.08),inset_0_1px_0_0_hsl(var(--foreground)/0.06)] focus-visible:z-[2] focus-visible:border-[hsl(var(--primary)/0.34)] focus-visible:bg-[hsl(var(--surface-soft)/0.74)] focus-visible:ring-0 focus-visible:ring-offset-0 focus-visible:shadow-[0_0_0_1px_hsl(var(--primary)/0.2),0_0_0_3px_hsl(var(--primary)/0.08),inset_0_1px_0_0_hsl(var(--foreground)/0.06)] disabled:cursor-not-allowed disabled:opacity-60',
          className,
        )}
      >
        <span className="min-w-0 truncate text-left">{displayLabel}</span>
        <ChevronDown
          size={16}
          className={cn('shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')}
        />
      </button>
      {open && menuStyle
        ? createPortal(
            <div
              ref={menuRef}
              style={{
                position: 'fixed',
                top: menuStyle.top,
                left: menuStyle.left,
                width: menuStyle.width,
                maxHeight: menuStyle.maxHeight,
                zIndex: 80,
              }}
              className={cn(
                'overflow-hidden rounded-[16px] border border-[hsl(var(--panel-border))] bg-[hsl(var(--panel-bg))] shadow-[0_18px_40px_hsl(var(--shadow)/0.28)]',
                menuClassName,
              )}
              role="listbox"
              aria-label={ariaLabel ?? title}
            >
              <div className="overflow-y-auto" style={{ maxHeight: menuStyle.maxHeight }}>
                {showSearch ? (
                  <div className="sticky top-0 z-10 border-b border-border/70 bg-[hsl(var(--panel-bg)/0.98)] px-2.5 py-2 backdrop-blur-xl">
                    <div className="relative">
                      <Search
                        size={14}
                        className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                      />
                      <Input
                        ref={searchInputRef}
                        value={query}
                        onChange={(event) => setQuery(event.target.value)}
                        placeholder={resolvedSearchPlaceholder}
                        size="sm"
                        className="h-9 pl-9 pr-3"
                        aria-label={`${ariaLabel ?? title ?? 'Select'} search`}
                      />
                    </div>
                  </div>
                ) : null}
                <div className="p-1.5">
                  {filteredOptions.length === 0 ? (
                    <div className="px-3 py-3 text-[13px] text-muted-foreground">
                      {t('common.noMatches')}
                    </div>
                  ) : (
                    filteredOptions.map((option) => {
                      const isSelected = option.value === selectedValue
                      return (
                      <button
                        key={option.value}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        disabled={option.disabled}
                        onClick={() => handleSelect(option.value)}
                        className={cn(
                          'flex w-full items-center gap-2 rounded-lg border border-transparent px-3 py-1.5 text-left text-[13px] transition',
                          isSelected
                            ? 'border border-[hsl(var(--primary)/0.18)] bg-[hsl(var(--surface-soft)/0.78)] text-foreground'
                            : 'text-foreground hover:bg-[hsl(var(--surface-soft)/0.62)]',
                          option.disabled && 'cursor-not-allowed opacity-50',
                        )}
                      >
                        <span className="flex h-4 w-4 shrink-0 items-center justify-center">
                          {isSelected ? <Check size={14} className="text-[hsl(var(--primary)/0.9)]" /> : null}
                        </span>
                        <span className="truncate">{option.label}</span>
                      </button>
                      )
                    })
                  )}
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  )
}

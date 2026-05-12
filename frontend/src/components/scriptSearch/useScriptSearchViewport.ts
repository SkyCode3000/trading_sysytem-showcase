import { useEffect, useMemo, useRef, useState } from 'react'
import {
  COMPILE_DIAGNOSTICS_LIMIT,
  SCRIPT_ROW_HEIGHT_COMPACT,
  SCRIPT_ROW_HEIGHT_DIAGNOSTICS,
  SCRIPT_ROW_HEIGHT_LIBRARY,
  buildVirtualScriptWindow,
  type ScriptCatalogScope,
  type ScriptKindFilter,
  type ScriptOption,
} from './scriptSearchModel'
import type { ScriptSelectorViewMode } from './scriptSearchTypes'

type UseScriptSearchViewportParams = {
  open: boolean
  catalogScope: ScriptCatalogScope
  kindFilter: ScriptKindFilter
  normalizedQuery: string
  selectedLibraryFamilyKey: string | null
  viewMode: ScriptSelectorViewMode
  visibleScripts: ScriptOption[]
}

export default function useScriptSearchViewport({
  open,
  catalogScope,
  kindFilter,
  normalizedQuery,
  selectedLibraryFamilyKey,
  viewMode,
  visibleScripts,
}: UseScriptSearchViewportParams) {
  const inputRef = useRef<HTMLInputElement | null>(null)
  const listRef = useRef<HTMLDivElement | null>(null)
  const [scrollTop, setScrollTop] = useState(0)
  const [viewportHeight, setViewportHeight] = useState(0)

  useEffect(() => {
    if (!open) return
    setScrollTop(0)
    const timer = window.setTimeout(() => inputRef.current?.focus(), 0)
    return () => window.clearTimeout(timer)
  }, [open])

  useEffect(() => {
    if (!open) return
    const node = listRef.current
    if (!node) return

    const syncViewportHeight = () => {
      setViewportHeight(node.clientHeight)
      setScrollTop(node.scrollTop)
    }
    syncViewportHeight()

    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(syncViewportHeight)
    observer.observe(node)
    return () => observer.disconnect()
  }, [open])

  const rowHeight =
    catalogScope === 'library'
      ? SCRIPT_ROW_HEIGHT_LIBRARY
      : catalogScope === 'my' && viewMode === 'diagnostics'
        ? SCRIPT_ROW_HEIGHT_DIAGNOSTICS
        : SCRIPT_ROW_HEIGHT_COMPACT

  const virtualWindow = useMemo(
    () =>
      buildVirtualScriptWindow({
        items: visibleScripts,
        rowHeight,
        scrollTop,
        viewportHeight,
      }),
    [rowHeight, scrollTop, viewportHeight, visibleScripts],
  )

  const diagnosticScripts = useMemo(
    () =>
      catalogScope === 'my' && viewMode === 'diagnostics'
        ? virtualWindow.items.slice(0, COMPILE_DIAGNOSTICS_LIMIT)
        : [],
    [catalogScope, viewMode, virtualWindow.items],
  )

  useEffect(() => {
    const node = listRef.current
    if (node) node.scrollTop = 0
    setScrollTop(0)
  }, [catalogScope, kindFilter, normalizedQuery, selectedLibraryFamilyKey, viewMode])

  return {
    diagnosticScripts,
    inputRef,
    listRef,
    rowHeight,
    setScrollTop,
    virtualWindow,
  }
}

import { useEffect, useMemo, useState } from 'react'

export const RESPONSIVE_BREAKPOINTS = {
  mobile: 768,
  tablet: 1024,
  desktop: 1360,
} as const

export type ResponsiveMode = 'mobile' | 'tablet' | 'laptop' | 'desktop'

export type ResponsiveLayout = {
  width: number
  height: number
  mode: ResponsiveMode
  isMobile: boolean
  isTablet: boolean
  isLaptop: boolean
  isDesktop: boolean
  isCompact: boolean
  shouldStackWorkspace: boolean
  shouldUseOverlayPanels: boolean
  shouldReduceWorkspaceChrome: boolean
}

type ViewportSnapshot = {
  width: number
  height: number
}

const getViewportSnapshot = (): ViewportSnapshot => {
  if (typeof window === 'undefined') {
    return { width: RESPONSIVE_BREAKPOINTS.desktop, height: 900 }
  }

  const viewport = window.visualViewport
  return {
    width: Math.round(viewport?.width ?? window.innerWidth),
    height: Math.round(viewport?.height ?? window.innerHeight),
  }
}

export const getResponsiveMode = (width: number): ResponsiveMode => {
  if (width < RESPONSIVE_BREAKPOINTS.mobile) return 'mobile'
  if (width < RESPONSIVE_BREAKPOINTS.tablet) return 'tablet'
  if (width < RESPONSIVE_BREAKPOINTS.desktop) return 'laptop'
  return 'desktop'
}

export const buildResponsiveLayout = ({
  width,
  height,
}: ViewportSnapshot): ResponsiveLayout => {
  const mode = getResponsiveMode(width)
  const isMobile = mode === 'mobile'
  const isTablet = mode === 'tablet'
  const isLaptop = mode === 'laptop'
  const isDesktop = mode === 'desktop'

  return {
    width,
    height,
    mode,
    isMobile,
    isTablet,
    isLaptop,
    isDesktop,
    isCompact: isMobile || isTablet,
    shouldStackWorkspace: width < RESPONSIVE_BREAKPOINTS.tablet,
    shouldUseOverlayPanels: width < RESPONSIVE_BREAKPOINTS.desktop,
    shouldReduceWorkspaceChrome: height < 760 || width < RESPONSIVE_BREAKPOINTS.tablet,
  }
}

export const useResponsiveLayout = (): ResponsiveLayout => {
  const [viewport, setViewport] = useState(getViewportSnapshot)

  useEffect(() => {
    let rafId: number | null = null

    const updateViewport = () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId)
      rafId = window.requestAnimationFrame(() => {
        setViewport(getViewportSnapshot())
        rafId = null
      })
    }

    window.addEventListener('resize', updateViewport)
    window.visualViewport?.addEventListener('resize', updateViewport)

    updateViewport()
    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId)
      window.removeEventListener('resize', updateViewport)
      window.visualViewport?.removeEventListener('resize', updateViewport)
    }
  }, [])

  return useMemo(() => buildResponsiveLayout(viewport), [viewport])
}

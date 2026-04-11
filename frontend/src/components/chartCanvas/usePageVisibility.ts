import { useEffect, useState } from 'react'

export const usePageVisibility = () => {
  const [pageVisible, setPageVisible] = useState(() => !document.hidden)

  useEffect(() => {
    const handleVisibility = () => {
      setPageVisible(!document.hidden)
    }
    document.addEventListener('visibilitychange', handleVisibility)
    return () => document.removeEventListener('visibilitychange', handleVisibility)
  }, [])

  return pageVisible
}

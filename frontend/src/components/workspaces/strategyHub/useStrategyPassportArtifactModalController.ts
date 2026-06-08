import { useEffect, useMemo, useState } from 'react'
import {
  api,
  type StrategyPassportArtifactDetailResponse,
  type StrategyPassportArtifactSummary,
} from '../../../lib/api'
import { evidenceViewFromDetail } from './strategyPassportArtifactModalModel'

export function useStrategyPassportArtifactModalController({
  open,
  scriptId,
}: {
  open: boolean
  scriptId: string | null
}) {
  const [items, setItems] = useState<StrategyPassportArtifactSummary[]>([])
  const [selectedArtifactId, setSelectedArtifactId] = useState<string | null>(null)
  const [detail, setDetail] = useState<StrategyPassportArtifactDetailResponse | null>(null)
  const [isLoadingList, setIsLoadingList] = useState(false)
  const [isLoadingDetail, setIsLoadingDetail] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open || !scriptId) return
    let cancelled = false

    setItems([])
    setDetail(null)
    setSelectedArtifactId(null)
    setError(null)
    setIsLoadingList(true)

    void api
      .strategyPassportArtifacts(scriptId, { limit: 12 })
      .then((response) => {
        if (cancelled) return
        setItems(response.items)
        setSelectedArtifactId(response.items[0]?.id ?? null)
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load passport history')
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoadingList(false)
        }
      })

    return () => {
      cancelled = true
    }
  }, [open, scriptId])

  useEffect(() => {
    if (!open || !scriptId || !selectedArtifactId) return
    let cancelled = false

    setDetail(null)
    setError(null)
    setIsLoadingDetail(true)

    void api
      .strategyPassportArtifactDetail(scriptId, selectedArtifactId)
      .then((response) => {
        if (!cancelled) {
          setDetail(response)
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load passport artifact')
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoadingDetail(false)
        }
      })

    return () => {
      cancelled = true
    }
  }, [open, scriptId, selectedArtifactId])

  const evidence = useMemo(() => evidenceViewFromDetail(detail), [detail])
  const selectedArtifact = detail?.artifact ?? items.find((item) => item.id === selectedArtifactId)

  return {
    detail,
    error,
    evidence,
    isLoadingDetail,
    isLoadingList,
    items,
    selectedArtifact,
    selectedArtifactId,
    setSelectedArtifactId,
  }
}

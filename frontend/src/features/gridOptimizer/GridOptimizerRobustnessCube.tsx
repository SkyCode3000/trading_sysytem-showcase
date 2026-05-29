import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AlertTriangle, Box, ExternalLink, Layers, ShieldCheck, Target, TrendingUp } from 'lucide-react'
import * as THREE from 'three'
import type { GridResult } from '../../lib/api'
import Button from '../../components/ui/Button'
import Select from '../../components/ui/Select'
import { useI18n, type TranslationKey } from '../../i18n'
import {
  buildRobustnessCubeModel,
  buildRobustnessCubeParamOptions,
  type RobustnessCubeCluster,
  type RobustnessCubeMetricId,
  type RobustnessCubeModel,
  type RobustnessCubePoint,
  type RobustnessCubeVolume,
} from './gridOptimizerRobustnessCubeModel'
import {
  formatOptimizerParamValue,
  type OptimizerParamColumn,
} from './resultsTree'

interface GridOptimizerRobustnessCubeProps {
  results: GridResult[]
  paramColumns: OptimizerParamColumn[]
  onOpenResultInStudio?: (result: GridResult) => void
  onCreateBotFromResult?: (result: GridResult) => void
}

const CUBE_METRICS: RobustnessCubeMetricId[] = ['volume', 'stability', 'return', 'profit_factor', 'drawdown', 'trades']

const CUBE_METRIC_LABEL_KEYS: Record<RobustnessCubeMetricId, TranslationKey> = {
  volume: 'scan.cube.metric.volume',
  stability: 'scan.robustness.metric.stability',
  return: 'scan.robustness.metric.return',
  profit_factor: 'scan.robustness.metric.profitFactor',
  drawdown: 'scan.robustness.metric.drawdown',
  trades: 'scan.robustness.metric.trades',
}

const metricColor = (score: number) => {
  if (score >= 72) return new THREE.Color('#34d399')
  if (score >= 48) return new THREE.Color('#f6c35b')
  return new THREE.Color('#f87171')
}

const axisPosition = (index: number, count: number, span: number) => {
  if (count <= 1) return 0
  return (index / (count - 1) - 0.5) * span
}

const clampNumber = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))

const formatSignedPercent = (value: number) => `${value >= 0 ? '+' : ''}${value.toFixed(1)}%`

function MetricCard({
  label,
  value,
  tone = 'neutral',
}: {
  label: string
  value: string
  tone?: 'good' | 'neutral' | 'warning' | 'danger'
}) {
  const valueClass =
    tone === 'good'
      ? 'text-[hsl(var(--tv-green))]'
      : tone === 'warning'
        ? 'text-[hsl(var(--tv-amber))]'
        : tone === 'danger'
          ? 'text-[hsl(var(--tv-red))]'
          : 'text-foreground'
  return (
    <div className="rounded-lg border border-border/45 bg-[hsl(var(--surface-soft)/0.18)] px-2.5 py-2">
      <div className="text-[9px] font-semibold uppercase tracking-[0.11em] text-muted-foreground">{label}</div>
      <div className={`mt-1 font-mono text-[12px] tabular-nums ${valueClass}`}>{value}</div>
    </div>
  )
}

function CubeActionButton({
  children,
  disabled,
  onClick,
}: {
  children: ReactNode
  disabled?: boolean
  onClick?: () => void
}) {
  return (
    <Button
      size="xs"
      variant="subtle"
      disabled={disabled}
      onClick={onClick}
      className="border-border/55 bg-[hsl(var(--surface-soft)/0.26)]"
    >
      {children}
    </Button>
  )
}

function CubeScene({
  model,
  selectedKey,
  onSelectPoint,
}: {
  model: RobustnessCubeModel
  selectedKey: string | null
  onSelectPoint: (key: string) => void
}) {
  const { t } = useI18n()
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const wrapperRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const wrapper = wrapperRef.current
    if (!canvas || !wrapper) return

    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
    })
    renderer.setClearColor(0x000000, 0)
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))

    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(39, 1, 0.1, 100)
    camera.position.set(6.8, 5.8, 7.9)
    camera.lookAt(0, 0, 0)

    const group = new THREE.Group()
    group.position.y = -0.42
    group.rotation.x = -0.12
    group.rotation.y = -0.62
    scene.add(group)

    const ambient = new THREE.AmbientLight(0xffffff, 1.6)
    scene.add(ambient)
    const keyLight = new THREE.DirectionalLight(0xffffff, 1.8)
    keyLight.position.set(4, 6, 5)
    scene.add(keyLight)

    const widthSpan = 6.2
    const depthSpan = 5.2
    const heightSpan = 4.4
    const min = new THREE.Vector3(-widthSpan / 2, -heightSpan / 2, -depthSpan / 2)
    const max = new THREE.Vector3(widthSpan / 2, heightSpan / 2, depthSpan / 2)
    const box = new THREE.Box3(min, max)
    const frame = new THREE.Box3Helper(box, new THREE.Color('#4b6384'))
    ;(frame.material as THREE.LineBasicMaterial).transparent = true
    ;(frame.material as THREE.LineBasicMaterial).opacity = 0.42
    group.add(frame)

    const gridMaterial = new THREE.LineBasicMaterial({ color: '#31445f', transparent: true, opacity: 0.28 })
    const gridPoints: number[] = []
    model.xValues.forEach((_, index) => {
      const x = axisPosition(index, model.xValues.length, widthSpan)
      gridPoints.push(x, -heightSpan / 2, -depthSpan / 2, x, -heightSpan / 2, depthSpan / 2)
    })
    model.yValues.forEach((_, index) => {
      const z = axisPosition(index, model.yValues.length, depthSpan)
      gridPoints.push(-widthSpan / 2, -heightSpan / 2, z, widthSpan / 2, -heightSpan / 2, z)
    })
    model.zLayers.forEach((_, index) => {
      const y = axisPosition(index, model.zLayers.length, heightSpan)
      gridPoints.push(-widthSpan / 2, y, -depthSpan / 2, widthSpan / 2, y, -depthSpan / 2)
      gridPoints.push(-widthSpan / 2, y, -depthSpan / 2, -widthSpan / 2, y, depthSpan / 2)
    })
    const gridGeometry = new THREE.BufferGeometry()
    gridGeometry.setAttribute('position', new THREE.Float32BufferAttribute(gridPoints, 3))
    group.add(new THREE.LineSegments(gridGeometry, gridMaterial))

    const clusterColor = (cluster: RobustnessCubeCluster, index: number) => {
      if (index === 0) return '#34d399'
      return cluster.averageReturn >= 0 ? '#60a5fa' : '#f6c35b'
    }
    const xStep = model.xValues.length > 1 ? widthSpan / (model.xValues.length - 1) : widthSpan
    const zStep = model.yValues.length > 1 ? depthSpan / (model.yValues.length - 1) : depthSpan
    model.clusters.slice(0, 2).forEach((cluster, index) => {
      const xMin = axisPosition(cluster.xMinIndex, model.xValues.length, widthSpan) - xStep * 0.42
      const xMax = axisPosition(cluster.xMaxIndex, model.xValues.length, widthSpan) + xStep * 0.42
      const zMin = axisPosition(cluster.yMinIndex, model.yValues.length, depthSpan) - zStep * 0.42
      const zMax = axisPosition(cluster.yMaxIndex, model.yValues.length, depthSpan) + zStep * 0.42
      const xSize = Math.max(0.42, xMax - xMin)
      const zSize = Math.max(0.42, zMax - zMin)
      const xCenter = (xMin + xMax) / 2
      const zCenter = (zMin + zMax) / 2
      const color = clusterColor(cluster, index)
      const clusterGeometry = new THREE.BoxGeometry(xSize, heightSpan * 0.94, zSize)
      const fill = new THREE.Mesh(
        clusterGeometry,
        new THREE.MeshBasicMaterial({
          color,
          transparent: true,
          opacity: index === 0 ? 0.075 : 0.045,
          depthWrite: false,
        }),
      )
      fill.position.set(xCenter, 0, zCenter)
      group.add(fill)

      const edges = new THREE.LineSegments(
        new THREE.EdgesGeometry(clusterGeometry),
        new THREE.LineBasicMaterial({
          color,
          transparent: true,
          opacity: index === 0 ? 0.72 : 0.46,
        }),
      )
      edges.position.copy(fill.position)
      group.add(edges)

      if (index === 0) {
        const floorGeometry = new THREE.RingGeometry(0.42, 0.62, 42)
        const floorMarker = new THREE.Mesh(
          floorGeometry,
          new THREE.MeshBasicMaterial({
            color,
            transparent: true,
            opacity: 0.28,
            side: THREE.DoubleSide,
          }),
        )
        floorMarker.rotation.x = -Math.PI / 2
        floorMarker.position.set(xCenter, -heightSpan / 2 + 0.02, zCenter)
        group.add(floorMarker)
      }
    })

    const pointMeshes: THREE.Mesh[] = []
    const sphereGeometry = new THREE.SphereGeometry(1, 20, 14)
    const selectedRingGeometry = new THREE.SphereGeometry(1, 24, 16)

    model.points.forEach((point) => {
      const radius = 0.08 + (point.metricScore / 100) * 0.14
      const material = new THREE.MeshStandardMaterial({
        color: metricColor(point.metricScore),
        roughness: 0.45,
        metalness: 0.1,
        transparent: true,
        opacity: 0.36 + Math.min(0.42, point.supportRatio * 0.44),
      })
      const mesh = new THREE.Mesh(sphereGeometry, material)
      mesh.position.set(
        axisPosition(point.xIndex, model.xValues.length, widthSpan),
        axisPosition(point.zIndex, model.zLayers.length, heightSpan),
        axisPosition(point.yIndex, model.yValues.length, depthSpan),
      )
      mesh.scale.setScalar(radius)
      mesh.userData.key = point.key
      group.add(mesh)
      pointMeshes.push(mesh)

      if (point.key === selectedKey || (!selectedKey && point.key === model.stablePoint?.key)) {
        const ringMaterial = new THREE.MeshBasicMaterial({
          color: '#60a5fa',
          transparent: true,
          opacity: 0.32,
          wireframe: true,
        })
        const ring = new THREE.Mesh(selectedRingGeometry, ringMaterial)
        ring.position.copy(mesh.position)
        ring.scale.setScalar(radius * 1.95)
        group.add(ring)
      }
    })

    const raycaster = new THREE.Raycaster()
    const pointer = new THREE.Vector2()
    const drag = {
      active: false,
      moved: false,
      x: 0,
      y: 0,
    }
    let zoomLevel = 1

    const resize = () => {
      const rect = wrapper.getBoundingClientRect()
      const width = Math.max(320, Math.floor(rect.width))
      const height = Math.max(320, Math.floor(rect.height))
      renderer.setSize(width, height, false)
      camera.aspect = width / height
      camera.updateProjectionMatrix()
    }
    const resizeObserver = new ResizeObserver(resize)
    resizeObserver.observe(wrapper)
    resize()

    const render = () => renderer.render(scene, camera)
    let raf = 0
    const animate = () => {
      if (!drag.active) group.rotation.y -= 0.0012
      render()
      raf = window.requestAnimationFrame(animate)
    }
    raf = window.requestAnimationFrame(animate)

    const handlePointerDown = (event: PointerEvent) => {
      drag.active = true
      drag.moved = false
      drag.x = event.clientX
      drag.y = event.clientY
      canvas.setPointerCapture(event.pointerId)
    }

    const handlePointerMove = (event: PointerEvent) => {
      if (!drag.active) return
      const dx = event.clientX - drag.x
      const dy = event.clientY - drag.y
      if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true
      drag.x = event.clientX
      drag.y = event.clientY
      group.rotation.y += dx * 0.008
      group.rotation.x = Math.max(-0.85, Math.min(0.45, group.rotation.x + dy * 0.006))
      render()
    }

    const handleWheel = (event: WheelEvent) => {
      event.preventDefault()
      const nextZoom = clampNumber(zoomLevel * (event.deltaY > 0 ? 0.9 : 1.12), 0.72, 1.72)
      if (Math.abs(nextZoom - zoomLevel) < 0.01) return
      zoomLevel = nextZoom
      group.scale.setScalar(zoomLevel)
      render()
    }

    const handlePointerUp = (event: PointerEvent) => {
      drag.active = false
      canvas.releasePointerCapture(event.pointerId)
      if (drag.moved) return
      const rect = canvas.getBoundingClientRect()
      pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1
      pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1
      raycaster.setFromCamera(pointer, camera)
      const hit = raycaster.intersectObjects(pointMeshes, false)[0]
      const key = hit?.object.userData.key
      if (typeof key === 'string') onSelectPoint(key)
    }

    canvas.addEventListener('pointerdown', handlePointerDown)
    canvas.addEventListener('pointermove', handlePointerMove)
    canvas.addEventListener('pointerup', handlePointerUp)
    canvas.addEventListener('wheel', handleWheel, { passive: false })

    return () => {
      window.cancelAnimationFrame(raf)
      canvas.removeEventListener('pointerdown', handlePointerDown)
      canvas.removeEventListener('pointermove', handlePointerMove)
      canvas.removeEventListener('pointerup', handlePointerUp)
      canvas.removeEventListener('wheel', handleWheel)
      resizeObserver.disconnect()
      const geometries = new Set<THREE.BufferGeometry>()
      const materials = new Set<THREE.Material>()
      scene.traverse((object) => {
        if (!(object instanceof THREE.Mesh || object instanceof THREE.LineSegments)) return
        geometries.add(object.geometry)
        const material = object.material
        if (Array.isArray(material)) material.forEach((item) => materials.add(item))
        else materials.add(material)
      })
      geometries.forEach((geometry) => geometry.dispose())
      materials.forEach((material) => material.dispose())
      renderer.dispose()
    }
  }, [model, onSelectPoint, selectedKey])

  return (
    <div ref={wrapperRef} className="relative h-full min-h-[520px] self-stretch overflow-hidden rounded-[16px] border border-border/55 bg-[radial-gradient(circle_at_50%_20%,hsl(var(--primary)/0.13),transparent_44%),hsl(var(--surface)/0.18)]">
      <canvas
        ref={canvasRef}
        aria-label={t('scan.cube.canvasAria')}
        className="block h-full w-full cursor-grab active:cursor-grabbing"
      />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-wrap items-center justify-between gap-2 border-t border-border/45 bg-[linear-gradient(180deg,hsl(var(--surface)/0.58),hsl(var(--surface)/0.86))] px-3 py-2 text-[10px] text-muted-foreground shadow-[0_-12px_28px_hsl(var(--shadow)/0.16)] backdrop-blur">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <span className="rounded-md border border-border/35 bg-[hsl(var(--surface-soft)/0.16)] px-2 py-1">
            {t('scan.robustness.xPrefix', { label: model.xParam.label })}
          </span>
          <span className="rounded-md border border-border/35 bg-[hsl(var(--surface-soft)/0.16)] px-2 py-1">
            {t('scan.cube.depthPrefix', { label: model.yParam.label })}
          </span>
          <span className="rounded-md border border-border/35 bg-[hsl(var(--surface-soft)/0.16)] px-2 py-1">
            {t('scan.cube.heightLayer')}
          </span>
        </div>
        <div className="flex items-center gap-3">
          <span className="hidden text-foreground/70 sm:inline">{t('scan.cube.controlsHint')}</span>
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[hsl(var(--tv-green))]" />
            {t('scan.cube.legend.robust')}
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[hsl(var(--tv-amber))]" />
            {t('scan.cube.legend.mixed')}
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[hsl(var(--tv-red))]" />
            {t('scan.cube.legend.fragile')}
          </span>
        </div>
      </div>
    </div>
  )
}

function ParameterSummary({
  point,
  paramColumns,
}: {
  point: RobustnessCubePoint
  paramColumns: OptimizerParamColumn[]
}) {
  return (
    <div className="grid gap-1.5">
      {paramColumns
        .filter((column) => point.result.inputs?.[column.id] !== undefined)
        .slice(0, 6)
        .map((column) => (
          <div
            key={column.id}
            className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-lg border border-border/35 bg-[hsl(var(--surface-soft)/0.12)] px-2.5 py-1.5 text-[11px]"
          >
            <span className="truncate text-muted-foreground">{column.label}</span>
            <span className="font-mono text-foreground">
              {formatOptimizerParamValue(point.result.inputs?.[column.id])}
            </span>
          </div>
        ))}
    </div>
  )
}

const pointHealthTone = (point: RobustnessCubePoint) => {
  if (point.totalReturn > 0 && point.profitFactor >= 1 && point.trades >= 5) return 'good'
  if (point.totalReturn > 0 || point.profitFactor >= 1) return 'warning'
  return 'danger'
}

function VolumeRankList({
  volumes,
  selectedVolumeKey,
  stableVolumeKey,
  onSelectPoint,
}: {
  volumes: RobustnessCubeVolume[]
  selectedVolumeKey: string | null
  stableVolumeKey: string | null
  onSelectPoint: (key: string) => void
}) {
  const { t } = useI18n()
  const topVolumes = volumes.slice(0, 3)

  return (
    <div className="mt-3">
      <div className="mb-1.5 flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-[0.11em] text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <Target size={11} />
          {t('scan.cube.topVolumes')}
        </span>
        <span>{t('scan.cube.zones', { count: volumes.length })}</span>
      </div>
      <div className="grid gap-1.5">
        {topVolumes.map((volume, index) => {
          const isSelected = volume.key === selectedVolumeKey
          const isStable = volume.key === stableVolumeKey
          return (
            <button
              key={volume.key}
              type="button"
              onClick={() => onSelectPoint(volume.bestPoint.key)}
              className={`grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 rounded-xl border px-2.5 py-2 text-left transition ${
                isSelected
                  ? 'border-primary/35 bg-primary/10 text-foreground'
                  : 'border-border/40 bg-[hsl(var(--surface-soft)/0.1)] text-muted-foreground hover:border-border/70 hover:text-foreground'
              }`}
            >
              <span className="flex h-6 w-6 items-center justify-center rounded-lg border border-border/35 bg-[hsl(var(--surface)/0.28)] font-mono text-[10px]">
                {index + 1}
              </span>
              <span className="min-w-0">
                <span className="block truncate text-[11px] font-semibold">
                  {volume.xLabel} x {volume.yLabel}
                </span>
                <span className="mt-0.5 block truncate text-[10px]">
                  {t('scan.cube.volumeSupport', {
                    support: volume.supportCount,
                    total: volume.bestPoint.layerCount,
                    avg: formatSignedPercent(volume.averageReturn),
                  })}
                </span>
              </span>
              <span
                className={`rounded-full border px-2 py-0.5 font-mono text-[10px] ${
                  isStable
                    ? 'border-[hsl(var(--tv-green)/0.24)] bg-[hsl(var(--tv-green)/0.08)] text-[hsl(var(--tv-green))]'
                    : 'border-border/40 text-muted-foreground'
                }`}
              >
                {Math.round(volume.volumeScore)}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

function LayerBreakdown({
  volume,
  onSelectPoint,
}: {
  volume: RobustnessCubeVolume
  onSelectPoint: (key: string) => void
}) {
  const { t } = useI18n()
  const rows = [...volume.points].sort((lhs, rhs) => lhs.zLabel.localeCompare(rhs.zLabel))
  const missingLayerCount = Math.max(0, volume.bestPoint.layerCount - volume.points.length)

  return (
    <div className="mt-3">
      <div className="mb-1.5 flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-[0.11em] text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <Layers size={11} />
          {t('scan.cube.layerBreakdown')}
        </span>
        <span>
          {t('scan.cube.layersScanned', {
            count: volume.points.length,
            total: volume.bestPoint.layerCount,
          })}
        </span>
      </div>
      <div className="max-h-28 overflow-auto rounded-xl border border-border/35 bg-[hsl(var(--surface-soft)/0.08)]">
        {rows.map((point) => {
          const tone = pointHealthTone(point)
          const toneClass =
            tone === 'good'
              ? 'text-[hsl(var(--tv-green))]'
              : tone === 'warning'
                ? 'text-[hsl(var(--tv-amber))]'
                : 'text-[hsl(var(--tv-red))]'
          return (
            <button
              key={point.key}
              type="button"
              onClick={() => onSelectPoint(point.key)}
              className="grid w-full grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2 border-b border-border/25 px-2.5 py-2 text-left last:border-b-0 hover:bg-[hsl(var(--surface-soft)/0.12)]"
            >
              <span className="truncate text-[11px] text-foreground">{point.zLabel}</span>
              <span className={`font-mono text-[10px] ${toneClass}`}>{formatSignedPercent(point.totalReturn)}</span>
              <span className="font-mono text-[10px] text-muted-foreground">PF {point.profitFactor.toFixed(2)}</span>
            </button>
          )
        })}
        {missingLayerCount > 0 && (
          <div className="px-2.5 py-2 text-[10px] text-muted-foreground">
            {t('scan.cube.missingLayers', { count: missingLayerCount })}
          </div>
        )}
      </div>
    </div>
  )
}

export default function GridOptimizerRobustnessCube({
  results,
  paramColumns,
  onOpenResultInStudio,
  onCreateBotFromResult,
}: GridOptimizerRobustnessCubeProps) {
  const { t } = useI18n()
  const paramOptions = useMemo(() => buildRobustnessCubeParamOptions(results, paramColumns), [paramColumns, results])
  const [metric, setMetric] = useState<RobustnessCubeMetricId>('volume')
  const [xParamId, setXParamId] = useState<string | null>(null)
  const [yParamId, setYParamId] = useState<string | null>(null)
  const model = useMemo(() => buildRobustnessCubeModel({
    results,
    paramColumns,
    xParamId,
    yParamId,
    metric,
  }), [metric, paramColumns, results, xParamId, yParamId])
  const [selectedKey, setSelectedKey] = useState<string | null>(null)

  useEffect(() => {
    if (paramOptions.length < 2) return
    setXParamId((current) => (
      current && paramOptions.some((option) => option.id === current) ? current : paramOptions[0].id
    ))
    setYParamId((current) => {
      if (current && paramOptions.some((option) => option.id === current)) return current
      return paramOptions.find((option) => option.id !== paramOptions[0].id)?.id ?? null
    })
  }, [paramOptions])

  useEffect(() => {
    if (!model) {
      setSelectedKey(null)
      return
    }
    setSelectedKey((current) => (
      current && model.pointByKey.has(current) ? current : model.stablePoint?.key ?? model.points[0]?.key ?? null
    ))
  }, [model])

  if (!model) {
    return (
      <div className="m-3 rounded-[18px] border border-border/65 bg-[hsl(var(--surface-soft)/0.1)] px-4 py-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <Box size={15} className="text-primary" />
          {t('scan.cube.title')}
        </div>
        <div className="mt-1 text-xs text-muted-foreground">
          {t('scan.cube.needData')}
        </div>
      </div>
    )
  }

  const selectedPoint = selectedKey ? model.pointByKey.get(selectedKey) ?? null : null
  const activePoint = selectedPoint ?? model.stablePoint ?? model.bestReturnPoint
  const activeIsBestSpike = Boolean(
    activePoint &&
      activePoint.key === model.bestReturnPoint?.key &&
      activePoint.key !== model.stablePoint?.key,
  )
  const rankedVolumes = [...model.volumes].sort((lhs, rhs) => rhs.volumeScore - lhs.volumeScore)
  const activeVolume =
    activePoint
      ? model.volumes.find((volume) => volume.xKey === activePoint.xKey && volume.yKey === activePoint.yKey) ?? null
      : null
  const activeCluster =
    activeVolume
      ? model.clusters.find((cluster) => cluster.volumeKeys.includes(activeVolume.key)) ?? model.stableCluster
      : model.stableCluster
  const bestReturnDelta =
    model.bestReturnPoint && model.stablePoint
      ? model.bestReturnPoint.totalReturn - model.stablePoint.totalReturn
      : null

  return (
    <section className="flex min-h-[560px] w-full flex-1 flex-col overflow-hidden rounded-[18px] border border-border/70 bg-[hsl(var(--surface-soft)/0.09)] shadow-[inset_0_1px_0_hsl(0_0%_100%/0.03)]">
      <div className="border-b border-border/55 bg-[linear-gradient(135deg,hsl(var(--surface-soft)/0.22),transparent)] px-3 py-2.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-xl border border-primary/20 bg-primary/10 text-primary">
              <Box size={14} />
            </span>
            <div>
              <div className="text-sm font-semibold text-foreground">{t('scan.cube.heading')}</div>
              <div className="text-[11px] text-muted-foreground">
                {t('scan.cube.copy')}
              </div>
            </div>
          </div>
          <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
            model.overfitRisk
              ? 'border-[hsl(var(--tv-amber)/0.28)] bg-[hsl(var(--tv-amber)/0.09)] text-[hsl(var(--tv-amber))]'
              : 'border-[hsl(var(--tv-green)/0.26)] bg-[hsl(var(--tv-green)/0.08)] text-[hsl(var(--tv-green))]'
          }`}>
            {model.overfitRisk ? <AlertTriangle size={12} /> : <ShieldCheck size={12} />}
            {model.overfitRisk ? t('scan.cube.isolatedPeakRisk') : t('scan.cube.robustVolumeFound')}
          </span>
        </div>

        <div className="mt-2 grid gap-2 md:grid-cols-3">
          <Select
            value={metric}
            onChange={(event) => setMetric(event.target.value as RobustnessCubeMetricId)}
            aria-label={t('scan.cube.metricAria')}
            className="h-9 text-xs"
          >
            {CUBE_METRICS.map((item) => (
              <option key={item} value={item}>{t(CUBE_METRIC_LABEL_KEYS[item])}</option>
            ))}
          </Select>
          <Select
            value={model.xParam.id}
            onChange={(event) => setXParamId(event.target.value)}
            aria-label={t('scan.cube.xAria')}
            className="h-9 text-xs"
          >
            {paramOptions.map((option) => (
              <option key={option.id} value={option.id} disabled={option.id === model.yParam.id}>
                {t('scan.robustness.xPrefix', { label: option.label })}
              </option>
            ))}
          </Select>
          <Select
            value={model.yParam.id}
            onChange={(event) => setYParamId(event.target.value)}
            aria-label={t('scan.cube.yAria')}
            className="h-9 text-xs"
          >
            {paramOptions.map((option) => (
              <option key={option.id} value={option.id} disabled={option.id === model.xParam.id}>
                {t('scan.robustness.yPrefix', { label: option.label })}
              </option>
            ))}
          </Select>
        </div>

        <div className="mt-2 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          <MetricCard label={t('scan.cube.layers')} value={String(model.zLayers.length)} />
          <MetricCard label={t('scan.cube.clusters')} value={String(model.clusters.length)} />
          <MetricCard
            label={t('scan.cube.stableSupport')}
            value={model.stableVolume ? `${model.stableVolume.supportCount}/${model.zLayers.length}` : '--'}
            tone={model.stableVolume && model.stableVolume.supportRatio >= 0.5 ? 'good' : 'warning'}
          />
          <MetricCard
            label={t('scan.cube.spikePremium')}
            value={bestReturnDelta == null ? '--' : formatSignedPercent(bestReturnDelta)}
            tone={model.overfitRisk ? 'warning' : 'neutral'}
          />
        </div>
      </div>

      <div className="grid min-h-0 flex-1 items-stretch gap-3 p-3 xl:grid-cols-[minmax(0,1fr)_320px]">
        <CubeScene model={model} selectedKey={selectedKey} onSelectPoint={setSelectedKey} />

        <aside className="flex h-full min-h-[360px] flex-col self-stretch overflow-auto rounded-[14px] border border-border/55 bg-[hsl(var(--surface)/0.18)] p-2.5 xl:min-h-[520px]">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
              <TrendingUp size={14} className="text-primary" />
              {t('scan.cube.lensTitle')}
            </div>
            {activePoint && (
              <span className="rounded-full border border-primary/20 bg-primary/10 px-2 py-0.5 font-mono text-[10px] text-primary">
                {Math.round(activePoint.cubeScore)}
              </span>
            )}
          </div>
          <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground">
            {model.overfitRisk ? t('scan.cube.insight.spike') : t('scan.cube.insight.robust')}
          </p>

          {activePoint && (
            <>
              <div className="mt-2 grid grid-cols-2 gap-1.5">
                <MetricCard
                  label={t('scan.cube.volume')}
                  value={`${activePoint.supportCount}/${activePoint.layerCount}`}
                  tone={activePoint.supportRatio >= 0.5 ? 'good' : 'warning'}
                />
                <MetricCard
                  label={t('scan.robustness.return')}
                  value={`${activePoint.totalReturn.toFixed(1)}%`}
                  tone={activePoint.totalReturn >= 0 ? 'good' : 'danger'}
                />
                <MetricCard label="PF" value={activePoint.profitFactor.toFixed(2)} />
                <MetricCard
                  label={t('scan.cube.zoneAverage')}
                  value={activeVolume ? formatSignedPercent(activeVolume.averageReturn) : '--'}
                  tone={activeVolume && activeVolume.averageReturn >= 0 ? 'good' : 'danger'}
                />
              </div>

              <div className={`mt-2 rounded-xl border px-2.5 py-1.5 text-[11px] leading-relaxed ${
                activeIsBestSpike
                  ? 'border-[hsl(var(--tv-amber)/0.24)] bg-[hsl(var(--tv-amber)/0.08)] text-[hsl(var(--tv-amber))]'
                  : 'border-[hsl(var(--tv-green)/0.22)] bg-[hsl(var(--tv-green)/0.07)] text-[hsl(var(--tv-green))]'
              }`}>
                {activeIsBestSpike
                  ? t('scan.cube.pointBestButNotVolume')
                  : t('scan.cube.pointSupported', {
                    value: Math.round(activePoint.supportRatio * 100),
                  })}
              </div>

              {activeCluster && (
                <div className="mt-2 rounded-xl border border-primary/20 bg-primary/5 px-2.5 py-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-foreground">{activeCluster.label}</span>
                    <span className="rounded-full border border-primary/25 bg-primary/10 px-2 py-0.5 font-mono text-[10px] text-primary">
                      {Math.round(activeCluster.clusterScore)}
                    </span>
                  </div>
                  <div className="mt-1 grid grid-cols-3 gap-1 text-[10px] text-muted-foreground">
                    <span>{t('scan.cube.zones', { count: activeCluster.zoneCount })}</span>
                    <span>{t('scan.cube.dense', { value: Math.round(activeCluster.densityRatio * 100) })}</span>
                    <span>{formatSignedPercent(activeCluster.averageReturn)}</span>
                  </div>
                </div>
              )}

              <VolumeRankList
                volumes={rankedVolumes}
                selectedVolumeKey={activeVolume?.key ?? null}
                stableVolumeKey={model.stableVolume?.key ?? null}
                onSelectPoint={setSelectedKey}
              />

              {activeVolume && (
                <LayerBreakdown volume={activeVolume} onSelectPoint={setSelectedKey} />
              )}

              <div className="mt-3">
                <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.11em] text-muted-foreground">
                  {t('scan.cube.config')}
                </div>
                <ParameterSummary point={activePoint} paramColumns={paramColumns} />
              </div>

              <div className="mt-3 flex flex-wrap gap-2">
                <CubeActionButton
                  disabled={!onOpenResultInStudio}
                  onClick={() => onOpenResultInStudio?.(activePoint.result)}
                >
                  <ExternalLink size={12} />
                  {t('scan.results.action.studio')}
                </CubeActionButton>
                <CubeActionButton
                  disabled={!onCreateBotFromResult}
                  onClick={() => onCreateBotFromResult?.(activePoint.result)}
                >
                  {t('scan.results.action.bot')}
                </CubeActionButton>
              </div>
            </>
          )}
        </aside>
      </div>
    </section>
  )
}

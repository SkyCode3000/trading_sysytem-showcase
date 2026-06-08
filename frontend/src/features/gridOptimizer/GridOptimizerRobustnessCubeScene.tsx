import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { useI18n } from '../../i18n'
import type {
  RobustnessCubeCluster,
  RobustnessCubeModel,
} from './gridOptimizerRobustnessCubeModel'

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

export function GridOptimizerRobustnessCubeScene({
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

export type CanvasRenderingTarget2D = {
  useMediaCoordinateSpace: (
    callback: (scope: {
      context: CanvasRenderingContext2D
      mediaSize: { width: number; height: number }
    }) => void
  ) => void
  useBitmapCoordinateSpace: (
    callback: (scope: {
      context: CanvasRenderingContext2D
      bitmapSize: { width: number; height: number }
      horizontalPixelRatio: number
      verticalPixelRatio: number
    }) => void
  ) => void
}

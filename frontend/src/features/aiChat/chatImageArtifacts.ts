export const MIN_RENDERED_IMAGE_BYTES = 256

export const isUsableImagePayload = (payload: string) =>
  payload.trim().length >= MIN_RENDERED_IMAGE_BYTES

export const isLikelyBlankRaster = (
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
) => {
  const totalPixels = width * height
  if (totalPixels <= 0 || pixels.length < totalPixels * 4) return true

  let opaquePixels = 0
  let minR = 255
  let minG = 255
  let minB = 255
  let maxR = 0
  let maxG = 0
  let maxB = 0

  for (let offset = 0; offset < pixels.length; offset += 4) {
    const alpha = pixels[offset + 3]
    if (alpha <= 8) continue

    opaquePixels += 1
    const red = pixels[offset]
    const green = pixels[offset + 1]
    const blue = pixels[offset + 2]
    minR = Math.min(minR, red)
    minG = Math.min(minG, green)
    minB = Math.min(minB, blue)
    maxR = Math.max(maxR, red)
    maxG = Math.max(maxG, green)
    maxB = Math.max(maxB, blue)
  }

  if (opaquePixels / totalPixels < 0.02) return true
  const colorRange = (maxR - minR) + (maxG - minG) + (maxB - minB)
  return colorRange < 18
}

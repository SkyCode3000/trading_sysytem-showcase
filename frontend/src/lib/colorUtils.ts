export type RgbColor = {
  r: number
  g: number
  b: number
}

export type HsvColor = {
  h: number
  s: number
  v: number
}

const HEX_COLOR_PATTERN = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i

export const clampNumber = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value))

const normalizeHue = (hue: number) => ((hue % 360) + 360) % 360

export const normalizeHexColor = (value: string) => {
  const raw = value.trim()
  const match = HEX_COLOR_PATTERN.exec(raw)
  if (!match) return '#000000'

  const hex = match[1]
  if (hex.length === 3) {
    return `#${hex
      .split('')
      .map((char) => `${char}${char}`)
      .join('')}`.toUpperCase()
  }

  return `#${hex}`.toUpperCase()
}

export const hexToRgbColor = (value: string): RgbColor => {
  const hex = normalizeHexColor(value).slice(1)
  return {
    r: Number.parseInt(hex.slice(0, 2), 16),
    g: Number.parseInt(hex.slice(2, 4), 16),
    b: Number.parseInt(hex.slice(4, 6), 16),
  }
}

export const rgbToHexColor = ({ r, g, b }: RgbColor) =>
  `#${[r, g, b]
    .map((channel) =>
      Math.round(clampNumber(channel, 0, 255))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`.toUpperCase()

export const rgbToHsvColor = ({ r, g, b }: RgbColor): HsvColor => {
  const red = clampNumber(r, 0, 255) / 255
  const green = clampNumber(g, 0, 255) / 255
  const blue = clampNumber(b, 0, 255) / 255
  const max = Math.max(red, green, blue)
  const min = Math.min(red, green, blue)
  const delta = max - min

  let hue = 0
  if (delta > 0) {
    if (max === red) {
      hue = 60 * (((green - blue) / delta) % 6)
    } else if (max === green) {
      hue = 60 * ((blue - red) / delta + 2)
    } else {
      hue = 60 * ((red - green) / delta + 4)
    }
  }

  return {
    h: normalizeHue(hue),
    s: max === 0 ? 0 : delta / max,
    v: max,
  }
}

export const hsvToRgbColor = ({ h, s, v }: HsvColor): RgbColor => {
  const hue = normalizeHue(h)
  const saturation = clampNumber(s, 0, 1)
  const value = clampNumber(v, 0, 1)
  const chroma = value * saturation
  const x = chroma * (1 - Math.abs(((hue / 60) % 2) - 1))
  const match = value - chroma
  let red = 0
  let green = 0
  let blue = 0

  if (hue < 60) {
    red = chroma
    green = x
  } else if (hue < 120) {
    red = x
    green = chroma
  } else if (hue < 180) {
    green = chroma
    blue = x
  } else if (hue < 240) {
    green = x
    blue = chroma
  } else if (hue < 300) {
    red = x
    blue = chroma
  } else {
    red = chroma
    blue = x
  }

  return {
    r: Math.round((red + match) * 255),
    g: Math.round((green + match) * 255),
    b: Math.round((blue + match) * 255),
  }
}

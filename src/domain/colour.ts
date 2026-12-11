import { median } from './stats.ts'

/** A colour, 0 to 255 a channel. */
export interface Rgb { readonly r: number; readonly g: number; readonly b: number }

/** A colour as a preset writes it: #RRGGBB. */
export type HexColour = string

/** Brightness, 0 to 255 (BT.601 weights). */
export const brightness = ({ r, g, b }: Rgb): number => 0.299 * r + 0.587 * g + 0.114 * b

/** Each channel's median over the colours (callers pass at least one; none gives black). */
export function medianColour(colours: readonly Rgb[]): Rgb {
  const channel = (read: (colour: Rgb) => number): number => median(colours.map(read)) ?? 0
  return { r: channel((c) => c.r), g: channel((c) => c.g), b: channel((c) => c.b) }
}

/** A colour as #RRGGBB. */
export const hex = ({ r, g, b }: Rgb): HexColour => `#${[r, g, b].map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0').toUpperCase()).join('')}`

/** A #RRGGBB colour back as channels. */
export function rgb(colour: HexColour): Rgb {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((at) => Number.parseInt(colour.slice(at, at + 2), 16))
  return { r, g, b }
}

/** A colour's plain name, for the report: white, cream, dark, grey, or a hue (dark or light when it is). */
export function colourName(colour: HexColour): string {
  const { r, g, b } = rgb(colour)
  const high = Math.max(r, g, b)
  const low = Math.min(r, g, b)
  const light = brightness({ r, g, b }) / 255
  if (light > 0.8 && high - low < 50 && r - b >= 12) return 'cream'
  if (high - low < 30) return light > 0.85 ? 'white' : light < 0.25 ? 'dark' : 'grey'
  const hue = high === r ? (60 * ((g - b) / (high - low)) + 360) % 360 : high === g ? 60 * ((b - r) / (high - low)) + 120 : 60 * ((r - g) / (high - low)) + 240
  const name = [[15, 'red'], [45, 'orange'], [70, 'yellow'], [170, 'green'], [200, 'teal'], [260, 'blue'], [300, 'purple'], [345, 'pink'], [360, 'red']] as const
  const found = name.find(([limit]) => hue < limit)?.[1] ?? 'red'
  return light < 0.3 ? `dark ${found}` : light > 0.8 ? `light ${found}` : found
}

/** A #RRGGBB colour in CIE L*a*b* (sRGB, D65 white). */
function lab(colour: HexColour): readonly [number, number, number] {
  const [r = 0, g = 0, b = 0] = Object.values(rgb(colour)).map((channel: number) => {
    const value = channel / 255
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  })
  const f = (t: number): number => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116)
  const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047)
  const y = f(0.2126 * r + 0.7152 * g + 0.0722 * b)
  const z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883)
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)]
}

/** How different two #RRGGBB colours look (CIE76 ΔE: about 2.3 is just noticeable). */
export function deltaE(a: HexColour, b: HexColour): number {
  const [l1, a1, b1] = lab(a)
  const [l2, a2, b2] = lab(b)
  return Math.hypot(l1 - l2, a1 - a2, b1 - b2)
}

/** The WCAG contrast ratio of two colours, 1 (same) to 21 (black on white); body text wants at least 4.5. */
export function contrastRatio(a: HexColour, b: HexColour): number {
  const luminance = (colour: HexColour): number => {
    const [r = 0, g = 0, b = 0] = Object.values(rgb(colour)).map((channel: number) => {
      const value = channel / 255
      return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return ((light ?? 0) + 0.05) / ((dark ?? 0) + 0.05)
}

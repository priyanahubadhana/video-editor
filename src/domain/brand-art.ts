// The owner's brand drawing code ("Prompt to Product" kit, brand-kit/src/art.js and kit.js), ported to TypeScript.
// Pure: each function returns an SVG fragment as a string; the same seed always draws the same stroke.
import type { HexColour } from './colour.ts'

/** The brand colours (brand.json). */
export const BRAND = {
  paper: '#F7F0E1', ink: '#1B1F2E', violet: '#3A3566',
  lavender: '#D9CCF4', lavenderEdge: '#B9A6EA',
  green: '#CFE3C3', greenEdge: '#A9CC97',
  blue: '#C7E2F5', blueEdge: '#9CC7E8',
  yellow: '#F3E5AE', yellowEdge: '#E6CF7A',
  pink: '#F4C7D0', pinkEdge: '#E9AFBB', peach: '#F2D2B8',
} as const satisfies Record<string, HexColour>

/** How opaque a wash's colour is over the paper (art.js `wash`, default 0.92). */
export const WASH_OPACITY = 0.92

type Point = readonly [number, number]

/** A repeatable random number source in [0, 1) (the Park–Miller generator art.js uses). */
function rng(seed: number): () => number {
  let state = seed
  return () => {
    state = (state * 16807) % 2147483647
    return (state - 1) / 2147483646
  }
}

/** Points along a cubic Bézier curve. */
export function bez(p0: Point, p1: Point, p2: Point, p3: Point, n = 60): Point[] {
  const out: Point[] = []
  for (let i = 0; i <= n; i++) {
    const t = i / n
    const u = 1 - t
    out.push([
      u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
      u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
    ])
  }
  return out
}

const at = (points: readonly Point[], index: number): Point => points[Math.max(0, Math.min(points.length - 1, index))] ?? [0, 0]
const pair = (p: Point): string => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`

/** A closed path through the points. */
export const pointsPath = (points: readonly Point[]): string => `M${points.map(pair).join('L')}Z`

/** A pressure brush stroke along the points: a tapered ink polygon whose width swells and thins. */
export function brush(points: readonly Point[], width = 6, seed = 3, { taperIn = 0.12, taperOut = 0.18, vary = 0.35 } = {}): string {
  const random = rng(seed)
  const phase = random() * 6
  const lengths = [0]
  for (let i = 1; i < points.length; i++) {
    const a = at(points, i - 1)
    const b = at(points, i)
    lengths.push((lengths[i - 1] ?? 0) + Math.hypot(b[0] - a[0], b[1] - a[1]))
  }
  const total = lengths[lengths.length - 1] || 1
  const left: Point[] = []
  const right: Point[] = []
  for (let i = 0; i < points.length; i++) {
    const length = lengths[i] ?? 0
    const t = length / total
    const a = at(points, i - 1)
    const b = at(points, i + 1)
    const dx = b[0] - a[0]
    const dy = b[1] - a[1]
    const d = Math.hypot(dx, dy) || 1
    const pressure = Math.sin(Math.max(0, Math.min(1, t / taperIn, (1 - t) / taperOut)) * Math.PI / 2)
    const w = width * (0.25 + 0.75 * pressure) * (1 + vary * Math.sin(length / 90 + phase) * 0.6 + vary * 0.4 * Math.sin(length / 23 + phase * 2))
    const p = at(points, i)
    left.push([p[0] - dy / d * w / 2, p[1] + dx / d * w / 2])
    right.push([p[0] + dy / d * w / 2, p[1] - dx / d * w / 2])
  }
  return `<path d="${pointsPath(left.concat(right.reverse()))}" fill="${BRAND.ink}" filter="url(#ink)"/>`
}

/** A watercolour wash: the shape filled and displaced, with a darker pooled edge and pigment grain. */
export function wash(shape: string, colour: HexColour, edge: HexColour, dx = 5, dy = 4, opacity = WASH_OPACITY): string {
  return `<g transform="translate(${dx},${dy})" filter="url(#wc)"><path d="${shape}" fill="${colour}" opacity="${opacity}"/>` +
    `<path d="${shape}" fill="none" stroke="${edge}" stroke-width="5" opacity=".55" filter="url(#soft)"/></g>`
}

const escapeXml = (text: string): string => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Hand-inked lettering: each letter turned and lifted a little, with an inked edge. */
export function letters(x: number, y: number, text: string, size: number, colour: HexColour, seed: number, anchor: 'start' | 'middle' = 'middle'): string {
  const random = rng(seed)
  let spans = ''
  for (const ch of text) {
    const turn = (random() - 0.5) * 5
    const lift = (random() - 0.5) * size * 0.04
    spans += `<tspan rotate="${turn.toFixed(1)}" dy="${lift.toFixed(1)}">${escapeXml(ch)}</tspan>`
  }
  return `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="${anchor}" font-family="Caveat" font-weight="700" font-size="${size}" fill="${colour}" filter="url(#inkT)" xml:space="preserve">${spans}</text>`
}

/** A painted box: a rounded watercolour fill with a brush outline that runs a little past its start. */
export function paintedBox(x: number, y: number, w: number, h: number, colour: HexColour, edge: HexColour, seed: number): string {
  const r = 24
  const shape = `M${x + r} ${y} L${x + w - r} ${y} Q${x + w} ${y} ${x + w} ${y + r} L${x + w} ${y + h - r} Q${x + w} ${y + h} ${x + w - r} ${y + h} L${x + r} ${y + h} Q${x} ${y + h} ${x} ${y + h - r} L${x} ${y + r} Q${x} ${y} ${x + r} ${y}Z`
  const corners: Point[] = [[x + r - 2, y - 1], [x + w - r, y + 1], [x + w - 3, y + 6], [x + w + 1, y + r], [x + w, y + h - r], [x + w - 6, y + h - 2], [x + w - r, y + h + 1], [x + r, y + h], [x + 4, y + h - 5], [x - 1, y + h - r], [x + 1, y + r], [x + 6, y + 4], [x + r, y - 1], [x + r + 30, y - 2]]
  const outline: Point[] = []
  for (let i = 0; i < corners.length - 1; i++) outline.push(...bez(at(corners, i), at(corners, i), at(corners, i + 1), at(corners, i + 1), 10))
  return wash(shape, colour, edge, 6, 5) + brush(outline, 4.6, seed, { taperIn: 0.03, taperOut: 0.06 })
}

/** A brush arrow from `from` curving down to `to`, with a solid ink head (kit.js thumb2). */
export function arrow(from: Point, to: Point, seed: number): string {
  const [fx, fy] = from
  const [tx, ty] = to
  const curve = bez([fx, fy], [fx + (tx - fx) * 0.6, fy + 20], [tx - 10, fy + (ty - fy) * 0.5], [tx, ty - 32])
  return brush(curve, 6, seed, { taperIn: 0.1, taperOut: 0.02 }) + `<path d="M${tx} ${ty} L${tx - 18} ${ty - 40} L${tx + 16} ${ty - 36}Z" fill="${BRAND.ink}" filter="url(#ink)"/>`
}

/** The filters every drawing uses: ink edge, lettering edge, watercolour, soft blur, paper grain, warm vignette. */
const DEFS = `<defs>
<filter id="ink" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency="0.08" numOctaves="2" seed="4" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="2.2"/></filter>
<filter id="inkT" x="-5%" y="-10%" width="110%" height="120%"><feTurbulence type="fractalNoise" baseFrequency="0.09" numOctaves="2" seed="7" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="1.8" result="d"/><feGaussianBlur in="d" stdDeviation=".35"/></filter>
<filter id="wc" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency="0.018" numOctaves="3" seed="9" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="12" result="d"/>
 <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="2" result="g"/><feColorMatrix in="g" type="matrix" values="0 0 0 0 0.35  0 0 0 0 0.3  0 0 0 0 0.4  0 0 0 -1.1 0.75" result="gm"/><feComposite in="gm" in2="d" operator="in" result="gr"/><feMerge><feMergeNode in="d"/><feMergeNode in="gr"/></feMerge></filter>
<filter id="soft"><feGaussianBlur stdDeviation="1.6"/></filter>
<filter id="paper" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.75" numOctaves="3" seed="11" result="n"/><feColorMatrix in="n" type="matrix" values="0 0 0 0 0.45  0 0 0 0 0.38  0 0 0 0 0.3  0 0 0 0.10 0"/></filter>
<radialGradient id="vig" cx="50%" cy="45%" r="75%"><stop offset="60%" stop-color="#000" stop-opacity="0"/><stop offset="100%" stop-color="#6b4e2a" stop-opacity=".10"/></radialGradient>
</defs>`

/** A whole picture: cream paper with grain and a warm vignette, `body` on top, clipped to the canvas. */
export function picture(width: number, height: number, body: string, extraDefs = ''): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">${DEFS}` +
    `<defs><clipPath id="canvas"><rect width="${width}" height="${height}"/></clipPath>${extraDefs}</defs><g clip-path="url(#canvas)">` +
    `<rect width="${width}" height="${height}" fill="${BRAND.paper}"/><rect width="${width}" height="${height}" filter="url(#paper)"/><rect width="${width}" height="${height}" fill="url(#vig)"/>` +
    `${body}</g></svg>`
}

/** A drawing on a see-through background (no paper): `body` with the brand filters, for a sticker another picture places. */
export function sticker(width: number, height: number, body: string, extraDefs = ''): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">${DEFS}` +
    `<defs>${extraDefs}</defs>${body}</svg>`
}

/** The text escaped for an XML attribute. */
export const attribute = escapeXml

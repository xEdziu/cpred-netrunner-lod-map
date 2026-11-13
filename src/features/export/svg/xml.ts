/** Tiny helpers for building SVG text safely. */

// eslint-disable-next-line no-control-regex
const INVALID_XML = /[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g

/** Escapes text for XML content and attribute values (invalid control characters are dropped). */
export function esc(text: string): string {
  return text
    .replace(INVALID_XML, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

/** Number with at most 4 decimals, no "-0" and no exponent. */
export function num(v: number): string {
  if (!Number.isFinite(v)) return '0'
  const r = Math.round(v * 1e4) / 1e4
  return String(r === 0 ? 0 : r)
}

type AttrValue = string | number | undefined | null | false

/** ` a="b" c="d"` for the defined attributes (numbers are formatted, strings escaped). */
export function attrs(values: Record<string, AttrValue>): string {
  let out = ''
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined || value === null || value === false) continue
    out += ` ${key}="${typeof value === 'number' ? num(value) : esc(value)}"`
  }
  return out
}

/** `fill`/`fill-opacity` attributes; a null colour means no fill. */
export function fillAttrs(color: string | null | undefined, alpha = 1): string {
  if (!color) return ' fill="none"'
  return attrs({ fill: color, 'fill-opacity': alpha < 1 ? alpha : undefined })
}

/** Stroke attributes; no colour or a zero width means no stroke. */
export function strokeAttrs(
  color: string | null | undefined,
  width: number,
  options: { alpha?: number; dash?: readonly number[]; round?: boolean } = {},
): string {
  if (!color || width <= 0) return ' stroke="none"'
  const { alpha = 1, dash, round = true } = options
  return attrs({
    stroke: color,
    'stroke-width': width,
    'stroke-opacity': alpha < 1 ? alpha : undefined,
    'stroke-dasharray': dash && dash.length > 0 ? dash.map(num).join(' ') : undefined,
    'stroke-linejoin': round ? 'round' : undefined,
  })
}

/** Flat point list as a path: `M x y L x y …`, optionally closed. */
export function pointsPath(points: readonly number[], closed: boolean): string {
  let d = ''
  for (let i = 0; i + 1 < points.length; i += 2) {
    d += `${i === 0 ? 'M' : 'L'}${num(points[i])} ${num(points[i + 1])}`
  }
  return closed && d ? `${d}Z` : d
}

/** Several closed rings in one path (fill with `evenodd` to carve holes). */
export function ringsPath(rings: readonly (readonly number[])[]): string {
  return rings
    .filter((ring) => ring.length >= 6)
    .map((ring) => pointsPath(ring, true))
    .join('')
}

/** `transform` attribute of a translate + rotate (degrees); empty when it is the identity. */
export function poseAttr(x: number, y: number, rotation: number): string {
  const parts: string[] = []
  if (x !== 0 || y !== 0) parts.push(`translate(${num(x)} ${num(y)})`)
  if (rotation !== 0) parts.push(`rotate(${num(rotation)})`)
  return parts.length > 0 ? ` transform="${parts.join(' ')}"` : ''
}

/** Shortens `text` to at most `maxChars` characters, ending with an ellipsis. */
export function truncate(text: string, maxChars: number): string {
  const chars = Array.from(text)
  if (chars.length <= maxChars) return text
  return `${chars.slice(0, Math.max(1, maxChars - 1)).join('').trimEnd()}…`
}

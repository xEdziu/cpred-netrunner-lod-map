import type { IconNode } from '@/features/map/tokenIcons'
import { attrs, num } from './xml'

const TAGS = /^(path|circle|ellipse|rect|line|polyline|polygon)$/

/**
 * A lucide icon (24x24 grid, stroke based) as an SVG group fitted into a `size` square whose
 * top-left corner is at (x, y). Unknown tags are skipped.
 */
export function glyphSvg(node: IconNode, x: number, y: number, size: number, color: string, strokeWidth = 2): string {
  const k = size / 24
  const body = node
    .map(([tag, a]) => {
      if (!TAGS.test(tag)) return ''
      const props: Record<string, string | number | undefined> = {}
      for (const [key, value] of Object.entries(a)) {
        if (key === 'key' || value === undefined) continue
        props[key] = value
      }
      return `<${tag}${attrs(props)}/>`
    })
    .join('')
  return (
    `<g transform="translate(${num(x)} ${num(y)}) scale(${num(k)})" fill="none"` +
    attrs({ stroke: color, 'stroke-width': strokeWidth }) +
    ' stroke-linecap="round" stroke-linejoin="round">' +
    body +
    '</g>'
  )
}

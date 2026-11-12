import { ICON_INITIALS } from '@/model'
import type { ArchetypeShape } from '@/model'
import { iconNode } from '../tokenIcons'
import { tokenShapePoints } from '../tokens'

interface ArchetypePreviewProps {
  shape: ArchetypeShape
  icon: string
  color: string
  /** Pixel size of the square preview. */
  size?: number
  /** Text for the "initials" glyph. */
  initials?: string
  className?: string
}

const OUTLINE = '#14100f'

function inkFor(hex: string): string {
  const n = parseInt(hex.slice(1, 7), 16)
  const lum = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255
  return lum > 0.6 ? OUTLINE : '#FFFFFF'
}

/** Silhouette + glyph of an archetype as inline SVG (picker, dialog, panel). Same geometry as the canvas. */
export function ArchetypePreview({ shape, icon, color, size = 32, initials = 'AB', className }: ArchetypePreviewProps) {
  const r = 10
  const pts = tokenShapePoints(shape, r)
  const ink = inkFor(color)
  const node = icon && icon !== ICON_INITIALS ? iconNode(icon) : null
  const glyph = shape === 'triangle' ? 8.5 : shape === 'ring' ? 8 : 10.5
  const k = glyph / 24
  return (
    <svg viewBox="-12 -12 24 24" width={size} height={size} className={className} aria-hidden="true" focusable="false">
      {pts ? (
        <polygon points={pts.join(' ')} fill={color} stroke={OUTLINE} strokeWidth={0.6} strokeLinejoin="round" />
      ) : (
        <circle r={r} fill={color} stroke={OUTLINE} strokeWidth={shape === 'ring' ? 1 : 0.6} />
      )}
      {shape === 'ring' && (
        <>
          <circle r={r * 0.84} fill="none" stroke={ink} strokeWidth={0.9} />
          <circle r={r * 0.66} fill="none" stroke={ink} strokeWidth={0.9} />
        </>
      )}
      {node && (
        <g transform={`scale(${k}) translate(-12 -12)`} fill="none" stroke={ink} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
          {node.map(([tag, attrs], i) => {
            const props = Object.fromEntries(Object.entries(attrs).filter(([, v]) => v !== undefined))
            const Tag = tag as 'path'
            return <Tag key={i} {...props} />
          })}
        </g>
      )}
      {icon === ICON_INITIALS && (
        <text
          textAnchor="middle"
          dominantBaseline="central"
          fontSize={initials.length > 1 ? 8 : 10}
          fontWeight={700}
          fill={ink}
          fontFamily="'Jost Variable', Jost, sans-serif"
        >
          {initials}
        </text>
      )}
    </svg>
  )
}

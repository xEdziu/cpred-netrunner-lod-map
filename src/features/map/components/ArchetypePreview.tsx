import { ICON_INITIALS } from '@/model'
import type { ArchetypeShape } from '@/model'
import { iconNode } from '../tokenIcons'
import { TOKEN_RING_FRACTION, tokenRingShape, tokenShapePoints } from '../tokens'

interface ArchetypePreviewProps {
  shape: ArchetypeShape
  icon: string
  /** Archetype colour: the ring around the token (as on the map). */
  color: string
  /** Body fill (the map colours it by side); neutral grey when the side is unknown. */
  bodyColor?: string
  /** Pixel size of the square preview. */
  size?: number
  /** Text for the "initials" glyph. */
  initials?: string
  className?: string
}

const OUTLINE = '#14100f'
const NEUTRAL_BODY = '#8A8580'

function inkFor(hex: string): string {
  const n = parseInt(hex.slice(1, 7), 16)
  const lum = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255
  return lum > 0.6 ? OUTLINE : '#FFFFFF'
}

/** Silhouette + glyph of an archetype as inline SVG (picker, dialog, panel). Same geometry as the canvas. */
export function ArchetypePreview({ shape, icon, color, bodyColor = NEUTRAL_BODY, size = 32, initials = 'AB', className }: ArchetypePreviewProps) {
  const r = 10
  const pts = tokenShapePoints(shape, r)
  const ink = inkFor(bodyColor)
  const rimW = r * 2 * TOKEN_RING_FRACTION
  const rim = tokenRingShape(shape, r, rimW)
  const node = icon && icon !== ICON_INITIALS ? iconNode(icon) : null
  const glyph = shape === 'triangle' ? 8.5 : shape === 'ring' ? 8 : 10.5
  const k = glyph / 24
  return (
    <svg viewBox="-13 -13 26 26" width={size} height={size} className={className} aria-hidden="true" focusable="false">
      {rim.kind === 'circle' ? (
        <>
          <circle r={rim.radius} fill="none" stroke={OUTLINE} strokeWidth={rimW + 0.6} />
          <circle r={rim.radius} fill="none" stroke={color} strokeWidth={rimW} />
        </>
      ) : (
        <>
          <polygon points={rim.points.join(' ')} fill="none" stroke={OUTLINE} strokeWidth={rimW + 0.6} strokeLinejoin="round" />
          <polygon points={rim.points.join(' ')} fill="none" stroke={color} strokeWidth={rimW} strokeLinejoin="round" />
        </>
      )}
      {pts ? (
        <polygon points={pts.join(' ')} fill={bodyColor} stroke={OUTLINE} strokeWidth={0.6} strokeLinejoin="round" />
      ) : (
        <circle r={r} fill={bodyColor} stroke={OUTLINE} strokeWidth={shape === 'ring' ? 1 : 0.6} />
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

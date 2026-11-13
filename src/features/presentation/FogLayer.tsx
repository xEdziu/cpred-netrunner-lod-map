import { Layer, Line, Shape } from 'react-konva'
import type { FogRegion } from '@/model'
import { withAlpha } from '../map/canvasColors'
import type { ThemeColors } from '../map/useThemeColors'
import { drawPlayerFog, type FogTone } from './fogDraw'
import type { PlayerFog } from './playerState'

interface FogLayerProps {
  fog: PlayerFog
  tone: FogTone
  /** Hatch colour of the preview tone (a neutral theme colour). */
  hatch?: string
}

/** Fog of war as a Konva layer (never listens: it must not block clicks). */
export function FogLayer({ fog, tone, hatch }: FogLayerProps) {
  return (
    <Layer listening={false}>
      <Shape
        listening={false}
        sceneFunc={(ctx, shape) => {
          const stage = shape.getStage()
          if (stage) drawPlayerFog(ctx, stage, fog, tone, hatch)
        }}
      />
    </Layer>
  )
}

interface FogRegionsLayerProps {
  reveals: readonly FogRegion[]
  hides: readonly FogRegion[]
  colors: ThemeColors
  /** Stronger outlines while a fog tool is active. */
  emphasis: boolean
}

/** Outlines of the hand-drawn revealed (solid) and hidden (dashed) areas on the GM map. */
export function FogRegionsLayer({ reveals, hides, colors, emphasis }: FogRegionsLayerProps) {
  const alpha = emphasis ? 0.9 : 0.5
  return (
    <Layer listening={false}>
      {reveals.map((r) => (
        <Line
          key={r.id}
          points={r.points}
          closed
          stroke={withAlpha(colors.foreground, alpha)}
          fill={withAlpha(colors.foreground, emphasis ? 0.08 : 0.04)}
          strokeWidth={0.1}
          lineJoin="round"
          listening={false}
          perfectDrawEnabled={false}
        />
      ))}
      {hides.map((r) => (
        <Line
          key={r.id}
          points={r.points}
          closed
          stroke={withAlpha(colors.primary, alpha)}
          fill={withAlpha(colors.primary, emphasis ? 0.12 : 0.05)}
          strokeWidth={0.1}
          dash={[0.5, 0.35]}
          lineJoin="round"
          listening={false}
          perfectDrawEnabled={false}
        />
      ))}
    </Layer>
  )
}

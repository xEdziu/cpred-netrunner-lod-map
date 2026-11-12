import { Circle, Ellipse, Line, Rect } from 'react-konva'
import { useEditorStore } from '../editorStore'
import { flatten } from '../drawing'
import type { ThemeColors } from '../useThemeColors'

interface DraftShapeProps {
  colors: ThemeColors
  /** Pixels per metre of the current view (markers keep a constant screen size). */
  scale: number
}

/** Preview of the shape being drawn; lives in the selection layer and is never saved. */
export function DraftShape({ colors, scale }: DraftShapeProps) {
  const draft = useEditorStore((s) => s.draft)
  if (!draft) return null
  const line = {
    stroke: colors.ring,
    strokeWidth: 2,
    strokeScaleEnabled: false,
    listening: false,
    lineJoin: 'round' as const,
    lineCap: 'round' as const,
  }
  if (draft.kind === 'box') {
    const common = { stroke: colors.ring, strokeWidth: 2, strokeScaleEnabled: false, dash: [6, 4], listening: false }
    return draft.shape === 'rect' ? (
      <Rect x={draft.x} y={draft.y} width={draft.width} height={draft.height} {...common} />
    ) : (
      <Ellipse
        x={draft.x + draft.width / 2}
        y={draft.y + draft.height / 2}
        radiusX={draft.width / 2}
        radiusY={draft.height / 2}
        {...common}
      />
    )
  }
  if (draft.kind === 'circle') {
    return (
      <Circle
        x={draft.x}
        y={draft.y}
        radius={draft.radius}
        stroke={colors.ring}
        strokeWidth={2}
        strokeScaleEnabled={false}
        dash={[6, 4]}
        listening={false}
      />
    )
  }
  if (draft.kind === 'pen') return <Line points={draft.points} {...line} />
  const path = draft.cursor ? [...draft.points, draft.cursor] : draft.points
  const marker = 4 / Math.max(scale, 1e-6)
  return (
    <>
      <Line points={flatten(path)} {...line} />
      {draft.points.map((p, i) => (
        <Circle
          key={i}
          x={p.x}
          y={p.y}
          radius={i === 0 && draft.closeHint ? marker * 2 : marker}
          fill={i === 0 && draft.closeHint ? colors.ring : colors.background}
          stroke={colors.ring}
          strokeWidth={1.5}
          strokeScaleEnabled={false}
          listening={false}
        />
      ))}
    </>
  )
}

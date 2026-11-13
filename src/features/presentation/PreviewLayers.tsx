import type { Scene } from '@/model'
import { FOG_TOOLS, useEditorStore } from '../map/editorStore'
import type { ThemeColors } from '../map/useThemeColors'
import { FogLayer, FogRegionsLayer } from './FogLayer'
import { previewHatchColor } from './fogDraw'
import { usePlayerPreview } from './preview'
import { usePresentationStore } from './presentationStore'

interface PreviewLayersProps {
  scene: Scene
  colors: ThemeColors
}

/**
 * GM map, above the elements: the overlay preview of the player view (what the players do not see
 * is darkened and hatched; the very same fog `/player` receives) and the outlines of the hand-drawn
 * revealed / hidden areas (only while a fog tool is active or the preview is on).
 */
export function PreviewLayers({ scene, colors }: PreviewLayersProps) {
  const previewOn = useEditorStore((s) => s.playerView)
  const tool = useEditorStore((s) => s.tool)
  const mode = usePresentationStore((s) => s.previewMode)
  const overlay = previewOn && mode === 'overlay'
  const state = usePlayerPreview(overlay)
  const fogTool = FOG_TOOLS.includes(tool)
  const { reveals, hides } = scene.reveal.fog
  return (
    <>
      {overlay && state?.fog && <FogLayer fog={state.fog} tone="preview" hatch={previewHatchColor(colors)} />}
      {(previewOn || fogTool) && (reveals.length > 0 || hides.length > 0) && (
        <FogRegionsLayer reveals={reveals} hides={hides} colors={colors} emphasis={fogTool} />
      )}
    </>
  )
}

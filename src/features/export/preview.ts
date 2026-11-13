import { backgroundSetting, prepareExport, type ExportContext } from './plan'
import type { ExportSettings } from './settings'
import type { FontData } from './svg/constants'
import { mapToSvg } from './svg/mapToSvg'
import { netToSvg } from './svg/netToSvg'

export type PreviewTarget = 'map' | 'net'

/** Longest side of the preview drawing in px. */
const PREVIEW_PX = 900

export interface Preview {
  svg: string
  /** Page colour shows through (transparent export): the preview sits on a checkerboard. */
  transparent: boolean
}

/**
 * The same SVG the export would produce, scaled for the screen; null when there is nothing to
 * show (the reason is reported by the dialog from `prepareExport`).
 */
export function buildPreview(
  settings: ExportSettings,
  ctx: ExportContext,
  target: PreviewTarget,
  fonts: FontData | null,
): Preview | null {
  const prep = prepareExport(settings, ctx)
  if (prep.error) return null
  const background = backgroundSetting(settings)
  const transparent = background === 'transparent'
  if (target === 'map' && prep.map) {
    const longest = Math.max(prep.map.widthM, prep.map.heightM, 1e-6)
    const svg = mapToSvg(prep.scene, ctx.project, {
      bounds: prep.map.box,
      selection: prep.selection,
      layerIds: prep.layers.map((l) => l.id),
      includeGrid: settings.includeGrid,
      background,
      playerSafe: settings.playerSafe,
      showVision: settings.showVision,
      pxPerMetre: PREVIEW_PX / longest,
      embedFont: fonts,
    })
    return { svg, transparent }
  }
  if (target === 'net' && prep.net) {
    const longest = Math.max(prep.net.width, prep.net.height)
    const svg = netToSvg(prep.scene, ctx.project.cards, {
      playerSafe: settings.playerSafe,
      unrevealed: settings.unrevealed,
      background,
      scale: Math.min(1, PREVIEW_PX / longest),
      embedFont: fonts,
    })
    return { svg, transparent }
  }
  return null
}

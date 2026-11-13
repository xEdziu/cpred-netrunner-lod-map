import { PX_PER_METER } from '@/features/map/geometry'
import { baseStem, FORMAT_MIME, partFileName, withExtension, ZIP_MIME, type ExportFormat } from './filename'
import { loadFonts } from './fonts'
import { clampMessage } from './pixels'
import { buildPdf, type PdfSection } from './pdf/buildPdf'
import { backgroundSetting, describeExport, pdfLayout, pngSizes, type ExportContext, type MapVariant, type PreparedExport } from './plan'
import { svgToPngBlob } from './raster'
import type { ExportSettings } from './settings'
import type { FontData } from './svg/constants'
import { mapToSvg, type MapSvgOptions } from './svg/mapToSvg'
import { netToSvg, type NetSvgOptions } from './svg/netToSvg'

export interface ExportOutput {
  blob: Blob
  fileName: string
  /** Things the user should know (e.g. a lowered resolution). */
  notes: string[]
}

interface Part {
  name: string
  data: Uint8Array
}

const encoder = new TextEncoder()

/** Options shared by every map SVG of one export. */
function mapOptions(prep: PreparedExport, settings: ExportSettings, variant: MapVariant, fonts: FontData | null, pxPerMetre: number): MapSvgOptions {
  return {
    bounds: prep.map!.box,
    selection: prep.selection,
    layerIds: variant.layerIds,
    includeGrid: settings.includeGrid,
    background: backgroundSetting(settings),
    playerSafe: settings.playerSafe,
    showVision: settings.showVision,
    pxPerMetre,
    embedFont: fonts,
  }
}

function netOptions(settings: ExportSettings, fonts: FontData | null, scale: number): NetSvgOptions {
  return {
    playerSafe: settings.playerSafe,
    unrevealed: settings.unrevealed,
    background: backgroundSetting(settings),
    scale,
    embedFont: fonts,
  }
}

async function zipParts(parts: readonly Part[]): Promise<Blob> {
  const { zipSync } = await import('fflate')
  const files: Record<string, Uint8Array> = {}
  for (const part of parts) files[part.name] = part.data
  return new Blob([zipSync(files, { level: 6 }) as BlobPart], { type: ZIP_MIME })
}

/** Name of a part: the file name itself when it is the only one, else the shared stem + what it holds. */
function partName(fileName: string, single: boolean, part: string, ext: string): string {
  return single ? withExtension(fileName, ext) : partFileName(fileName, part, ext)
}

/**
 * Builds the export described by the settings: one file, or a ZIP when several files come out
 * (per-layer files, map + NET as PNG / SVG). Heavy libraries (jsPDF, svg2pdf.js, fflate) are
 * loaded here, only when needed.
 */
export async function runExport(settings: ExportSettings, ctx: ExportContext): Promise<ExportOutput> {
  const info = describeExport(settings, ctx)
  const prep = info.prepared
  if (prep.error) throw new Error(prep.error)
  const format: ExportFormat = settings.format
  const notes: string[] = []
  const fileName = settings.fileName ?? info.fileName
  const stem = baseStem(fileName)
  const needsFonts = format !== 'svg' || settings.embedFont
  const fonts = needsFonts ? await loadFonts() : null
  const parts: Part[] = []
  const finalZip = info.zip

  if (format === 'pdf') {
    if (!fonts) throw new Error('Brak czcionki do PDF.')
    const layout = pdfLayout(prep, settings)
    const sectionOf = (variant: MapVariant): PdfSection => {
      const o = { ...mapOptions(prep, settings, variant, null, 1), hatch: 'lines' as const }
      return {
        svg: mapToSvg(prep.scene, ctx.project, o),
        width: prep.map!.widthM,
        height: prep.map!.heightM,
        mode: settings.pdfMode,
        mmPerUnit: layout.mmPerMetre,
        title: 'Mapa',
        scaleNote: settings.pdfMode === 'scale' ? `1 m = ${layout.mmPerMetre.toFixed(1).replace('.', ',')} mm` : undefined,
      }
    }
    const netSection = (): PdfSection => ({
      svg: netToSvg(prep.scene, ctx.project.cards, netOptions(settings, null, 1)),
      width: prep.net!.width,
      height: prep.net!.height,
      mode: 'fit',
      title: 'Sieć',
    })
    const render = async (sections: PdfSection[], title: string): Promise<Uint8Array> =>
      (await buildPdf(sections, { paper: settings.paper, orientation: settings.orientation, title, fonts })).bytes
    const title = `${ctx.project.name} – ${prep.scene.name}`

    if (!settings.separateLayers) {
      const sections: PdfSection[] = []
      if (prep.map) sections.push(sectionOf(prep.variants[0]))
      if (prep.net) sections.push(netSection())
      parts.push({ name: withExtension(fileName, 'pdf'), data: await render(sections, title) })
    } else {
      if (prep.map) {
        for (const variant of prep.variants) {
          parts.push({ name: partName(fileName, finalZip, variant.name ?? 'mapa', 'pdf'), data: await render([sectionOf(variant)], title) })
        }
      }
      if (prep.net) parts.push({ name: partName(fileName, finalZip, 'siec', 'pdf'), data: await render([netSection()], title) })
    }
  } else {
    const sizes = format === 'png' ? pngSizes(prep, settings) : null
    if (prep.map) {
      const single = !finalZip
      for (const variant of prep.variants) {
        const label = variant.name ?? 'mapa'
        const name = partName(fileName, single, settings.separateLayers ? label : 'mapa', format)
        if (format === 'png' && sizes?.map) {
          const svg = mapToSvg(prep.scene, ctx.project, mapOptions(prep, settings, variant, fonts, sizes.map.scale))
          const blob = await svgToPngBlob(svg, sizes.map.width, sizes.map.height)
          parts.push({ name, data: new Uint8Array(await blob.arrayBuffer()) })
        } else {
          const svg = mapToSvg(prep.scene, ctx.project, mapOptions(prep, settings, variant, fonts, PX_PER_METER))
          parts.push({ name, data: encoder.encode(svg) })
        }
      }
      if (sizes?.map?.clamped) notes.push(`Mapa: ${clampMessage(sizes.map)}`)
    }
    if (prep.net) {
      const name = partName(fileName, !finalZip, 'siec', format)
      if (format === 'png' && sizes?.net) {
        const svg = netToSvg(prep.scene, ctx.project.cards, netOptions(settings, fonts, sizes.net.scale))
        const blob = await svgToPngBlob(svg, sizes.net.width, sizes.net.height)
        parts.push({ name, data: new Uint8Array(await blob.arrayBuffer()) })
        if (sizes.net.clamped) notes.push(`Sieć: ${clampMessage(sizes.net)}`)
      } else {
        parts.push({ name, data: encoder.encode(netToSvg(prep.scene, ctx.project.cards, netOptions(settings, fonts, 1))) })
      }
    }
  }

  if (parts.length === 0) throw new Error('Brak treści do eksportu.')
  if (parts.length === 1 && !finalZip) {
    return { blob: new Blob([parts[0].data as BlobPart], { type: FORMAT_MIME[format] }), fileName: parts[0].name, notes }
  }
  return { blob: await zipParts(parts), fileName: `${stem}.zip`, notes }
}

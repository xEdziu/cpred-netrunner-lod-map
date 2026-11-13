import { flattenElements, type Layer, type Project, type Scene } from '@/model'
import { PX_PER_METER, type BBox } from '@/features/map/geometry'
import { defaultFileName, exportsZip, type ExportFormat } from './filename'
import { clampPixelSize, type PixelSize } from './pixels'
import { planPdfPages, type PdfPlan } from './pdf/tiling'
import { type ExportSettings } from './settings'
import { resolveMapBounds } from './svg/mapToSvg'
import { netSize } from './svg/netToSvg'
import type { BackgroundSetting } from './svg/palette'

/** Live inputs of an export that do not come from the dialog. */
export interface ExportContext {
  project: Project
  /** World box visible on the map canvas of the active scene (null when unknown). */
  viewport: BBox | null
  /** Ids selected on the map canvas of the active scene. */
  selectionIds: readonly string[]
}

export interface MapVariant {
  /** Layer name for per-layer files; null = everything in one file. */
  name: string | null
  layerIds: string[]
}

export interface PreparedExport {
  scene: Scene
  /** Layers that are drawn (chosen ones that exist). */
  layers: Layer[]
  /** Elements to draw when the range is the selection. */
  selection: string[] | undefined
  map: { box: BBox; widthM: number; heightM: number } | null
  net: { width: number; height: number } | null
  variants: MapVariant[]
  /** Why the export cannot run (Polish), or null. */
  error: string | null
}

export function sceneOf(project: Project, sceneId: string | null): Scene {
  return project.scenes.find((s) => s.id === (sceneId ?? project.activeSceneId)) ?? project.scenes[0]
}

/** Ids of the picked elements that exist in the scene. */
export function selectionOf(scene: Scene, ids: readonly string[]): string[] {
  if (ids.length === 0) return []
  const all = new Set(flattenElements(scene.map).map((f) => f.el.id))
  return ids.filter((id) => all.has(id))
}

export function backgroundSetting(settings: ExportSettings): BackgroundSetting {
  if (settings.format === 'pdf') return settings.background === 'custom' ? (settings.customColor as `#${string}`) : 'map'
  if (settings.background === 'custom') return settings.customColor as `#${string}`
  return settings.background === 'transparent' ? 'transparent' : 'map'
}

export function prepareExport(settings: ExportSettings, ctx: ExportContext): PreparedExport {
  const scene = sceneOf(ctx.project, settings.sceneId)
  const wanted = settings.layerIds ? new Set(settings.layerIds) : null
  const layers = scene.map.layers.filter((l) => (wanted ? wanted.has(l.id) : l.visible))
  const selectedIds = selectionOf(scene, ctx.selectionIds)
  const useSelection = settings.range === 'selection' && selectedIds.length > 0
  const selection = useSelection ? selectedIds : undefined
  const layerIds = layers.map((l) => l.id)

  let map: PreparedExport['map'] = null
  if (settings.view !== 'net') {
    const base = { selection, layerIds, playerSafe: settings.playerSafe }
    const box: BBox =
      settings.range === 'viewport' && ctx.viewport
        ? ctx.viewport
        : resolveMapBounds(scene, { ...base, bounds: 'content' })
    map = { box, widthM: box.maxX - box.minX, heightM: box.maxY - box.minY }
  }

  let net: PreparedExport['net'] = null
  const hasFloors = scene.net.floors.length > 0
  if (settings.view !== 'map' && hasFloors) {
    net = netSize(scene, { playerSafe: settings.playerSafe, unrevealed: settings.unrevealed })
  }

  const variants: MapVariant[] =
    settings.separateLayers && layers.length > 0
      ? layers.map((l) => ({ name: l.name, layerIds: [l.id] }))
      : [{ name: null, layerIds }]

  let error: string | null = null
  if (settings.view !== 'net' && layers.length === 0) error = 'Wybierz co najmniej jedną warstwę.'
  else if (settings.view === 'net' && !hasFloors) error = 'Architektura Sieci tej sceny jest pusta.'
  else if (net && net.width <= 1) error = 'Brak odsłoniętych pięter do narysowania.'
  return { scene, layers, selection, map, net, variants, error }
}

export interface PdfLayout {
  map: PdfPlan | null
  net: PdfPlan | null
  /** Millimetres on paper per metre of the map at scale mode. */
  mmPerMetre: number
}

export function pdfLayout(prep: PreparedExport, settings: ExportSettings): PdfLayout {
  const mmPerMetre = settings.mmPerCell / prep.scene.map.grid.metersPerCell
  const common = { paper: settings.paper, orientation: settings.orientation }
  return {
    mmPerMetre,
    map: prep.map
      ? planPdfPages({ ...common, width: prep.map.widthM, height: prep.map.heightM, mode: settings.pdfMode, mmPerUnit: mmPerMetre })
      : null,
    net: prep.net ? planPdfPages({ ...common, width: prep.net.width, height: prep.net.height, mode: 'fit' }) : null,
  }
}

/** PNG size of the map and of the NET at the chosen resolution (px per metre; the NET uses the same factor over 32 px). */
export function pngSizes(prep: PreparedExport, settings: ExportSettings): { map: PixelSize | null; net: PixelSize | null } {
  return {
    map: prep.map ? clampPixelSize(prep.map.widthM, prep.map.heightM, settings.pxPerMetre) : null,
    net: prep.net ? clampPixelSize(prep.net.width, prep.net.height, settings.pxPerMetre / PX_PER_METER) : null,
  }
}

export interface ExportDescription {
  prepared: PreparedExport
  zip: boolean
  fileName: string
  png: { map: PixelSize | null; net: PixelSize | null } | null
  pdf: PdfLayout | null
  pdfPages: number
}

export function describeExport(settings: ExportSettings, ctx: ExportContext): ExportDescription {
  const prepared = prepareExport(settings, ctx)
  const format: ExportFormat = settings.format
  const zip = exportsZip({
    format,
    view: prepared.net === null && settings.view === 'both' ? 'map' : settings.view,
    separateLayers: settings.separateLayers,
    layerCount: prepared.layers.length,
  })
  const generated = defaultFileName({ projectName: ctx.project.name, sceneName: prepared.scene.name, view: settings.view, format, zip })
  const pdf = format === 'pdf' && !prepared.error ? pdfLayout(prepared, settings) : null
  return {
    prepared,
    zip,
    fileName: settings.fileName ?? generated,
    png: format === 'png' && !prepared.error ? pngSizes(prepared, settings) : null,
    pdf,
    pdfPages: pdf ? (pdf.map?.tiles.length ?? 0) + (pdf.net?.tiles.length ?? 0) : 0,
  }
}

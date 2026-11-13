import type { ExportFormat, ExportView } from './filename'
import type { OrientationSetting, PaperFormat, PdfMode } from './pdf/tiling'

export type ExportRange = 'content' | 'viewport' | 'selection'
export type ExportBackground = 'map' | 'custom' | 'transparent'

/** Everything the export dialog sets; remembered for the session, never saved into the project. */
export interface ExportSettings {
  /** Scene to export; null = the active one. */
  sceneId: string | null
  view: ExportView
  range: ExportRange
  /** Layers to draw; null = the visible ones. */
  layerIds: string[] | null
  separateLayers: boolean
  background: ExportBackground
  customColor: string
  includeGrid: boolean
  playerSafe: boolean
  showVision: boolean
  /** Player-safe NET: floors the players have not seen as „???” cards (default) or left out. */
  unrevealed: 'placeholder' | 'omit'
  format: ExportFormat
  /** PNG: pixels per metre of the map. */
  pxPerMetre: number
  /** SVG: embed the Jost font. */
  embedFont: boolean
  paper: PaperFormat
  orientation: OrientationSetting
  pdfMode: PdfMode
  /** PDF at scale: millimetres on paper for one grid cell. */
  mmPerCell: number
  /** File name typed by the user; null = generated from the project and scene. */
  fileName: string | null
}

export const DEFAULT_SETTINGS: ExportSettings = {
  sceneId: null,
  view: 'map',
  range: 'content',
  layerIds: null,
  separateLayers: false,
  background: 'map',
  customColor: '#ffffff',
  includeGrid: true,
  playerSafe: false,
  showVision: false,
  unrevealed: 'placeholder',
  format: 'png',
  pxPerMetre: 64,
  embedFont: true,
  paper: 'a4',
  orientation: 'auto',
  pdfMode: 'fit',
  mmPerCell: 25,
  fileName: null,
}

export const PX_PER_METRE_LIMITS = { min: 4, max: 512 } as const
export const MM_PER_CELL_LIMITS = { min: 5, max: 200 } as const

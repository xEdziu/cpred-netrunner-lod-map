export type PaperFormat = 'a4' | 'a3' | 'letter'
export type OrientationSetting = 'auto' | 'portrait' | 'landscape'
export type PdfMode = 'fit' | 'scale'

/** Portrait size of the paper formats (mm). */
export const PAPER_MM: Readonly<Record<PaperFormat, { width: number; height: number }>> = {
  a4: { width: 210, height: 297 },
  a3: { width: 297, height: 420 },
  letter: { width: 215.9, height: 279.4 },
}

export const PAPER_LABELS: Record<PaperFormat, string> = { a4: 'A4', a3: 'A3', letter: 'Letter' }

/** Blank border around the printable area (room for crop marks and the page label). */
export const PAGE_MARGIN_MM = 10
/** Strip that two neighbouring tiles have in common. */
export const TILE_OVERLAP_MM = 10

export interface PdfLayoutInput {
  /** Size of the drawing in its own units (metres for the map, px for the NET). */
  width: number
  height: number
  paper: PaperFormat
  orientation: OrientationSetting
  mode: PdfMode
  /** `scale` mode: millimetres on paper per drawing unit. */
  mmPerUnit?: number
}

export interface PageTile {
  col: number
  row: number
  /** „A1”, „A2”, … (row letter, column number). */
  label: string
  /** Where the tile's top-left corner lies on the scaled drawing (mm). */
  offsetX: number
  offsetY: number
}

export interface PdfPlan {
  orientation: 'portrait' | 'landscape'
  pageWidth: number
  pageHeight: number
  /** Printable area (page minus margins). */
  printWidth: number
  printHeight: number
  /** Millimetres on paper per drawing unit. */
  mmPerUnit: number
  /** Size of the whole drawing on paper (mm). */
  contentWidth: number
  contentHeight: number
  cols: number
  rows: number
  tiles: PageTile[]
}

/** Spreadsheet-style row label: 0 → A, 25 → Z, 26 → AA. */
export function rowLabel(index: number): string {
  let n = index
  let out = ''
  do {
    out = String.fromCharCode(65 + (n % 26)) + out
    n = Math.floor(n / 26) - 1
  } while (n >= 0)
  return out
}

/** How many tiles of `print` mm (overlapping by `overlap`) are needed to cover `total` mm. */
export function tileCount(total: number, print: number, overlap = TILE_OVERLAP_MM): number {
  if (total <= print + 1e-6) return 1
  const step = Math.max(print - overlap, 1)
  return 1 + Math.ceil((total - print - 1e-6) / step)
}

function planFor(input: PdfLayoutInput, orientation: 'portrait' | 'landscape'): PdfPlan {
  const paper = PAPER_MM[input.paper]
  const pageWidth = orientation === 'portrait' ? paper.width : paper.height
  const pageHeight = orientation === 'portrait' ? paper.height : paper.width
  const printWidth = pageWidth - 2 * PAGE_MARGIN_MM
  const printHeight = pageHeight - 2 * PAGE_MARGIN_MM
  const width = Math.max(input.width, 1e-9)
  const height = Math.max(input.height, 1e-9)
  const mmPerUnit =
    input.mode === 'fit' ? Math.min(printWidth / width, printHeight / height) : Math.max(input.mmPerUnit ?? 1, 1e-9)
  const contentWidth = width * mmPerUnit
  const contentHeight = height * mmPerUnit
  const cols = input.mode === 'fit' ? 1 : tileCount(contentWidth, printWidth)
  const rows = input.mode === 'fit' ? 1 : tileCount(contentHeight, printHeight)
  const stepX = printWidth - TILE_OVERLAP_MM
  const stepY = printHeight - TILE_OVERLAP_MM
  const tiles: PageTile[] = []
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      tiles.push({ col, row, label: `${rowLabel(row)}${col + 1}`, offsetX: col * stepX, offsetY: row * stepY })
    }
  }
  return { orientation, pageWidth, pageHeight, printWidth, printHeight, mmPerUnit, contentWidth, contentHeight, cols, rows, tiles }
}

/**
 * Page layout of one drawing: scaled into a single page („fit”) or at a fixed scale cut into
 * overlapping tiles („scale”). Automatic orientation takes the one that needs fewer pages
 * (the one that matches the drawing's shape when equal).
 */
export function planPdfPages(input: PdfLayoutInput): PdfPlan {
  if (input.orientation !== 'auto') return planFor(input, input.orientation)
  const portrait = planFor(input, 'portrait')
  const landscape = planFor(input, 'landscape')
  if (portrait.tiles.length !== landscape.tiles.length) {
    return portrait.tiles.length < landscape.tiles.length ? portrait : landscape
  }
  if (input.mode === 'fit' && portrait.mmPerUnit !== landscape.mmPerUnit) {
    return portrait.mmPerUnit > landscape.mmPerUnit ? portrait : landscape
  }
  return input.width > input.height ? landscape : portrait
}

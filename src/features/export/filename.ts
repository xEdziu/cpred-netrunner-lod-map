/** Lower-case ASCII slug: Polish letters transliterated, everything else becomes a single dash. */
export function slugify(text: string, fallback = 'plik'): string {
  const slug = text
    .replace(/ł/g, 'l')
    .replace(/Ł/g, 'L')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return slug || fallback
}

export type ExportFormat = 'png' | 'svg' | 'pdf'
export type ExportView = 'map' | 'net' | 'both'

export const FORMAT_LABELS: Record<ExportFormat, string> = { png: 'PNG', svg: 'SVG', pdf: 'PDF' }

export const FORMAT_MIME: Record<ExportFormat, string> = {
  png: 'image/png',
  svg: 'image/svg+xml',
  pdf: 'application/pdf',
}

export const ZIP_MIME = 'application/zip'

/** The file name without its last extension. */
export function stripExtension(name: string): string {
  return name.replace(/\.[A-Za-z0-9]{1,5}$/, '')
}

/** Stem shared by the files of one export: the name without extension and without a trailing „-mapa” / „-siec”. */
export function baseStem(name: string): string {
  return stripExtension(name).replace(/-(mapa|siec)$/, '')
}

/** How many files the export produces: a ZIP is needed when it is more than one. */
export function exportsZip(options: { format: ExportFormat; view: ExportView; separateLayers: boolean; layerCount: number }): boolean {
  const mapFiles = options.view === 'net' ? 0 : options.separateLayers ? Math.max(1, options.layerCount) : 1
  const netFiles = options.view === 'map' ? 0 : 1
  // one PDF holds the map and the NET as separate pages; only per-layer files split it up
  if (options.format === 'pdf' && !options.separateLayers) return false
  return mapFiles + netFiles > 1
}

/** Default file name: `<projekt>-<scena>-mapa.png`, `…-siec.pdf`, `….zip` when several files are produced. */
export function defaultFileName(options: {
  projectName: string
  sceneName: string
  view: ExportView
  format: ExportFormat
  zip: boolean
}): string {
  const stem = `${slugify(options.projectName, 'projekt')}-${slugify(options.sceneName, 'scena')}`
  const kind = options.view === 'map' ? '-mapa' : options.view === 'net' ? '-siec' : ''
  return `${stem}${kind}.${options.zip ? 'zip' : options.format}`
}

/** Name of one file inside a ZIP: the shared stem plus what it contains. */
export function partFileName(name: string, part: string, ext: string): string {
  return `${baseStem(name)}-${slugify(part, 'czesc')}.${ext}`
}

/** Final name with the right extension, whatever the user typed. */
export function withExtension(name: string, ext: string): string {
  return `${stripExtension(name.trim()) || 'eksport'}.${ext}`
}

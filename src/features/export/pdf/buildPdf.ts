import type { jsPDF as JsPdf } from 'jspdf'
import { PDF_FONT_NAME, type FontData } from '../svg/constants'
import {
  PAGE_MARGIN_MM,
  planPdfPages,
  type OrientationSetting,
  type PaperFormat,
  type PdfMode,
  type PdfPlan,
} from './tiling'

/** One drawing (the map or the NET) that becomes one or more PDF pages. */
export interface PdfSection {
  /** Standalone SVG (see mapToSvg / netToSvg); its text must use the font family `Jost`. */
  svg: string
  /** Size of the drawing in its own units (metres for the map, px for the NET). */
  width: number
  height: number
  mode: PdfMode
  /** `scale` mode: millimetres on paper per drawing unit. */
  mmPerUnit?: number
  /** Printed above tiled pages, e.g. „Mapa”. */
  title: string
  /** Text about the scale printed on tiled pages, e.g. „1 m = 12,5 mm”. */
  scaleNote?: string
}

export interface PdfOptions {
  paper: PaperFormat
  orientation: OrientationSetting
  title: string
  fonts: FontData
}

export interface PdfBuild {
  /** Raw PDF bytes. */
  bytes: Uint8Array
  pageCount: number
  plans: PdfPlan[]
}

/** Registers the Jost TTFs with jsPDF (it supports TrueType only, so the fonts are the static TTFs). */
export function registerFonts(doc: JsPdf, fonts: FontData): void {
  doc.addFileToVFS('Jost-400-Book.ttf', fonts.regular)
  doc.addFont('Jost-400-Book.ttf', PDF_FONT_NAME, 'normal')
  doc.addFileToVFS('Jost-700-Bold.ttf', fonts.bold)
  doc.addFont('Jost-700-Bold.ttf', PDF_FONT_NAME, 'bold')
}

/** Parses the SVG and attaches it (hidden) to the document: svg2pdf measures text and styles through the DOM. */
function mountSvg(svg: string): { element: SVGSVGElement; unmount: () => void } {
  const parsed = new DOMParser().parseFromString(svg, 'image/svg+xml')
  const error = parsed.querySelector('parsererror')
  if (error) throw new Error(`Niepoprawny SVG: ${error.textContent ?? ''}`.trim())
  const host = document.createElement('div')
  host.setAttribute('aria-hidden', 'true')
  host.style.cssText = 'position:fixed;left:-100000px;top:0;width:0;height:0;overflow:hidden;visibility:hidden'
  const element = document.importNode(parsed.documentElement, true) as unknown as SVGSVGElement
  host.appendChild(element)
  document.body.appendChild(host)
  return { element, unmount: () => host.remove() }
}

/**
 * Turns centred / end-anchored text into start-anchored text at an x already moved by the text's
 * width. svg2pdf measures such text through the browser (canvas / getBBox) with CSS font-size
 * limits and the page's own web font, which misplaces text sized in metres (0.4 px) and bold text;
 * jsPDF's metrics of the registered TTF are exact and independent of the browser.
 */
export function anchorTextAtStart(svg: SVGSVGElement, doc: JsPdf): void {
  for (const text of Array.from(svg.querySelectorAll('text'))) {
    const anchor = text.getAttribute('text-anchor')
    if (anchor !== 'middle' && anchor !== 'end') continue
    if (text.childElementCount > 0) continue
    const size = parseFloat(text.getAttribute('font-size') ?? '')
    const x = parseFloat(text.getAttribute('x') ?? '0')
    if (!Number.isFinite(size) || !Number.isFinite(x)) continue
    doc.setFont(PDF_FONT_NAME, text.getAttribute('font-weight') === '700' ? 'bold' : 'normal')
    const width = doc.getStringUnitWidth(text.textContent ?? '') * size
    text.setAttribute('x', String(x - (anchor === 'middle' ? width / 2 : width)))
    text.removeAttribute('text-anchor')
  }
}

function cropMarks(doc: JsPdf, plan: PdfPlan): void {
  const m = PAGE_MARGIN_MM
  const right = m + plan.printWidth
  const bottom = m + plan.printHeight
  const near = 2
  const far = 7
  doc.setDrawColor(0)
  doc.setLineWidth(0.15)
  for (const x of [m, right]) {
    const dir = x === m ? -1 : 1
    for (const y of [m, bottom]) doc.line(x + dir * near, y, x + dir * far, y)
  }
  for (const y of [m, bottom]) {
    const dir = y === m ? -1 : 1
    for (const x of [m, right]) doc.line(x, y + dir * near, x, y + dir * far)
  }
}

/**
 * Renders the sections into one PDF: vector (the SVG goes through svg2pdf), text in the embedded
 * Jost. „fit” sections are centred on one page; „scale” sections are cut into overlapping tiles
 * with crop marks and a page label („A1 · strona 1/4”). jsPDF and svg2pdf.js are loaded here,
 * on first use, so they stay out of the main bundle.
 */
export async function buildPdf(sections: readonly PdfSection[], options: PdfOptions): Promise<PdfBuild> {
  if (sections.length === 0) throw new Error('Brak treści do eksportu.')
  const [{ jsPDF }, { svg2pdf }] = await Promise.all([import('jspdf'), import('svg2pdf.js')])

  const plans = sections.map((s) =>
    planPdfPages({ width: s.width, height: s.height, paper: options.paper, orientation: options.orientation, mode: s.mode, mmPerUnit: s.mmPerUnit }),
  )
  const total = plans.reduce((sum, p) => sum + p.tiles.length, 0)
  const first = plans[0]
  const doc = new jsPDF({
    unit: 'mm',
    format: [Math.min(first.pageWidth, first.pageHeight), Math.max(first.pageWidth, first.pageHeight)],
    orientation: first.orientation,
    compress: true,
  })
  doc.setProperties({ title: options.title })
  registerFonts(doc, options.fonts)

  let page = 0
  for (const [index, section] of sections.entries()) {
    const plan = plans[index]
    const { element, unmount } = mountSvg(section.svg)
    anchorTextAtStart(element, doc)
    try {
      for (const tile of plan.tiles) {
        if (page > 0) {
          doc.addPage([Math.min(plan.pageWidth, plan.pageHeight), Math.max(plan.pageWidth, plan.pageHeight)], plan.orientation)
        }
        page += 1
        const m = PAGE_MARGIN_MM
        // „fit” centres the drawing in the printable area; tiles start at the area's corner
        const x = plan.tiles.length === 1 ? m + (plan.printWidth - plan.contentWidth) / 2 : m - tile.offsetX
        const y = plan.tiles.length === 1 ? m + (plan.printHeight - plan.contentHeight) / 2 : m - tile.offsetY
        doc.saveGraphicsState()
        doc.rect(m, m, plan.printWidth, plan.printHeight, null)
        doc.clip()
        doc.discardPath()
        await svg2pdf(element, doc, { x, y, width: plan.contentWidth, height: plan.contentHeight })
        doc.restoreGraphicsState()
        if (plan.tiles.length > 1) {
          cropMarks(doc, plan)
          doc.setFont(PDF_FONT_NAME, 'normal')
          doc.setFontSize(8)
          doc.setTextColor(0)
          const note = section.scaleNote ? ` · ${section.scaleNote}` : ''
          doc.text(`${section.title} · ${tile.label} · strona ${page}/${total}${note}`, m, m - 3.5)
        }
      }
    } finally {
      unmount()
    }
  }
  return { bytes: new Uint8Array(doc.output('arraybuffer')), pageCount: doc.getNumberOfPages(), plans }
}

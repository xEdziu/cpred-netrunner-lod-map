import { unzlibSync } from 'fflate'
import { beforeAll, describe, expect, it } from 'vitest'
import { createProject, type MapElement } from '@/model'
import { TEST_FONTS } from '../testFonts'
import { mapToSvg, resolveMapBounds } from '../svg/mapToSvg'
import { buildPdf, registerFonts, type PdfSection } from './buildPdf'

/** Bytes as a latin1 string (TextDecoder's latin1 is windows-1252, which would alter 0x80-0x9f). */
const latin1 = (b: Uint8Array): string => Array.from(b, (c) => String.fromCharCode(c)).join('')

beforeAll(() => {
  // jsdom has no layout: svg2pdf measures text through getBBox
  ;(SVGElement.prototype as unknown as { getBBox: () => unknown }).getBBox = () => ({ x: 0, y: 0, width: 10, height: 1 })
})

const base = { rotation: 0, locked: false, hiddenFromPlayers: false }

function mapSection(widthM: number, heightM: number, extra: Partial<PdfSection> = {}): PdfSection {
  const project = createProject('PDF')
  const scene = project.scenes[0]
  const elements = [
    { ...base, id: 'r', type: 'rect', x: 0, y: 0, width: widthM, height: heightM, stroke: '#cd2417', fill: '#223344', strokeWidth: 0.2 },
    { ...base, id: 't', type: 'text', x: 1, y: 1, text: 'Zażółć gęślą jaźń', fontSize: 1, color: '#ffffff' },
  ] as MapElement[]
  scene.map.layers[0].elements = elements
  const bounds = resolveMapBounds(scene, { bounds: 'content', playerSafe: false, padding: 0 })
  const svg = mapToSvg(scene, project, { bounds, includeGrid: true, background: 'map', playerSafe: false, pxPerMetre: 1 })
  return { svg, width: bounds.maxX - bounds.minX, height: bounds.maxY - bounds.minY, mode: 'fit', title: 'Mapa', ...extra }
}

/** Concatenated, inflated content streams of the PDF (latin1), to look for text operators. */
function contentStreams(bytes: Uint8Array): string {
  const raw = latin1(bytes)
  let out = ''
  for (const m of raw.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)) {
    const data = Uint8Array.from(m[1], (c) => c.charCodeAt(0))
    try {
      out += latin1(unzlibSync(data)) + '\n'
    } catch {
      /* not a Flate stream */
    }
  }
  return out
}

describe('buildPdf', () => {
  it('makes a one page vector PDF with the Jost font embedded', async () => {
    const result = await buildPdf([mapSection(20, 10)], { paper: 'a4', orientation: 'auto', title: 'Test – Scena', fonts: TEST_FONTS })
    const head = latin1(result.bytes.subarray(0, 8))
    expect(head).toMatch(/^%PDF-1\./)
    expect(result.pageCount).toBe(1)
    expect(result.plans[0].orientation).toBe('landscape')
    const raw = latin1(result.bytes)
    expect(raw).toContain('Jost')
    // the TrueType font program is in the file
    expect(result.bytes.length).toBeGreaterThan(8_000)
  }, 30_000)

  it('sends the Polish diacritics through the embedded font (one glyph per character)', async () => {
    const { bytes } = await buildPdf([mapSection(20, 10)], { paper: 'a4', orientation: 'auto', title: 't', fonts: TEST_FONTS })
    const streams = contentStreams(bytes)
    const shown = [...streams.matchAll(/<([0-9a-f]+)> Tj/g)].map((m) => m[1])
    // 'Zażółć gęślą jaźń' = 17 characters, each a 4-hex-digit glyph id
    expect(shown.some((hex) => hex.length === 17 * 4)).toBe(true)
  }, 30_000)

  it('cuts a map at print scale into several pages, plus a fitted NET page', async () => {
    // 60 x 40 m at 12.5 mm/m = 750 x 500 mm -> 5 x 2 A4 portrait tiles
    const map = mapSection(60, 40, { mode: 'scale', mmPerUnit: 12.5, scaleNote: '1 m = 12,5 mm' })
    const net = mapSection(30, 20, { title: 'Sieć' })
    const result = await buildPdf([map, net], { paper: 'a4', orientation: 'portrait', title: 't', fonts: TEST_FONTS })
    expect(result.plans[0].tiles).toHaveLength(10)
    expect(result.pageCount).toBe(11)
    const streams = contentStreams(result.bytes)
    // page labels are printed on tiled pages only
    expect(streams.match(/Tj/g)?.length ?? 0).toBeGreaterThan(10)
  }, 60_000)

  it('rejects an empty export', async () => {
    await expect(buildPdf([], { paper: 'a4', orientation: 'auto', title: 't', fonts: TEST_FONTS })).rejects.toThrow()
  })
})

describe('centred text in PDF', () => {
  const anchored = (anchor: string, text: string, weight: string) =>
    `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="50" viewBox="0 0 10 5"><text x="5" y="3" font-size="0.5" font-weight="${weight}" text-anchor="${anchor}" font-family="Jost, 'Jost Variable', sans-serif" fill="#000">${text}</text></svg>`

  /** x (in the drawing's units) at which the text starts, read from the text matrix (a = scale, e = x · scale). */
  const startX = (bytes: Uint8Array): number => {
    const m = /([\d.]+) 0\. 0\. -[\d.]+ ([\d.]+) [\d.]+ Tm/.exec(contentStreams(bytes))
    if (!m) throw new Error('no text matrix')
    return Number(m[2]) / Number(m[1])
  }

  it.each([
    ['middle', 'Cieć 1', '400', 0.5],
    ['middle', 'G1', '700', 0.5],
    ['end', 'Zażółć', '400', 1],
  ])('places %s-anchored "%s" (%s) around its anchor point', async (anchor, text, weight, share) => {
    const section: PdfSection = { svg: anchored(anchor, text, weight), width: 10, height: 5, mode: 'fit', title: 'm' }
    const { bytes } = await buildPdf([section], { paper: 'a4', orientation: 'auto', title: 't', fonts: TEST_FONTS })
    const { jsPDF } = await import('jspdf')
    const ruler = new jsPDF()
    registerFonts(ruler, TEST_FONTS)
    ruler.setFont('Jost', weight === '700' ? 'bold' : 'normal')
    const width = ruler.getStringUnitWidth(text) * 0.5
    expect(width).toBeGreaterThan(0.3)
    expect(width).toBeLessThan(2.5)
    // the anchor point (x = 5) sits at `share` of the text width
    expect(startX(bytes) + width * share).toBeCloseTo(5, 2)
  }, 30_000)
})

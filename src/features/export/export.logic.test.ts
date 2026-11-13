import { describe, expect, it } from 'vitest'
import { baseStem, defaultFileName, exportsZip, partFileName, slugify, stripExtension, withExtension } from './filename'
import { clampMessage, clampPixelSize, MAX_CANVAS_AREA_PX, MAX_CANVAS_SIDE_PX } from './pixels'
import { PAGE_MARGIN_MM, PAPER_MM, planPdfPages, rowLabel, tileCount, TILE_OVERLAP_MM } from './pdf/tiling'

describe('file names', () => {
  it('slugifies Polish text', () => {
    expect(slugify('Zażółć gęślą jaźń')).toBe('zazolc-gesla-jazn')
    expect(slugify('Łódź — Noc #2!')).toBe('lodz-noc-2')
    expect(slugify('   ', 'scena')).toBe('scena')
    expect(slugify('')).toBe('plik')
  })

  it('builds the default name from project and scene', () => {
    const o = { projectName: 'Kampania „Żmija”', sceneName: 'Wieża Arasaka', view: 'map' as const, format: 'png' as const, zip: false }
    expect(defaultFileName(o)).toBe('kampania-zmija-wieza-arasaka-mapa.png')
    expect(defaultFileName({ ...o, view: 'net', format: 'pdf' })).toBe('kampania-zmija-wieza-arasaka-siec.pdf')
    expect(defaultFileName({ ...o, view: 'both', format: 'pdf' })).toBe('kampania-zmija-wieza-arasaka.pdf')
    expect(defaultFileName({ ...o, zip: true })).toBe('kampania-zmija-wieza-arasaka-mapa.zip')
    expect(defaultFileName({ ...o, projectName: '', sceneName: '' })).toBe('projekt-scena-mapa.png')
  })

  it('derives the names of files inside a ZIP', () => {
    expect(stripExtension('a-b-mapa.png')).toBe('a-b-mapa')
    expect(baseStem('a-b-mapa.zip')).toBe('a-b')
    expect(baseStem('a-b.zip')).toBe('a-b')
    expect(partFileName('a-b-mapa.zip', 'Warstwa Żółta', 'png')).toBe('a-b-warstwa-zolta.png')
    expect(withExtension('moj plik.png', 'svg')).toBe('moj plik.svg')
    expect(withExtension('  ', 'pdf')).toBe('eksport.pdf')
  })

  it('needs a ZIP only when several files come out', () => {
    const base = { format: 'png' as const, view: 'map' as const, separateLayers: false, layerCount: 3 }
    expect(exportsZip(base)).toBe(false)
    expect(exportsZip({ ...base, view: 'both' })).toBe(true)
    expect(exportsZip({ ...base, separateLayers: true })).toBe(true)
    expect(exportsZip({ ...base, separateLayers: true, layerCount: 1 })).toBe(false)
    expect(exportsZip({ ...base, view: 'net', separateLayers: true })).toBe(false)
    // one PDF holds map and NET on separate pages
    expect(exportsZip({ ...base, format: 'pdf', view: 'both' })).toBe(false)
    expect(exportsZip({ ...base, format: 'pdf', separateLayers: true })).toBe(true)
    expect(exportsZip({ ...base, format: 'svg', view: 'both' })).toBe(true)
  })
})

describe('pixel limits', () => {
  it('keeps a small image as requested', () => {
    expect(clampPixelSize(50, 30, 64)).toEqual({ scale: 64, width: 3200, height: 1920, clamped: false })
  })

  it('limits each side to 16384 px and the area to 16.7 M px', () => {
    const wide = clampPixelSize(1000, 10, 64)
    expect(wide.clamped).toBe(true)
    expect(wide.width).toBeLessThanOrEqual(MAX_CANVAS_SIDE_PX)
    expect(wide.width).toBe(Math.floor(1000 * (MAX_CANVAS_SIDE_PX / 1000)))
    const big = clampPixelSize(400, 400, 64)
    expect(big.clamped).toBe(true)
    expect(big.width * big.height).toBeLessThanOrEqual(MAX_CANVAS_AREA_PX)
    expect(big.width).toBe(big.height)
    expect(big.width).toBeGreaterThan(4000)
  })

  it('keeps the aspect ratio and explains the change', () => {
    const size = clampPixelSize(600, 300, 64)
    expect(size.width / size.height).toBeCloseTo(2, 1)
    expect(clampMessage(size)).toBe(`Zmniejszono rozdzielczość do ${size.width} × ${size.height} px (limit przeglądarki).`)
  })
})

describe('PDF page tiling', () => {
  const print = PAPER_MM.a4.width - 2 * PAGE_MARGIN_MM

  it('labels rows like a spreadsheet', () => {
    expect([0, 1, 25, 26, 27].map(rowLabel)).toEqual(['A', 'B', 'Z', 'AA', 'AB'])
  })

  it('counts the tiles with the overlap', () => {
    expect(tileCount(100, print)).toBe(1)
    expect(tileCount(print, print)).toBe(1)
    expect(tileCount(print + 1, print)).toBe(2)
    // step = 190 - 10 = 180: 190 + 180 = 370 covers 370 mm
    expect(tileCount(370, print)).toBe(2)
    expect(tileCount(370.5, print)).toBe(3)
  })

  it('fits the drawing into one page at the largest scale', () => {
    const plan = planPdfPages({ width: 20, height: 10, paper: 'a4', orientation: 'auto', mode: 'fit' })
    expect(plan.tiles).toHaveLength(1)
    expect(plan.orientation).toBe('landscape')
    expect(plan.contentWidth).toBeCloseTo(plan.printWidth, 6)
    expect(plan.contentHeight).toBeLessThanOrEqual(plan.printHeight + 1e-9)
    const portrait = planPdfPages({ width: 10, height: 20, paper: 'a4', orientation: 'auto', mode: 'fit' })
    expect(portrait.orientation).toBe('portrait')
    expect(portrait.contentHeight).toBeCloseTo(portrait.printHeight, 6)
    expect(planPdfPages({ width: 20, height: 10, paper: 'a4', orientation: 'portrait', mode: 'fit' }).orientation).toBe('portrait')
  })

  it('cuts a map at 1:1 print scale into overlapping, labelled tiles', () => {
    // 60 x 40 m at 25 mm per 2 m cell = 12.5 mm/m -> 750 x 500 mm
    const plan = planPdfPages({ width: 60, height: 40, paper: 'a4', orientation: 'portrait', mode: 'scale', mmPerUnit: 12.5 })
    expect(plan.contentWidth).toBeCloseTo(750)
    expect(plan.contentHeight).toBeCloseTo(500)
    expect(plan.cols).toBe(tileCount(750, 190))
    expect(plan.rows).toBe(tileCount(500, 277))
    expect(plan.cols).toBe(5)
    expect(plan.rows).toBe(2)
    expect(plan.tiles).toHaveLength(10)
    expect(plan.tiles.map((t) => t.label)).toEqual(['A1', 'A2', 'A3', 'A4', 'A5', 'B1', 'B2', 'B3', 'B4', 'B5'])
    const [a1, a2] = plan.tiles
    expect(a2.offsetX - a1.offsetX).toBe(190 - TILE_OVERLAP_MM)
    // the last tile reaches the end of the drawing
    const last = plan.tiles[plan.tiles.length - 1]
    expect(last.offsetX + plan.printWidth).toBeGreaterThanOrEqual(plan.contentWidth)
    expect(last.offsetY + plan.printHeight).toBeGreaterThanOrEqual(plan.contentHeight)
  })

  it('picks the orientation that needs fewer pages', () => {
    const wide = planPdfPages({ width: 60, height: 20, paper: 'a4', orientation: 'auto', mode: 'scale', mmPerUnit: 4 })
    const portrait = planPdfPages({ width: 60, height: 20, paper: 'a4', orientation: 'portrait', mode: 'scale', mmPerUnit: 4 })
    const landscape = planPdfPages({ width: 60, height: 20, paper: 'a4', orientation: 'landscape', mode: 'scale', mmPerUnit: 4 })
    expect(wide.tiles.length).toBe(Math.min(portrait.tiles.length, landscape.tiles.length))
    expect(wide.orientation).toBe('landscape')
  })

  it('uses a single page when the map fits at the chosen scale', () => {
    const plan = planPdfPages({ width: 10, height: 10, paper: 'a3', orientation: 'auto', mode: 'scale', mmPerUnit: 12.5 })
    expect(plan.tiles).toHaveLength(1)
    expect(plan.tiles[0].label).toBe('A1')
  })
})

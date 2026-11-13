import { unzipSync, strFromU8 } from 'fflate'
import { describe, expect, it } from 'vitest'
import { createCard, createLayer, createProject, type MapElement, type Project } from '@/model'
import { describeExport, prepareExport, type ExportContext } from './plan'
import { runExport } from './job'
import { DEFAULT_SETTINGS, type ExportSettings } from './settings'
import { useExportStore } from './exportStore'

const base = { rotation: 0, locked: false, hiddenFromPlayers: false }
const rect = (id: string, x = 0): MapElement =>
  ({ ...base, id, type: 'rect', x, y: 0, width: 4, height: 2, stroke: '#112233', fill: '#445566', strokeWidth: 0.2 }) as MapElement

function project(): Project {
  const p = createProject('Kampania Żmija')
  const scene = p.scenes[0]
  scene.name = 'Wieża'
  scene.map.layers[0].name = 'Podłoga'
  scene.map.layers[0].elements = [rect('a'), rect('b', 10)]
  scene.map.layers.push({ ...createLayer('Meble'), elements: [rect('c', 20)] })
  scene.net.floors = [
    { id: 'f1', parentId: null, contents: [{ id: 'c1', type: 'password', dv: 8 }] },
    { id: 'f2', parentId: 'f1', contents: [] },
  ]
  p.cards = [createCard('program', 'X')]
  return p
}

const ctx = (p: Project, extra: Partial<ExportContext> = {}): ExportContext => ({ project: p, viewport: null, selectionIds: [], ...extra })
const settings = (over: Partial<ExportSettings> = {}): ExportSettings => ({ ...DEFAULT_SETTINGS, format: 'svg', embedFont: false, ...over })

async function entries(blob: Blob): Promise<Record<string, Uint8Array>> {
  return unzipSync(new Uint8Array(await blob.arrayBuffer()))
}

describe('prepareExport / describeExport', () => {
  it('uses the visible layers by default and the chosen ones when set', () => {
    const p = project()
    p.scenes[0].map.layers[1].visible = false
    expect(prepareExport(settings(), ctx(p)).layers.map((l) => l.name)).toEqual(['Podłoga'])
    const ids = p.scenes[0].map.layers.map((l) => l.id)
    expect(prepareExport(settings({ layerIds: ids }), ctx(p)).layers).toHaveLength(2)
  })

  it('reports why nothing can be exported', () => {
    const p = project()
    expect(prepareExport(settings({ layerIds: [] }), ctx(p)).error).toMatch(/warstw/)
    p.scenes[0].net.floors = []
    expect(prepareExport(settings({ view: 'net' }), ctx(p)).error).toMatch(/Sieci/)
    expect(prepareExport(settings({ view: 'both' }), ctx(p)).error).toBeNull()
  })

  it('frames the viewport or the selection, falling back to the content', () => {
    const p = project()
    const viewport = { minX: -1, minY: -2, maxX: 9, maxY: 8 }
    const view = prepareExport(settings({ range: 'viewport' }), ctx(p, { viewport }))
    expect(view.map?.box).toEqual(viewport)
    expect(view.map?.widthM).toBe(10)
    const sel = prepareExport(settings({ range: 'selection' }), ctx(p, { selectionIds: ['b'] }))
    expect(sel.selection).toEqual(['b'])
    expect(sel.map?.widthM).toBe(4 + 2 * 2)
    // an empty / stale selection or a missing viewport falls back to everything
    expect(prepareExport(settings({ range: 'selection' }), ctx(p, { selectionIds: ['gone'] })).selection).toBeUndefined()
    const all = prepareExport(settings({ range: 'viewport' }), ctx(p))
    expect(all.map?.widthM).toBeGreaterThan(24)
  })

  it('names the file, predicts ZIPs, PNG size and PDF pages', () => {
    const p = project()
    const png = describeExport(settings({ format: 'png', pxPerMetre: 10 }), ctx(p))
    expect(png.fileName).toBe('kampania-zmija-wieza-mapa.png')
    expect(png.png?.map?.scale).toBe(10)
    expect(png.zip).toBe(false)
    expect(describeExport(settings({ view: 'both' }), ctx(p))).toMatchObject({ zip: true, fileName: 'kampania-zmija-wieza.zip' })
    const pdf = describeExport(settings({ format: 'pdf', pdfMode: 'scale', mmPerCell: 25, paper: 'a4', orientation: 'portrait' }), ctx(p))
    expect(pdf.pdf?.mmPerMetre).toBe(12.5)
    expect(pdf.pdfPages).toBe(pdf.pdf?.map?.tiles.length)
    expect(pdf.pdfPages).toBeGreaterThan(1)
    expect(describeExport(settings({ fileName: 'moja.svg' }), ctx(p)).fileName).toBe('moja.svg')
  })
})

describe('runExport (SVG)', () => {
  it('writes one SVG with the right name and content', async () => {
    const out = await runExport(settings(), ctx(project()))
    expect(out.fileName).toBe('kampania-zmija-wieza-mapa.svg')
    expect(out.blob.type).toBe('image/svg+xml')
    const text = await out.blob.text()
    expect(text.startsWith('<svg')).toBe(true)
    expect(text).toContain('<rect')
  })

  it('zips map and NET as two files', async () => {
    const out = await runExport(settings({ view: 'both' }), ctx(project()))
    expect(out.fileName).toBe('kampania-zmija-wieza.zip')
    expect(out.blob.type).toBe('application/zip')
    const files = await entries(out.blob)
    expect(Object.keys(files).sort()).toEqual(['kampania-zmija-wieza-mapa.svg', 'kampania-zmija-wieza-siec.svg'])
    expect(strFromU8(files['kampania-zmija-wieza-siec.svg'])).toContain('PIĘTRO 1')
  })

  it('zips one file per layer, each with only its layer, all framed alike', async () => {
    const p = project()
    const label = { ...base, id: 'u', type: 'text', x: 1, y: 1, text: 'PODŁOGA', fontSize: 1, color: '#ffffff' } as MapElement
    p.scenes[0].map.layers[0].elements = [rect('t'), label]
    const out = await runExport(settings({ separateLayers: true }), ctx(p))
    const files = await entries(out.blob)
    expect(Object.keys(files).sort()).toEqual(['kampania-zmija-wieza-meble.svg', 'kampania-zmija-wieza-podloga.svg'])
    const floor = strFromU8(files['kampania-zmija-wieza-podloga.svg'])
    const furniture = strFromU8(files['kampania-zmija-wieza-meble.svg'])
    expect(floor).toContain('PODŁOGA')
    expect(furniture).not.toContain('PODŁOGA')
    const viewBox = (svg: string): string | null => /viewBox="([^"]*)"/.exec(svg)?.[1] ?? null
    expect(viewBox(floor)).toBe(viewBox(furniture))
  })

  it('refuses an export with nothing to draw', async () => {
    await expect(runExport(settings({ layerIds: [] }), ctx(project()))).rejects.toThrow(/warstw/)
  })
})

describe('export dialog store', () => {
  it('remembers settings for the session but resets scene, layers and file name on open', () => {
    const { openDialog, patch, closeDialog } = useExportStore.getState()
    openDialog()
    patch({ format: 'pdf', paper: 'a3', layerIds: ['x'], fileName: 'a.pdf', sceneId: 's2' })
    closeDialog()
    openDialog({ view: 'net' })
    const s = useExportStore.getState()
    expect(s.open).toBe(true)
    expect(s.settings).toMatchObject({ format: 'pdf', paper: 'a3', view: 'net', layerIds: null, fileName: null, sceneId: null })
    closeDialog()
    expect(useExportStore.getState().open).toBe(false)
  })
})

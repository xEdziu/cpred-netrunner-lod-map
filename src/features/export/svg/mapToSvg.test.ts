import { describe, expect, it } from 'vitest'
import { createLayer, createProject, createToken, type MapElement, type Project, type Scene } from '@/model'
import { mapToSvg, resolveMapBounds, type MapSvgOptions } from './mapToSvg'

const base = { rotation: 0, locked: false, hiddenFromPlayers: false }
const rect = (id: string, extra: Record<string, unknown> = {}): MapElement =>
  ({ ...base, id, type: 'rect', x: 0, y: 0, width: 4, height: 2, stroke: '#112233', fill: '#445566', strokeWidth: 0.2, ...extra }) as MapElement
const text = (id: string, value: string, extra: Record<string, unknown> = {}): MapElement =>
  ({ ...base, id, type: 'text', x: 1, y: 1, text: value, fontSize: 0.8, color: '#abcdef', ...extra }) as MapElement
const area = (id: string, extra: Record<string, unknown> = {}): MapElement =>
  ({
    ...base,
    id,
    type: 'area',
    x: 2,
    y: 3,
    label: 'Strefa X',
    kind: 'danger',
    color: '#CD2417',
    pattern: 'hatched',
    geometry: { shape: 'rect', width: 6, height: 4 },
    ...extra,
  }) as MapElement

interface Built {
  project: Project
  scene: Scene
}

/** Project with one scene whose first layer holds `elements` (more layers via `extra`). */
function build(elements: MapElement[], extra: { layers?: { name: string; visible?: boolean; elements: MapElement[] }[] } = {}): Built {
  const project = createProject('Test')
  const scene = project.scenes[0]
  scene.map.layers[0].elements = elements
  for (const l of extra.layers ?? []) {
    scene.map.layers.push({ ...createLayer(l.name), visible: l.visible ?? true, elements: l.elements })
  }
  return { project, scene }
}

const opts = (over: Partial<MapSvgOptions> = {}): MapSvgOptions => ({
  bounds: 'content',
  includeGrid: false,
  background: 'map',
  playerSafe: false,
  pxPerMetre: 32,
  ...over,
})

const render = (b: Built, over: Partial<MapSvgOptions> = {}): string => mapToSvg(b.scene, b.project, opts(over))

describe('mapToSvg: document', () => {
  it('is well-formed XML with a viewBox in metres and a size in px', () => {
    const b = build([rect('r', { x: 2, y: 3 })])
    const svg = render(b, { pxPerMetre: 10, padding: 1 })
    const doc = new DOMParser().parseFromString(svg, 'image/svg+xml')
    expect(doc.querySelector('parsererror')).toBeNull()
    const root = doc.documentElement
    expect(root.getAttribute('viewBox')).toBe('1 2 6 4')
    expect(root.getAttribute('width')).toBe('60')
    expect(root.getAttribute('height')).toBe('40')
    expect(root.getAttribute('font-family')).toContain('Jost')
  })

  it('has no external references', () => {
    const b = build([rect('r'), area('a'), text('t', 'x'), createToken('player', { label: 'Vex' })])
    const svg = render(b, { includeGrid: true, embedFont: { regular: 'AAAA', bold: 'BBBB' } })
    expect(svg.replace('http://www.w3.org/2000/svg', '')).not.toMatch(/https?:\/\//)
    expect([...svg.matchAll(/url\(([^)]*)\)/g)].every((m) => m[1].startsWith('#') || m[1].startsWith('data:'))).toBe(true)
  })

  it('embeds the fonts as @font-face data URLs on request', () => {
    const b = build([rect('r')])
    expect(render(b)).not.toContain('@font-face')
    const svg = render(b, { embedFont: { regular: 'REGULARDATA', bold: 'BOLDDATA' } })
    expect(svg).toContain('@font-face')
    expect(svg).toContain('base64,REGULARDATA')
    expect(svg).toContain('base64,BOLDDATA')
  })
})

describe('mapToSvg: backgrounds and grid', () => {
  const b = build([rect('r')])
  it('fills the page with the map colour, a custom colour or nothing', () => {
    expect(render(b)).toContain(`fill="${b.scene.map.background}"`)
    expect(render(b, { background: '#ffffff' })).toContain('fill="#ffffff"')
    const transparent = render(b, { background: 'transparent' })
    expect(transparent).not.toContain(`fill="${b.scene.map.background}"`)
    expect(transparent).not.toContain('fill="#ffffff"')
  })

  it('draws the grid only when asked, with stronger lines every fifth cell', () => {
    expect(render(b)).not.toContain('stroke-opacity')
    const svg = render(b, { includeGrid: true })
    expect(svg).toContain('stroke-opacity="0.12"')
    expect(svg).toContain('stroke-opacity="0.25"')
  })

  it('uses light ink on a dark background and dark ink on a light one', () => {
    const t = build([text('t', 'x')])
    expect(render(t, { background: '#ffffff', includeGrid: true })).toContain('stroke="#000000"')
    expect(render(t, { includeGrid: true })).toContain('stroke="#ffffff"')
  })
})

describe('mapToSvg: shapes', () => {
  it('draws a rotated rectangle with fill, stroke and a transform', () => {
    const svg = render(build([rect('r', { x: 1, y: 2, rotation: 30 })]))
    expect(svg).toContain('<rect width="4" height="2" transform="translate(1 2) rotate(30)" fill="#445566" stroke="#112233" stroke-width="0.2"')
  })

  it('draws no fill / no stroke for null / zero', () => {
    const svg = render(build([rect('r', { fill: null, strokeWidth: 0 })]))
    expect(svg).toContain('fill="none" stroke="none"')
  })

  it('draws an ellipse and dims low obstacles', () => {
    const svg = render(
      build([{ ...base, id: 'e', type: 'ellipse', x: 0, y: 0, radiusX: 2, radiusY: 1, stroke: '#111111', fill: null, strokeWidth: 0.1, occluder: { heightM: 1 } } as MapElement]),
    )
    expect(svg).toContain('<ellipse rx="2" ry="1"')
    expect(svg).toContain('opacity="0.6"')
  })

  it('draws lines: dashed, closed with fill, and with holes as even-odd', () => {
    const line = (extra: Record<string, unknown>): MapElement =>
      ({ ...base, id: 'l', type: 'line', x: 0, y: 0, points: [0, 0, 10, 0, 10, 10, 0, 10], stroke: '#123456', strokeWidth: 0.5, dashed: false, closed: false, fill: null, ...extra }) as MapElement
    expect(render(build([line({})]))).toContain('d="M0 0L10 0L10 10L0 10" fill="none"')
    expect(render(build([line({ dashed: true })]))).toContain('stroke-dasharray="2 1.5"')
    const closed = render(build([line({ closed: true, fill: '#ff00ff' })]))
    expect(closed).toContain('d="M0 0L10 0L10 10L0 10Z"')
    expect(closed).toContain('fill="#ff00ff"')
    const holed = render(build([line({ closed: true, fill: '#ff00ff', holes: [[3, 3, 6, 3, 6, 6, 3, 6]] })]))
    expect(holed).toContain('fill-rule="evenodd"')
    expect((holed.match(/M/g) ?? []).length).toBeGreaterThanOrEqual(2)
    expect(holed).toContain('M3 3L6 3L6 6L3 6Z')
  })

  it('draws a freehand stroke as a smoothed round-capped path', () => {
    const svg = render(
      build([{ ...base, id: 'f', type: 'freehand', x: 0, y: 0, points: [0, 0, 2, 1, 4, 0, 6, 2], stroke: '#999999', strokeWidth: 0.3 } as MapElement]),
    )
    expect(svg).toMatch(/d="M0 0Q[^"]*C[^"]*Q[^"]*"/)
    expect(svg).toContain('stroke-linecap="round"')
  })

  it('draws a compound shape from its computed geometry, even-odd, in its own style', () => {
    const compound: MapElement = {
      ...base,
      id: 'c',
      type: 'compound',
      x: 5,
      y: 5,
      name: '',
      op: 'subtract',
      fill: '#ff0000',
      stroke: '#00ff00',
      strokeWidth: 0.3,
      children: [rect('a', { width: 10, height: 10 }), rect('b', { x: 3, y: 3, width: 4, height: 4 })],
    } as MapElement
    const svg = render(build([compound]))
    expect(svg).toContain('fill-rule="evenodd"')
    expect(svg).toContain('transform="translate(5 5)"')
    expect(svg).toContain('fill="#ff0000"')
    expect(svg).toContain('stroke="#00ff00"')
    // outer ring + hole: two closed sub-paths
    expect((svg.match(/Z/g) ?? []).length).toBeGreaterThanOrEqual(2)
  })

  it('nests groups as transformed <g> and draws their children', () => {
    const group: MapElement = { ...base, id: 'g', type: 'group', x: 10, y: 20, rotation: 90, name: '', children: [rect('r', { x: 1, y: 1 })] } as MapElement
    const svg = render(build([group]))
    expect(svg).toContain('<g transform="translate(10 20) rotate(90)"><rect width="4" height="2" transform="translate(1 1)"')
  })
})

describe('mapToSvg: text', () => {
  it('escapes XML in text and keeps Polish letters', () => {
    const svg = render(build([text('t', 'Żółć <b> & "x"')]))
    expect(svg).toContain('Żółć &lt;b&gt; &amp; &quot;x&quot;')
    expect(svg).not.toContain('<b>')
    const doc = new DOMParser().parseFromString(svg, 'image/svg+xml')
    expect(doc.querySelector('parsererror')).toBeNull()
    expect(doc.querySelector('text')?.textContent).toBe('Żółć <b> & "x"')
  })

  it('writes one <text> per line with the line height of the canvas', () => {
    const svg = render(build([text('t', 'raz\ndwa\n\ntrzy', { fontSize: 1 })]))
    const lines = [...svg.matchAll(/<text[^>]*y="([\d.]+)"[^>]*>([^<]*)<\/text>/g)]
    expect(lines.map((m) => m[2])).toEqual(['raz', 'dwa', 'trzy'])
    const ys = lines.map((m) => Number(m[1]))
    expect(ys[1] - ys[0]).toBeCloseTo(1.2, 3)
    expect(ys[2] - ys[1]).toBeCloseTo(2.4, 3)
    expect(svg).toContain('font-size="1"')
    expect(svg).toContain('fill="#abcdef"')
  })

  it('escapes labels of tokens and areas', () => {
    const b = build([createToken('enemy', { label: 'A&B' }), area('a', { label: '<Strefa>' })])
    const svg = render(b)
    expect(svg).toContain('A&amp;B')
    expect(svg).toContain('&lt;Strefa&gt;')
  })
})

describe('mapToSvg: images', () => {
  const image = (assetId: string): MapElement => ({ ...base, id: 'i', type: 'image', x: 1, y: 2, assetId, width: 5, height: 3 }) as MapElement
  it('embeds the asset data URL', () => {
    const b = build([image('a1')])
    b.project.assets['a1'] = { mime: 'image/png', dataUrl: 'data:image/png;base64,iVBORw0KGgo=' }
    const svg = render(b)
    expect(svg).toContain('<image href="data:image/png;base64,iVBORw0KGgo=" width="5" height="3" preserveAspectRatio="none" transform="translate(1 2)"')
  })
  it('skips an image whose asset is missing', () => {
    expect(render(build([image('missing')]))).not.toContain('<image')
  })
})

describe('mapToSvg: areas', () => {
  it('hatched areas use an SVG pattern defined once per colour', () => {
    const svg = render(build([area('a'), area('b', { x: 20 })]))
    expect((svg.match(/<pattern /g) ?? []).length).toBe(1)
    expect(svg).toContain('<pattern id="hatch-1"')
    expect(svg).toContain('fill="url(#hatch-1)"')
    expect(svg).toContain('Strefa X')
    expect(svg).toContain('width="6" height="4"')
  })

  it('solid areas are tinted, outline areas only stroked, ranges dashed', () => {
    const solid = render(build([area('a', { pattern: 'solid' })]))
    expect(solid).not.toContain('<pattern')
    expect(solid).toContain('fill-opacity="0.2"')
    const outline = render(build([area('a', { pattern: 'outline', kind: 'range', geometry: { shape: 'circle', radius: 3 } })]))
    expect(outline).not.toContain('fill-opacity')
    expect(outline).toContain('<circle r="3"')
    expect(outline).toContain('stroke-dasharray="0.5 0.35"')
  })

  it('draws polygon areas', () => {
    const svg = render(build([area('a', { pattern: 'outline', geometry: { shape: 'polygon', points: [0, 0, 4, 0, 2, 3] } })]))
    expect(svg).toContain('d="M0 0L4 0L2 3Z"')
  })
})

describe('mapToSvg: devices and tokens', () => {
  it('draws devices and access points with labels', () => {
    const device = { ...base, id: 'd', type: 'device', x: 1, y: 1, kind: 'camera', label: 'Kamera', nodeRef: null } as MapElement
    const ap = { ...base, id: 'p', type: 'accessPoint', x: 8, y: 8, label: 'AP', rangeM: 6 } as MapElement
    const svg = render(build([device, ap]))
    expect(svg).toContain('Kamera')
    expect(svg).toContain('<circle r="6"')
    expect(svg).toContain('stroke-dasharray="0.5 0.35"')
  })

  it('draws a token with its label, initials and facing notch', () => {
    const t = createToken('player', { label: 'Vex Nowak', rotation: 45 })
    const svg = render(build([t]))
    expect(svg).toContain('VN')
    expect(svg).toContain('Vex Nowak')
    expect(svg).toContain('rotate(45)')
    // the label is counter-rotated to stay upright
    expect(svg).toContain('rotate(-45)')
  })

  it('draws the vision cone only on request', () => {
    const t = createToken('enemy', { label: 'E', vision: { angleDeg: 90, rangeM: 10 } })
    const without = render(build([t]))
    const withCone = render(build([t]), { showVision: true })
    expect(without).not.toContain('A10 10')
    expect(withCone).toContain('A10 10 0 0 1')
  })

  it('shows the HP bar of enemies in the GM version only', () => {
    const enemy = createToken('enemy', { label: 'E', hp: { current: 3, max: 10 } })
    const player = createToken('player', { label: 'P', hp: { current: 3, max: 10 } })
    const b = build([enemy, player])
    const barRects = (svg: string): number => (svg.match(/height="0\.2"/g) ?? []).length
    // 2 rects (frame + fill) per bar
    expect(barRects(render(b))).toBe(4)
    expect(barRects(render(b, { playerSafe: true }))).toBe(2)
    const revealed = build([{ ...enemy, showHpToPlayers: true }, player])
    expect(barRects(render(revealed, { playerSafe: true }))).toBe(4)
  })
})

describe('mapToSvg: player-safe, layers, bounds', () => {
  it('drops elements hidden from the players, including inside groups, and hidden layers', () => {
    const group: MapElement = {
      ...base,
      id: 'g',
      type: 'group',
      x: 0,
      y: 0,
      name: '',
      children: [text('secret', 'TAJNE', { hiddenFromPlayers: true }), text('open', 'JAWNE')],
    } as MapElement
    const b = build([group, text('hidden', 'UKRYTE', { hiddenFromPlayers: true })], {
      layers: [{ name: 'GM', visible: false, elements: [text('gm', 'WARSTWA GM')] }],
    })
    const gm = render(b, { layerIds: b.scene.map.layers.map((l) => l.id) })
    expect(gm).toContain('TAJNE')
    expect(gm).toContain('UKRYTE')
    expect(gm).toContain('WARSTWA GM')
    const safe = render(b, { playerSafe: true, layerIds: b.scene.map.layers.map((l) => l.id) })
    expect(safe).toContain('JAWNE')
    expect(safe).not.toContain('TAJNE')
    expect(safe).not.toContain('UKRYTE')
    expect(safe).not.toContain('WARSTWA GM')
  })

  it('draws the visible layers by default and exactly the chosen ones otherwise', () => {
    const b = build([text('a', 'PIERWSZA')], {
      layers: [
        { name: 'Druga', visible: true, elements: [text('b', 'DRUGA')] },
        { name: 'Ukryta', visible: false, elements: [text('c', 'UKRYTA')] },
      ],
    })
    const [l1, l2, l3] = b.scene.map.layers.map((l) => l.id)
    const def = render(b)
    expect(def).toContain('PIERWSZA')
    expect(def).toContain('DRUGA')
    expect(def).not.toContain('UKRYTA')
    const only = render(b, { layerIds: [l3] })
    expect(only).toContain('UKRYTA')
    expect(only).not.toContain('PIERWSZA')
    expect(render(b, { layerIds: [l1, l2] })).not.toContain('UKRYTA')
  })

  it('frames the content with padding, an explicit box, or the selection', () => {
    const b = build([rect('a', { x: 0, y: 0, width: 2, height: 2 }), rect('b', { x: 20, y: 10, width: 4, height: 4 })])
    const content = resolveMapBounds(b.scene, { bounds: 'content', padding: 1, playerSafe: false })
    expect(content).toEqual({ minX: -1, minY: -1, maxX: 25, maxY: 15 })
    const box = { minX: -3, minY: -4, maxX: 5, maxY: 6 }
    expect(render(b, { bounds: box })).toContain('viewBox="-3 -4 8 10"')
    const selected = render(b, { selection: ['b'], padding: 0 })
    expect(selected).toContain('viewBox="20 10 4 4"')
    expect((selected.match(/<rect /g) ?? []).length).toBe(2) // background + the selected rectangle
  })

  it('selection bakes the transform of a picked child of a group', () => {
    const group: MapElement = { ...base, id: 'g', type: 'group', x: 10, y: 0, name: '', children: [rect('in', { x: 1, y: 1 }), rect('other', { x: 50, y: 50 })] } as MapElement
    const b = build([group])
    const svg = render(b, { selection: ['in'], padding: 0 })
    expect(svg).toContain('viewBox="11 1 4 2"')
  })

  it('falls back to a small default box for an empty map', () => {
    const b = build([])
    expect(resolveMapBounds(b.scene, { bounds: 'content', playerSafe: false })).toEqual({ minX: -5, minY: -5, maxX: 5, maxY: 5 })
  })
})

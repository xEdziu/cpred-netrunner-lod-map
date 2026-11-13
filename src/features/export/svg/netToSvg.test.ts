import { describe, expect, it } from 'vitest'
import { createCard, createProject, type Card, type Floor, type Scene } from '@/model'
import { netSize, netToSvg, planNet, type NetSvgOptions } from './netToSvg'

function buildNet(): { scene: Scene; cards: Card[] } {
  const project = createProject('Test')
  const scene = project.scenes[0]
  const ice = { ...createCard('blackIce', 'Kraken & <Spółka>'), id: 'card-ice' }
  const floors: Floor[] = [
    { id: 'f1', parentId: null, contents: [{ id: 'c1', type: 'password', dv: 8 }] },
    {
      id: 'f2',
      parentId: 'f1',
      contents: [
        { id: 'c2', type: 'file', dv: 10, name: 'Plan budynku', note: 'tajne' },
        { id: 'c3', type: 'blackIce', cardId: 'card-ice' },
        { id: 'c4', type: 'note', text: 'Notatka GM' },
      ],
    },
    { id: 'f3', parentId: 'f2', contents: [{ id: 'c5', type: 'controlNode', dv: 12, name: 'Węzeł główny' }] },
  ]
  scene.net.floors = floors
  scene.reveal.floorIds = ['f1', 'f2']
  return { scene, cards: [ice] }
}

const opts = (over: Partial<NetSvgOptions> = {}): NetSvgOptions => ({ playerSafe: false, background: 'map', scale: 1, ...over })
const cardCount = (svg: string): number => (svg.match(/PIĘTRO/g) ?? []).length

describe('netToSvg', () => {
  it('draws every floor card with its contents, connectors in the NET colour and ICE in yellow', () => {
    const { scene, cards } = buildNet()
    const svg = netToSvg(scene, cards, opts())
    const doc = new DOMParser().parseFromString(svg, 'image/svg+xml')
    expect(doc.querySelector('parsererror')).toBeNull()
    expect(cardCount(svg)).toBe(3)
    expect(svg).toContain('PIĘTRO 1')
    expect(svg).toContain('PIĘTRO 3')
    expect(svg).toContain('Hasło · PT 8')
    expect(svg).toContain('Plan budynku · PT 10')
    expect(svg).toContain('Węzeł główny · PT 12')
    expect(svg).toContain('Notatka GM')
    // text is escaped
    expect(svg).toContain('Kraken &amp; &lt;Spółka&gt;')
    // two connectors, NET blue (dark map background by default)
    expect((svg.match(/stroke="#7FB0DC"/g) ?? []).length).toBe(2)
    // the Black ICE row is the only one on the ice fill
    expect((svg.match(/fill="#D8F858"/g) ?? []).length).toBe(1)
    expect(svg).toContain('LOBBY')
    expect(svg).toContain('DNO')
  })

  it('uses the light palette on a light background', () => {
    const { scene, cards } = buildNet()
    const svg = netToSvg(scene, cards, opts({ background: '#ffffff' }))
    expect(svg).toContain('stroke="#2F6FA8"')
    expect(svg).not.toContain('stroke="#7FB0DC"')
  })

  it('size matches the layout and scales the output', () => {
    const { scene, cards } = buildNet()
    const size = netSize(scene, { playerSafe: false })
    expect(size.width).toBeGreaterThan(200)
    expect(size.height).toBeGreaterThan(100)
    const doc = new DOMParser().parseFromString(netToSvg(scene, cards, opts({ scale: 2 })), 'image/svg+xml')
    expect(doc.documentElement.getAttribute('width')).toBe(String(Math.round(size.width * 2)))
    expect(doc.documentElement.getAttribute('viewBox')).toBe(`0 0 ${size.width} ${size.height}`)
  })

  it('player-safe: only revealed floors show contents, the rest are „???” cards', () => {
    const { scene, cards } = buildNet()
    const svg = netToSvg(scene, cards, opts({ playerSafe: true }))
    expect(cardCount(svg)).toBe(3)
    expect(svg).toContain('PIĘTRO ???')
    expect((svg.match(/PIĘTRO \?\?\?/g) ?? []).length).toBe(1)
    expect(svg).toContain('>???</text>')
    // GM-only data stays out: ICE, notes, PT values, the hidden floor's contents
    expect(svg).not.toContain('Kraken')
    expect(svg).not.toContain('Notatka GM')
    expect(svg).not.toContain('PT ')
    expect(svg).not.toContain('Węzeł główny')
    expect(svg).not.toContain('#D8F858')
    // the revealed floors list what players may see
    expect(svg).toContain('Plan budynku')
    expect(svg).toContain('Hasło')
  })

  it('player-safe: unrevealed floors can be left out entirely', () => {
    const { scene, cards } = buildNet()
    const svg = netToSvg(scene, cards, opts({ playerSafe: true, unrevealed: 'omit' }))
    expect(cardCount(svg)).toBe(2)
    expect(svg).not.toContain('???')
    expect((svg.match(/stroke="#7FB0DC"/g) ?? []).length).toBe(1)
  })

  it('player-safe with nothing revealed and omitted floors has no cards', () => {
    const { scene } = buildNet()
    scene.reveal.floorIds = []
    const plan = planNet(scene, { playerSafe: true, unrevealed: 'omit' })
    expect(plan.placed.floors).toHaveLength(0)
  })

  it('does not draw a floor whose parent was left out', () => {
    const { scene } = buildNet()
    scene.reveal.floorIds = ['f1', 'f3']
    const plan = planNet(scene, { playerSafe: true, unrevealed: 'omit' })
    expect(plan.placed.floors.map((f) => f.id)).toEqual(['f1'])
  })
})

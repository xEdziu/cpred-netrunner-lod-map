import { describe, expect, it } from 'vitest'
import { createAccessPoint, createCard, createDevice, createFloor, createProject, createToken } from '@/model'
import type { Card, Floor, GroupElement, MapElement, Project, Scene, TokenElement } from '@/model'
import { HIDDEN_FLOOR_LABEL, buildPlayerState, playerStateKey, playerStateSchema, type PlayerState } from './playerState'

const base = { rotation: 0, locked: false, hiddenFromPlayers: false }
const rect = (id: string, x: number, y: number, extra: Partial<MapElement> = {}): MapElement =>
  ({ ...base, id, type: 'rect', x, y, width: 2, height: 2, stroke: '#ffffff', fill: null, strokeWidth: 0.1, ...extra }) as MapElement
const wall = (id: string, x: number, y: number, w: number, h: number): MapElement =>
  ({ ...rect(id, x, y), width: w, height: h, occluder: { heightM: null } }) as MapElement
const group = (id: string, children: MapElement[], extra: Partial<GroupElement> = {}): GroupElement =>
  ({ ...base, id, type: 'group', name: '', x: 0, y: 0, children, ...extra })
const token = (id: string, side: TokenElement['side'], x: number, y: number, extra: Partial<TokenElement> = {}): TokenElement =>
  createToken(side, { id, x, y, label: id, ...extra })

function scene(project: Project): Scene {
  return project.scenes[0]
}

function make(elements: MapElement[], tweak?: (p: Project) => void): Project {
  const p = createProject('Test')
  scene(p).map.layers[0].elements = elements
  tweak?.(p)
  return p
}

const build = (p: Project, opts = {}): PlayerState => {
  const state = buildPlayerState(p, scene(p).id, opts)
  if (!state) throw new Error('no state')
  return state
}
const ids = (state: PlayerState): string[] => state.map.elements.map((e) => e.id)

describe('buildPlayerState: map', () => {
  it('returns null for an unknown scene', () => {
    expect(buildPlayerState(createProject('X'), 'nope')).toBeNull()
  })

  it('removes elements hidden from players, also nested in groups and compounds', () => {
    const compound = {
      ...base,
      id: 'comp',
      type: 'compound',
      name: '',
      op: 'union',
      x: 0,
      y: 0,
      fill: null,
      stroke: '#ffffff',
      strokeWidth: 0.1,
      children: [rect('c1', 0, 0), rect('c2', 1, 1, { hiddenFromPlayers: true })],
    } as MapElement
    const p = make([
      rect('a', 0, 0),
      rect('secret', 0, 0, { hiddenFromPlayers: true }),
      group('g', [rect('g1', 0, 0), rect('g2', 0, 0, { hiddenFromPlayers: true })]),
      group('allHidden', [rect('h1', 0, 0, { hiddenFromPlayers: true })]),
      group('hiddenGroup', [rect('hg1', 0, 0)], { hiddenFromPlayers: true }),
      compound,
    ])
    const state = build(p)
    expect(ids(state)).toEqual(['a', 'g', 'comp'])
    const g = state.map.elements[1] as GroupElement
    expect(g.children.map((c) => c.id)).toEqual(['g1'])
    const comp = state.map.elements[2] as GroupElement
    expect(comp.children.map((c) => c.id)).toEqual(['c1'])
    expect(JSON.stringify(state)).not.toContain('secret')
  })

  it('drops hidden layers and flattens visible ones bottom to top', () => {
    const p = make([rect('a', 0, 0)], (proj) => {
      const s = scene(proj)
      s.map.layers.push({ id: 'L2', name: 'Ukryta', visible: false, locked: false, elements: [rect('b', 0, 0)] })
      s.map.layers.push({ id: 'L3', name: 'Góra', visible: true, locked: false, elements: [rect('c', 0, 0)] })
    })
    expect(ids(build(p))).toEqual(['a', 'c'])
  })

  it('strips notes, reflexes and GM fields from tokens', () => {
    const p = make([
      token('t', 'enemy', 0, 0, { notes: 'sekret GM', reflexes: 7, stance: 'prone', eyeHeightM: 3, showHpToPlayers: false }),
    ])
    const t = build(p).map.elements[0] as TokenElement
    expect(t.notes).toBe('')
    expect(t.reflexes).toBeNull()
    expect(t.stance).toBe('standing')
    expect(t.eyeHeightM).toBeNull()
    expect(JSON.stringify(build(p))).not.toContain('sekret GM')
  })

  it('shows HP only for player tokens and tokens flagged showHpToPlayers (masked otherwise, max included)', () => {
    const p = make([
      token('pl', 'player', 0, 0, { hp: { current: 4, max: 12 }, showHpToPlayers: false }),
      token('en', 'enemy', 4, 0, { hp: { current: 3, max: 30 } }),
      token('en2', 'enemy', 8, 0, { hp: { current: 5, max: 25 }, showHpToPlayers: true }),
    ])
    const [pl, en, en2] = build(p).map.elements as TokenElement[]
    expect(pl.hp).toEqual({ current: 4, max: 12 })
    expect(en.hp).toEqual({ current: 1, max: 1 })
    expect(en2.hp).toEqual({ current: 5, max: 25 })
  })

  it('keeps vision cones of player tokens only', () => {
    const vision = { angleDeg: 90, rangeM: 8 }
    const p = make([token('pl', 'player', 0, 0, { vision }), token('en', 'enemy', 4, 0, { vision })])
    const [pl, en] = build(p).map.elements as TokenElement[]
    expect(pl.vision).toEqual(vision)
    expect(en.vision).toBeNull()
  })

  it('strips the node link of devices and keeps access points as they are', () => {
    const ap = createAccessPoint({ id: 'ap', label: 'AP', rangeM: 8 })
    const p = make([createDevice({ id: 'd', nodeRef: { floorId: 'f', contentId: 'c' } }), ap])
    const [d, a] = build(p).map.elements
    expect(d.type === 'device' && d.nodeRef).toBeNull()
    expect(a).toEqual(ap)
  })

  it('removes the occluder flag of shapes (the GM\'s sight setup is not the players\')', () => {
    const p = make([wall('w', 0, 0, 1, 4)])
    expect((build(p).map.elements[0] as { occluder?: unknown }).occluder).toBeNull()
  })

  it('carries only the assets and archetypes of the remaining elements, without archetype defaults', () => {
    const img = (id: string, assetId: string, extra: Partial<MapElement> = {}): MapElement =>
      ({ ...base, id, type: 'image', x: 0, y: 0, width: 2, height: 2, assetId, ...extra }) as MapElement
    const p = make(
      [
        img('i1', 'A'),
        img('i2', 'B', { hiddenFromPlayers: true }),
        token('t1', 'enemy', 0, 0, { archetypeId: 'boss' }),
        token('t2', 'enemy', 0, 0, { archetypeId: 'mine' }),
      ],
      (proj) => {
        proj.assets.A = { mime: 'image/png', dataUrl: 'data:image/png;base64,AAAA' }
        proj.assets.B = { mime: 'image/png', dataUrl: 'data:image/png;base64,BBBB' }
        proj.assets.C = { mime: 'image/png', dataUrl: 'data:image/png;base64,CCCC' }
        proj.customArchetypes = [
          { id: 'mine', name: 'Mój', shape: 'circle', icon: '', color: '#112233', defaults: { notes: 'sekret archetypu' } },
          { id: 'unused', name: 'Nie', shape: 'circle', icon: '', color: '#112233' },
        ]
        proj.archetypeOverrides = { boss: { color: '#445566', defaults: { notes: 'sekret override' } }, mook: { color: '#000000' } }
      },
    )
    const state = build(p)
    expect(Object.keys(state.assets)).toEqual(['A'])
    expect(state.customArchetypes.map((a) => a.id)).toEqual(['mine'])
    expect(state.customArchetypes[0].defaults).toBeUndefined()
    expect(Object.keys(state.archetypeOverrides)).toEqual(['boss'])
    expect(state.archetypeOverrides.boss).toEqual({ color: '#445566' })
    expect(JSON.stringify(state)).not.toContain('sekret')
  })
})

describe('buildPlayerState: fog and visibility', () => {
  const near = (id: string, x = 2) => rect(id, x, 0)
  const sight = { angleDeg: 360, rangeM: 6 }

  it('has no fog and keeps far elements while fog of war is off', () => {
    const p = make([token('pl', 'player', 0, 0, { vision: sight }), near('far', 100)])
    const state = build(p)
    expect(state.fog).toBeNull()
    expect(ids(state)).toEqual(['pl', 'far'])
  })

  it('drops elements outside the line of sight of the player tokens when fog is on', () => {
    const p = make([token('pl', 'player', 0, 0, { vision: sight }), near('close'), near('far', 100), token('foe', 'enemy', 50, 0)], (proj) => {
      scene(proj).reveal.fog.enabled = true
    })
    const state = build(p)
    expect(state.fog?.adds.length).toBe(1)
    expect(ids(state)).toEqual(['pl', 'close'])
    expect(playerStateSchema.safeParse(state).success).toBe(true)
  })

  it('gives tokens without a vision cone a full circle around them', () => {
    const p = make([token('pl', 'player', 0, 0), near('close', 30)], (proj) => {
      scene(proj).reveal.fog.enabled = true
    })
    expect(ids(build(p))).toEqual(['pl', 'close'])
  })

  it('shows only what the walls leave visible', () => {
    const p = make(
      [token('pl', 'player', 0, 0, { vision: { angleDeg: 360, rangeM: 20 } }), wall('w', 4, -10, 1, 20), near('behind', 10), near('open', 2)],
      (proj) => {
        scene(proj).reveal.fog.enabled = true
      },
    )
    // the wall itself is visible, the box far behind it is not
    expect(ids(build(p))).toEqual(['pl', 'w', 'open'])
  })

  it('with lineOfSight off only the revealed areas are visible', () => {
    const p = make([token('pl', 'player', 0, 0, { vision: sight }), near('close'), near('inReveal', 50)], (proj) => {
      const fog = scene(proj).reveal.fog
      fog.enabled = true
      fog.lineOfSight = false
    })
    expect(ids(build(p))).toEqual([])
    scene(p).reveal.fog.reveals.push({ id: 'r', points: [48, -2, 56, -2, 56, 6, 48, 6] })
    expect(ids(build(p))).toEqual(['inReveal'])
  })

  it('unions revealed areas with line of sight and subtracts hidden areas', () => {
    const p = make([token('pl', 'player', 0, 0, { vision: sight }), near('close'), near('inReveal', 50), near('hid', 3)], (proj) => {
      const fog = scene(proj).reveal.fog
      fog.enabled = true
      fog.reveals.push({ id: 'r', points: [48, -2, 56, -2, 56, 6, 48, 6] })
    })
    expect(ids(build(p))).toEqual(['pl', 'close', 'inReveal', 'hid'])
    scene(p).reveal.fog.hides.push({ id: 'h', points: [2.5, -1, 6, -1, 6, 4, 2.5, 4] })
    const state = build(p)
    expect(ids(state)).toEqual(['pl', 'close', 'inReveal'])
    expect(state.fog?.hides).toEqual([[2.5, -1, 6, -1, 6, 4, 2.5, 4]])
  })

  it('counts only the chosen tokens (sightTokenIds) and ignores non-player tokens', () => {
    const p = make(
      [
        token('a', 'player', 0, 0, { vision: sight }),
        token('b', 'player', 100, 0, { vision: sight }),
        token('foe', 'enemy', 200, 0, { vision: sight }),
        near('nearA'),
        near('nearB', 102),
        near('nearFoe', 202),
      ],
      (proj) => {
        scene(proj).reveal.fog.enabled = true
      },
    )
    expect(ids(build(p))).toEqual(['a', 'b', 'nearA', 'nearB'])
    scene(p).reveal.fog.sightTokenIds = ['b']
    expect(ids(build(p))).toEqual(['b', 'nearB'])
  })

  it('previews one player token with viewerTokenId', () => {
    const p = make(
      [token('a', 'player', 0, 0, { vision: sight }), token('b', 'player', 100, 0, { vision: sight }), near('nearA'), near('nearB', 102)],
      (proj) => {
        scene(proj).reveal.fog.enabled = true
      },
    )
    expect(ids(build(p, { viewerTokenId: 'a' }))).toEqual(['a', 'nearA'])
    expect(ids(build(p, { viewerTokenId: 'b' }))).toEqual(['b', 'nearB'])
    expect(build(p, { viewerTokenId: 'a' }).fog?.adds.length).toBe(1)
  })

  it('tests elements inside groups with their absolute position', () => {
    const p = make(
      [token('pl', 'player', 0, 0, { vision: sight }), group('g', [rect('in', 0, 0), rect('out', 100, 0)], { x: 1, y: 0 })],
      (proj) => {
        scene(proj).reveal.fog.enabled = true
      },
    )
    const g = build(p).map.elements[1] as GroupElement
    expect(g.children.map((c) => c.id)).toEqual(['in'])
  })
})

describe('buildPlayerState: NET', () => {
  function netProject(): { p: Project; floors: Floor[]; ice: Card } {
    const ice = createCard('blackIce', 'Kraken')
    ice.stats.per = 4
    ice.stats.rez = 15
    ice.effect = 'sekret efektu'
    const f1 = { ...createFloor(null), id: 'f1' }
    const f2 = { ...createFloor('f1'), id: 'f2' }
    const f3 = { ...createFloor('f2'), id: 'f3' }
    const f4 = { ...createFloor('f2'), id: 'f4' }
    f2.contents = [
      { id: 'pw', type: 'password', dv: 8 },
      { id: 'fi', type: 'file', dv: 10, name: 'Plan', note: 'sekret notatki pliku' },
      { id: 'cn', type: 'controlNode', dv: 6, name: 'Kamery' },
      { id: 'ice1', type: 'blackIce', cardId: ice.id },
      { id: 'no', type: 'note', text: 'sekret notatki' },
    ]
    f3.contents = [{ id: 'pw3', type: 'password', dv: 12 }]
    f4.contents = [{ id: 'pw4', type: 'password', dv: 12 }]
    const p = make([], (proj) => {
      proj.cards = [ice]
      scene(proj).net.floors = [f1, f2, f3, f4]
    })
    return { p, floors: [f1, f2, f3, f4], ice }
  }

  it('sends nothing of an unrevealed NET', () => {
    const { p } = netProject()
    expect(build(p).net.floors).toEqual([])
  })

  it('sends revealed floors with ??? placeholders for their unrevealed ancestors, without notes', () => {
    const { p } = netProject()
    scene(p).reveal.floorIds = ['f2']
    const state = build(p)
    expect(state.net.floors.map((f) => [f.id, f.hidden, f.label])).toEqual([
      ['f1', true, HIDDEN_FLOOR_LABEL],
      ['f2', false, '2'],
    ])
    expect(state.net.floors[0].contents).toEqual([])
    expect(state.net.floors[1].contents.map((c) => c.type)).toEqual(['password', 'file', 'controlNode', 'blackIce'])
    const ice = state.net.floors[1].contents[3]
    expect(ice).toEqual({ id: 'ice1', type: 'blackIce', name: 'Kraken', stats: expect.objectContaining({ per: 4, rez: 15 }) })
    expect(playerStateSchema.safeParse(state).success).toBe(true)
    const text = JSON.stringify(state)
    expect(text).not.toContain('sekret')
    expect(text).not.toContain('pw3')
  })

  it('keeps the shape readable: a revealed leaf shows the whole path of placeholders', () => {
    const { p } = netProject()
    scene(p).reveal.floorIds = ['f3']
    const state = build(p)
    expect(state.net.floors.map((f) => [f.id, f.hidden])).toEqual([
      ['f1', true],
      ['f2', true],
      ['f3', false],
    ])
    expect(state.net.floors.find((f) => f.id === 'f2')?.contents).toEqual([])
  })
})

describe('buildPlayerState: encounter', () => {
  const entry = (id: string, tokenId: string, initiative: number) => ({
    id,
    ref: { kind: 'token' as const, tokenId },
    initiative,
    rez: null,
  })

  it('lists combatants in turn order with the HP rules, the round and the active entry', () => {
    const p = make(
      [
        token('pl', 'player', 0, 0, { hp: { current: 7, max: 10 } }),
        token('en', 'enemy', 2, 0, { hp: { current: 5, max: 20 } }),
        token('en2', 'enemy', 4, 0, { hp: { current: 9, max: 20 }, showHpToPlayers: true }),
        token('ghost', 'enemy', 6, 0, { hiddenFromPlayers: true }),
      ],
      (proj) => {
        const e = scene(proj).encounter
        e.round = 3
        e.entries = [entry('e1', 'pl', 12), entry('e2', 'en', 15), entry('e3', 'en2', 9), entry('e4', 'ghost', 20)]
        e.activeEntryId = 'e2'
      },
    )
    const { encounter } = build(p)
    expect(encounter.round).toBe(3)
    expect(encounter.activeEntryId).toBe('e2')
    expect(encounter.entries.map((e) => e.id)).toEqual(['e2', 'e1', 'e3'])
    expect(encounter.entries.map((e) => e.hp)).toEqual([undefined, { current: 7, max: 10 }, { current: 9, max: 20 }])
    expect(encounter.entries[0]).not.toHaveProperty('hp')
  })

  it('omits combatants that are out of sight under fog and a hidden active entry', () => {
    const p = make(
      [token('pl', 'player', 0, 0, { vision: { angleDeg: 360, rangeM: 6 } }), token('far', 'enemy', 100, 0)],
      (proj) => {
        scene(proj).reveal.fog.enabled = true
        const e = scene(proj).encounter
        e.entries = [entry('e1', 'pl', 10), entry('e2', 'far', 12)]
        e.activeEntryId = 'e2'
      },
    )
    const { encounter } = build(p)
    expect(encounter.entries.map((e) => e.id)).toEqual(['e1'])
    expect(encounter.activeEntryId).toBeNull()
  })

  it('shows the REZ of ICE only for revealed floors', () => {
    const ice = createCard('blackIce', 'Kraken')
    const f1 = { ...createFloor(null), id: 'f1', contents: [{ id: 'i1', type: 'blackIce' as const, cardId: ice.id }] }
    const f2 = { ...createFloor('f1'), id: 'f2', contents: [{ id: 'i2', type: 'blackIce' as const, cardId: ice.id }] }
    const p = make([], (proj) => {
      proj.cards = [ice]
      const s = scene(proj)
      s.net.floors = [f1, f2]
      s.reveal.floorIds = ['f1']
      s.encounter.entries = [
        { id: 'n1', ref: { kind: 'netContent', floorId: 'f1', contentId: 'i1' }, initiative: 5, rez: { current: 9, max: 15 } },
        { id: 'n2', ref: { kind: 'netContent', floorId: 'f2', contentId: 'i2' }, initiative: 6, rez: { current: 15, max: 15 } },
      ]
    })
    const { encounter } = build(p)
    expect(encounter.entries).toEqual([
      { id: 'n1', kind: 'netContent', label: 'Kraken', side: 'ice', initiative: 5, hp: { current: 9, max: 15 } },
    ])
  })
})

describe('buildPlayerState: purity and change detection', () => {
  it('is deterministic, side-effect free and schema-valid', () => {
    const p = make([token('pl', 'player', 0, 0, { notes: 'x' }), rect('a', 3, 3)], (proj) => {
      scene(proj).reveal.fog.enabled = true
    })
    const copy = structuredClone(p)
    const a = build(p)
    const b = build(p)
    expect(p).toEqual(copy)
    expect(a).toEqual(b)
    expect(playerStateKey(a)).toBe(playerStateKey(b))
    expect(playerStateSchema.parse(a)).toEqual(a)
  })

  it('has an equal key for equal states and a different one after a visible change', () => {
    const p = make([rect('a', 0, 0)])
    const key = playerStateKey(build(p))
    p.updatedAt = '2030-01-01T00:00:00.000Z'
    scene(p).map.layers[0].elements.push({ ...base, id: 'gm-only', type: 'rect', x: 0, y: 0, width: 1, height: 1, stroke: '#ffffff', fill: null, strokeWidth: 0.1, hiddenFromPlayers: true } as MapElement)
    expect(playerStateKey(build(p))).toBe(key)
    scene(p).map.layers[0].elements.push(rect('b', 1, 1))
    expect(playerStateKey(build(p))).not.toBe(key)
  })

  it('does not dump the whole project: no other scenes, no card library', () => {
    const p = make([])
    p.scenes.push({ ...structuredClone(scene(p)), id: 'other', name: 'Tajna scena' })
    p.cards = [createCard('program', 'Tajny program')]
    const text = JSON.stringify(build(p))
    expect(text).not.toContain('Tajna scena')
    expect(text).not.toContain('Tajny program')
  })

  it('rejects junk with the schema', () => {
    const state = build(make([]))
    expect(playerStateSchema.safeParse({ ...state, extra: 1 }).success).toBe(false)
    expect(playerStateSchema.safeParse({ ...state, v: 2 }).success).toBe(false)
    expect(playerStateSchema.safeParse({ ...state, map: { ...state.map, elements: [{ type: 'rect' }] } }).success).toBe(false)
  })
})

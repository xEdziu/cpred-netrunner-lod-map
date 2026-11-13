/**
 * Generates docs/tutorials/demo.cpred.json: the demo project used by the tutorial screenshots.
 * Run explicitly with `npm run docs:demo` (it is not part of `npm test`). Uses the app's own model
 * factories and the NET generator with a fixed seed, and validates the result with projectSchema.
 */
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import {
  createAccessPoint,
  createDevice,
  createLayer,
  createProject,
  createToken,
  newId,
  projectSchema,
  serializeProject,
} from '@/model'
import type {
  AreaElement,
  CompoundElement,
  FloorContent,
  GroupElement,
  LineElement,
  MapElement,
  Project,
  RectElement,
  TextElement,
  TokenElement,
} from '@/model'
import { BOOK_CARDS } from '@/features/cyberdeck/seedCards'
import { generateArchitecture } from '@/features/net/generator/generate'
import { sortEntries } from '@/features/encounter/encounter'

const INK = '#e6e8ec'
const WALL_W = 0.25

function wall(points: [number, number][], opts: { closed?: boolean; heightM?: number | null; dashed?: boolean } = {}): LineElement {
  const [ox, oy] = points[0]
  return {
    id: newId(),
    type: 'line',
    x: ox,
    y: oy,
    rotation: 0,
    locked: false,
    hiddenFromPlayers: false,
    points: points.flatMap(([x, y]) => [x - ox, y - oy]),
    stroke: INK,
    strokeWidth: WALL_W,
    dashed: opts.dashed ?? false,
    closed: opts.closed ?? false,
    fill: null,
    occluder: { heightM: opts.heightM === undefined ? null : opts.heightM },
  }
}

function room(x: number, y: number, width: number, height: number, fill: string): RectElement {
  return {
    id: newId(),
    type: 'rect',
    x,
    y,
    rotation: 0,
    locked: true,
    hiddenFromPlayers: false,
    width,
    height,
    stroke: '#2b3646',
    fill,
    strokeWidth: 0.05,
    occluder: null,
  }
}

function crate(x: number, y: number, width: number, height: number, heightM: number): RectElement {
  return {
    id: newId(),
    type: 'rect',
    x,
    y,
    rotation: 0,
    locked: false,
    hiddenFromPlayers: false,
    width,
    height,
    stroke: '#c98a3a',
    fill: '#5a4326',
    strokeWidth: 0.12,
    occluder: { heightM },
  }
}

function label(text: string, x: number, y: number, fontSize = 0.7, color = '#8a97ab'): TextElement {
  return { id: newId(), type: 'text', x, y, rotation: 0, locked: false, hiddenFromPlayers: false, text, fontSize, color }
}

function area(
  kind: AreaElement['kind'],
  name: string,
  x: number,
  y: number,
  width: number,
  height: number,
  color: string,
  pattern: AreaElement['pattern'],
): AreaElement {
  return {
    id: newId(),
    type: 'area',
    x,
    y,
    rotation: 0,
    locked: false,
    hiddenFromPlayers: false,
    label: name,
    kind,
    color,
    pattern,
    geometry: { shape: 'rect', width, height },
    occluder: null,
  }
}

function tokenAt(token: TokenElement, x: number, y: number, rotation = 0): TokenElement {
  return { ...token, x, y, rotation }
}

/** "Wieża": a keep with battlements, the union of a body and four merlons. */
function tower(x: number, y: number): CompoundElement {
  const part = (px: number, py: number, w: number, h: number): RectElement => ({
    id: newId(),
    type: 'rect',
    x: px,
    y: py,
    rotation: 0,
    locked: false,
    hiddenFromPlayers: false,
    width: w,
    height: h,
    stroke: INK,
    fill: null,
    strokeWidth: 0.1,
    occluder: null,
  })
  return {
    id: newId(),
    type: 'compound',
    x,
    y,
    rotation: 0,
    locked: false,
    hiddenFromPlayers: false,
    name: 'Wieża chłodnicza',
    op: 'union',
    fill: '#2a3445',
    stroke: '#9fb0c8',
    strokeWidth: 0.14,
    occluder: { heightM: null },
    children: [part(0, 1, 6, 6), part(0, 0, 1.2, 1.4), part(2.4, 0, 1.2, 1.4), part(4.8, 0, 1.2, 1.4)],
  }
}

it('builds the demo project', () => {
  const project: Project = createProject('Magazyn Hoshi')
  project.createdAt = '2026-11-13T09:00:00.000Z'
  project.updatedAt = '2026-11-13T09:00:00.000Z'
  const scene = project.scenes[0]
  scene.name = 'Włamanie do magazynu'
  scene.map.grid = { metersPerCell: 2, visible: true, snap: true }

  // ---------------------------------------------------------------- NET architecture (fixed seed)
  const generated = generateArchitecture({ seed: 'magazyn-hoshi', difficulty: 'standard', floors: 9, branches: 2 })
  scene.net = generated.net
  for (const id of generated.cardIds) {
    const book = BOOK_CARDS.find((c) => c.id === id)
    if (!book) throw new Error(`missing book card ${id}`)
    project.cards.push({
      id: book.id,
      type: 'blackIce',
      name: book.name,
      subtype: book.subtype,
      stats: { ...book.stats },
      effect: book.effect,
      price: book.price,
      imageAssetId: null,
      source: 'book',
    })
  }
  // a Demon on a deep floor
  const demon = BOOK_CARDS.find((c) => c.id === 'book:diablik')!
  project.cards.push({
    id: demon.id,
    type: 'demon',
    name: demon.name,
    subtype: demon.subtype,
    stats: { ...demon.stats },
    effect: demon.effect,
    price: demon.price,
    imageAssetId: null,
    source: 'book',
  })
  const floors = scene.net.floors
  const lastFloor = floors[floors.length - 1]
  lastFloor.contents.push({ id: newId(), type: 'demon', cardId: demon.id })
  lastFloor.contents.push({ id: newId(), type: 'note', text: 'Rdzeń serwera Hoshi: plany transportu.' })

  // make sure there are at least four control nodes to link devices to
  const nodes: { floorId: string; content: Extract<FloorContent, { type: 'controlNode' }> }[] = []
  const collect = (): void => {
    nodes.length = 0
    for (const f of floors) for (const c of f.contents) if (c.type === 'controlNode') nodes.push({ floorId: f.id, content: c })
  }
  collect()
  let filler = 2
  while (nodes.length < 4) {
    const target = floors[Math.min(filler, floors.length - 1)]
    target.contents.push({ id: newId(), type: 'controlNode', dv: 8, name: '' })
    filler += 1
    collect()
  }
  const nodeNames = ['Kamera – rampa', 'Kamera – hala', 'Wieżyczka', 'Drzwi serwerowni']
  nodeNames.forEach((name, i) => {
    nodes[i].content.name = name
  })
  // some files with notes to make the floors read like a real target
  const fileFloor = floors.find((f) => f.contents.some((c) => c.type === 'file'))
  const fileContent = fileFloor?.contents.find((c) => c.type === 'file')
  if (fileContent && fileContent.type === 'file') {
    fileContent.name = 'Manifest dostaw'
    fileContent.note = 'Numery kontenerów i godziny odbioru.'
  }
  scene.reveal.floorIds = [floors[0].id, floors[1].id]

  // ---------------------------------------------------------------- map
  const background = createLayer('Podłoga')
  const structure = createLayer('Ściany i obiekty')
  const actors = createLayer('Postacie')
  scene.map.layers = [background, structure, actors]

  background.elements.push(
    room(2, 2, 18, 30, '#161d28'),
    room(20, 2, 16, 30, '#141a24'),
    room(36, 2, 18, 12, '#1a2230'),
    room(36, 14, 18, 18, '#101a2a'),
    label('RAMPA', 4, 3, 0.8),
    label('HALA GŁÓWNA', 22, 3, 0.8),
    label('BIURO OCHRONY', 38, 3, 0.8),
    label('SERWEROWNIA', 38, 15, 0.8, '#5fa8c9'),
  )

  const containers: GroupElement = {
    id: newId(),
    type: 'group',
    x: 24,
    y: 20,
    rotation: 0,
    locked: false,
    hiddenFromPlayers: false,
    name: 'Kontenery',
    children: [crate(0, 0, 3, 2, 2.5), crate(3.4, 0, 3, 2, 2.5), crate(0, 2.4, 3, 2, 2.5)],
  }

  structure.elements.push(
    // outer wall
    wall(
      [
        [2, 2],
        [54, 2],
        [54, 32],
        [2, 32],
      ],
      { closed: true },
    ),
    // rampa | hala (doorway y 14..18)
    wall([
      [20, 2],
      [20, 14],
    ]),
    wall([
      [20, 18],
      [20, 32],
    ]),
    // hala | wschód (doorway y 8..12 to the office, 22..26 to the server room)
    wall([
      [36, 2],
      [36, 8],
    ]),
    wall([
      [36, 12],
      [36, 22],
    ]),
    wall([
      [36, 26],
      [36, 32],
    ]),
    // biuro | serwerownia (doorway x 44..48)
    wall([
      [36, 14],
      [44, 14],
    ]),
    wall([
      [48, 14],
      [54, 14],
    ]),
    // low cover wall in the main hall: blocks only below 1 m
    wall(
      [
        [24, 13],
        [32, 13],
      ],
      { heightM: 1 },
    ),
    containers,
    tower(4, 22),
    area('cover', 'Osłona', 24, 8, 8, 2, '#3a8f5a', 'hatched'),
    area('danger', 'Pole ostrzału', 29, 22, 7, 8, '#d94a4a', 'hatched'),
    area('zone', 'Strefa serwerów', 46, 18, 6, 12, '#5fa8c9', 'outline'),
  )

  // devices
  const camRampa = createDevice({ kind: 'camera', label: 'Kamera 1', x: 3.5, y: 8, rotation: 0 })
  const camHala = createDevice({ kind: 'camera', label: 'Kamera 2', x: 28, y: 3.5 })
  const turret = createDevice({ kind: 'turret', label: 'Wieżyczka', x: 34.8, y: 29 })
  const doorServer = createDevice({ kind: 'door', label: 'Drzwi serwerowni', x: 36, y: 24 })
  const doorHala = createDevice({ kind: 'door', label: 'Drzwi hali', x: 20, y: 16 })
  camRampa.nodeRef = { floorId: nodes[0].floorId, contentId: nodes[0].content.id }
  camHala.nodeRef = { floorId: nodes[1].floorId, contentId: nodes[1].content.id }
  turret.nodeRef = { floorId: nodes[2].floorId, contentId: nodes[2].content.id }
  doorServer.nodeRef = { floorId: nodes[3].floorId, contentId: nodes[3].content.id }
  const accessPoint = createAccessPoint({ label: 'Terminal', x: 42, y: 24, rangeM: 6 })
  structure.elements.push(camRampa, camHala, turret, doorServer, doorHala, accessPoint)

  // tokens
  const player = (label: string, color: string, x: number, y: number, reflexes: number, hp: number): TokenElement =>
    tokenAt(
      createToken('player', { archetypeId: 'player', label, color, reflexes, hp: { current: hp, max: hp }, vision: null }),
      x,
      y,
    )
  const kasia = player('Kasia', '#e0568a', 6, 15, 7, 35)
  const marek = player('Marek', '#4a8ad9', 8.5, 18, 8, 40)
  const zero = player('Zero', '#3ac9a0', 6, 11, 6, 30)
  const enemy = (archetypeId: string, label: string, x: number, y: number, rotation: number, patch: Partial<TokenElement> = {}): TokenElement =>
    tokenAt(createToken('enemy', { archetypeId, label, reflexes: 6, ...patch }), x, y, rotation)
  const guard1 = enemy('mook', 'Cieć 1', 27, 6, 0, { hp: { current: 6, max: 20 }, reflexes: 5, vision: { angleDeg: 120, rangeM: 14 } })
  const guard2 = enemy('mook', 'Cieć 2', 33, 25, 180, { hp: { current: 20, max: 20 }, reflexes: 5 })
  const sniper = enemy('sniper', 'Snajper', 52, 5, 180, {
    hp: { current: 25, max: 25 },
    reflexes: 8,
    vision: { angleDeg: 30, rangeM: 40 },
    stance: 'standing',
  })
  const runner = enemy('netrunner', 'Netrunner Hoshi', 50, 28, 180, { hp: { current: 25, max: 25 }, reflexes: 7 })
  const drone = enemy('drone', 'Dron', 29, 17, 0, {
    hp: { current: 15, max: 15 },
    reflexes: 6,
    stance: 'custom',
    eyeHeightM: 3,
    vision: { angleDeg: 90, rangeM: 12 },
  })
  actors.elements.push(kasia, marek, zero, guard1, guard2, sniper, runner, drone)

  // custom archetype (project level)
  project.customArchetypes.push({
    id: newId(),
    name: 'Ochroniarz Hoshi',
    shape: 'square',
    icon: 'shield',
    color: '#c9553a',
    defaults: { side: 'enemy', hpMax: 20, reflexes: 5, vision: { angleDeg: 120, rangeM: 14 } },
  })

  // ---------------------------------------------------------------- fog of war
  scene.reveal.fog = {
    enabled: true,
    reveals: [{ id: newId(), points: [36, 22, 44, 22, 44, 26, 36, 26] }],
    hides: [],
    lineOfSight: true,
    sightTokenIds: null,
  }

  // ---------------------------------------------------------------- combat
  const tokenEntries: [TokenElement, number][] = [
    [sniper, 17],
    [marek, 15],
    [kasia, 13],
    [guard1, 12],
    [drone, 11],
    [runner, 10],
    [zero, 9],
    [guard2, 8],
  ]
  scene.encounter.entries = tokenEntries.map(([token, initiative]) => ({
    id: newId(),
    ref: { kind: 'token', tokenId: token.id },
    initiative,
    rez: null,
  }))
  // one Black ICE from the NET joins the fight at the top
  const iceFloor = floors.find((f) => f.contents.some((c) => c.type === 'blackIce'))
  const ice = iceFloor?.contents.find((c) => c.type === 'blackIce')
  if (iceFloor && ice && ice.type === 'blackIce') {
    const rez = Math.max(1, project.cards.find((c) => c.id === ice.cardId)?.stats.rez ?? 1)
    scene.encounter.entries.push({
      id: newId(),
      ref: { kind: 'netContent', floorId: iceFloor.id, contentId: ice.id },
      initiative: 18,
      rez: { current: rez, max: rez },
    })
  }
  scene.encounter.entries = sortEntries(scene.encounter.entries)
  scene.encounter.round = 2
  scene.encounter.activeEntryId = scene.encounter.entries[1]?.id ?? null

  // ---------------------------------------------------------------- validate + write
  const walkable: MapElement[] = [...background.elements, ...structure.elements, ...actors.elements]
  expect(walkable.length).toBeGreaterThan(20)
  const parsed = projectSchema.safeParse(JSON.parse(serializeProject(project)))
  if (!parsed.success) throw new Error(JSON.stringify(parsed.error.issues.slice(0, 5), null, 2))
  const out = join(process.cwd(), 'docs', 'tutorials', 'demo.cpred.json')
  writeFileSync(out, serializeProject(parsed.data), 'utf8')
})

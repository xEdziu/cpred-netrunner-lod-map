import { newId } from './id'
import type { Card } from './schema/cards'
import { DEFAULT_TOKEN_SIZE_M } from './schema/elements'
import type { AccessPointElement, DeviceElement, TokenElement } from './schema/elements'
import type { Layer } from './schema/map'
import type { Floor } from './schema/net'
import { DEFAULT_MAP_BACKGROUND } from './schema/primitives'
import { PROJECT_FORMAT, PROJECT_VERSION } from './schema/project'
import type { Project } from './schema/project'
import type { Scene } from './schema/scene'

const now = (): string => new Date().toISOString()

export function createLayer(name = 'Warstwa 1'): Layer {
  return { id: newId(), name, visible: true, locked: false, elements: [] }
}

/** A new floor; pass `parentId = null` for the root floor (floor 1). */
export function createFloor(parentId: string | null = null): Floor {
  return { id: newId(), parentId, contents: [] }
}

export function createScene(name = 'Nowa scena'): Scene {
  return {
    id: newId(),
    name,
    map: {
      grid: { metersPerCell: 2, visible: true, snap: true },
      background: DEFAULT_MAP_BACKGROUND,
      layers: [createLayer()],
    },
    net: { difficulty: 'standard', floors: [createFloor(null)] },
    reveal: { floorIds: [], fog: { enabled: false, reveals: [], hides: [], lineOfSight: true, sightTokenIds: null } },
    encounter: { round: 1, activeEntryId: null, entries: [] },
  }
}

export function createProject(name = 'Nowy projekt'): Project {
  const scene = createScene('Scena 1')
  const timestamp = now()
  return {
    format: PROJECT_FORMAT,
    version: PROJECT_VERSION,
    id: newId(),
    name,
    createdAt: timestamp,
    updatedAt: timestamp,
    activeSceneId: scene.id,
    scenes: [scene],
    assets: {},
    cards: [],
    customArchetypes: [],
    archetypeOverrides: {},
  }
}

export function createToken(
  side: TokenElement['side'] = 'enemy',
  overrides: Partial<TokenElement> = {},
): TokenElement {
  return {
    id: newId(),
    type: 'token',
    size: DEFAULT_TOKEN_SIZE_M,
    vision: null,
    stance: 'standing',
    eyeHeightM: null,
    x: 0,
    y: 0,
    rotation: 0,
    locked: false,
    hiddenFromPlayers: false,
    archetypeId: side === 'player' ? 'player' : 'mook',
    label: '',
    side,
    notes: '',
    hp: { current: 10, max: 10 },
    reflexes: null,
    showHpToPlayers: side === 'player',
    color: null,
    ...overrides,
  }
}

export function createDevice(overrides: Partial<DeviceElement> = {}): DeviceElement {
  return {
    id: newId(),
    type: 'device',
    x: 0,
    y: 0,
    rotation: 0,
    locked: false,
    hiddenFromPlayers: false,
    kind: 'camera',
    label: '',
    nodeRef: null,
    ...overrides,
  }
}

export function createAccessPoint(overrides: Partial<AccessPointElement> = {}): AccessPointElement {
  return {
    id: newId(),
    type: 'accessPoint',
    x: 0,
    y: 0,
    rotation: 0,
    locked: false,
    hiddenFromPlayers: false,
    label: '',
    rangeM: 6,
    ...overrides,
  }
}

export function createCard(type: Card['type'], name: string): Card {
  return {
    id: newId(),
    type,
    name,
    subtype: '',
    stats: {
      per: null,
      spd: null,
      atk: null,
      def: null,
      rez: null,
      interface: null,
      netActions: null,
      combatValue: null,
    },
    effect: '',
    price: '',
    imageAssetId: null,
    source: 'user',
  }
}

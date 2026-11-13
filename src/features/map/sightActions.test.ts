import { beforeEach, describe, expect, it } from 'vitest'
import { createProject, createToken, projectSchema, resolveArchetype } from '@/model'
import type { MapElement, Project } from '@/model'
import { useProjectStore } from '@/store/projectStore'
import { buildWall, WALL_STROKE_WIDTH_M } from './drawing'
import { commitNewElement, placeToken } from './drawingCommands'
import { useEditorStore } from './editorStore'
import { setOccluder, setStance } from './mapActions'
import { resolveShortcut } from './shortcuts'
import { createTokenFromArchetype } from './tokens'
import { buildAreaRect } from './areas'

const steps = () => useProjectStore.temporal.getState().pastStates.length
const project = (): Project => useProjectStore.getState().project!
const elements = () => project().scenes[0].map.layers[0].elements
const find = (id: string) => elements().find((e) => e.id === id) as MapElement
const valid = () => expect(projectSchema.safeParse(project()).success).toBe(true)

const base = { rotation: 0, locked: false, hiddenFromPlayers: false }
const rect = (id: string): MapElement =>
  ({ ...base, id, type: 'rect', x: 0, y: 0, width: 2, height: 2, stroke: '#ffffff', fill: null, strokeWidth: 0.1 }) as MapElement
const text = (id: string): MapElement =>
  ({ ...base, id, type: 'text', x: 0, y: 0, text: 'x', fontSize: 0.6, color: '#ffffff' }) as MapElement

beforeEach(() => {
  useEditorStore.getState().reset()
  const p = createProject('Test')
  p.scenes[0].map.layers[0].id = 'L1'
  p.scenes[0].map.layers[0].elements = [rect('r1'), rect('r2'), text('t'), createToken('player', { id: 'k1' }), createToken('enemy', { id: 'k2' })]
  useProjectStore.setState({ project: p, status: 'ready' })
  useProjectStore.temporal.getState().clear()
})

describe('setOccluder', () => {
  it('toggles the occluder of a multi-selection in one undo step, skipping ineligible types', () => {
    const before = steps()
    expect(setOccluder(['r1', 'r2', 't', 'k1'], { heightM: null })).toBe(true)
    expect(steps()).toBe(before + 1)
    valid()
    expect((find('r1') as { occluder?: unknown }).occluder).toEqual({ heightM: null })
    expect((find('r2') as { occluder?: unknown }).occluder).toEqual({ heightM: null })
    expect('occluder' in find('t')).toBe(false)
    expect('occluder' in find('k1')).toBe(false)
    expect(setOccluder(['r1', 'r2'], null)).toBe(true)
    expect(steps()).toBe(before + 2)
    expect((find('r1') as { occluder?: unknown }).occluder).toBeNull()
  })

  it('sets a height in metres and does nothing (no history) when unchanged', () => {
    setOccluder(['r1'], { heightM: 1 })
    expect((find('r1') as { occluder?: unknown }).occluder).toEqual({ heightM: 1 })
    const before = steps()
    expect(setOccluder(['r1'], { heightM: 1 })).toBe(false)
    expect(steps()).toBe(before)
  })
})

describe('setStance', () => {
  it('changes the stance of tokens only, one undo step', () => {
    const before = steps()
    expect(setStance(['k1', 'k2', 'r1'], 'prone')).toBe(true)
    expect(steps()).toBe(before + 1)
    valid()
    expect(find('k1')).toMatchObject({ stance: 'prone' })
    expect(find('k2')).toMatchObject({ stance: 'prone' })
    expect('stance' in find('r1')).toBe(false)
  })

  it('custom keeps a given eye height or defaults to 1.7 m', () => {
    setStance(['k1'], 'custom', 5)
    expect(find('k1')).toMatchObject({ stance: 'custom', eyeHeightM: 5 })
    setStance(['k2'], 'custom')
    expect(find('k2')).toMatchObject({ stance: 'custom', eyeHeightM: 1.7 })
    setStance(['k1'], 'standing')
    expect(find('k1')).toMatchObject({ stance: 'standing', eyeHeightM: 5 })
    valid()
  })
})

describe('wall tool', () => {
  it('builds a thick line that blocks to the ceiling or to a height', () => {
    const pts = [
      { x: 0, y: 0 },
      { x: 4, y: 0 },
      { x: 4, y: 4 },
    ]
    const full = buildWall(pts, false, '#000000', null)
    expect(full).toMatchObject({ type: 'line', closed: false, strokeWidth: WALL_STROKE_WIDTH_M, occluder: { heightM: null } })
    const low = buildWall(pts, true, '#000000', 1)
    expect(low).toMatchObject({ closed: true, occluder: { heightM: 1 } })
    expect(buildWall([pts[0]], false, '#000000', null)).toBeNull()
  })

  it('commits a wall that parses and keeps the tool when asked', () => {
    useEditorStore.getState().setTool('wall')
    const wall = buildWall([{ x: 0, y: 0 }, { x: 5, y: 0 }], false, '#000000', 1)
    const id = commitNewElement(wall, { keepTool: true })
    expect(id).not.toBeNull()
    expect(useEditorStore.getState().tool).toBe('wall')
    expect(find(id!)).toMatchObject({ occluder: { heightM: 1 } })
    valid()
  })

  it('is on key W and the store remembers the wall height', () => {
    expect(resolveShortcut({ key: 'w', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false })).toEqual({ type: 'tool', tool: 'wall' })
    expect(useEditorStore.getState().wallHeightM).toBeNull()
    useEditorStore.getState().setWallHeightM(1)
    expect(useEditorStore.getState().wallHeightM).toBe(1)
  })

  it('keeps new areas non-blocking by default', () => {
    expect(buildAreaRect({ x: 0, y: 0, width: 2, height: 2 }, 'cover').occluder).toBeNull()
  })
})

describe('tokens from archetypes', () => {
  it('place a drone as a custom-stance 3 m token and a normal archetype as standing', () => {
    const p = project()
    const drone = createTokenFromArchetype(resolveArchetype(p, 'drone'), { at: { x: 0, y: 0 }, grid: { enabled: false, cellM: 2 }, existingLabels: [] })
    expect(drone).toMatchObject({ stance: 'custom', eyeHeightM: 3 })
    const mook = createTokenFromArchetype(resolveArchetype(p, 'mook'), { at: { x: 0, y: 0 }, grid: { enabled: false, cellM: 2 }, existingLabels: [] })
    expect(mook).toMatchObject({ stance: 'standing', eyeHeightM: null })
    const id = placeToken('drone', { x: 3, y: 3 })
    expect(find(id!)).toMatchObject({ stance: 'custom', eyeHeightM: 3 })
    valid()
  })
})

describe('live patches', () => {
  it('store keeps ephemeral patches and clears them on reset', () => {
    useEditorStore.getState().setLivePatches({ r1: { x: 3 } })
    expect(useEditorStore.getState().livePatches).toEqual({ r1: { x: 3 } })
    useEditorStore.getState().reset()
    expect(useEditorStore.getState().livePatches).toBeNull()
  })
})

import { beforeEach, describe, expect, it } from 'vitest'
import { createProject, createToken, projectSchema, resolveArchetype } from '@/model'
import type { MapElement, Project } from '@/model'
import { useProjectStore } from '@/store/projectStore'
import { buildAreaRect } from './areas'
import { commitNewElement, placeAccessPoint, placeDevice, placeToken } from './drawingCommands'
import { useEditorStore } from './editorStore'
import {
  addElement,
  countTokensWithArchetype,
  deleteCustomArchetype,
  resetArchetypeOverride,
  saveCustomArchetype,
  saveTokenAsArchetype,
  setArchetypeOverride,
  updateArchetypeFromToken,
  updateElements,
} from './mapActions'

const steps = () => useProjectStore.temporal.getState().pastStates.length
const project = (): Project => useProjectStore.getState().project!
const layer = () => project().scenes[0].map.layers[0]
const valid = () => expect(projectSchema.safeParse(project()).success).toBe(true)

const custom = { id: 'smok', name: 'Smok', shape: 'hexagon' as const, icon: 'flame', color: '#ff0000' }

beforeEach(() => {
  useEditorStore.getState().reset()
  const p = createProject('Test')
  p.scenes[0].map.layers[0].id = 'L1'
  useProjectStore.setState({ project: p, status: 'ready' })
  useProjectStore.temporal.getState().clear()
})

describe('areas go to the bottom of a layer', () => {
  it('inserts at the bottom in one step, under existing tokens and drawings', () => {
    const sceneId = project().scenes[0].id
    addElement(sceneId, 'L1', createToken('enemy', { id: 'tk' }))
    const before = steps()
    const id = addElement(sceneId, 'L1', buildAreaRect({ x: 0, y: 0, width: 2, height: 2 }, 'zone'), 'bottom')
    expect(steps()).toBe(before + 1)
    expect(layer().elements.map((e) => e.id)).toEqual([id, 'tk'])
    valid()
  })

  it('commitNewElement can keep the tool and insert at the bottom', () => {
    useEditorStore.getState().setTool('area')
    const area = buildAreaRect({ x: 0, y: 0, width: 2, height: 2 }, 'cover')
    const tk = createToken('enemy', { id: 'tk' }) as MapElement
    addElement(project().scenes[0].id, 'L1', tk)
    const id = commitNewElement(area, { position: 'bottom', keepTool: true })
    expect(layer().elements[0].id).toBe(id)
    expect(useEditorStore.getState().tool).toBe('area')
    commitNewElement(buildAreaRect({ x: 0, y: 0, width: 2, height: 2 }, 'zone'))
    expect(useEditorStore.getState().tool).toBe('select')
  })
})

describe('placeToken', () => {
  it('places at the cell centre, numbers the labels and keeps the tool active', () => {
    useEditorStore.getState().setTool('token')
    const a = placeToken('mook', { x: 0.3, y: 0.3 })
    const b = placeToken('mook', { x: 4.2, y: 0.3 })
    placeToken('player', { x: 8.2, y: 0.3 })
    const tokens = layer().elements.filter((e) => e.type === 'token')
    expect(tokens.map((t) => t.label)).toEqual(['Cieć 1', 'Cieć 2', 'Gracz 1'])
    expect(tokens.map((t) => [t.x, t.y])).toEqual([
      [1, 1],
      [5, 1],
      [9, 1],
    ])
    expect(tokens[2].side).toBe('player')
    expect(a).not.toBe(b)
    expect(useEditorStore.getState().tool).toBe('token')
    expect(useEditorStore.getState().selectedIds).toEqual([tokens[2].id])
    valid()
  })

  it('uses the overridden archetype name for the label', () => {
    setArchetypeOverride('mook', { name: 'Ochroniarz' })
    placeToken('mook', { x: 0, y: 0 })
    expect(layer().elements[0]).toMatchObject({ label: 'Ochroniarz 1', archetypeId: 'mook' })
  })
})

describe('placeDevice / placeAccessPoint', () => {
  it('place unlinked devices and access points at the cell centre, one step each, keeping the tool', () => {
    useEditorStore.getState().setTool('device')
    const before = steps()
    const d = placeDevice('turret', { x: 0.3, y: 0.3 })
    const a = placeAccessPoint(8, { x: 4.2, y: 0.3 })
    expect(steps()).toBe(before + 2)
    const [dev, ap] = layer().elements
    expect(dev).toMatchObject({ id: d, type: 'device', kind: 'turret', x: 1, y: 1, nodeRef: null, label: '' })
    expect(ap).toMatchObject({ id: a, type: 'accessPoint', rangeM: 8, x: 5, y: 1 })
    expect(useEditorStore.getState().tool).toBe('device')
    expect(useEditorStore.getState().selectedIds).toEqual([a])
    valid()
  })

  it('places freely when the snap is bypassed', () => {
    placeDevice('door', { x: 0.3, y: 0.7 }, true)
    expect(layer().elements[0]).toMatchObject({ x: 0.3, y: 0.7 })
  })
})

describe('custom archetypes', () => {
  it('saves in one step and edits in place', () => {
    const before = steps()
    expect(saveCustomArchetype(custom)).toBe(true)
    expect(steps()).toBe(before + 1)
    expect(saveCustomArchetype({ ...custom, name: 'Wielki Smok' })).toBe(true)
    expect(project().customArchetypes).toHaveLength(1)
    expect(project().customArchetypes[0].name).toBe('Wielki Smok')
    expect(saveCustomArchetype({ ...custom, name: 'Wielki Smok' })).toBe(false)
    expect(saveCustomArchetype({ ...custom, id: 'mook' })).toBe(false)
    valid()
  })

  it('deleting one in use reassigns its tokens to mook in the same undo step and keeps integrity', () => {
    saveCustomArchetype(custom)
    const sceneId = project().scenes[0].id
    addElement(sceneId, 'L1', createToken('enemy', { id: 't1', archetypeId: 'smok' }))
    addElement(sceneId, 'L1', createToken('enemy', { id: 't2', archetypeId: 'smok' }))
    addElement(sceneId, 'L1', createToken('enemy', { id: 't3', archetypeId: 'solo' }))
    expect(countTokensWithArchetype(project(), 'smok')).toBe(2)
    const before = steps()
    expect(deleteCustomArchetype('smok')).toBe(true)
    expect(steps()).toBe(before + 1)
    expect(project().customArchetypes).toEqual([])
    expect(layer().elements.map((e) => (e.type === 'token' ? e.archetypeId : ''))).toEqual(['mook', 'mook', 'solo'])
    valid()
    // one undo brings archetype and assignments back together
    useProjectStore.temporal.getState().undo()
    expect(project().customArchetypes).toHaveLength(1)
    expect(countTokensWithArchetype(project(), 'smok')).toBe(2)
    valid()
  })

  it('never deletes a built-in archetype', () => {
    const before = steps()
    expect(deleteCustomArchetype('mook')).toBe(false)
    expect(steps()).toBe(before)
  })
})

describe('built-in overrides', () => {
  it('sets, replaces and resets an override in single steps', () => {
    const before = steps()
    expect(setArchetypeOverride('solo', { name: 'Najemnik', color: '#00ff00' })).toBe(true)
    expect(steps()).toBe(before + 1)
    expect(resolveArchetype(project(), 'solo')).toMatchObject({ name: 'Najemnik', overridden: true })
    valid()
    expect(setArchetypeOverride('solo', { name: 'Najemnik', color: '#00ff00' })).toBe(false)
    expect(resetArchetypeOverride('solo')).toBe(true)
    expect(project().archetypeOverrides).toEqual({})
    expect(resolveArchetype(project(), 'solo')).toMatchObject({ name: 'Solo', overridden: false })
    expect(resetArchetypeOverride('solo')).toBe(false)
  })

  it('refuses ids that are not built in and drops undefined fields', () => {
    expect(setArchetypeOverride('smok', { name: 'x' })).toBe(false)
    setArchetypeOverride('solo', { name: undefined, hidden: true })
    expect(project().archetypeOverrides).toEqual({ solo: { hidden: true } })
    valid()
  })

  it('keeps tokens rendering when their built-in archetype is hidden', () => {
    addElement(project().scenes[0].id, 'L1', createToken('enemy', { id: 't', archetypeId: 'solo' }))
    setArchetypeOverride('solo', { hidden: true })
    valid()
    expect(resolveArchetype(project(), 'solo').name).toBe('Solo')
  })
})

describe('token field patches', () => {
  it('turns vision on and off in one step', () => {
    addElement(project().scenes[0].id, 'L1', createToken('enemy', { id: 't' }))
    const before = steps()
    updateElements(['t'], (el) => (el.type === 'token' ? { vision: { angleDeg: 90, rangeM: 20 } } : undefined))
    expect(steps()).toBe(before + 1)
    expect(layer().elements[0]).toMatchObject({ vision: { angleDeg: 90, rangeM: 20 } })
    valid()
  })
})


describe('save token as archetype', () => {
  const look = { name: 'Vex', shape: 'hexagon' as const, icon: 'skull', color: '#112233' }
  const defaults = { side: 'player' as const, hpMax: 30, size: 2 }
  const addToken = () =>
    addElement(
      project().scenes[0].id,
      'L1',
      createToken('enemy', { id: 't1', archetypeId: 'mook', hp: { current: 4, max: 30 } }),
    )

  it('creates a custom archetype and reassigns the token in one undo step, schema-valid', () => {
    addToken()
    const before = steps()
    const id = saveTokenAsArchetype('t1', look, defaults)
    expect(id).toBeTruthy()
    expect(steps()).toBe(before + 1)
    expect(project().customArchetypes).toEqual([{ id, ...look, defaults }])
    expect(layer().elements[0]).toMatchObject({ archetypeId: id })
    valid()
    useProjectStore.temporal.getState().undo()
    expect(project().customArchetypes).toEqual([])
    expect(layer().elements[0]).toMatchObject({ archetypeId: 'mook' })
  })

  it('omits empty defaults and refuses a missing token', () => {
    addToken()
    const id = saveTokenAsArchetype('t1', look, {})
    expect(project().customArchetypes[0]).not.toHaveProperty('defaults')
    expect(id).toBeTruthy()
    const before = steps()
    expect(saveTokenAsArchetype('nope', look, {})).toBeNull()
    expect(steps()).toBe(before)
  })

  it('places the saved archetype with all its defaults applied', () => {
    addToken()
    const id = saveTokenAsArchetype('t1', look, defaults)!
    placeToken(id, { x: 8.2, y: 0.3 })
    const placed = layer().elements.find((e) => e.id !== 't1')
    expect(placed).toMatchObject({
      archetypeId: id,
      label: 'Vex',
      side: 'player',
      size: 2,
      hp: { current: 30, max: 30 },
    })
    valid()
    placeToken(id, { x: 12.2, y: 0.3 })
    expect(layer().elements.at(-1)).toMatchObject({ label: 'Vex 2' })
  })
})

describe('update archetype from token', () => {
  it('overwrites a custom archetype defaults in one step and leaves other tokens alone', () => {
    saveCustomArchetype({ ...custom, defaults: { hpMax: 10 } })
    const sceneId = project().scenes[0].id
    addElement(
      sceneId,
      'L1',
      createToken('enemy', { id: 'a', archetypeId: 'smok', hp: { current: 40, max: 40 }, size: 3 }),
    )
    addElement(sceneId, 'L1', createToken('enemy', { id: 'b', archetypeId: 'smok', hp: { current: 5, max: 5 } }))
    const before = steps()
    expect(updateArchetypeFromToken('a', { hpMax: 40, size: 3 })).toBe(true)
    expect(steps()).toBe(before + 1)
    expect(project().customArchetypes[0].defaults).toEqual({ hpMax: 40, size: 3 })
    expect(layer().elements[1]).toMatchObject({ id: 'b', hp: { max: 5 } })
    expect(updateArchetypeFromToken('a', { hpMax: 40, size: 3 })).toBe(false)
    valid()
  })

  it('stores a built-in archetype update as an override that only holds the difference', () => {
    addElement(project().scenes[0].id, 'L1', createToken('enemy', { id: 's', archetypeId: 'sniper' }))
    expect(updateArchetypeFromToken('s', { vision: { angleDeg: 30, rangeM: 40 } })).toBe(false)
    expect(updateArchetypeFromToken('s', { vision: { angleDeg: 30, rangeM: 40 }, hpMax: 18 })).toBe(true)
    expect(project().archetypeOverrides.sniper).toEqual({ defaults: { hpMax: 18 } })
    expect(updateArchetypeFromToken('s', {})).toBe(true)
    expect(project().archetypeOverrides.sniper).toEqual({ defaults: { vision: null } })
    valid()
  })
})

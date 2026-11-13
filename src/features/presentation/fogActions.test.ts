import { beforeEach, describe, expect, it } from 'vitest'
import { createProject, createToken, projectSchema } from '@/model'
import type { Project } from '@/model'
import { useProjectStore } from '@/store/projectStore'
import { deleteElements } from '../map/mapActions'
import {
  addFogRegion,
  clearFogRegions,
  removeFogRegion,
  setFogEnabled,
  setLineOfSight,
  setSightTokenIds,
} from './fogActions'

const steps = () => useProjectStore.temporal.getState().pastStates.length
const project = (): Project => useProjectStore.getState().project!
const fog = () => project().scenes[0].reveal.fog
const valid = () => expect(projectSchema.safeParse(project()).success).toBe(true)

beforeEach(() => {
  const p = createProject('Test')
  p.scenes[0].map.layers[0].elements = [createToken('player', { id: 'a' }), createToken('player', { id: 'b' })]
  useProjectStore.setState({ project: p, status: 'ready' })
  useProjectStore.temporal.getState().clear()
})

const square = [0, 0, 4, 0, 4, 4, 0, 4]

describe('fog region actions', () => {
  it('adds a revealed and a hidden region, one undo step each', () => {
    const before = steps()
    const r = addFogRegion('reveal', square)
    expect(r).toBeTruthy()
    expect(steps()).toBe(before + 1)
    const h = addFogRegion('hide', square)
    expect(steps()).toBe(before + 2)
    expect(fog().reveals).toEqual([{ id: r, points: square }])
    expect(fog().hides).toEqual([{ id: h, points: square }])
    valid()
    useProjectStore.temporal.getState().undo()
    expect(fog().hides).toEqual([])
    expect(fog().reveals).toHaveLength(1)
  })

  it('ignores a degenerate polygon without touching the history', () => {
    const before = steps()
    expect(addFogRegion('reveal', [0, 0, 1, 1])).toBeNull()
    expect(steps()).toBe(before)
  })

  it('removes one region by id and clears all of them in one step', () => {
    const r = addFogRegion('reveal', square) as string
    addFogRegion('hide', square)
    const before = steps()
    expect(removeFogRegion(r)).toBe(true)
    expect(steps()).toBe(before + 1)
    expect(removeFogRegion('nope')).toBe(false)
    expect(steps()).toBe(before + 1)
    expect(clearFogRegions()).toBe(true)
    expect(steps()).toBe(before + 2)
    expect(fog().hides).toEqual([])
    expect(clearFogRegions()).toBe(false)
    expect(steps()).toBe(before + 2)
  })

  it('toggles fog and line of sight, no history entry when unchanged', () => {
    const before = steps()
    expect(setFogEnabled(true)).toBe(true)
    expect(setLineOfSight(false)).toBe(true)
    expect(steps()).toBe(before + 2)
    expect(setFogEnabled(true)).toBe(false)
    expect(setLineOfSight(false)).toBe(false)
    expect(steps()).toBe(before + 2)
    expect(fog()).toMatchObject({ enabled: true, lineOfSight: false })
  })

  it('sets the counted tokens (an empty list means all) in one step', () => {
    const before = steps()
    expect(setSightTokenIds(['a'])).toBe(true)
    expect(steps()).toBe(before + 1)
    expect(fog().sightTokenIds).toEqual(['a'])
    expect(setSightTokenIds(['a'])).toBe(false)
    expect(setSightTokenIds([])).toBe(true)
    expect(fog().sightTokenIds).toBeNull()
    valid()
  })

  it('drops a deleted token from the counted tokens (all when none is left) and stays valid', () => {
    setSightTokenIds(['a', 'b'])
    deleteElements(['a'])
    expect(fog().sightTokenIds).toEqual(['b'])
    valid()
    deleteElements(['b'])
    expect(fog().sightTokenIds).toBeNull()
    valid()
  })
})

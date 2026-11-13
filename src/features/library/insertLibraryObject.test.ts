import { beforeEach, describe, expect, it } from 'vitest'
import { createProject, createToken, projectSchema, walkElements } from '@/model'
import type { Asset, GroupElement, ImageElement, LibraryObject, MapElement, Project, TokenArchetype } from '@/model'
import { useProjectStore } from '@/store/projectStore'
import { useEditorStore } from '../map/editorStore'
import { elementBBox } from '../map/geometry'
import { insertLibraryObject, setGridOptions } from '../map/mapActions'
import { buildLibraryObject } from './objectLogic'

const PNG: Asset = { mime: 'image/png', dataUrl: 'data:image/png;base64,AAAA' }
const GOON: TokenArchetype = { id: 'arch-goon', name: 'Goon', shape: 'circle', icon: '', color: '#aa0000' }

const base = { rotation: 0, locked: false, hiddenFromPlayers: false }
const rect = (id: string, x: number, y: number, w = 4, h = 2): MapElement => ({
  ...base,
  id,
  type: 'rect',
  x,
  y,
  width: w,
  height: h,
  stroke: '#ffffff',
  fill: null,
  strokeWidth: 0.1,
})

const steps = () => useProjectStore.temporal.getState().pastStates.length
const project = (): Project => useProjectStore.getState().project!
const layerOf = (i = 0) => project().scenes[0].map.layers[i]

/** Source project with a 4 x 2 rect, an image and a custom-archetype token, saved as an object. */
function makeObject(): LibraryObject {
  const p = createProject('Źródło')
  p.customArchetypes.push(structuredClone(GOON))
  p.assets.img = structuredClone(PNG)
  const image: ImageElement = { ...base, id: 'img-el', type: 'image', x: 0, y: 2, assetId: 'img', width: 4, height: 2 }
  p.scenes[0].map.layers[0].elements = [
    rect('r', 0, 0),
    image,
    createToken('enemy', { id: 'tok', archetypeId: GOON.id, x: 2, y: 5 }),
  ]
  const o = buildLibraryObject(p, p.scenes[0], ['r', 'img-el', 'tok'], { name: 'Posterunek', tags: [], thumbnail: null })
  if (!o) throw new Error('build failed')
  return o
}

beforeEach(() => {
  useEditorStore.getState().reset()
  const p = createProject('Cel')
  p.scenes[0].map.layers[0].id = 'L1'
  p.scenes[0].map.layers[0].elements = [rect('existing', 50, 50)]
  p.scenes[0].map.grid.snap = false
  useProjectStore.setState({ project: p, status: 'ready' })
  useProjectStore.temporal.getState().clear()
})

describe('insertLibraryObject', () => {
  it('snaps the corner to the grid unless snapping is bypassed', () => {
    const object = makeObject()
    const minX = () => Math.min(...layerOf().elements.slice(1).map((e) => elementBBox(e).minX))
    setGridOptions({ snap: true })
    insertLibraryObject(object, { x: 20.7, y: 10 })
    const snapped = minX()
    expect(snapped / 2).toBeCloseTo(Math.round(snapped / 2), 6)
    useProjectStore.temporal.getState().undo()
    insertLibraryObject(object, { x: 20.7, y: 10 }, true)
    expect(minX()).toBeCloseTo(20.7 - object.size.w / 2, 6)
  })
  it('inserts on top of the layer in ONE undo step with assets and archetypes, schema-valid', () => {
    const object = makeObject()
    const before = steps()
    const ids = insertLibraryObject(object, { x: 20, y: 10 })
    expect(steps()).toBe(before + 1)
    expect(ids).toHaveLength(3)
    expect(layerOf().elements.map((e) => e.id)).toEqual(['existing', ...ids])
    expect(Object.keys(project().assets)).toHaveLength(1)
    expect(project().customArchetypes.map((a) => a.id)).toEqual(['arch-goon'])
    expect(projectSchema.safeParse(project()).success).toBe(true)

    // centred on the point: the box of the inserted elements is `size` wide / high around (20, 10)
    const boxes = layerOf().elements.slice(1).map((e) => elementBBox(e))
    const minX = Math.min(...boxes.map((b) => b.minX))
    const minY = Math.min(...boxes.map((b) => b.minY))
    expect(minX).toBeCloseTo(20 - object.size.w / 2, 6)
    expect(minY).toBeCloseTo(10 - object.size.h / 2, 6)

    useProjectStore.temporal.getState().undo()
    expect(layerOf().elements.map((e) => e.id)).toEqual(['existing'])
    expect(Object.keys(project().assets)).toHaveLength(0)
    expect(project().customArchetypes).toHaveLength(0)
  })

  it('keeps ids unique on a second insertion and adds assets / archetypes only once', () => {
    const object = makeObject()
    insertLibraryObject(object, { x: 0, y: 0 })
    insertLibraryObject(object, { x: 10, y: 0 })
    const all: string[] = []
    walkElements(layerOf().elements, (e) => void all.push(e.id))
    expect(new Set(all).size).toBe(all.length)
    expect(Object.keys(project().assets)).toHaveLength(1)
    expect(project().customArchetypes).toHaveLength(1)
    expect(projectSchema.safeParse(project()).success).toBe(true)
  })

  it('snaps the top-left corner to the grid when snapping is on', () => {
    useProjectStore.getState().updateProject((d) => {
      d.scenes[0].map.grid.snap = true
      d.scenes[0].map.grid.metersPerCell = 2
    })
    useProjectStore.temporal.getState().clear()
    const object = makeObject()
    const ids = insertLibraryObject(object, { x: 21.3, y: 10.4 })
    const first = layerOf().elements.find((e) => e.id === ids[0])!
    expect(first.x % 2).toBeCloseTo(0, 6)
    expect(first.y % 2).toBeCloseTo(0, 6)
  })

  it('goes into the group the editor is inside, converted to its frame', () => {
    const g: GroupElement = { ...base, id: 'G', type: 'group', x: 100, y: 100, name: '', children: [rect('c', 0, 0)] }
    useProjectStore.getState().updateProject((d) => {
      d.scenes[0].map.layers[0].elements.push(g)
    })
    useProjectStore.temporal.getState().clear()
    useEditorStore.getState().setGroupScope(['G'])
    const object = makeObject()
    const ids = insertLibraryObject(object, { x: 110, y: 105 })
    const group = layerOf().elements.find((e) => e.id === 'G') as GroupElement
    expect(group.children.map((c) => c.id)).toEqual(['c', ...ids])
    // world position = group origin + child position
    const first = group.children[1]
    expect(100 + first.x).toBeCloseTo(110 - object.size.w / 2, 6)
    expect(100 + first.y).toBeCloseTo(105 - object.size.h / 2, 6)
    expect(projectSchema.safeParse(project()).success).toBe(true)
  })

  it('does nothing (no undo step) when no layer can take the object', () => {
    useProjectStore.getState().updateProject((d) => {
      d.scenes[0].map.layers[0].locked = true
    })
    useProjectStore.temporal.getState().clear()
    const before = project()
    expect(insertLibraryObject(makeObject(), { x: 0, y: 0 })).toEqual([])
    expect(steps()).toBe(0)
    expect(project()).toBe(before)
  })
})

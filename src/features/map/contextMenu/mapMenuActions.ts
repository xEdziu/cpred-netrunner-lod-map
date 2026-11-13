import { useExportStore } from '@/features/export/exportStore'
import { useProjectStore } from '@/store/projectStore'
import { useEditorStore } from '../editorStore'
import { defaultInk, DEFAULT_TEXT_SIZE_M } from '../drawing'
import {
  alignElements,
  copyElements,
  createCompound,
  deleteElements,
  duplicateElements,
  flattenCompounds,
  groupElements,
  moveToLayer,
  reorderElements,
  setCompoundOp,
  setGridOptions,
  setHidden,
  setLocked,
  setOccluder,
  setStance,
  ungroupElements,
  updateElements,
} from '../mapActions'
import {
  addTokensToEncounter,
  removeTokensFromEncounter,
  rollForTokens,
} from '../../encounter/encounterActions'
import { placeToken } from '../drawingCommands'
import { visionFor } from '../tokens'
import { getActiveScene, pasteClipboard, selectAllOnActiveLayer } from '../mapCommands'
import { openAddToLibrary } from '../../library/objectCommands'
import { editableIds, findElement } from '../selection'
import { sceneSight, tokenSees } from '../sight/scene'
import { LOS_RESULT_LABELS } from '@/model'
import { toast } from 'sonner'
import { linkDevices } from '../../links/linkActions'
import { showNodeInNet } from '../../links/linkNav'
import type { MapMenuActions } from './mapMenu'

/** Ids of `ids` the GM may edit right now (visible/unlocked layer, unlocked element). */
function editable(ids: string[]): string[] {
  const scene = getActiveScene()
  return scene ? editableIds(scene.map, ids) : []
}

/** Menu actions over the project / editor stores; `fitView` belongs to the canvas, so it is passed in. */
export function createMapMenuActions(fitView: () => void): MapMenuActions {
  return {
    paste: (at) => {
      pasteClipboard(at)
    },
    addText: (at) => {
      const scene = getActiveScene()
      if (!scene) return
      useEditorStore.getState().setTextEdit({
        elementId: null,
        at,
        text: '',
        fontSize: DEFAULT_TEXT_SIZE_M,
        color: defaultInk(scene.map.background),
        rotation: 0,
      })
    },
    addToken: (at, archetypeId) => {
      placeToken(archetypeId, at)
    },
    setArchetype: (ids, archetypeId) => {
      const ok = editable(ids)
      if (ok.length > 0) updateElements(ok, (el) => (el.type === 'token' ? { archetypeId } : undefined))
    },
    saveAsArchetype: (id) => {
      useEditorStore.getState().setSaveArchetypeTokenId(id)
    },
    updateArchetype: (id) => {
      useEditorStore.getState().setUpdateArchetypeTokenId(id)
    },
    setSide: (ids, side) => {
      const ok = editable(ids)
      if (ok.length > 0) updateElements(ok, (el) => (el.type === 'token' ? { side } : undefined))
    },
    setVision: (ids, on) => {
      const ok = editable(ids)
      if (ok.length === 0) return
      const source = useProjectStore.getState().project
      if (!source) return
      updateElements(ok, (el) => (el.type === 'token' ? { vision: on ? (el.vision ?? visionFor(source, el.archetypeId)) : null } : undefined))
    },
    setOccluder: (ids, occluder) => {
      const ok = editable(ids)
      if (ok.length > 0) setOccluder(ok, occluder)
    },
    setStance: (ids, stance) => {
      const ok = editable(ids)
      if (ok.length > 0) setStance(ok, stance)
    },
    checkLineOfSight: (ids) => {
      const scene = getActiveScene()
      if (!scene || ids.length !== 2) return
      useEditorStore.getState().setSelectedIds(ids)
      const sight = sceneSight(scene.map)
      const a = sight.tokens.find((t) => t.id === ids[0])
      const b = sight.tokens.find((t) => t.id === ids[1])
      if (!a || !b) return
      const name = (label: string) => label.trim() || 'Token'
      const ab = tokenSees(a, b, sight.segments).result
      const ba = tokenSees(b, a, sight.segments).result
      toast(`Linia wzroku`, {
        description: `${name(a.label)} → ${name(b.label)}: ${LOS_RESULT_LABELS[ab]}. ${name(b.label)} → ${name(a.label)}: ${LOS_RESULT_LABELS[ba]}.`,
      })
    },
    setPlayerView: (on) => {
      useEditorStore.getState().setPlayerView(on)
    },
    addToEncounter: (ids) => {
      addTokensToEncounter(ids)
    },
    removeFromEncounter: (ids) => {
      removeTokensFromEncounter(ids)
    },
    rollInitiative: (ids) => {
      rollForTokens(ids)
    },
    openDamage: (id) => {
      useEditorStore.getState().setDamageTargetId(id)
    },
    setGridVisible: (visible) => {
      setGridOptions({ visible })
    },
    setSnap: (snap) => {
      setGridOptions({ snap })
    },
    selectAll: () => {
      selectAllOnActiveLayer()
    },
    fitView,
    exportImage: () => {
      const editor = useEditorStore.getState()
      useExportStore.getState().openDialog({ view: 'map', range: editor.selectedIds.length > 0 ? 'selection' : 'viewport' })
    },
    openProperties: () => {
      const editor = useEditorStore.getState()
      editor.setPanelTab('properties')
      editor.setPanelOpen(true)
    },
    editText: (id) => {
      const scene = getActiveScene()
      const found = scene ? findElement(scene.map, id) : undefined
      if (!found || found.el.type !== 'text') return
      const { el } = found
      const editor = useEditorStore.getState()
      editor.setSelectedIds([id])
      // world position / rotation: the text may sit inside a group
      editor.setGroupScope(found.path)
      editor.setSelectedIds([id])
      editor.setTextEdit({
        elementId: id,
        at: { x: found.abs.x, y: found.abs.y },
        text: el.text,
        fontSize: el.fontSize,
        color: el.color,
        rotation: found.abs.rotation,
      })
    },
    duplicate: (ids) => {
      const scene = getActiveScene()
      const ok = editable(ids)
      if (!scene || ok.length === 0) return
      const cell = scene.map.grid.metersPerCell
      const created = duplicateElements(ok, { x: cell, y: cell })
      if (created.length > 0) useEditorStore.getState().setSelectedIds(created)
    },
    copy: (ids) => {
      const ok = editable(ids)
      if (ok.length > 0) copyElements(ok)
    },
    reorder: (ids, mode) => {
      const ok = editable(ids)
      if (ok.length > 0) reorderElements(ok, mode)
    },
    setLocked: (ids, locked) => {
      setLocked(ids, locked)
    },
    setHidden: (ids, hidden) => {
      setHidden(ids, hidden)
    },
    moveToLayer: (ids, layerId) => {
      const ok = editable(ids)
      if (ok.length > 0) moveToLayer(ok, layerId)
    },
    align: (ids, mode) => {
      alignElements(editable(ids), mode)
    },
    remove: (ids) => {
      const ok = editable(ids)
      if (ok.length === 0) return
      deleteElements(ok)
      useEditorStore.getState().clearSelection()
    },
    addToLibrary: (ids) => {
      openAddToLibrary(ids)
    },
    group: (ids) => {
      const id = groupElements(editable(ids))
      if (id) useEditorStore.getState().setSelectedIds([id])
    },
    combine: (ids, op) => {
      const id = createCompound(editable(ids), op)
      if (id) useEditorStore.getState().setSelectedIds([id])
    },
    setCompoundOp: (ids, op) => {
      setCompoundOp(editable(ids), op)
    },
    flatten: (ids) => {
      const created = flattenCompounds(editable(ids))
      if (created.length > 0) useEditorStore.getState().setSelectedIds(created)
    },
    ungroup: (ids) => {
      const freed = ungroupElements(editable(ids))
      if (freed.length > 0) useEditorStore.getState().setSelectedIds(freed)
    },
    linkDevices: (ids, ref) => {
      linkDevices(ids, ref)
    },
    showNode: (ref) => {
      showNodeInNet(ref.floorId, ref.contentId)
    },
    enterGroup: (id) => {
      const scene = getActiveScene()
      const found = scene ? findElement(scene.map, id) : undefined
      if (!found || (found.el.type !== 'group' && found.el.type !== 'compound')) return
      const editor = useEditorStore.getState()
      editor.setGroupScope([...found.path, id])
    },
    renameGroup: (id) => {
      const editor = useEditorStore.getState()
      editor.setSelectedIds([id])
      editor.setRenamingGroupId(id)
      editor.setPanelTab('layers')
      editor.setPanelOpen(true)
    },
  }
}

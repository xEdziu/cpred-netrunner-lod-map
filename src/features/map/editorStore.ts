import { create } from 'zustand'
import type { AreaKind, DeviceKind, MapElement } from '@/model'
import type { AreaMode } from './areas'
import type { Point, Size, View } from './geometry'
import type { ElementPatch } from './interaction'

export type Tool =
  | 'select'
  | 'hand'
  | 'rect'
  | 'ellipse'
  | 'line'
  | 'pen'
  | 'text'
  | 'image'
  | 'token'
  | 'area'
  | 'wall'
  | 'device'
  | 'accessPoint'
  | 'reveal'
  | 'hide'

/** Tools that create content by drawing on the canvas. */
export const DRAWING_TOOLS: readonly Tool[] = ['rect', 'ellipse', 'line', 'pen', 'text', 'token', 'area', 'wall', 'device', 'accessPoint', 'reveal', 'hide']

/** The fog tools: they draw areas the players see / do not see (not map elements). */
export const FOG_TOOLS: readonly Tool[] = ['reveal', 'hide']
export type PanelTab = 'properties' | 'layers' | 'combat' | 'library'

/** One-shot request to centre the map on a world point (e.g. clicking a tracker row). */
export interface FocusRequest {
  x: number
  y: number
  /** Date.now() of the request; the canvas ignores stale ones. */
  at: number
}

/** Internal copy buffer (not the system clipboard). */
export interface Clipboard {
  elements: MapElement[]
  /** How many times it was pasted already; each paste shifts by one more grid cell. */
  pasteCount: number
}

/** Shape being drawn (world metres); rendered in the selection layer, never saved. */
export type Draft =
  | { kind: 'box'; shape: 'rect' | 'ellipse'; x: number; y: number; width: number; height: number }
  | { kind: 'polygon'; points: Point[]; cursor: Point | null; closeHint: boolean }
  | { kind: 'circle'; x: number; y: number; radius: number }
  | { kind: 'pen'; points: number[] }

/** Open in-canvas text editor: a new text at `at`, or the existing element `elementId`. */
export interface TextEdit {
  elementId: string | null
  at: Point
  text: string
  fontSize: number
  color: string
  rotation: number
}

/** Ephemeral editor UI state: never persisted, never part of undo history. */
export interface EditorState {
  tool: Tool
  selectedIds: string[]
  /**
   * Groups the editor is "inside" (outermost first). Selection, move, transform, drawing and paste
   * then act on the children of the last group; everything else is dimmed. Empty = layer level.
   */
  groupScope: string[]
  /** Group whose name is being edited inline in the layers panel. */
  renamingGroupId: string | null
  activeLayerId: string | null
  /** Last view per scene id. */
  views: Record<string, View>
  clipboard: Clipboard | null
  /** Side panel as a sheet (below lg). */
  panelOpen: boolean
  panelTab: PanelTab
  draft: Draft | null
  textEdit: TextEdit | null
  /** Pixel size of the canvas (for placing things in the middle of the viewport). */
  canvasSize: Size | null
  /** Archetype placed by the token tool. */
  tokenArchetypeId: string
  /** Shape and kind of the next area drawn by the area tool. */
  areaMode: AreaMode
  areaKind: AreaKind
  archetypeDialogOpen: boolean
  /** Token the „Zapisz jako archetyp…” dialog is about (null = closed). */
  saveArchetypeTokenId: string | null
  /** Token the „Zaktualizuj archetyp” confirmation is about (null = closed). */
  updateArchetypeTokenId: string | null
  /** Elements the „Dodaj do biblioteki” dialog is about (null = closed). */
  librarySaveIds: string[] | null
  focusRequest: FocusRequest | null
  /** Token (or entry) id whose damage / healing dialog is open. */
  damageTargetId: string | null
  /** Kind of the next device placed by the device tool. */
  deviceKind: DeviceKind
  /** Range (metres) of the next access point placed by the access point tool. */
  accessPointRangeM: 6 | 8
  /**
   * Control node (content id) whose devices are highlighted on the map while the others are dimmed.
   * Cleared by every selection change (Esc, a click on empty ground).
   */
  focusedNodeId: string | null
  /** Height (metres, null = to the ceiling) of the next wall drawn by the wall tool. */
  wallHeightM: number | null
  /** „Widok graczy”: the GM preview of what the player tokens see. */
  playerView: boolean
  /**
   * Element patches of the drag / transform in progress (positions before they are written to the
   * project), so line of sight follows the gesture live. Null when no gesture is running.
   */
  livePatches: Record<string, ElementPatch> | null

  setTool: (tool: Tool) => void
  setSelectedIds: (ids: string[]) => void
  /** Adds the id when absent, removes it when present. */
  toggleSelected: (id: string) => void
  clearSelection: () => void
  /** Drops selected ids that are not in `valid`; keeps the same array when nothing changed. */
  pruneSelection: (valid: ReadonlySet<string>) => void
  /** Replaces the scope and clears the selection (a no-op when the scope does not change). */
  setGroupScope: (scope: readonly string[]) => void
  /** Enters a group (below the current scope) and clears the selection. */
  enterGroup: (id: string) => void
  /** Leaves the innermost group; the group just left becomes the selection. */
  exitGroup: () => void
  setRenamingGroupId: (id: string | null) => void
  setActiveLayerId: (id: string | null) => void
  /** Stored view for a scene, or undefined when never set (caller fits to content). */
  getView: (sceneId: string) => View | undefined
  setView: (sceneId: string, view: View) => void
  setClipboard: (clipboard: Clipboard | null) => void
  bumpPasteCount: () => void
  setPanelOpen: (open: boolean) => void
  setPanelTab: (tab: PanelTab) => void
  setDraft: (draft: Draft | null) => void
  setTextEdit: (edit: TextEdit | null) => void
  setCanvasSize: (size: Size | null) => void
  setTokenArchetypeId: (id: string) => void
  setAreaMode: (mode: AreaMode) => void
  setAreaKind: (kind: AreaKind) => void
  setArchetypeDialogOpen: (open: boolean) => void
  setSaveArchetypeTokenId: (id: string | null) => void
  setUpdateArchetypeTokenId: (id: string | null) => void
  setLibrarySaveIds: (ids: string[] | null) => void
  requestFocus: (point: { x: number; y: number }) => void
  clearFocusRequest: () => void
  setDamageTargetId: (id: string | null) => void
  setWallHeightM: (heightM: number | null) => void
  setDeviceKind: (kind: DeviceKind) => void
  setAccessPointRangeM: (rangeM: 6 | 8) => void
  /** Highlights the devices of the node (null = off). */
  setFocusedNodeId: (contentId: string | null) => void
  setPlayerView: (on: boolean) => void
  setLivePatches: (patches: Record<string, ElementPatch> | null) => void
  reset: () => void
}

const initial = {
  tool: 'select' as Tool,
  selectedIds: [] as string[],
  groupScope: [] as string[],
  renamingGroupId: null as string | null,
  activeLayerId: null as string | null,
  views: {} as Record<string, View>,
  clipboard: null as Clipboard | null,
  panelOpen: false,
  panelTab: 'properties' as PanelTab,
  draft: null as Draft | null,
  textEdit: null as TextEdit | null,
  canvasSize: null as Size | null,
  tokenArchetypeId: 'mook',
  areaMode: 'rect' as AreaMode,
  areaKind: 'zone' as AreaKind,
  archetypeDialogOpen: false,
  saveArchetypeTokenId: null,
  updateArchetypeTokenId: null,
  librarySaveIds: null as string[] | null,
  focusRequest: null as FocusRequest | null,
  damageTargetId: null as string | null,
  wallHeightM: null as number | null,
  deviceKind: 'camera' as DeviceKind,
  accessPointRangeM: 6 as 6 | 8,
  focusedNodeId: null as string | null,
  playerView: false,
  livePatches: null as Record<string, ElementPatch> | null,
}

export const useEditorStore = create<EditorState>()((set, get) => ({
  ...initial,
  setTool: (tool) => set({ tool }),
  setSelectedIds: (selectedIds) => set({ selectedIds, focusedNodeId: null }),
  toggleSelected: (id) =>
    set((s) => ({
      selectedIds: s.selectedIds.includes(id) ? s.selectedIds.filter((x) => x !== id) : [...s.selectedIds, id],
      focusedNodeId: null,
    })),
  clearSelection: () => {
    if (get().selectedIds.length > 0 || get().focusedNodeId !== null) set({ selectedIds: [], focusedNodeId: null })
  },
  pruneSelection: (valid) => {
    const current = get().selectedIds
    const next = current.filter((id) => valid.has(id))
    if (next.length !== current.length) set({ selectedIds: next })
  },
  setGroupScope: (scope) => {
    const current = get().groupScope
    if (current.length === scope.length && current.every((id, i) => id === scope[i])) return
    set({ groupScope: [...scope], selectedIds: [] })
  },
  enterGroup: (id) => set((s) => ({ groupScope: [...s.groupScope, id], selectedIds: [] })),
  exitGroup: () =>
    set((s) => {
      if (s.groupScope.length === 0) return s
      const left = s.groupScope[s.groupScope.length - 1]
      return { groupScope: s.groupScope.slice(0, -1), selectedIds: [left] }
    }),
  setRenamingGroupId: (renamingGroupId) => set({ renamingGroupId }),
  setActiveLayerId: (activeLayerId) => set({ activeLayerId }),
  getView: (sceneId) => get().views[sceneId],
  setView: (sceneId, view) => set((s) => ({ views: { ...s.views, [sceneId]: view } })),
  setClipboard: (clipboard) => set({ clipboard }),
  bumpPasteCount: () =>
    set((s) => (s.clipboard ? { clipboard: { ...s.clipboard, pasteCount: s.clipboard.pasteCount + 1 } } : s)),
  setPanelOpen: (panelOpen) => set({ panelOpen }),
  setPanelTab: (panelTab) => set({ panelTab }),
  setDraft: (draft) => set({ draft }),
  setTextEdit: (textEdit) => set({ textEdit }),
  setCanvasSize: (canvasSize) => set({ canvasSize }),
  setTokenArchetypeId: (tokenArchetypeId) => set({ tokenArchetypeId }),
  setAreaMode: (areaMode) => set({ areaMode }),
  setAreaKind: (areaKind) => set({ areaKind }),
  setArchetypeDialogOpen: (archetypeDialogOpen) => set({ archetypeDialogOpen }),
  setSaveArchetypeTokenId: (saveArchetypeTokenId) => set({ saveArchetypeTokenId }),
  setUpdateArchetypeTokenId: (updateArchetypeTokenId) => set({ updateArchetypeTokenId }),
  setLibrarySaveIds: (librarySaveIds) => set({ librarySaveIds }),
  requestFocus: (point) => set({ focusRequest: { ...point, at: Date.now() } }),
  clearFocusRequest: () => set({ focusRequest: null }),
  setDamageTargetId: (damageTargetId) => set({ damageTargetId }),
  setWallHeightM: (wallHeightM) => set({ wallHeightM }),
  setDeviceKind: (deviceKind) => set({ deviceKind }),
  setAccessPointRangeM: (accessPointRangeM) => set({ accessPointRangeM }),
  setFocusedNodeId: (focusedNodeId) => set({ focusedNodeId }),
  setPlayerView: (playerView) => set({ playerView }),
  setLivePatches: (livePatches) => set({ livePatches }),
  reset: () => set({ ...initial, views: {} }),
}))

import { useMemo } from 'react'
import { flattenElements } from '@/model'
import type { Project } from '@/model'
import { useProjectStore } from '@/store/projectStore'
import { useEditorStore } from '../map/editorStore'
import { applyLivePatches } from '../map/sight'
import { usePresentationStore } from './presentationStore'
import { buildPlayerState, type PlayerState } from './playerState'

/** The project with the drag in progress applied to the scene (so the preview follows the gesture). */
export function withLivePatches(
  project: Project,
  sceneId: string,
  patches: Parameters<typeof applyLivePatches>[1],
): Project {
  if (!patches) return project
  let changed = false
  const scenes = project.scenes.map((scene) => {
    if (scene.id !== sceneId) return scene
    const map = applyLivePatches(scene.map, patches)
    if (map === scene.map) return scene
    changed = true
    return { ...scene, map }
  })
  return changed ? { ...project, scenes } : project
}

/**
 * Exactly what the GM preview shows: the output of buildPlayerState for the active scene (same
 * function the publisher uses), for every player or for one player token. Null while the preview
 * is off. `viewerTokenId` falls back to "everyone" when the token no longer exists.
 */
export function usePlayerPreview(enabled = true): PlayerState | null {
  const project = useProjectStore((s) => s.project)
  const on = useEditorStore((s) => s.playerView)
  const patches = useEditorStore((s) => s.livePatches)
  const target = usePresentationStore((s) => s.previewTarget)
  return useMemo(() => {
    if (!enabled || !on || !project) return null
    const live = withLivePatches(project, project.activeSceneId, patches)
    const scene = live.scenes.find((x) => x.id === live.activeSceneId)
    const exists = target !== 'all' && scene && flattenElements(scene.map).some((f) => f.el.id === target && f.el.type === 'token')
    return buildPlayerState(live, project.activeSceneId, { viewerTokenId: exists ? target : null })
  }, [enabled, on, project, patches, target])
}

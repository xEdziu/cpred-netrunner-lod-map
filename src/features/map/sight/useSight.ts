import { useMemo } from 'react'
import type { TacticalMap } from '@/model'
import { useEditorStore } from '../editorStore'
import { applyLivePatches, sceneSight, type SceneSight } from './scene'

/** The map with the drag / transform in progress applied, so sight follows the gesture live. */
export function useLiveMap(map: TacticalMap): TacticalMap {
  const patches = useEditorStore((s) => s.livePatches)
  return useMemo(() => applyLivePatches(map, patches), [map, patches])
}

/** Walls and tokens of the live map. */
export function useSceneSight(map: TacticalMap): SceneSight {
  const live = useLiveMap(map)
  return useMemo(() => sceneSight(live), [live])
}

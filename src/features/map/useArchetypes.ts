import { useMemo } from 'react'
import { listArchetypes, type ArchetypeSource, type ResolvedArchetype } from '@/model'
import { useProjectStore } from '@/store/projectStore'

const EMPTY_OVERRIDES: ArchetypeSource['archetypeOverrides'] = {}
const EMPTY_CUSTOM: ArchetypeSource['customArchetypes'] = []

/** Custom archetypes + built-in overrides of the open project (stable identity until they change). */
export function useArchetypeSource(): ArchetypeSource {
  const customArchetypes = useProjectStore((s) => s.project?.customArchetypes) ?? EMPTY_CUSTOM
  const archetypeOverrides = useProjectStore((s) => s.project?.archetypeOverrides) ?? EMPTY_OVERRIDES
  return useMemo(() => ({ customArchetypes, archetypeOverrides }), [customArchetypes, archetypeOverrides])
}

/** Archetypes offered in pickers (hidden built-ins left out unless `keep` is one of them). */
export function usePickableArchetypes(keep?: string): ResolvedArchetype[] {
  const source = useArchetypeSource()
  return useMemo(
    () => listArchetypes(source, true).filter((a) => !a.hidden || a.id === keep),
    [source, keep],
  )
}

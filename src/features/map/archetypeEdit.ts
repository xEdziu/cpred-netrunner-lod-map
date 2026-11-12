import type { ArchetypeOverride, TokenArchetype } from '@/model'

/** Editable look of an archetype (the form state of the manage dialog). */
export interface ArchetypeDraft {
  name: string
  shape: TokenArchetype['shape']
  icon: string
  color: string
}

export const MAX_ARCHETYPE_NAME = 40

export function isValidArchetypeDraft(d: ArchetypeDraft): boolean {
  const name = d.name.trim()
  return name.length >= 1 && name.length <= MAX_ARCHETYPE_NAME && /^#[0-9a-fA-F]{6}$/.test(d.color)
}

/**
 * Override of a built-in archetype that makes it look like `draft`: only the fields that differ
 * from the built-in default are stored (so „Przywróć domyślne” and a no-op edit leave no trace).
 * `hidden` is kept as given.
 */
export function overrideFromDraft(
  defaults: TokenArchetype,
  draft: ArchetypeDraft,
  hidden: boolean,
): ArchetypeOverride {
  const out: ArchetypeOverride = {}
  const name = draft.name.trim()
  if (name !== defaults.name) out.name = name
  if (draft.shape !== defaults.shape) out.shape = draft.shape
  if (draft.icon !== defaults.icon) out.icon = draft.icon
  if (draft.color.toLowerCase() !== defaults.color.toLowerCase()) out.color = draft.color.toLowerCase()
  if (hidden) out.hidden = true
  return out
}

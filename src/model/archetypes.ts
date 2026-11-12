import type { TokenArchetype } from './schema/cards'

/** Built-in token archetypes (code constants, never stored in the project). */
export const BUILT_IN_ARCHETYPES: readonly TokenArchetype[] = [
  { id: 'mook', name: 'Cieć', shape: 'circle', icon: 'user', color: '#8a94a6' },
  { id: 'armored', name: 'Opancerzony', shape: 'circle', icon: 'shield', color: '#b45a5a' },
  { id: 'sniper', name: 'Snajper', shape: 'circle', icon: 'crosshair', color: '#c98a3a' },
  { id: 'netrunner', name: 'Netrunner', shape: 'diamond', icon: 'laptop', color: '#3ac9c9' },
  { id: 'solo', name: 'Solo', shape: 'hexagon', icon: 'swords', color: '#d94a4a' },
  { id: 'medtech', name: 'Medtech', shape: 'circle', icon: 'heart-pulse', color: '#4ac97a' },
  { id: 'drone', name: 'Dron', shape: 'square', icon: 'bot', color: '#9a7ad9' },
  { id: 'player', name: 'Gracz', shape: 'circle', icon: 'user-round', color: '#4a8ad9' },
]

export const BUILT_IN_ARCHETYPE_IDS: readonly string[] = BUILT_IN_ARCHETYPES.map((a) => a.id)

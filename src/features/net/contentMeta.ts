import { Cpu, FileText, Ghost, KeyRound, Skull, StickyNote } from 'lucide-react'
import type { MenuIcon } from '@/components/context-menu'
import type { Card, FloorContent, FloorContentType } from '@/model'
import { FLOOR_CONTENT_LABELS } from '@/model'

/** Distinct lucide glyph per kind of floor content. */
export const CONTENT_ICONS: Record<FloorContentType, MenuIcon> = {
  password: KeyRound,
  file: FileText,
  controlNode: Cpu,
  blackIce: Skull,
  demon: Ghost,
  note: StickyNote,
}

/** Types the „+ Dodaj” buttons create directly (Black ICE / Demon come from the card library). */
export const PLAIN_CONTENT_TYPES = ['password', 'file', 'controlNode', 'note'] as const

export const isThreat = (type: FloorContentType): boolean => type === 'blackIce' || type === 'demon'

/** One-line description of a content item: card name, „Hasło · PT 8”, file name, … */
export function contentSummary(content: FloorContent, cards: readonly Card[]): string {
  switch (content.type) {
    case 'password':
      return `${FLOOR_CONTENT_LABELS.password} · PT ${content.dv}`
    case 'file':
      return `${content.name.trim() || FLOOR_CONTENT_LABELS.file} · PT ${content.dv}`
    case 'controlNode':
      return `${content.name.trim() || FLOOR_CONTENT_LABELS.controlNode} · PT ${content.dv}`
    case 'blackIce':
    case 'demon':
      return cards.find((c) => c.id === content.cardId)?.name ?? FLOOR_CONTENT_LABELS[content.type]
    case 'note':
      return content.text.trim().split('\n')[0] || FLOOR_CONTENT_LABELS.note
  }
}

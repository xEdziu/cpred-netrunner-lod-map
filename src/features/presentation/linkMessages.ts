import type { RelayErrorCode } from '@/shared/relayProtocol'
import type { RelayStatus } from './relayTransport'

export const RELAY_ERROR_MESSAGES: Record<RelayErrorCode, string> = {
  'room-not-found': 'Nie ma takiej sesji. Poproś MG o nowy link.',
  'bad-key': 'Sesja odrzuciła połączenie (zły klucz).',
  'room-full': 'Sesja jest pełna.',
  'server-full': 'Serwer jest przeciążony. Spróbuj za chwilę.',
  'too-large': 'Wiadomość była zbyt duża.',
  'bad-message': 'Błąd komunikacji z serwerem.',
}

export interface LinkState {
  status: RelayStatus
  error: RelayErrorCode | null
  /** The link was open at least once (so a closed one is an interruption, not a first attempt). */
  wasOpen: boolean
  gmLeft: boolean
}

/** What the player is told about the connection (null = all is well). */
export function linkNotice(link: LinkState): string | null {
  if (link.status === 'unavailable') return 'Ta przeglądarka nie obsługuje połączenia sieciowego.'
  if (link.status !== 'open') {
    if (link.error) return RELAY_ERROR_MESSAGES[link.error]
    return link.wasOpen ? 'Połączenie przerwane – ponawiam…' : 'Łączenie z sesją…'
  }
  return link.gmLeft ? 'MG się rozłączył – czekam…' : null
}

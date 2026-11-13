/** Generates a unique id. Kept in its own module so tests can mock it. */
export function newId(): string {
  // randomUUID exists only in secure contexts (https, localhost); a phone opening the app by its
  // LAN address over plain http has only getRandomValues, which is available everywhere
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  return uuidFromRandomBytes(crypto.getRandomValues(new Uint8Array(16)))
}

/** RFC 4122 version 4 UUID from 16 random bytes. */
export function uuidFromRandomBytes(bytes: Uint8Array): string {
  const b = Uint8Array.from(bytes)
  b[6] = (b[6] & 0x0f) | 0x40
  b[8] = (b[8] & 0x3f) | 0x80
  const hex = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

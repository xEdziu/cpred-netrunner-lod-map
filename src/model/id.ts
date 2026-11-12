/** Generates a unique id. Kept in its own module so tests can mock it. */
export function newId(): string {
  return crypto.randomUUID()
}

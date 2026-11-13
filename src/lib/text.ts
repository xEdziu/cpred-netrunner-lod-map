/** Lower-cases and strips diacritics so "zmija" finds "Żmija" ("ł" has no decomposition). */
export function fold(text: string): string {
  return text.toLowerCase().replaceAll('ł', 'l').normalize('NFD').replace(/\p{M}+/gu, '')
}

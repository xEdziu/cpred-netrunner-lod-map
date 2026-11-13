/** Is this pathname the player view (`/player`, with or without a trailing slash)? */
export function isPlayerPath(pathname: string): boolean {
  return /^\/player\/?$/.test(pathname)
}

/** URL of the player window next to the current app (works under any origin: LAN included). */
export function playerUrl(origin: string = window.location.origin): string {
  return `${origin}/player`
}

export type LinkMode = 'lan' | 'tunnel'

const BASE_KEY = 'cpred-netmap:lan-base'

/** `scheme://host[:port]` of a typed address, or null when it is not an http(s) URL. */
export function normalizeBase(text: string): string | null {
  const trimmed = text.trim()
  if (!trimmed) return null
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`)
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.origin : null
  } catch {
    return null
  }
}

const isLoopbackHost = (hostname: string) => /^(localhost|127\.\d+\.\d+\.\d+|\[?::1\]?)$/i.test(hostname)

/**
 * Base URL for players on the local network: the user's override, else the page's own origin when
 * the GM opened it by a LAN address, else the first address the server reported, else the origin.
 */
export function lanBase(opts: { origin: string; lanUrls: readonly string[]; override?: string }): string {
  const override = opts.override ? normalizeBase(opts.override) : null
  if (override) return override
  try {
    const url = new URL(opts.origin)
    if (url.protocol === 'http:' && !isLoopbackHost(url.hostname)) return url.origin
  } catch {
    // fall through
  }
  return opts.lanUrls[0] ?? opts.origin
}

/** Link for players: `<base>/player#room=<code>` (the code stays in the fragment, never sent to a server). */
export function buildPlayerLink(base: string, room: string): string {
  return `${base.replace(/\/+$/, '')}/player#room=${room}`
}

/** The room code in a URL fragment (`#room=...`), or null. */
export function roomFromHash(hash: string): string | null {
  const room = new URLSearchParams(hash.replace(/^#/, '')).get('room')
  return room && /^[A-Za-z0-9_-]{22,64}$/.test(room) ? room : null
}

export function loadLanOverride(): string {
  try {
    return window.localStorage.getItem(BASE_KEY) ?? ''
  } catch {
    return ''
  }
}

export function saveLanOverride(value: string): void {
  try {
    if (value.trim()) window.localStorage.setItem(BASE_KEY, value.trim())
    else window.localStorage.removeItem(BASE_KEY)
  } catch {
    // not remembered
  }
}

/**
 * Copies `text`. Plain http on a LAN address is not a secure context (no clipboard API), so it
 * falls back to execCommand on the given input and, failing that, leaves the text selected.
 */
export async function copyText(text: string, input?: HTMLInputElement | null): Promise<boolean> {
  try {
    if (window.isSecureContext && navigator.clipboard) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // fall through to the selection fallback
  }
  if (!input) return false
  input.focus()
  input.select()
  try {
    return document.execCommand('copy')
  } catch {
    return false
  }
}

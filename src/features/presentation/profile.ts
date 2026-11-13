import { PLAYER_COLORS, cleanName } from './messages'

export interface PlayerProfile {
  name: string
  color: string
}

const STORAGE_KEY = 'cpred-netmap-player'

/** The remembered name + colour (null when absent / unreadable). localStorage may be blocked. */
export function loadProfile(): PlayerProfile | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const data = JSON.parse(raw) as Partial<PlayerProfile>
    const name = typeof data.name === 'string' ? cleanName(data.name) : ''
    if (!name || typeof data.color !== 'string' || !PLAYER_COLORS.includes(data.color)) return null
    return { name, color: data.color }
  } catch {
    return null
  }
}

export function saveProfile(profile: PlayerProfile): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(profile))
  } catch {
    // private mode: the profile is simply not remembered
  }
}


export interface NumberRules {
  /** Inclusive lower bound. */
  min?: number
  max?: number
  /** Digits after the decimal point kept (default 1). */
  decimals?: number
}

export function formatNumber(value: number, decimals = 1): string {
  return value.toFixed(decimals)
}

/**
 * Parses what the user typed (comma or dot decimal separator). Returns null for anything that is
 * not a finite number or violates the bounds (checked after rounding to `decimals`).
 */
export function parseNumberInput(text: string, rules: NumberRules = {}): number | null {
  const { min, max, decimals = 1 } = rules
  const cleaned = text.trim().replace(',', '.')
  if (cleaned === '' || !/^[+-]?(\d+\.?\d*|\.\d+)$/.test(cleaned)) return null
  const f = 10 ** decimals
  const value = Math.round(Number(cleaned) * f) / f
  if (!Number.isFinite(value)) return null
  if (min !== undefined && value < min) return null
  if (max !== undefined && value > max) return null
  return Object.is(value, -0) ? 0 : value
}

const HEX3 = /^#?([0-9a-fA-F])([0-9a-fA-F])([0-9a-fA-F])$/
const HEX6 = /^#?([0-9a-fA-F]{6})$/

/** `abc`, `#abc`, `AABBCC`, `#aabbcc` to `#aabbcc`; null when invalid. */
export function normalizeHex(text: string): string | null {
  const t = text.trim()
  const m3 = HEX3.exec(t)
  if (m3) return `#${m3[1]}${m3[1]}${m3[2]}${m3[2]}${m3[3]}${m3[3]}`.toLowerCase()
  const m6 = HEX6.exec(t)
  return m6 ? `#${m6[1]}`.toLowerCase() : null
}

/** Polish plural: 1 element, 2-4 elementy, 5+ elementow (with the 12-14 exception). */
export function pluralPl(n: number, one: string, few: string, many: string): string {
  const mod10 = n % 10
  const mod100 = n % 100
  if (n === 1) return one
  if (mod10 >= 2 && mod10 <= 4 && !(mod100 >= 12 && mod100 <= 14)) return few
  return many
}

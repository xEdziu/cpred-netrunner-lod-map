/** Seeded, deterministic dice for the NET architecture generator. */

export type Rng = () => number

/** FNV-1a style string hash with a final avalanche; any string gives a 32-bit seed. */
export function hashSeed(seed: string): number {
  let h = 2166136261
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  h ^= h >>> 16
  h = Math.imul(h, 2246822507)
  h ^= h >>> 13
  h = Math.imul(h, 3266489909)
  h ^= h >>> 16
  return h >>> 0
}

/** mulberry32: uniform floats in [0, 1). */
export function mulberry32(state: number): Rng {
  let a = state >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export interface Dice {
  /** One uniform float in [0, 1). */
  next: Rng
  /** 1kN. */
  d: (sides: number) => number
  /** nkN. */
  roll: (count: number, sides: number) => number
  /** Uniform integer in [0, n). */
  int: (n: number) => number
}

export function createDice(seed: string): Dice {
  const next = mulberry32(hashSeed(seed))
  const d = (sides: number): number => 1 + Math.floor(next() * sides)
  return {
    next,
    d,
    roll(count, sides) {
      let sum = 0
      for (let i = 0; i < count; i++) sum += d(sides)
      return sum
    },
    int: (n) => Math.floor(next() * n),
  }
}

/** Short random seed (8 characters, base 36) for the UI. */
export function randomSeed(random: Rng = Math.random): string {
  let out = ''
  for (let i = 0; i < 8; i++) out += Math.floor(random() * 36).toString(36)
  return out
}

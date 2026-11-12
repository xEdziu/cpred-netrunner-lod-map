import { z } from 'zod'

export const HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/

/** Hex colour `#RRGGBB`. */
export const hexColorSchema = z
  .string()
  .regex(HEX_COLOR_PATTERN, 'kolor musi mieć format #RRGGBB')

/** Non-empty string identifier, at most 64 characters. */
export const idSchema = z.string().min(1).max(64)

export const intSchema = z.number().int()

/** Flat coordinate list [x0, y0, x1, y1, ...] with an even length of at least `minLength`. */
export function pointsSchema(minLength: number) {
  return z
    .array(z.number())
    .min(minLength)
    .refine((points) => points.length % 2 === 0, {
      message: 'liczba współrzędnych musi być parzysta',
    })
}

/** ISO 8601 date-time string. */
export const isoDateSchema = z
  .string()
  .refine((value) => !Number.isNaN(Date.parse(value)), {
    message: 'data musi być w formacie ISO 8601',
  })

export const DEFAULT_MAP_BACKGROUND = '#0b0f14'

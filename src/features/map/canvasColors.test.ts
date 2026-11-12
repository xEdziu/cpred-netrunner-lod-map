import { expect, it } from 'vitest'
import { canvasInk, gridColors } from './canvasColors'

it('uses light lines on dark backgrounds', () => {
  expect(gridColors('#0b0f14')).toEqual({
    minor: 'rgba(255, 255, 255, 0.12)',
    strong: 'rgba(255, 255, 255, 0.25)',
  })
  expect(canvasInk('#0b0f14')).toBe('#f2ece8')
})
it('uses dark lines on light backgrounds', () => {
  expect(gridColors('#ffffff').minor).toBe('rgba(0, 0, 0, 0.12)')
  expect(canvasInk('#f6f6f6')).toBe('#14100f')
})

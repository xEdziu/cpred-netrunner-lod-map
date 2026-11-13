import { expect, it } from 'vitest'
import { CARD_TYPE_LABELS, FLOOR_CONTENT_LABELS } from './labels'

it('calls Black ICE „Czarny LOD” everywhere', () => {
  expect(FLOOR_CONTENT_LABELS.blackIce).toBe('Czarny LOD')
  expect(CARD_TYPE_LABELS.blackIce).toBe('Czarny LOD')
})

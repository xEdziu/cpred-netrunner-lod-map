import { describe, expect, it } from 'vitest'
import { buildImage } from './drawing'
import {
  MAX_IMAGE_BYTES,
  detectImageMime,
  downscaleSize,
  outputMime,
  placeImageSize,
  validateImageFile,
} from './imageMath'

describe('detectImageMime / validateImageFile', () => {
  it('accepts png, jpeg, webp, gif (also by extension)', () => {
    expect(detectImageMime({ type: 'image/png', name: 'a.png' })).toBe('image/png')
    expect(detectImageMime({ type: 'image/jpg', name: 'a.jpg' })).toBe('image/jpeg')
    expect(detectImageMime({ type: '', name: 'a.WEBP' })).toBe('image/webp')
    expect(detectImageMime({ type: 'image/gif', name: 'a' })).toBe('image/gif')
  })
  it('rejects other types', () => {
    expect(detectImageMime({ type: 'image/svg+xml', name: 'a.svg' })).toBeNull()
    expect(detectImageMime({ type: '', name: 'a.txt' })).toBeNull()
    expect(validateImageFile({ type: 'application/pdf', name: 'a.pdf', size: 10 })).toMatch(/format/)
  })
  it('rejects files over 15 MB', () => {
    expect(validateImageFile({ type: 'image/png', name: 'a.png', size: MAX_IMAGE_BYTES })).toBeNull()
    expect(validateImageFile({ type: 'image/png', name: 'a.png', size: MAX_IMAGE_BYTES + 1 })).toMatch(/15 MB/)
  })
})

describe('downscaleSize', () => {
  it('leaves images up to 4096 px alone', () => {
    expect(downscaleSize(4096, 100)).toEqual({ width: 4096, height: 100, scaled: false })
  })
  it('scales the longest side down to 4096 keeping the ratio', () => {
    expect(downscaleSize(8192, 4096)).toEqual({ width: 4096, height: 2048, scaled: true })
    expect(downscaleSize(1000, 5000)).toEqual({ width: 819, height: 4096, scaled: true })
  })
  it('never collapses a side to zero', () => {
    expect(downscaleSize(100000, 1).height).toBe(1)
  })
})

describe('outputMime', () => {
  it('keeps the format, except resized GIF -> PNG', () => {
    expect(outputMime('image/jpeg', true)).toBe('image/jpeg')
    expect(outputMime('image/webp', true)).toBe('image/webp')
    expect(outputMime('image/gif', false)).toBe('image/gif')
    expect(outputMime('image/gif', true)).toBe('image/png')
  })
})

describe('placeImageSize', () => {
  it('uses 1 px = 1 cm', () => {
    expect(placeImageSize({ width: 800, height: 600 })).toEqual({ width: 8, height: 6 })
  })
  it('clamps the longer side to 20 m keeping the ratio', () => {
    expect(placeImageSize({ width: 4000, height: 2000 })).toEqual({ width: 20, height: 10 })
    expect(placeImageSize({ width: 1000, height: 4096 })).toMatchObject({ height: 20 })
  })
  it('centres the element on the placement point', () => {
    const el = buildImage('a', { width: 8, height: 6 }, { x: 10, y: 10 })
    expect([el.x, el.y]).toEqual([6, 7])
  })
})

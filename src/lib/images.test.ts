import { describe, expect, it } from 'vitest'
import { downscaleSize } from '@/features/map/imageMath'
import {
  LIBRARY_IMAGE_QUALITY,
  LIBRARY_IMAGE_SIDE_PX,
  hasTransparentPixel,
  libraryOutputMime,
  withMime,
} from './images'

describe('library image rules', () => {
  it('downscales the longest side to 1024 px and never upscales', () => {
    expect(LIBRARY_IMAGE_SIDE_PX).toBe(1024)
    expect(LIBRARY_IMAGE_QUALITY).toBe(0.85)
    expect(downscaleSize(4000, 2000, LIBRARY_IMAGE_SIDE_PX)).toEqual({ width: 1024, height: 512, scaled: true })
    expect(downscaleSize(1500, 3000, LIBRARY_IMAGE_SIDE_PX)).toEqual({ width: 512, height: 1024, scaled: true })
    expect(downscaleSize(800, 600, LIBRARY_IMAGE_SIDE_PX)).toEqual({ width: 800, height: 600, scaled: false })
  })

  it('detects transparency in RGBA data', () => {
    expect(hasTransparentPixel(new Uint8ClampedArray([1, 2, 3, 255, 4, 5, 6, 255]))).toBe(false)
    expect(hasTransparentPixel(new Uint8ClampedArray([1, 2, 3, 255, 4, 5, 6, 0]))).toBe(true)
  })

  it('keeps PNG only for transparent pictures', () => {
    expect(libraryOutputMime(true)).toBe('image/png')
    expect(libraryOutputMime(false)).toBe('image/jpeg')
  })

  it('re-labels data url headers', () => {
    expect(withMime('data:image/gif;base64,AAAA', 'image/png')).toBe('data:image/png;base64,AAAA')
  })
})

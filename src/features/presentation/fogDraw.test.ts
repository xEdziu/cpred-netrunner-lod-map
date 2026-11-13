import { describe, expect, it } from 'vitest'
import { DEFAULT_PREVIEW_HATCH, previewHatchColor } from './fogDraw'

describe('previewHatchColor', () => {
  it('uses the lighter theme colour, never the cover yellow', () => {
    const dark = previewHatchColor({ foreground: '#F2ECE8', background: '#121010' })
    const light = previewHatchColor({ foreground: '#000000', background: '#FFFFFF' })
    expect(dark).toBe('rgba(242, 236, 232, 0.28)')
    expect(light).toBe('rgba(255, 255, 255, 0.28)')
    for (const c of [dark, light, DEFAULT_PREVIEW_HATCH]) expect(c).not.toContain('201, 162, 39')
  })
  it('falls back to a neutral default for non-hex colours', () => {
    expect(previewHatchColor({ foreground: 'oklch(1 0 0)', background: '#000000' })).toBe(DEFAULT_PREVIEW_HATCH)
  })
})

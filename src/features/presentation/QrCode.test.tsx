import { render } from '@testing-library/react'
import { expect, it } from 'vitest'
import { QrCode } from './QrCode'

it('renders the link as an svg with modules', () => {
  const { container } = render(<QrCode text="http://192.168.1.2:8080/player#room=abc" label="QR" />)
  const svg = container.querySelector('svg')
  expect(svg).not.toBeNull()
  expect(svg?.getAttribute('aria-label')).toBe('QR')
  expect(svg?.querySelector('path')?.getAttribute('d')?.length).toBeGreaterThan(100)
})

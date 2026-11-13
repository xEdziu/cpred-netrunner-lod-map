import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import type { ArchetypeDefaults } from '@/model'
import { ArchetypeDefaultsFields } from './ArchetypeDefaultsFields'

it('offers a „Postawa” default and edits stance and eye height', async () => {
  const user = userEvent.setup()
  const onChange = vi.fn()
  const { rerender } = render(<ArchetypeDefaultsFields defaults={{}} onChange={onChange} />)
  expect(screen.getByRole('checkbox', { name: 'Postawa' })).not.toBeChecked()
  await user.click(screen.getByRole('checkbox', { name: 'Postawa' }))
  expect(onChange).toHaveBeenLastCalledWith({ stance: 'crouching' })

  const custom: ArchetypeDefaults = { stance: 'custom', eyeHeightM: 3 }
  rerender(<ArchetypeDefaultsFields defaults={custom} onChange={onChange} />)
  expect(screen.getByRole('checkbox', { name: 'Postawa' })).toBeChecked()
  expect(screen.getByLabelText('Wysokość oczu (m)')).toHaveValue('3.00')
  await user.click(screen.getByRole('checkbox', { name: 'Postawa' }))
  expect(onChange).toHaveBeenLastCalledWith({})
})

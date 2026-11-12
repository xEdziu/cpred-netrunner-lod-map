import { describe, expect, it } from 'vitest'
import { BUILT_IN_ARCHETYPES } from '@/model'
import { isValidArchetypeDraft, overrideFromDraft } from './archetypeEdit'

const mook = BUILT_IN_ARCHETYPES[0]

describe('overrideFromDraft', () => {
  it('stores only the fields that differ from the built-in default', () => {
    expect(overrideFromDraft(mook, mook, false)).toEqual({})
    expect(overrideFromDraft(mook, { ...mook, name: ' Ochroniarz ', color: '#AABBCC' }, false)).toEqual({
      name: 'Ochroniarz',
      color: '#aabbcc',
    })
    expect(overrideFromDraft(mook, { ...mook, shape: 'octagon', icon: 'skull' }, true)).toEqual({
      shape: 'octagon',
      icon: 'skull',
      hidden: true,
    })
  })
  it('validates name length and colour', () => {
    expect(isValidArchetypeDraft({ ...mook, name: '' })).toBe(false)
    expect(isValidArchetypeDraft({ ...mook, name: 'x'.repeat(41) })).toBe(false)
    expect(isValidArchetypeDraft({ ...mook, color: 'red' })).toBe(false)
    expect(isValidArchetypeDraft(mook)).toBe(true)
  })
})

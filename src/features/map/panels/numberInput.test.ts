import { describe, expect, it } from 'vitest'
import { formatNumber, normalizeHex, parseNumberInput, pluralPl } from './numberInput'

describe('parseNumberInput', () => {
  it('accepts dot and comma decimals and rounds to the precision', () => {
    expect(parseNumberInput('2.5')).toBe(2.5)
    expect(parseNumberInput(' 2,54 ')).toBe(2.5)
    expect(parseNumberInput('-1.25', { decimals: 2 })).toBe(-1.25)
  })
  it('rejects junk and out-of-range values', () => {
    expect(parseNumberInput('')).toBeNull()
    expect(parseNumberInput('abc')).toBeNull()
    expect(parseNumberInput('1e3')).toBeNull()
    expect(parseNumberInput('0', { min: 0.1 })).toBeNull()
    expect(parseNumberInput('0.04', { min: 0.1 })).toBeNull()
    expect(parseNumberInput('9', { max: 8 })).toBeNull()
  })
  it('never returns negative zero', () => {
    expect(Object.is(parseNumberInput('-0.01'), 0)).toBe(true)
  })
  it('formats with a fixed number of decimals', () => {
    expect(formatNumber(2)).toBe('2.0')
    expect(formatNumber(0.1, 2)).toBe('0.10')
  })
})

describe('normalizeHex', () => {
  it('normalises valid colours', () => {
    expect(normalizeHex('#ABCDEF')).toBe('#abcdef')
    expect(normalizeHex('abc')).toBe('#aabbcc')
    expect(normalizeHex('112233')).toBe('#112233')
  })
  it('rejects invalid input', () => {
    expect(normalizeHex('#12345')).toBeNull()
    expect(normalizeHex('zzzzzz')).toBeNull()
  })
})

describe('pluralPl', () => {
  it('picks the Polish form', () => {
    expect(pluralPl(1, 'element', 'elementy', 'elementów')).toBe('element')
    expect(pluralPl(3, 'element', 'elementy', 'elementów')).toBe('elementy')
    expect(pluralPl(5, 'element', 'elementy', 'elementów')).toBe('elementów')
    expect(pluralPl(12, 'element', 'elementy', 'elementów')).toBe('elementów')
    expect(pluralPl(22, 'element', 'elementy', 'elementów')).toBe('elementy')
  })
})

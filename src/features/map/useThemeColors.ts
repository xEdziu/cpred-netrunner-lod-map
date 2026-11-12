import { useEffect, useState } from 'react'

export interface ThemeColors {
  border: string
  foreground: string
  background: string
  primary: string
  mutedForeground: string
  net: string
  ring: string
}

const FALLBACK: ThemeColors = {
  border: '#3A2E2C',
  foreground: '#F2ECE8',
  background: '#121010',
  primary: '#CD2417',
  mutedForeground: '#A89C98',
  net: '#7FB0DC',
  ring: '#E42318',
}

const VARS: Record<keyof ThemeColors, string> = {
  border: '--border',
  foreground: '--foreground',
  background: '--background',
  primary: '--primary',
  mutedForeground: '--muted-foreground',
  net: '--net',
  ring: '--ring',
}

function readColors(): ThemeColors {
  const style = getComputedStyle(document.documentElement)
  const out = { ...FALLBACK }
  for (const key of Object.keys(VARS) as (keyof ThemeColors)[]) {
    const value = style.getPropertyValue(VARS[key]).trim()
    if (value) out[key] = value
  }
  return out
}

/** Theme tokens as concrete colours for canvas drawing; re-read when <html class> changes. */
export function useThemeColors(): ThemeColors {
  const [colors, setColors] = useState<ThemeColors>(readColors)
  useEffect(() => {
    const observer = new MutationObserver(() => {
      const next = readColors()
      setColors((prev) =>
        (Object.keys(next) as (keyof ThemeColors)[]).every((k) => prev[k] === next[k]) ? prev : next,
      )
    })
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
    return () => observer.disconnect()
  }, [])
  return colors
}

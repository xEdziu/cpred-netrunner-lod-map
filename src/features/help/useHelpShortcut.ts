import { useEffect } from 'react'
import { isTypingTarget } from '../map/shortcuts'
import { isHelpKey } from './helpContent'
import { useHelpStore } from './helpStore'

/** `?` opens the help from any view (not while typing or inside another dialog). */
export function useHelpShortcut(): void {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.defaultPrevented || e.isComposing || !isHelpKey(e) || isTypingTarget(e.target)) return
      e.preventDefault()
      useHelpStore.getState().setOpen(true)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])
}

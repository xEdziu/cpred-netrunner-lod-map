import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import Root from './Root.tsx'
import { isPlayerPath } from './features/presentation/route'
import { applyTheme, getInitialTheme } from './lib/theme'
import { startAutosave } from './store/autosave'
import { useProjectStore } from './store/projectStore'

applyTheme(getInitialTheme())

// /player is read-only: it never opens the project database and never autosaves.
if (!isPlayerPath(window.location.pathname)) {
  void useProjectStore.getState().init()
  startAutosave(useProjectStore)
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
)

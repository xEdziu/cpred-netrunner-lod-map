import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { applyTheme, getInitialTheme } from './lib/theme'
import { startAutosave } from './store/autosave'
import { useProjectStore } from './store/projectStore'

applyTheme(getInitialTheme())

void useProjectStore.getState().init()
startAutosave(useProjectStore)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

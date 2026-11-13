import { lazy, Suspense } from 'react'
import App from './App.tsx'
import { isPlayerPath } from './features/presentation/route'

// The player view is a separate chunk: it never opens the project database.
const PlayerApp = lazy(() => import('./features/presentation/PlayerApp'))

/** `/player` is the read-only presentation; everything else is the GM's editor. */
export default function Root() {
  if (isPlayerPath(window.location.pathname)) {
    return (
      <Suspense fallback={null}>
        <PlayerApp />
      </Suspense>
    )
  }
  return <App />
}

import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { ExportContext } from './plan'
import { buildPreview, type PreviewTarget } from './preview'
import type { ExportSettings } from './settings'
import type { FontData } from './svg/constants'

const DEBOUNCE_MS = 250

const CHECKERBOARD = {
  backgroundImage:
    'conic-gradient(var(--border) 25%, transparent 0 50%, var(--border) 0 75%, transparent 0)',
  backgroundSize: '16px 16px',
} as const

interface ExportPreviewPaneProps {
  settings: ExportSettings
  ctx: ExportContext
  fonts: FontData | null
  /** Why there is nothing to preview (Polish), or null. */
  error: string | null
}

/** Live preview: the SVG the export would produce, as an image, regenerated shortly after every change. */
export function ExportPreviewPane({ settings, ctx, fonts, error }: ExportPreviewPaneProps) {
  const [both, setBoth] = useState<PreviewTarget>('map')
  const target: PreviewTarget = settings.view === 'net' ? 'net' : settings.view === 'map' ? 'map' : both
  const [shown, setShown] = useState<{ url: string; transparent: boolean } | null>(null)
  const [failed, setFailed] = useState<string | null>(null)
  const urlRef = useRef<string | null>(null)

  useEffect(() => {
    const timer = window.setTimeout(() => {
      let preview = null
      try {
        preview = buildPreview(settings, ctx, target, fonts)
        setFailed(null)
      } catch (e) {
        setFailed(e instanceof Error ? e.message : 'Nie udało się zbudować podglądu.')
      }
      if (urlRef.current) URL.revokeObjectURL(urlRef.current)
      urlRef.current = preview ? URL.createObjectURL(new Blob([preview.svg], { type: 'image/svg+xml;charset=utf-8' })) : null
      setShown(preview && urlRef.current ? { url: urlRef.current, transparent: preview.transparent } : null)
    }, DEBOUNCE_MS)
    return () => window.clearTimeout(timer)
  }, [settings, ctx, target, fonts])

  useEffect(
    () => () => {
      if (urlRef.current) URL.revokeObjectURL(urlRef.current)
    },
    [],
  )

  const message = error ?? failed
  return (
    <div className="flex min-h-0 flex-col gap-2" data-testid="export-preview">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-heading text-sm tracking-wide text-muted-foreground uppercase">Podgląd</h3>
        {settings.view === 'both' && (
          <div className="flex gap-px border border-border bg-border" role="group" aria-label="Co pokazać w podglądzie">
            {(['map', 'net'] as const).map((t) => (
              <Button
                key={t}
                type="button"
                variant={t === target ? 'default' : 'secondary'}
                className="h-8 px-3 pointer-coarse:h-11"
                aria-pressed={t === target}
                onClick={() => setBoth(t)}
              >
                {t === 'map' ? 'Mapa' : 'Sieć'}
              </Button>
            ))}
          </div>
        )}
      </div>
      <div
        className={cn(
          'flex min-h-48 flex-1 items-center justify-center overflow-hidden border border-border bg-muted p-2',
          'max-md:h-64 max-md:flex-none',
        )}
        style={shown?.transparent ? CHECKERBOARD : undefined}
      >
        {message ? (
          <p className="px-4 text-center text-sm text-muted-foreground" role="status">
            {message}
          </p>
        ) : shown ? (
          <img src={shown.url} alt="Podgląd eksportowanego obrazu" className="max-h-full max-w-full object-contain" />
        ) : (
          <p className="text-sm text-muted-foreground" role="status">
            Przygotowuję podgląd…
          </p>
        )}
      </div>
    </div>
  )
}

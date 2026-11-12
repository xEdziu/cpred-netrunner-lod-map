import { Button } from '@/components/ui/button'
import { useProjectStore } from '@/store/projectStore'

const bannerButton = 'h-8 shrink-0 pointer-coarse:h-11'

export function AppBanners() {
  const externalChange = useProjectStore((s) => s.externalChange)
  const loadError = useProjectStore((s) => s.loadError)

  return (
    <>
      {externalChange && (
        <div
          role="status"
          className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 border-b border-l-4 border-l-primary bg-accent px-4 py-1.5 text-sm text-accent-foreground"
        >
          <p className="min-w-0 flex-1 basis-52">Ten projekt został zmieniony w innej karcie.</p>
          <Button
            variant="outline"
            className={bannerButton}
            onClick={() => void useProjectStore.getState().reloadCurrentProject()}
          >
            Przeładuj
          </Button>
        </div>
      )}
      {loadError && (
        <div
          role="alert"
          className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 border-b border-l-4 border-l-destructive bg-accent px-4 py-1.5 text-sm text-accent-foreground"
        >
          <div className="min-w-0 flex-1 basis-52">
            <p className="font-medium">Nie udało się wczytać projektu:</p>
            <ul className="font-mono text-xs break-words">
              {loadError.slice(0, 5).map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
          </div>
          <Button
            variant="outline"
            className={bannerButton}
            onClick={() => useProjectStore.getState().dismissLoadError()}
          >
            Zamknij
          </Button>
        </div>
      )}
    </>
  )
}
